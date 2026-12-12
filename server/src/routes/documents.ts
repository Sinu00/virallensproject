import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { withUser, type Db } from '../db.js';
import { requireUser, userOf } from '../auth.js';
import { config } from '../config.js';
import { HttpError } from '../errors.js';
import { extract, kindOf } from '../ingest/extract.js';
import { chunkPages } from '../ingest/chunk.js';
import { embed, toVector } from '../ai/embed.js';
import { REDACTED_TEXT } from './conversations.js';

// Memory storage: raw files are parsed and dropped, never written to disk or DB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });
const Id = z.string().uuid('Invalid id.');

export const documentsRouter = Router();
documentsRouter.use(requireUser);

documentsRouter.get('/', async (req, res) => {
  const documents = await withUser(userOf(req).id, (db) => listDocuments(db));
  res.json({ documents });
});

documentsRouter.post('/', upload.single('file'), async (req, res) => {
  const user = userOf(req);
  const file = req.file;
  if (!file) throw new HttpError(400, 'UNSUPPORTED_FILE', 'Attach a file.');
  const documentId = req.body?.documentId ? Id.parse(req.body.documentId) : null;
  const filename = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200);
  if (!kindOf(filename)) throw new HttpError(400, 'UNSUPPORTED_FILE', 'Only .pdf, .docx, .txt and .md files are supported.');

  const { pages, pageCount } = await extract(filename, file.buffer);
  const chunks = chunkPages(pages);
  if (!chunks.length) {
    throw new HttpError(400, 'EMPTY_TEXT', 'No readable text found. Scanned PDFs (images of text) are not supported yet.');
  }
  // Embed before opening the transaction so it stays short.
  const vectors = await embed(chunks.map((c) => c.content));

  const id = await withUser(user.id, async (db) => {
    let docId: string;
    let version: number;
    if (documentId) {
      const { rows } = await db.query('select current_version from documents where id = $1 for update', [documentId]);
      if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'Document not found.');
      docId = documentId;
      version = rows[0].current_version + 1;
      // Old version stops being searchable in the same transaction the new one appears.
      await db.query('delete from chunks where document_id = $1', [docId]);
      await db.query('update documents set current_version = $2, updated_at = now() where id = $1', [docId, version]);
    } else {
      const title = filename.replace(/\.[^.]+$/, '') || filename;
      const { rows } = await db.query('insert into documents(user_id, title) values ($1, $2) returning id', [user.id, title]);
      docId = rows[0].id;
      version = 1;
    }
    const v = await db.query(
      'insert into document_versions(user_id, document_id, version, filename, page_count) values ($1, $2, $3, $4, $5) returning id',
      [user.id, docId, version, filename, pageCount],
    );
    await db.query(
      `insert into chunks(user_id, document_id, version_id, ord, page, content, embedding)
       select $1, $2, $3, t.ord, t.page, t.content, t.emb::vector
       from unnest($4::int[], $5::int[], $6::text[], $7::text[]) as t(ord, page, content, emb)`,
      [user.id, docId, v.rows[0].id, chunks.map((_, i) => i), chunks.map((c) => c.page), chunks.map((c) => c.content), vectors.map(toVector)],
    );
    return docId;
  });

  const document = await withUser(user.id, async (db) => (await listDocuments(db, id))[0]);
  res.status(201).json({ document });
});

documentsRouter.delete('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  await withUser(userOf(req).id, async (db) => {
    const { rowCount } = await db.query('select 1 from documents where id = $1 for update', [id]);
    if (!rowCount) throw new HttpError(404, 'NOT_FOUND', 'Document not found.');
    // Redact every answer that cited this document, and drop all of its citations:
    // the answer text itself was derived from the deleted document.
    const { rows } = await db.query('select distinct message_id from citations where document_id = $1', [id]);
    const ids = rows.map((r) => r.message_id);
    if (ids.length) {
      await db.query("update messages set content = $2, status = 'redacted' where id = any($1)", [ids, REDACTED_TEXT]);
      await db.query('delete from citations where message_id = any($1)', [ids]);
    }
    await db.query('delete from documents where id = $1', [id]); // cascades to versions and chunks
  });
  res.status(204).end();
});

async function listDocuments(db: Db, onlyId?: string) {
  const { rows } = await db.query(
    `select d.id, d.title, d.created_at, d.updated_at, d.current_version,
            cur.filename, cur.page_count,
            (select count(*)::int from chunks c where c.document_id = d.id) as chunk_count,
            (select coalesce(json_agg(json_build_object('version', v.version, 'filename', v.filename, 'createdAt', v.created_at) order by v.version desc), '[]')
               from document_versions v where v.document_id = d.id) as versions
     from documents d
     join document_versions cur on cur.document_id = d.id and cur.version = d.current_version
     where ($1::uuid is null or d.id = $1)
     order by d.updated_at desc`,
    [onlyId ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.current_version,
    filename: r.filename,
    pageCount: r.page_count,
    chunkCount: r.chunk_count,
    versions: r.versions,
  }));
}

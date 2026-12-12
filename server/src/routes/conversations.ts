import { Router } from 'express';
import { z } from 'zod';
import { withUser, type Db } from '../db.js';
import { requireUser, userOf } from '../auth.js';
import { HttpError } from '../errors.js';

export const REDACTED_TEXT = 'This answer was removed because a document it cited was deleted.';
const Id = z.string().uuid('Invalid id.');

export const conversationsRouter = Router();
conversationsRouter.use(requireUser);

conversationsRouter.get('/', async (req, res) => {
  const conversations = await withUser(userOf(req).id, async (db) => {
    const { rows } = await db.query('select id, title, updated_at from conversations order by updated_at desc limit 200');
    return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at }));
  });
  res.json({ conversations });
});

conversationsRouter.get('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const result = await withUser(userOf(req).id, async (db) => {
    const { rows } = await db.query('select id, title from conversations where id = $1', [id]);
    if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found.');
    return { conversation: rows[0], messages: await loadMessages(db, id) };
  });
  res.json(result);
});

conversationsRouter.delete('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const { rowCount } = await withUser(userOf(req).id, (db) => db.query('delete from conversations where id = $1', [id]));
  if (!rowCount) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found.');
  res.status(204).end();
});

export async function loadMessages(db: Db, conversationId: string, onlyIds?: string[]) {
  const { rows } = await db.query(
    `select m.id, m.role, m.content, m.status, m.created_at,
            coalesce((select json_agg(json_build_object('n', c.n, 'documentId', c.document_id, 'documentTitle', c.document_title,
                        'version', c.version, 'page', c.page, 'quote', c.quote) order by c.n)
                      from citations c where c.message_id = m.id), '[]') as citations
     from messages m
     where m.conversation_id = $1 and ($2::uuid[] is null or m.id = any($2))
     order by m.created_at, m.role desc`,
    [conversationId, onlyIds ?? null],
  );
  return rows.map((r) => ({ id: r.id, role: r.role, content: r.content, createdAt: r.created_at, status: r.status, citations: r.citations }));
}

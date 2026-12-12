import type { Db } from '../db.js';
import { embed, toVector } from '../ai/embed.js';

export type Retrieved = {
  id: string;
  documentId: string;
  title: string;
  version: number;
  page: number | null;
  content: string;
};

/** Hybrid search: vector + full-text, fused with reciprocal rank. RLS scopes it to the user. */
export async function retrieve(db: Db, query: string, documentIds: string[] | null, k = 8): Promise<Retrieved[]> {
  const [vec] = await embed([query]);
  const words = [...new Set((query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []))].slice(0, 30);
  const tsq = words.length ? words.join(' | ') : null;
  const { rows } = await db.query(
    `with vec as (
       select id, embedding <=> $1::vector as dist from chunks
       where ($3::uuid[] is null or document_id = any($3))
       order by embedding <=> $1::vector limit 30
     ), vec_r as (
       select id, row_number() over (order by dist) as r from vec
     ), kw as (
       select id, row_number() over (order by ts_rank_cd(tsv, q) desc) as r
       from chunks, to_tsquery('english', $2) q
       where $2 is not null and tsv @@ q and ($3::uuid[] is null or document_id = any($3))
       order by ts_rank_cd(tsv, q) desc limit 30
     ), fused as (
       select id, sum(1.0 / (60 + r)) as score from (select * from vec_r union all select * from kw) s group by id
     )
     select c.id, c.document_id, d.title, v.version, c.page, c.content
     from fused f
     join chunks c on c.id = f.id
     join documents d on d.id = c.document_id
     join document_versions v on v.id = c.version_id
     where v.version = d.current_version
     order by f.score desc limit $4`,
    [toVector(vec), tsq, documentIds, k],
  );
  return rows.map((r) => ({ id: r.id, documentId: r.document_id, title: r.title, version: r.version, page: r.page, content: r.content }));
}

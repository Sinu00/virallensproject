import { Router } from 'express';
import { z } from 'zod';
import { withUser } from '../db.js';
import { requireUser, userOf } from '../auth.js';
import { HttpError } from '../errors.js';
import { rateLimit } from '../rateLimit.js';
import { retrieve } from '../rag/retrieve.js';
import { answerQuestion, NOT_FOUND, type Answer } from '../rag/answer.js';
import { loadMessages } from './conversations.js';

const Body = z.object({
  question: z.string().trim().min(1, 'Ask a question.').max(4000, 'Question is too long.'),
  conversationId: z.string().uuid().optional(),
  documentIds: z.array(z.string().uuid()).max(500).optional(),
});

export const chatRouter = Router();
chatRouter.use(requireUser);

chatRouter.post('/', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const user = userOf(req);
  const { question, conversationId, documentIds } = Body.parse(req.body);

  // 1. Short transaction: check the conversation, load recent history, retrieve.
  const { history, chunks } = await withUser(user.id, async (db) => {
    let history: { role: 'user' | 'assistant'; content: string }[] = [];
    if (conversationId) {
      const c = await db.query('select 1 from conversations where id = $1', [conversationId]);
      if (!c.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found.');
      const { rows } = await db.query(
        `select role, content from messages where conversation_id = $1 and coalesce(status, '') <> 'redacted'
         order by created_at desc limit 4`,
        [conversationId],
      );
      history = rows.reverse();
    }
    const lastQuestion = [...history].reverse().find((h) => h.role === 'user')?.content;
    const query = lastQuestion ? `${lastQuestion}\n${question}` : question;
    const chunks = await retrieve(db, query, documentIds?.length ? documentIds : null);
    return { history, chunks };
  });

  // 2. Model call outside any transaction.
  let answer: Answer = await answerQuestion(question, chunks, history);

  // 3. Save. Lock cited documents so a concurrent delete either sees these citations
  //    (and redacts them) or happened first (and we drop them here).
  const result = await withUser(user.id, async (db) => {
    if (answer.status === 'answered') {
      const docIds = [...new Set(answer.citations.map((c) => c.chunk.documentId))];
      const { rows } = await db.query('select id, current_version from documents where id = any($1) for share', [docIds]);
      const live = new Map(rows.map((r) => [r.id, r.current_version]));
      const stillValid = answer.citations.every((c) => live.get(c.chunk.documentId) === c.chunk.version);
      if (!stillValid) answer = { status: 'not_found', content: NOT_FOUND, citations: [] };
    }
    let convId = conversationId;
    if (convId) {
      await db.query('update conversations set updated_at = now() where id = $1', [convId]);
    } else {
      const title = question.replace(/\s+/g, ' ').slice(0, 80);
      const { rows } = await db.query('insert into conversations(user_id, title) values ($1, $2) returning id', [user.id, title]);
      convId = rows[0].id as string;
    }
    const u = await db.query(
      "insert into messages(user_id, conversation_id, role, content, created_at) values ($1, $2, 'user', $3, clock_timestamp()) returning id",
      [user.id, convId, question],
    );
    const a = await db.query(
      "insert into messages(user_id, conversation_id, role, content, status, created_at) values ($1, $2, 'assistant', $3, $4, clock_timestamp()) returning id",
      [user.id, convId, answer.content, answer.status],
    );
    for (const c of answer.citations) {
      await db.query(
        'insert into citations(user_id, message_id, n, document_id, document_title, version, page, quote) values ($1, $2, $3, $4, $5, $6, $7, $8)',
        [user.id, a.rows[0].id, c.n, c.chunk.documentId, c.chunk.title, c.chunk.version, c.chunk.page, c.quote],
      );
    }
    const msgs = await loadMessages(db, convId, [u.rows[0].id, a.rows[0].id]);
    return {
      conversationId: convId,
      userMessage: msgs.find((m) => m.role === 'user'),
      answer: msgs.find((m) => m.role === 'assistant'),
    };
  });
  res.json(result);
});

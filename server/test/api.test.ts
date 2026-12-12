// Integration test against a migrated database with AI_STUB=1 (no network).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
process.env.AI_STUB = '1';
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/db.js');

let base = '';
const server = createApp().listen(0);
before(() => { base = `http://localhost:${(server.address() as AddressInfo).port}`; });
after(async () => { server.close(); await pool.end(); });

async function signup() {
  const email = `t${Date.now()}${Math.random().toString(36).slice(2)}@test.dev`;
  const res = await fetch(`${base}/api/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) });
  assert.equal(res.status, 201);
  return res.headers.get('set-cookie')!.split(';')[0];
}
const json = (cookie: string, path: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { ...init, headers: { cookie, 'content-type': 'application/json', ...(init.headers ?? {}) } });
async function upload(cookie: string, text: string, documentId?: string) {
  const fd = new FormData();
  fd.append('file', new Blob([text]), 'policy.txt');
  if (documentId) fd.append('documentId', documentId);
  const res = await fetch(`${base}/api/documents`, { method: 'POST', body: fd, headers: { cookie } });
  return { status: res.status, body: await res.json() };
}
const ask = async (cookie: string, question: string) => (await (await json(cookie, '/api/chat', { method: 'POST', body: JSON.stringify({ question }) })).json());

test('isolation, versioning and delete', async () => {
  const a = await signup();
  const b = await signup();
  const up = await upload(a, 'Refunds are allowed within 30 days of purchase for every customer.');
  assert.equal(up.status, 201);
  const id = up.body.document.id;

  const r1 = await ask(a, 'How many days for refunds after purchase?');
  assert.equal(r1.answer.status, 'answered');
  assert.match(r1.answer.citations[0].quote, /30 days/);
  assert.doesNotMatch(r1.answer.content, /Unverifiable/); // the fake model's bad citation was dropped

  // B sees nothing of A's, even with documents of their own
  assert.deepEqual((await (await json(b, '/api/documents')).json()).documents, []);
  assert.equal((await upload(b, 'Employees receive 25 days of paid annual leave per year.')).status, 201);
  assert.equal((await (await json(b, '/api/documents')).json()).documents.length, 1);
  assert.equal((await ask(b, 'How many days for refunds after purchase?')).answer.status, 'not_found');
  assert.equal((await json(b, `/api/documents/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await json(b, `/api/conversations/${r1.conversationId}`)).status, 404);

  // new version replaces old chunks
  const v2 = await upload(a, 'Refunds are allowed within 14 days of purchase for every customer.', id);
  assert.equal(v2.body.document.version, 2);
  const r2 = await ask(a, 'How many days for refunds after purchase?');
  assert.match(r2.answer.citations[0].quote, /14 days/);
  assert.equal(r2.answer.citations[0].version, 2);

  // delete redacts answers that cited it
  assert.equal((await json(a, `/api/documents/${id}`, { method: 'DELETE' })).status, 204);
  const conv = await (await json(a, `/api/conversations/${r2.conversationId}`)).json();
  const answer = conv.messages.find((m: { role: string }) => m.role === 'assistant');
  assert.equal(answer.status, 'redacted');
  assert.deepEqual(answer.citations, []);
  assert.doesNotMatch(answer.content, /14 days/);
});

test('rejects unsupported and empty files, and unauthenticated calls', async () => {
  const a = await signup();
  const fd = new FormData();
  fd.append('file', new Blob(['x']), 'evil.exe');
  assert.equal((await fetch(`${base}/api/documents`, { method: 'POST', body: fd, headers: { cookie: a } })).status, 400);
  assert.equal((await upload(a, '   \n  ')).body.error.code, 'EMPTY_TEXT');
  assert.equal((await fetch(`${base}/api/documents`)).status, 401);
  assert.equal((await fetch(`${base}/app/`, { redirect: 'manual' })).status, 302);
});

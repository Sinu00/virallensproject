import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyCitations } from '../src/rag/verify.js';
import { chunkPages } from '../src/ingest/chunk.js';

const chunks = new Map([['S1', { key: 'S1', content: 'The fee is   $40.50 per month.\nLate fees apply after 10 days.' }]]);

test('keeps quotes that are substrings after whitespace normalisation', () => {
  const r = verifyCitations('The fee is $40.50 [1].', [{ n: 1, source: 'S1', quote: 'The fee is $40.50 per\nmonth.' }], chunks);
  assert.equal(r.kept.length, 1);
  assert.equal(r.text, 'The fee is $40.50 [1].');
});

test('drops paraphrased quotes and the sentences that relied on them', () => {
  const r = verifyCitations(
    'Intro. The fee is $40.50 [1]. Late fees apply after ten days. [2]',
    [{ n: 1, source: 'S1', quote: 'fee is $40.50 per month' }, { n: 2, source: 'S1', quote: 'Late fees apply after ten days' }],
    chunks,
  );
  assert.deepEqual(r.kept.map((k) => k.n), [1]);
  assert.equal(r.text, 'Intro. The fee is $40.50 [1].');
});

test('rejects quotes attributed to the wrong source and renumbers', () => {
  const r = verifyCitations(
    'A [1]. B [2].',
    [{ n: 1, source: 'S9', quote: 'Late fees apply after 10 days' }, { n: 2, source: 'S1', quote: 'Late fees apply after 10 days' }],
    chunks,
  );
  assert.equal(r.text, 'B [1].');
  assert.equal(r.kept[0].n, 1);
});

test('no verified citation means nothing kept', () => {
  const r = verifyCitations('Cats fly [1].', [{ n: 1, source: 'S1', quote: 'cats fly' }], chunks);
  assert.equal(r.kept.length, 0);
});

test('chunks never cross pages and keep page numbers', () => {
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} has some words in it to fill space.`).join('\n\n');
  const out = chunkPages([{ page: 1, text: long }, { page: 2, text: 'Second page text that is long enough.' }]);
  assert.ok(out.length > 1);
  assert.ok(out.every((c) => c.content.length <= 1800));
  assert.equal(out[out.length - 1].page, 2);
  assert.equal(out[out.length - 1].content, 'Second page text that is long enough.');
});

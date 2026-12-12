import { createHash } from 'node:crypto';
import { config } from '../config.js';
import { providerError } from './providerError.js';

export const EMBED_DIM = 1536;

export async function embed(texts: string[]): Promise<number[][]> {
  if (config.aiStub) return texts.map(fakeEmbedding);
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 96) {
    const batch = texts.slice(i, i + 96).map((t) => t.slice(0, 8000));
    out.push(...(await embedBatch(batch)));
  }
  return out;
}

async function embedBatch(input: string[], attempt = 0): Promise<number[][]> {
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.openaiKey()}` },
    body: JSON.stringify({ model: config.embedModel, input, dimensions: EMBED_DIM }),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 4) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    return embedBatch(input, attempt + 1);
  }
  if (!res.ok) throw await providerError(res, 'OpenAI embeddings', 'OPENAI_API_KEY');
  const json = (await res.json()) as { data: { index: number; embedding: number[] }[] };
  return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/** Stub mode (AI_STUB=1), dev/test/demo only: bag-of-words hashed into the vector so similar text lands close. */
function fakeEmbedding(text: string): number[] {
  const v = new Array(EMBED_DIM).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) {
    const h = createHash('md5').update(w).digest();
    v[h.readUInt32LE(0) % EMBED_DIM] += 1;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  if (norm === 1 && v.every((x) => x === 0)) v[0] = 1;
  return v.map((x) => x / norm);
}

export const toVector = (v: number[]) => `[${v.join(',')}]`;

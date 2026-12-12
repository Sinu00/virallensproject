/** Whitespace normalisation used on both sides of the citation check. */
export const normalise = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();

export type SourceChunk = { key: string; content: string };
type Cited = { n: number; source: string; quote: string };

const MARKER = /\[(\d+)\]/g;

/** Split into sentences, keeping markers that follow the full stop with their sentence. */
export function sentences(text: string): string[] {
  return text.match(/[^.!?\n]+(?:[.!?]+(?=\s|$|\[)|$)?(?:\s*\[\d+\])*[.!?]?|\n+/g) ?? [];
}

/**
 * Keep a citation only if its quote is a substring of the chunk it names
 * (after whitespace normalisation). Sentences whose markers all failed are
 * dropped. Kept citations are renumbered 1..n in order of appearance.
 */
export function verifyCitations(answer: string, cited: Cited[], chunks: Map<string, SourceChunk>): { text: string; kept: Cited[] } {
  const valid = new Map<number, { source: string; quote: string }>();
  for (const c of cited) {
    const chunk = chunks.get(c.source);
    const q = normalise(c.quote ?? '');
    if (!chunk || q.length < 8 || valid.has(c.n)) continue;
    if (normalise(chunk.content).includes(q)) valid.set(c.n, { source: c.source, quote: q });
  }

  const renumber = new Map<number, number>();
  const kept: Cited[] = [];
  const out: string[] = [];
  for (const s of sentences(answer)) {
    const markers = [...s.matchAll(MARKER)].map((m) => Number(m[1]));
    if (markers.length && !markers.some((n) => valid.has(n))) continue;
    out.push(
      s.replace(/\s*\[(\d+)\]/g, (_m, d) => {
        const n = Number(d);
        const v = valid.get(n);
        if (!v) return '';
        if (!renumber.has(n)) {
          renumber.set(n, kept.length + 1);
          kept.push({ n: kept.length + 1, ...v });
        }
        return ` [${renumber.get(n)}]`;
      }),
    );
  }
  const text = out.join('').replace(/[ \t]+([.,;:])/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  return { text, kept };
}

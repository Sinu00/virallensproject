import type { Page } from './extract.js';

export type Chunk = { page: number | null; content: string };

const TARGET = 1200;
const MAX = 1800;
const OVERLAP = 250;

/** Paragraph-aware chunks that never cross a page, so page numbers stay exact. */
export function chunkPages(pages: Page[]): Chunk[] {
  const out: Chunk[] = [];
  for (const { page, text } of pages) {
    const paras = text.split(/\n\s*\n|(?<=\n)(?=\s*(?:[-*•]|\d+[.)]) )/).flatMap(splitLong).map((p) => p.trim()).filter(Boolean);
    let buf: string[] = [];
    let len = 0;
    const flush = () => {
      if (!buf.length) return;
      out.push({ page, content: buf.join('\n\n') });
      // carry a short tail as overlap
      const last = buf[buf.length - 1];
      buf = last.length <= OVERLAP ? [last] : [];
      len = buf.length ? last.length : 0;
    };
    for (const p of paras) {
      if (len + p.length > TARGET && len > 0) flush();
      buf.push(p);
      len += p.length + 2;
    }
    if (buf.length && !(buf.length === 1 && out.length && out[out.length - 1].page === page && out[out.length - 1].content.endsWith(buf[0]))) {
      out.push({ page, content: buf.join('\n\n') });
    }
  }
  return out.filter((c) => c.content.replace(/\s/g, '').length >= 20 || out.length === 1);
}

function splitLong(p: string): string[] {
  if (p.length <= MAX) return [p];
  const parts: string[] = [];
  let rest = p;
  while (rest.length > MAX) {
    const window = rest.slice(0, TARGET);
    let cut = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. ') + 1);
    if (cut < TARGET / 2) cut = window.lastIndexOf(' ');
    if (cut < TARGET / 2) cut = TARGET;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  parts.push(rest);
  return parts;
}

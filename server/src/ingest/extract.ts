import { getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
import { HttpError } from '../errors.js';

export type Page = { page: number | null; text: string };
export type Extracted = { pages: Page[]; pageCount: number | null };

export function kindOf(filename: string): 'pdf' | 'docx' | 'txt' | null {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'txt' || ext === 'md') return 'txt';
  return null;
}

export async function extract(filename: string, buf: Buffer): Promise<Extracted> {
  const kind = kindOf(filename);
  if (!kind) throw new HttpError(400, 'UNSUPPORTED_FILE', 'Only .pdf, .docx, .txt and .md files are supported.');
  try {
    if (kind === 'pdf') return await extractPdf(buf);
    if (kind === 'docx') return { pages: [{ page: null, text: await extractDocx(buf) }], pageCount: null };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'UNSUPPORTED_FILE', `Could not read this ${kind.toUpperCase()} file.`);
  }
  return { pages: [{ page: null, text: extractText(buf) }], pageCount: null };
}

const clean = (s: string) => s.replace(/\u0000/g, '').replace(/[ \t\f\v ]+/g, ' ');

type Item = { str: string; x: number; y: number; w: number; h: number };

/**
 * Rebuild lines from positioned text items so table rows stay on one line.
 * Wide horizontal gaps between items become " | " so cells stay distinguishable.
 */
async function extractPdf(buf: Buffer): Promise<Extracted> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const pages: Page[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const it of content.items as any[]) {
      if (typeof it.str !== 'string' || !it.str.trim()) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: Math.abs(it.transform[3]) || 10 });
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: Item[][] = [];
    for (const it of items) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line[0].y - it.y) <= Math.max(2, it.h * 0.4)) line.push(it);
      else lines.push([it]);
    }
    const text = lines
      .map((line) => {
        line.sort((a, b) => a.x - b.x);
        let out = '';
        let end = -Infinity;
        for (const it of line) {
          const gap = it.x - end;
          if (out) out += gap > it.h * 0.8 ? ' | ' : gap > it.h * 0.15 ? ' ' : '';
          out += it.str;
          end = it.x + it.w;
        }
        return clean(out).trim();
      })
      .join('\n');
    pages.push({ page: p, text });
  }
  return { pages, pageCount: pdf.numPages };
}

async function extractDocx(buf: Buffer): Promise<string> {
  const { value: html } = await mammoth.convertToHtml({ buffer: buf });
  const text = html
    // keep each table row on one line: cell paragraphs collapse, cells separated by " | "
    .replace(/<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner: string) => inner.replace(/<\/p>\s*<p[^>]*>/gi, ' ').replace(/<\/?p[^>]*>/gi, '') + ' | ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|table)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return text.split('\n').map((l) => clean(l).replace(/\s*\|\s*$/, '').trim()).join('\n');
}

function extractText(buf: Buffer): string {
  const s = buf.toString('utf8');
  if ((s.match(/\u0000/g)?.length ?? 0) > 10) throw new HttpError(400, 'UNSUPPORTED_FILE', 'This does not look like a text file.');
  return s.replace(/\r\n?/g, '\n').split('\n').map((l) => clean(l).trimEnd()).join('\n');
}

'use client';

import { useState } from 'react';
import type { Citation, Message } from '@/lib/types';

// Content is plain text. We only ever emit React text nodes and chips;
// never HTML or markdown.
function renderContent(
  content: string,
  citations: Citation[],
  open: number | null,
  toggle: (n: number) => void,
) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  const parts = content.split(/\[(\d+)\]/);
  return parts.map((part, i) => {
    if (i % 2 === 0) return <span key={i}>{part}</span>;
    const n = Number(part);
    if (!byN.has(n)) return <span key={i}>[{part}]</span>;
    const active = open === n;
    return (
      <button
        key={i}
        type="button"
        onClick={() => toggle(n)}
        aria-pressed={active}
        title="Show source"
        className={`mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded px-1 align-text-top text-[10px] font-medium leading-none ${
          active
            ? 'bg-accent text-white'
            : 'bg-accent-soft text-accent hover:bg-accent hover:text-white'
        }`}
      >
        {n}
      </button>
    );
  });
}

function CitationPanel({ c }: { c: Citation }) {
  return (
    <div className="mt-2 rounded border border-neutral-200 bg-neutral-50 p-2 text-xs">
      <div className="mb-1 text-neutral-600">
        <span className="font-medium text-neutral-800">[{c.n}] {c.documentTitle}</span>
        <span> · v{c.version}</span>
        {c.page !== null && <span> · p. {c.page}</span>}
      </div>
      <blockquote className="whitespace-pre-wrap border-l-2 border-accent pl-2 text-neutral-800">
        {c.quote}
      </blockquote>
    </div>
  );
}

export default function MessageView({ m }: { m: Message }) {
  const [open, setOpen] = useState<number | null>(null);
  const toggle = (n: number) => setOpen((cur) => (cur === n ? null : n));

  if (m.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded bg-white px-3 py-2 shadow-sm ring-1 ring-neutral-200">
          {m.content}
        </div>
      </div>
    );
  }

  const muted = m.status === 'not_found' || m.status === 'redacted';
  const openCitation = m.citations.find((c) => c.n === open);

  return (
    <div className="max-w-[90%]">
      <div className="mb-0.5 text-[11px] uppercase tracking-wide text-neutral-400">
        Answer
      </div>
      <div
        className={`whitespace-pre-wrap leading-relaxed ${
          muted ? 'italic text-neutral-500' : 'text-neutral-900'
        }`}
      >
        {renderContent(m.content, m.citations, open, toggle)}
      </div>
      {m.status === 'redacted' && (
        <p className="mt-1 text-xs text-neutral-500">Source document was deleted.</p>
      )}
      {openCitation && <CitationPanel c={openCitation} />}
    </div>
  );
}

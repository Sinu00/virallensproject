'use client';

import { useRef, useState } from 'react';
import { ApiError, deleteDocument, uploadDocument } from '@/lib/api';
import type { Doc } from '@/lib/types';

const ACCEPT = '.pdf,.docx,.txt,.md';

type Props = {
  docs: Doc[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onChanged: () => void;
};

function fmtDate(s: string) {
  return new Date(s).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function DocRow({
  d,
  checked,
  onToggle,
  onNewVersion,
  onDelete,
  disabled,
}: {
  d: Doc;
  checked: boolean;
  onToggle: () => void;
  onNewVersion: () => void;
  onDelete: () => void;
  disabled: boolean;
}) {
  const [showHistory, setShowHistory] = useState(false);
  return (
    <li className="border-b border-neutral-200 py-2">
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-0.5 accent-accent"
          aria-label={`Ask only about ${d.title}`}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium" title={d.title}>
            {d.title}
          </div>
          <div className="text-xs text-neutral-500">
            v{d.version}
            {d.pageCount !== null && ` · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}`} · {d.chunkCount} chunk{d.chunkCount === 1 ? "" : "s"}
          </div>
          <div className="mt-1 flex gap-3 text-xs">
            <button
              type="button"
              disabled={disabled}
              onClick={onNewVersion}
              className="text-accent hover:underline disabled:opacity-50"
            >
              Upload new version
            </button>
            {d.versions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="text-neutral-600 hover:underline"
              >
                {showHistory ? 'Hide history' : `History (${d.versions.length})`}
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={onDelete}
              className="text-red-700 hover:underline disabled:opacity-50"
            >
              Delete
            </button>
          </div>
          {showHistory && (
            <ul className="mt-1 space-y-0.5 text-xs text-neutral-600">
              {d.versions.map((v) => (
                <li key={v.version} className="truncate">
                  v{v.version} · {v.filename} · {fmtDate(v.createdAt)}
                  {v.version === d.version && ' (current)'}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}

export default function DocumentsPanel({ docs, selected, onToggle, onChanged }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<string | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function pick(documentId?: string) {
    targetRef.current = documentId;
    fileRef.current?.click();
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(`Processing ${file.name}… can take up to a minute`);
    try {
      await uploadDocument(file, targetRef.current);
      onChanged();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(d: Doc) {
    const ok = window.confirm(
      `Delete "${d.title}" and all its versions?\n\n` +
        'Its text is removed from search, and any chat answers that cited it ' +
        'will be redacted. This cannot be undone.',
    );
    if (!ok) return;
    setError(null);
    setBusy(`Deleting ${d.title}…`);
    try {
      await deleteDocument(d.id);
      onChanged();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Documents
        </h2>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => pick()}
          className="rounded bg-accent px-2 py-1 text-xs text-white hover:bg-accent-strong disabled:opacity-60"
        >
          Upload
        </button>
        <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={onFile} />
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        PDF, DOCX, TXT or MD, up to 20 MB.
        {docs.length > 0 &&
          (selected.size === 0
            ? ' Asking across all documents.'
            : ` Asking only ${selected.size} selected.`)}
      </p>
      {busy && <p className="mt-2 text-xs text-accent">{busy}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-1 min-h-0 overflow-y-auto">
        {docs.length === 0 && !busy && (
          <li className="py-2 text-xs text-neutral-500">No documents yet.</li>
        )}
        {docs.map((d) => (
          <DocRow
            key={d.id}
            d={d}
            checked={selected.has(d.id)}
            onToggle={() => onToggle(d.id)}
            onNewVersion={() => pick(d.id)}
            onDelete={() => onDelete(d)}
            disabled={busy !== null}
          />
        ))}
      </ul>
    </section>
  );
}

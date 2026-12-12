'use client';

import { useEffect, useRef, useState } from 'react';
import type { Message } from '@/lib/types';
import MessageView from './MessageView';

type Props = {
  messages: Message[];
  pending: boolean;
  error: string | null;
  hasDocs: boolean;
  onSend: (question: string) => Promise<boolean>;
};

export default function ChatPanel({ messages, pending, error, hasDocs, onSend }: Props) {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pending]);

  async function submit() {
    const q = text.trim();
    if (!q || pending) return;
    const ok = await onSend(q);
    if (ok) setText('');
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        <div className="mx-auto max-w-3xl space-y-5">
          {messages.length === 0 && !pending && (
            <p className="text-neutral-500">
              {hasDocs
                ? 'Ask a question about your documents. Answers cite the exact passages they rely on.'
                : 'Upload a document on the left to get started.'}
            </p>
          )}
          {messages.map((m) => (
            <MessageView key={m.id} m={m} />
          ))}
          {pending && (
            <p className="text-sm text-neutral-500">Searching your documents…</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div ref={endRef} />
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="border-t border-neutral-200 bg-white px-6 py-3"
      >
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={pending}
            rows={2}
            maxLength={2000}
            placeholder="Ask a question (Enter to send, Shift+Enter for a new line)"
            className="min-h-[2.5rem] flex-1 resize-none rounded border border-neutral-300 px-2 py-1.5 outline-none focus:border-accent disabled:bg-neutral-50"
          />
          <button
            type="submit"
            disabled={pending || !text.trim()}
            className="rounded bg-accent px-3 py-1.5 text-white hover:bg-accent-strong disabled:opacity-50"
          >
            Ask
          </button>
        </div>
      </form>
    </div>
  );
}

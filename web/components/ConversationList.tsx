'use client';

import type { ConversationSummary } from '@/lib/types';

type Props = {
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
};

export default function ConversationList({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
}: Props) {
  return (
    <section className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Chats
        </h2>
        <button
          type="button"
          onClick={onNew}
          className="rounded border border-neutral-300 px-2 py-1 text-xs hover:border-accent hover:text-accent"
        >
          New chat
        </button>
      </div>
      <ul className="mt-1 min-h-0 overflow-y-auto">
        {conversations.length === 0 && (
          <li className="py-2 text-xs text-neutral-500">No chats yet.</li>
        )}
        {conversations.map((c) => (
          <li
            key={c.id}
            className={`group flex items-center gap-1 rounded px-1.5 py-1 ${
              c.id === activeId ? 'bg-accent-soft' : 'hover:bg-neutral-100'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(c.id)}
              className="min-w-0 flex-1 truncate text-left"
              title={c.title}
            >
              {c.title || 'Untitled'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Delete this chat?')) onDelete(c.id);
              }}
              className="invisible text-xs text-neutral-500 hover:text-red-700 group-hover:visible"
              aria-label="Delete chat"
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

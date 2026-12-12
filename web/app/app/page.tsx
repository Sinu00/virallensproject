'use client';

import { useCallback, useEffect, useState } from 'react';
import ChatPanel from '@/components/ChatPanel';
import ConversationList from '@/components/ConversationList';
import DocumentsPanel from '@/components/DocumentsPanel';
import {
  ApiError,
  chat,
  deleteConversation,
  getConversation,
  listConversations,
  listDocuments,
  logout,
  me,
} from '@/lib/api';
import type { ConversationSummary, Doc, Message, User } from '@/lib/types';

export default function AppPage() {
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshDocs = useCallback(async () => {
    const { documents } = await listDocuments();
    setDocs(documents);
    // Drop selections for documents that no longer exist.
    setSelected((prev) => new Set([...prev].filter((id) => documents.some((d) => d.id === id))));
  }, []);

  const refreshConversations = useCallback(async () => {
    const { conversations } = await listConversations();
    setConversations(conversations);
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setError(null);
    setActiveId(id);
    try {
      const res = await getConversation(id);
      setMessages(res.messages);
    } catch (err) {
      setError((err as ApiError).message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const { user } = await me();
        setUser(user);
        await Promise.all([refreshDocs(), refreshConversations()]);
      } catch (err) {
        if ((err as ApiError).status !== 401) setError((err as ApiError).message);
      }
    })();
  }, [refreshDocs, refreshConversations]);

  async function onDocsChanged() {
    await refreshDocs();
    // Deleting a document can redact answers in the open chat.
    if (activeId) await openConversation(activeId);
  }

  function toggleDoc(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onSend(question: string): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      const res = await chat({
        question,
        conversationId: activeId ?? undefined,
        documentIds: selected.size ? [...selected] : undefined,
      });
      setMessages((prev) => [...prev, res.userMessage, res.answer]);
      if (res.conversationId !== activeId) setActiveId(res.conversationId);
      refreshConversations().catch(() => {});
      return true;
    } catch (err) {
      setError((err as ApiError).message);
      return false;
    } finally {
      setPending(false);
    }
  }

  async function onDeleteConversation(id: string) {
    try {
      await deleteConversation(id);
      if (id === activeId) {
        setActiveId(null);
        setMessages([]);
      }
      await refreshConversations();
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  function newChat() {
    setActiveId(null);
    setMessages([]);
    setError(null);
  }

  async function signOut() {
    try {
      await logout();
    } finally {
      window.location.href = '/login/';
    }
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-2">
        <span className="font-semibold">Docs Q&amp;A</span>
        <div className="flex items-center gap-3 text-xs text-neutral-600">
          {user && <span>{user.email}</span>}
          <button type="button" onClick={signOut} className="hover:text-accent hover:underline">
            Sign out
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-80 shrink-0 flex-col gap-4 overflow-hidden border-r border-neutral-200 bg-white p-3">
          <div className="flex min-h-0 flex-[3] flex-col">
            <DocumentsPanel
              docs={docs}
              selected={selected}
              onToggle={toggleDoc}
              onChanged={onDocsChanged}
            />
          </div>
          <div className="flex min-h-0 flex-[2] flex-col">
            <ConversationList
              conversations={conversations}
              activeId={activeId}
              onSelect={openConversation}
              onNew={newChat}
              onDelete={onDeleteConversation}
            />
          </div>
        </aside>
        <main className="flex min-h-0 flex-1 flex-col">
          <ChatPanel
            messages={messages}
            pending={pending}
            error={error}
            hasDocs={docs.length > 0}
            onSend={onSend}
          />
        </main>
      </div>
    </div>
  );
}

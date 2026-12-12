// Thin client for the Express API (see API.md). All calls are same-origin
// and send the httpOnly session cookie.

import type {
  ApiErrorBody,
  ConversationSummary,
  Doc,
  Message,
  User,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Opts = {
  method?: string;
  body?: unknown;
  form?: FormData;
  // Auth endpoints handle 401 themselves instead of redirecting.
  noRedirect?: boolean;
};

async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const init: RequestInit = {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers: {},
  };
  if (opts.form) {
    init.body = opts.form;
  } else if (opts.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach the server.');
  }

  if (res.status === 401 && !opts.noRedirect) {
    if (typeof window !== 'undefined') window.location.href = '/login/';
    throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in.');
  }
  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? (res.status === 413 ? 'File is too large.' : 'Something went wrong.'),
    );
  }
  return data as T;
}

// Auth
export const signup = (email: string, password: string) =>
  request<{ user: User }>('/auth/signup', {
    method: 'POST',
    body: { email, password },
    noRedirect: true,
  });

export const login = (email: string, password: string) =>
  request<{ user: User }>('/auth/login', {
    method: 'POST',
    body: { email, password },
    noRedirect: true,
  });

export const logout = () =>
  request<void>('/auth/logout', { method: 'POST', noRedirect: true });

export const me = () => request<{ user: User }>('/auth/me');

// Documents
export const listDocuments = () =>
  request<{ documents: Doc[] }>('/documents');

export const uploadDocument = (file: File, documentId?: string) => {
  const form = new FormData();
  form.append('file', file);
  if (documentId) form.append('documentId', documentId);
  return request<{ document: Doc }>('/documents', { method: 'POST', form });
};

export const deleteDocument = (id: string) =>
  request<void>(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });

// Conversations and chat
export const listConversations = () =>
  request<{ conversations: ConversationSummary[] }>('/conversations');

export const getConversation = (id: string) =>
  request<{ conversation: { id: string; title: string }; messages: Message[] }>(
    `/conversations/${encodeURIComponent(id)}`,
  );

export const deleteConversation = (id: string) =>
  request<void>(`/conversations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const chat = (input: {
  question: string;
  conversationId?: string;
  documentIds?: string[];
}) =>
  request<{ conversationId: string; userMessage: Message; answer: Message }>(
    '/chat',
    { method: 'POST', body: input },
  );

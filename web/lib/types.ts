// Shapes from API.md. Keep in sync with the server.

export type User = {
  id: string;
  email: string;
};

export type DocumentVersion = {
  version: number;
  filename: string;
  createdAt: string;
};

export type Doc = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  filename: string;
  pageCount: number | null;
  chunkCount: number;
  versions: DocumentVersion[];
};

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};

export type Citation = {
  n: number;
  documentId: string;
  documentTitle: string;
  version: number;
  page: number | null;
  quote: string;
};

export type MessageStatus = 'answered' | 'not_found' | 'redacted' | null;

export type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  status: MessageStatus;
  citations: Citation[];
};

export type ApiErrorBody = {
  error: { code: string; message: string };
};

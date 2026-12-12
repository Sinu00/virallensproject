# HTTP API

All endpoints are under `/api`, JSON unless noted, and use the `sid` httpOnly
cookie for auth. Errors: `{ "error": { "code": string, "message": string } }`.
401 means not signed in.

## Auth

| Method | Path | Body | Response |
|---|---|---|---|
| POST | /api/auth/signup | `{ email, password }` (password >= 8) | 201 `{ user }`, sets cookie. 409 `EMAIL_TAKEN` |
| POST | /api/auth/login | `{ email, password }` | 200 `{ user }`, sets cookie. 401 `INVALID_LOGIN` |
| POST | /api/auth/logout | - | 204, clears cookie |
| GET | /api/auth/me | - | 200 `{ user }` or 401 |

`user = { id, email }`

## Documents

| Method | Path | Body | Response |
|---|---|---|---|
| GET | /api/documents | - | `{ documents: Document[] }` newest first |
| POST | /api/documents | multipart: `file`, optional `documentId` (upload as new version of that document) | 201 `{ document: Document }`. 400 `UNSUPPORTED_FILE`, `EMPTY_TEXT`, 413 `TOO_LARGE` |
| DELETE | /api/documents/:id | - | 204 |

```
Document = {
  id, title, createdAt, updatedAt,
  version: number,          // current version number, 1-based
  filename, pageCount, chunkCount,
  versions: { version, filename, createdAt }[]   // history, newest first (metadata only)
}
```

Upload is synchronous: the request returns when the document is searchable
(can take 10-60 s for long PDFs). Accepted: .pdf .docx .txt .md, max 20 MB.

## Conversations and chat

| Method | Path | Body | Response |
|---|---|---|---|
| GET | /api/conversations | - | `{ conversations: { id, title, updatedAt }[] }` |
| GET | /api/conversations/:id | - | `{ conversation: { id, title }, messages: Message[] }` |
| DELETE | /api/conversations/:id | - | 204 |
| POST | /api/chat | `{ question, conversationId?, documentIds?: string[] }` | `{ conversationId, userMessage: Message, answer: Message }` |

```
Message = {
  id, role: 'user' | 'assistant', content, createdAt,
  status: 'answered' | 'not_found' | 'redacted' | null,   // null for user messages
  citations: Citation[]
}
Citation = { n, documentId, documentTitle, version, page: number | null, quote }
```

Assistant `content` is plain text containing markers like `[1]`, `[2]` that
refer to `citations[].n`. Render it as text (never as HTML or markdown); turn
markers into clickable chips that show the quote, document title, version and
page. `status: 'not_found'` means the documents did not contain a supported
answer; show it in a muted style. `status: 'redacted'` means a source document
was deleted after the answer was given.

## Pages (static export, trailing slashes)

- `/` landing: one short paragraph, links to sign in / sign up. Redirects to /app/ if signed in (server-side, by Express).
- `/login/`, `/signup/`
- `/app/` the product: documents panel + chat. Express redirects to /login/ when there is no valid session.

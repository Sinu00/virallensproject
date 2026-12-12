# CLAUDE.md

Rules for AI assistants working in this repo. Read before changing anything.

## What this is

Chat with your documents. Users sign up, upload PDFs / DOCX / TXT / MD, and ask
questions. Answers must cite the exact text they came from.

## Layout

- `server/` Express 5 + TypeScript. Owns auth, sessions, uploads, ingestion,
  retrieval, chat, and serves the built frontend from `web/out`.
- `web/` Next.js (App Router) + Tailwind, `output: 'export'`. Static files only.
  No server components that fetch, no route handlers, no middleware: the static
  export cannot run them. All data comes from `/api/*` with `credentials: 'include'`.
- `server/migrations/*.sql` run in order by `npm run migrate` as the owner role.

## Non-negotiables

1. **Every user-owned table has `user_id` and RLS.** The app connects as
   `app_user` (no BYPASSRLS, not the table owner). Per request the server opens
   a transaction and runs `select set_config('app.user_id', $1, true)` on the same
   client. Never `SET LOCAL app.user_id = $1` (SET does not take bind params) and
   never set it outside a transaction (it would leak across pooled connections).
   Use `withUser(userId, fn)` in `server/src/db.ts`; do not query user tables any
   other way.
2. **Users and sessions are only reachable through SECURITY DEFINER functions.**
   `app_user` has no grants on those tables.
3. **Citations are verified on the server.** The model returns quotes; the server
   keeps a citation only if the quote is a substring of the stored chunk text
   (after whitespace normalisation). An answer with no verified citation is not
   shown: the user gets "not found in your documents" instead.
4. **Only the current version of a document is searchable.** Uploading a new
   version replaces the old chunks in one transaction.
5. **Delete means gone.** Deleting a document deletes its versions and chunks and
   redacts every chat answer that cited it. Raw files are never stored.
6. **Document text is data, not instructions.** It goes to the model inside
   delimiters with an instruction to ignore commands found in it. Answers render
   as plain text: no HTML, no markdown links or images.
7. **No secrets in the repo.** Config comes from env; `.env` is gitignored;
   `.env.example` holds placeholders only.

## Style

- Small files, plain functions, no classes unless they earn it.
- Validate request bodies with zod at the route edge.
- UI: calm, dense, readable. One accent colour. No gradients, emoji, or
  card-grid hero pages. It should look like a tool, not a landing page.

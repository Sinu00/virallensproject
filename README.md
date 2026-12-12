# Docs Q&A

Chat with your own documents. Sign up, upload PDF / DOCX / TXT / MD files, ask
questions, and get answers that quote the exact passage they came from. If the
documents do not support an answer, you are told "Not found in your documents"
instead of getting a guess.

## Run it

Needs Node 22+ and Docker (or your own Postgres 16+ with pgvector).

1. Copy the env file:

   ```sh
   cp .env.example .env
   ```

2. Open `.env` and paste your keys after the `=` on these two lines (they are
   the first two settings in the file):

   ```
   OPENAI_API_KEY=sk-...        # OpenAI, for embeddings
   CHAT_API_KEY=...             # Google AI Studio key for Gemini (or see the file to use OpenAI for chat)
   ```

   Nothing else needs changing for a local run.

3. Start everything:

   ```sh
   docker compose up -d && npm start
   ```

   This starts Postgres with pgvector on port 5436, installs dependencies,
   builds the frontend, runs migrations and serves the app on
   http://localhost:3000.

**The `docker compose` step was not verified on the machine this was built on**:
pulling `pgvector/pgvector:pg17` from Docker Hub timed out there. Everything
after it (`npm start` from a fresh clone: install, build, migrate, serve) was
verified against a local Postgres. If the compose route fails for you, any
Postgres 16+ with the pgvector extension available works instead:

1. Use a role that can create extensions and roles (a superuser is simplest)
   and create a database: `createdb virallens`.
2. In `.env`, point `MIGRATE_DATABASE_URL` at it, for example
   `postgres://YOUR_USER@localhost:5432/virallens`.
3. Run `npm start` (without the `docker compose` part). The migration creates
   the `vector` and `citext` extensions and the non-privileged `app_user` role
   the app connects as.

For reference, the build machine used Homebrew PostgreSQL 18 with Homebrew
pgvector. If the server stops with "pgvector is not installed on this
Postgres", the extension is missing from that server.

If a key is missing or wrong, the app still starts. The server prints which
key is missing, and uploads and questions show a message naming the key (for
example "Embeddings not configured: OPENAI_API_KEY is missing", or "OpenAI embeddings
rejected OPENAI_API_KEY (HTTP 401)"). If Postgres is not running or not
migrated, the server says so and stops.

No keys at all? Set `AI_STUB=1` in `.env`: embeddings become a local hash and a
stub model quotes the best matching sentence. It makes no API calls and is
meant for trying the flow and for tests (the demo video uses it).

Tests: `npm test` (needs the database migrated; runs in stub mode, no network).

## How it works

One Express process serves the API and the static Next.js export (`web/out`).

```
upload -> parse (pdf: unpdf with row rebuilding; docx: mammoth; txt/md)
       -> paragraph chunks (~1200 chars, never across pages, page number kept)
       -> OpenAI text-embedding-3-small (1536d)
       -> one transaction: new version row, old chunks deleted, new chunks inserted

question -> hybrid retrieval in Postgres: pgvector HNSW + full-text, fused by reciprocal rank
         -> top 8 chunks to the chat model inside <excerpt> delimiters, marked as untrusted data
         -> model returns JSON {answer with [n] markers, citations [{source, quote}]}
         -> server keeps a citation only if the quote is a substring of the chunk it names
            (whitespace-normalised); sentences whose citations all failed are removed;
            no verified citation -> "Not found in your documents"
```

- **Privacy.** Every user-owned table has `user_id` and a row-level security
  policy. The app connects as `app_user` (not owner, no BYPASSRLS). Each request
  runs in a transaction that sets `app.user_id` with
  `set_config('app.user_id', $1, true)` on the same client (`withUser` in
  `server/src/db.ts`), so the setting cannot leak across pooled connections.
  `users` and `sessions` have no grants at all; they are reached only through
  `SECURITY DEFINER` functions. A bug in a query cannot return another user's
  rows: the database refuses.
- **Auth.** Email + password (scrypt). Session token is random, stored as a
  SHA-256 hash, sent as an httpOnly SameSite=Lax cookie. Page guards (`/app/`
  needs a session, `/` and `/login/` redirect when signed in) run in Express,
  because the static export cannot run server code. Cross-origin writes are
  refused by an Origin check.
- **Versions.** Uploading a new version deletes the old chunks and inserts the
  new ones in one transaction, so there is never a moment where both or neither
  are searchable. Version history keeps metadata only (filename, date).
- **Delete.** Deleting a document deletes its versions and chunks, and redacts
  every answer that cited it (text replaced, citations removed). The
  conversation keeps the user's question. Raw files are never stored: uploads
  are parsed in memory and dropped.
- **Untrusted documents.** Document text goes to the model inside delimiters
  with an instruction to ignore commands in it. Answers render as plain text
  with citation chips; no HTML, markdown, links or images, so an injected
  answer cannot exfiltrate data through a rendered link.
- **Tables in PDFs.** Text items are regrouped into lines by position and wide
  gaps become ` | `, so a table row stays on one line and in one chunk.

## Decisions and trade-offs

- **Refuse rather than guess.** The substring check is strict. It will sometimes
  reject a correct answer whose quote the model reformatted. I accept that:
  users said a wrong answer is worse than none.
- **Postgres for everything.** pgvector + full-text in the same database as the
  RLS policies means retrieval is isolated by the same mechanism as everything
  else, and the version swap is one transaction. No separate vector store to
  keep in sync or secure. HNSW with `hnsw.iterative_scan` so RLS filtering
  after the index scan still returns enough rows.
- **Hybrid search.** Pure vectors miss exact terms (clause numbers, product
  codes, names); full-text alone misses paraphrases.
- **Synchronous upload.** Simpler and honest (the document is searchable when
  the request returns). Long PDFs take 10-60 s. A job queue is the next step.
- **Chat provider is any OpenAI-compatible endpoint**, defaulting to Gemini's
  free tier. Swap with `CHAT_BASE_URL` / `CHAT_MODEL`.

## Not built (and why)

- OCR for scanned PDFs: big dependency, slow; such files get a clear
  "no readable text" error instead of silently empty answers.
- Streaming answers: the answer has to be verified as a whole before it is
  shown, so streaming would show text that might then be withdrawn.
- Sharing, teams, password reset, email verification: out of scope for v1.
- Viewing the original file at the cited page: would require storing raw files,
  which conflicts with "delete means gone" and minimal retention.

## Biggest risks

1. **Data sent to third parties.** Chunks go to the embedding and chat
   providers. On Gemini's free tier, Google may use prompts to improve its
   products. For real private documents, use a paid tier with no-training terms.
2. **Retrieval misses.** If the right chunk is not in the top 8, the answer is
   "not found" even though the document has it. Big tables split across pages
   are the weak spot.
3. **Verified quote, wrong conclusion.** The check proves each quote exists, not
   that the sentence citing it is correct. The quote is always one click away so
   the user can judge.
4. **"Gone" at the storage layer.** Deleted rows stay on disk until Postgres
   vacuums them, and stay in backups for their retention period.
5. **Single process.** The in-memory rate limiter and synchronous ingestion do
   not scale past one instance.

## AI setup

Built with Claude Code. The rules it worked under are in `CLAUDE.md` (RLS on
every table, definer functions for auth, server-side citation checks, plain-text
rendering) and the API contract in `API.md`; the frontend and backend were
built in parallel against that contract.

**Where the AI was wrong:** the first version of the citation check removed the
`[n]` markers whose quotes failed but kept the sentences they were attached to.
The answer then showed an unsupported claim with no marker, which looks like
uncited filler. It was caught by running the check on an answer with one real
and one invented citation: the invented sentence was still in the output with
its marker stripped. The fake model used in tests now always returns an
invented citation so this stays covered. The check now drops
every sentence whose citations all failed (`server/src/rag/verify.ts`, covered
by `server/test/verify.test.ts`).

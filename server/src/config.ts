import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HttpError } from './errors.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Empty values and the placeholders from .env.example count as "not set". */
function read(name: string): string | null {
  const v = process.env[name]?.trim();
  if (!v || /^(paste|placeholder|change-me|sk-placeholder)/i.test(v) || v.includes('PASTE_')) return null;
  return v;
}

/** Startup-critical setting: fail with a readable message, not a stack trace. */
function need(name: string, hint: string): string {
  const v = read(name);
  if (v) return v;
  console.error(`\n  Missing ${name}. ${hint}\n  ${existsSync(envFile) ? `Edit ${envFile}` : 'No .env found: run  cp .env.example .env  and fill it in'}.\n`);
  process.exit(1);
}

/** AI keys are checked per request so the app still starts and explains itself. */
function aiKey(name: string, what: string): string {
  const v = read(name);
  if (v) return v;
  throw new HttpError(503, 'AI_NOT_CONFIGURED', `${what} not configured: ${name} is missing. Paste your key into .env (see .env.example) and restart the server.`);
}

const stub = process.env.AI_STUB === '1' || process.env.AI_FAKE === '1';

function appDatabaseUrl(): string {
  const explicit = read('DATABASE_URL');
  if (explicit) return explicit;
  // Default: same server and database as the migration URL, but as app_user.
  const url = new URL(need('MIGRATE_DATABASE_URL', 'It is the Postgres URL for the owner role, e.g. postgres://owner:owner@localhost:5436/virallens'));
  url.username = 'app_user';
  url.password = need('APP_DB_PASSWORD', 'It is the password the migration gives the app_user role.');
  return url.toString();
}

export const config = {
  root,
  webOut: path.join(root, 'web', 'out'),
  port: Number(process.env.PORT ?? 3000),
  production: process.env.NODE_ENV === 'production',
  cookieSecure: process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production',
  databaseUrl: appDatabaseUrl,
  migrateDatabaseUrl: () => need('MIGRATE_DATABASE_URL', 'It is the Postgres URL for the owner role, e.g. postgres://owner:owner@localhost:5436/virallens'),
  appDbPassword: () => need('APP_DB_PASSWORD', 'It is the password the migration gives the app_user role.'),
  aiStub: stub,
  openaiKey: () => aiKey('OPENAI_API_KEY', 'Embeddings'),
  embedModel: read('EMBED_MODEL') ?? 'text-embedding-3-small',
  chatBaseUrl: (read('CHAT_BASE_URL') ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, ''),
  chatKey: () => aiKey('CHAT_API_KEY', 'The chat model'),
  chatModel: read('CHAT_MODEL') ?? 'gemini-2.5-flash',
  missingAiKeys: () => (stub ? [] : ['OPENAI_API_KEY', 'CHAT_API_KEY'].filter((k) => !read(k))),
  sessionDays: 30,
  maxUploadBytes: 20 * 1024 * 1024,
};

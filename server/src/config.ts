import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export const config = {
  root,
  webOut: path.join(root, 'web', 'out'),
  port: Number(process.env.PORT ?? 3000),
  production: process.env.NODE_ENV === 'production',
  cookieSecure: process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production',
  databaseUrl: () => need('DATABASE_URL'),
  migrateDatabaseUrl: () => need('MIGRATE_DATABASE_URL'),
  appDbPassword: () => need('APP_DB_PASSWORD'),
  aiFake: process.env.AI_FAKE === '1',
  openaiKey: () => need('OPENAI_API_KEY'),
  embedModel: process.env.EMBED_MODEL ?? 'text-embedding-3-small',
  chatBaseUrl: (process.env.CHAT_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, ''),
  chatKey: () => need('CHAT_API_KEY'),
  chatModel: process.env.CHAT_MODEL ?? 'gemini-2.5-flash',
  sessionDays: 30,
  maxUploadBytes: 20 * 1024 * 1024,
};

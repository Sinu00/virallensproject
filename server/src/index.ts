import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';

// Fail fast with a readable message if the database is not ready.
try {
  await pool.query('select 1 from documents limit 1');
} catch (err: any) {
  const msg =
    err?.code === '42P01'
      ? 'Database is reachable but not migrated. Run:  npm run migrate'
      : err?.code === '28P01' || err?.code === '28000'
        ? 'Database login failed for app_user. Check APP_DB_PASSWORD in .env, then run:  npm run migrate'
        : `Cannot connect to Postgres (${err?.code ?? err?.message}). Is it running? With Docker:  docker compose up -d`;
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

const missing = config.missingAiKeys();
if (missing.length) {
  console.warn(`\n  Not set: ${missing.join(', ')}. The app runs, but uploads and questions will return\n  "not configured" until you paste the keys into .env and restart. Or set AI_STUB=1 to try it without keys.\n`);
}

const server = createApp().listen(config.port, () => {
  console.log(`listening on http://localhost:${config.port}${config.aiStub ? '  (AI_STUB=1: stub embeddings and answers, no API calls)' : ''}`);
});
server.requestTimeout = 180_000;

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => server.close(() => pool.end().then(() => process.exit(0))));
}

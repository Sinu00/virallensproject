import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';

const server = createApp().listen(config.port, () => {
  console.log(`listening on http://localhost:${config.port}${config.aiFake ? ' (AI_FAKE=1: fake embeddings and answers)' : ''}`);
});
server.requestTimeout = 180_000;

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => server.close(() => pool.end().then(() => process.exit(0))));
}

import express from 'express';
import { existsSync } from 'node:fs';
import { config } from './config.js';
import { errorHandler, HttpError } from './errors.js';
import { sessionUser } from './auth.js';
import { authRouter } from './routes/auth.js';
import { documentsRouter } from './routes/documents.js';
import { conversationsRouter } from './routes/conversations.js';
import { chatRouter } from './routes/chat.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      // Next's static export inlines bootstrap scripts, hence 'unsafe-inline' for scripts.
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    });
    next();
  });

  // ---- API
  const api = express.Router();
  api.use((req, _res, next) => {
    // CSRF backstop on top of SameSite=Lax: reject cross-origin state changes.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.get('origin');
      if (origin && new URL(origin).host !== req.get('host')) return next(new HttpError(403, 'BAD_ORIGIN', 'Cross-origin request refused.'));
    }
    next();
  });
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '100kb' }));
  api.use('/auth', authRouter);
  api.use('/documents', documentsRouter);
  api.use('/conversations', conversationsRouter);
  api.use('/chat', chatRouter);
  api.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'No such endpoint.')));
  api.use(errorHandler);
  app.use('/api', api);

  // ---- Pages: session checks happen here because the static export cannot run server code.
  app.get(['/', '/index.html'], async (req, res, next) => ((await sessionUser(req)) ? res.redirect(302, '/app/') : next()));
  app.get(['/login', '/login/', '/signup', '/signup/'], async (req, res, next) =>
    (await sessionUser(req)) ? res.redirect(302, '/app/') : next(),
  );
  app.get(/^\/app(\/.*)?$/, async (req, res, next) => ((await sessionUser(req)) ? next() : res.redirect(302, '/login/')));
  app.use((req, res, next) => {
    if (req.path.endsWith('.html') || req.path.endsWith('/')) res.set('Cache-Control', 'no-store');
    next();
  });

  if (existsSync(config.webOut)) {
    app.use(express.static(config.webOut, { extensions: ['html'], index: 'index.html' }));
    app.use((_req, res) => {
      const notFound = `${config.webOut}/404.html`;
      if (existsSync(notFound)) res.status(404).sendFile(notFound);
      else res.status(404).send('Not found');
    });
  } else {
    app.get('/', (_req, res) => res.send('Frontend not built. Run npm run build in web/.'));
  }
  app.use(errorHandler);
  return app;
}

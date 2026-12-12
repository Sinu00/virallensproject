import type { Request, Response, NextFunction } from 'express';
import { HttpError } from './errors.js';

/** Fixed-window in-memory limiter keyed by IP. Good enough for one process. */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.reset < now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    if (entry.count > max) return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Try again later.'));
    next();
  };
}

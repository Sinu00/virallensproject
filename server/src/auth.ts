import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response, NextFunction } from 'express';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const COOKIE = 'sid';

export type User = { id: string; email: string };

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await scryptAsync(pw, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest();

export async function startSession(res: Response, userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await pool.query('select auth_create_session($1, $2, $3::interval)', [userId, tokenHash(token), `${config.sessionDays} days`]);
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionDays * 86400_000,
  });
}

export async function endSession(req: Request, res: Response): Promise<void> {
  const token = readCookie(req);
  if (token) await pool.query('select auth_delete_session($1)', [tokenHash(token)]);
  res.clearCookie(COOKIE, { path: '/' });
}

export function readCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
}

export async function sessionUser(req: Request): Promise<User | null> {
  const token = readCookie(req);
  if (!token || token.length > 200) return null;
  const { rows } = await pool.query('select id, email from auth_session_user($1)', [tokenHash(token)]);
  return rows[0] ?? null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: User }
  }
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const user = await sessionUser(req);
  if (!user) return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in.'));
  req.user = user;
  next();
}

export function userOf(req: Request): User {
  if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in.');
  return req.user;
}

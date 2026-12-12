import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { endSession, hashPassword, requireUser, startSession, userOf, verifyPassword } from '../auth.js';
import { HttpError } from '../errors.js';
import { rateLimit } from '../rateLimit.js';

const Credentials = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email.').max(254),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
});
const Login = Credentials.extend({ password: z.string().min(1).max(200) });

// Equalise timing for unknown emails.
const DUMMY_HASH = await hashPassword('not-a-real-password');

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60_000, max: 30 });

authRouter.post('/signup', limiter, async (req, res) => {
  const { email, password } = Credentials.parse(req.body);
  const { rows } = await pool.query('select auth_create_user($1, $2) as id', [email, await hashPassword(password)]);
  if (!rows[0]?.id) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  await startSession(res, rows[0].id);
  res.status(201).json({ user: { id: rows[0].id, email } });
});

authRouter.post('/login', limiter, async (req, res) => {
  const { email, password } = Login.parse(req.body);
  const { rows } = await pool.query('select id, email, password_hash from auth_login_lookup($1)', [email]);
  const ok = await verifyPassword(password, rows[0]?.password_hash ?? DUMMY_HASH);
  if (!rows[0] || !ok) throw new HttpError(401, 'INVALID_LOGIN', 'Email or password is incorrect.');
  await startSession(res, rows[0].id);
  res.json({ user: { id: rows[0].id, email: rows[0].email } });
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

authRouter.get('/me', requireUser, (req, res) => {
  res.json({ user: userOf(req) });
});

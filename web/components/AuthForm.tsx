'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ApiError, login, signup } from '@/lib/api';

const MESSAGES: Record<string, string> = {
  EMAIL_TAKEN: 'An account with this email already exists.',
  INVALID_LOGIN: 'Email or password is incorrect.',
};

export default function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isSignup && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await (isSignup ? signup(email, password) : login(email, password));
      window.location.href = '/app/';
    } catch (err) {
      const e2 = err as ApiError;
      setError(MESSAGES[e2.code] ?? e2.message ?? 'Something went wrong.');
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-sm px-6 py-24">
      <h1 className="text-lg font-semibold">
        {isSignup ? 'Create an account' : 'Sign in'}
      </h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <label className="block">
          <span className="text-xs text-neutral-600">Email</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-neutral-300 bg-white px-2 py-1.5 outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="text-xs text-neutral-600">
            Password{isSignup ? ' (at least 8 characters)' : ''}
          </span>
          <input
            type="password"
            required
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-neutral-300 bg-white px-2 py-1.5 outline-none focus:border-accent"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded bg-accent px-3 py-1.5 text-white hover:bg-accent-strong disabled:opacity-60"
        >
          {busy ? 'Please wait…' : isSignup ? 'Sign up' : 'Sign in'}
        </button>
      </form>
      <p className="mt-4 text-sm text-neutral-600">
        {isSignup ? (
          <>
            Already have an account?{' '}
            <Link href="/login/" className="text-accent hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            No account yet?{' '}
            <Link href="/signup/" className="text-accent hover:underline">
              Sign up
            </Link>
          </>
        )}
      </p>
    </main>
  );
}

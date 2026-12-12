import Link from 'next/link';

export default function Landing() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24">
      <h1 className="text-lg font-semibold">Docs Q&amp;A</h1>
      <p className="mt-3 leading-relaxed text-neutral-700">
        Upload your PDFs, Word files and notes, then ask questions in plain
        language. Every answer quotes the exact passage it came from, and if
        your documents do not support an answer, you are told so instead of
        getting a guess. Your files are private to your account.
      </p>
      <div className="mt-6 flex gap-4 text-sm">
        <Link href="/login/" className="text-accent hover:underline">
          Sign in
        </Link>
        <Link href="/signup/" className="text-accent hover:underline">
          Create an account
        </Link>
      </div>
    </main>
  );
}

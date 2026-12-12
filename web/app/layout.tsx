import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Docs Q&A',
  description: 'Ask questions about your own documents, with cited answers.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}

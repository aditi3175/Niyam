import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Niyam — your rulebook, from your own history',
  description:
    'Paste an address. Niyam reads its history and proposes the rulebook a governed Bloxchain account would enforce.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

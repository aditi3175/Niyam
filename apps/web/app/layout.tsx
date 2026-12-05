import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono, Noto_Sans_Devanagari, Yatra_One } from 'next/font/google';
import './globals.css';
import { Nav, GITHUB_URL } from './nav';
import { PROOF } from './proof-data';
import { Motion } from './motion';

const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
const devaSans = Noto_Sans_Devanagari({ subsets: ['devanagari'], weight: '500', variable: '--font-deva-sans', display: 'swap' });
const deva = Yatra_One({ subsets: ['devanagari'], weight: '400', variable: '--font-deva', display: 'swap' });

const DESCRIPTION = 'Paste an address. Niyam reads its history and proposes the rulebook a governed Bloxchain account would enforce.';
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'Niyam — your rulebook, from your own history', template: '%s · Niyam' },
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: 'Niyam', title: 'Niyam — rules your account keeps, even when you don’t', description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: 'Niyam — rules your account keeps, even when you don’t', description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable} ${deva.variable} ${devaSans.variable}`}>
      <body>
        <Nav />
        {children}
        <footer className="site-foot">
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
          <a href={`${GITHUB_URL}#readme`} target="_blank" rel="noreferrer">Docs</a>
          <a href="/how-it-works#covers">Scope</a>
          <span>Network: Base Sepolia · <a href={PROOF.accounts.vault.link} target="_blank" rel="noreferrer">Vault ↗</a> · <a href={PROOF.accounts.spend.link} target="_blank" rel="noreferrer">Spend ↗</a></span>
        </footer>
        <Motion />
      </body>
    </html>
  );
}

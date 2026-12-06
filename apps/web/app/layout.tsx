import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Fraunces, Inter, JetBrains_Mono, Tiro_Devanagari_Sanskrit } from 'next/font/google';
import './globals.css';
import { Sidebar } from './nav';
import { Motion } from './motion';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Fraunces({ subsets: ['latin'], axes: ['opsz'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: '500', variable: '--font-mono', display: 'swap' });
// नियम only. If this webfont fails, --deva falls back to Noto Serif Devanagari, Nirmala UI, Mangal, then serif.
const deva = Tiro_Devanagari_Sanskrit({ subsets: ['devanagari'], weight: '400', variable: '--font-deva', display: 'swap', preload: false });

const DESCRIPTION = 'Paste an address. Niyam reads its history and proposes the rulebook a governed Bloxchain account would enforce.';
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'Niyam — pay only who you’ve paid before', template: '%s · Niyam' },
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: 'Niyam', title: 'Niyam — pay only who you’ve paid before', description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: 'Niyam — pay only who you’ve paid before', description: DESCRIPTION },
};

/** The browser chrome on mobile takes the sidebar's maroon (--side). */
export const viewport: Viewport = { themeColor: '#7A2E1C' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable} ${deva.variable}`}>
      <body>
        <a className="shell-skip" href="#main">Skip to content</a>
        <div className="shell-root">
          <Sidebar />
          <div className="shell-content">
            {children}
            <footer className="site-foot">Niyam can propose, never move value.</footer>
          </div>
        </div>
        <Motion />
      </body>
    </html>
  );
}

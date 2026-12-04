import { ImageResponse } from 'next/og';

export const alt = 'Niyam: rules your account keeps, even when you don’t. Enforced on-chain by a Bloxchain guard.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The link preview: navy, the amber shield, the headline. Latin text only (the default font has no Devanagari). */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', gap: 64, padding: '0 96px', background: '#1b1e4b', color: '#f4eee2' }}>
        <svg width="220" height="250" viewBox="0 0 80 92">
          <path d="M40 2 L78 16 V46 C78 70 60 84 40 90 C20 84 2 70 2 46 V16 Z" fill="#ffb547" />
          <path d="M22 46 l12 12 l24 -26" stroke="#1b1e4b" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 40, color: '#ffb547', fontWeight: 700 }}>Niyam</div>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, display: 'flex', flexDirection: 'column' }}>
            <span>Rules your account keeps,</span>
            <span style={{ color: '#ffb547' }}>even when you don’t.</span>
          </div>
          <div style={{ fontSize: 28, color: '#b9b8d6' }}>Enforced on-chain by a Bloxchain guard on Base</div>
        </div>
      </div>
    ),
    size,
  );
}

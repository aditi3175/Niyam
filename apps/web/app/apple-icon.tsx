import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** The home-screen icon: the same shield and tick as icon.svg and the link preview, in the sidebar's maroon and cream. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#7A2E1C' }}>
        <svg width="120" height="138" viewBox="0 0 80 92">
          <path d="M40 2 L78 16 V46 C78 70 60 84 40 90 C20 84 2 70 2 46 V16 Z" fill="#FBE9D6" />
          <path d="M22 46 l12 12 l24 -26" stroke="#7A2E1C" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    size,
  );
}

import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#FF9900',
          borderRadius: '22%',
        }}
      >
        <svg viewBox="0 0 100 60" width="24" height="15" fill="none">
          {/* AWS Smile Curve */}
          <path
            d="M12 36 C 36 54, 64 54, 88 36"
            stroke="#080b10"
            strokeWidth="9"
            strokeLinecap="round"
          />
          {/* Arrowhead */}
          <polygon points="80,32 94,36 87,48" fill="#080b10" />
        </svg>
      </div>
    ),
    { ...size }
  );
}

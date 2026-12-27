import { ImageResponse } from "next/og";

// Apple touch / home-screen icon (PNG, generated at build). iOS masks the corners, so the
// ground is full-bleed. The mark is a swing arc coming down to the ball.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <svg width="180" height="180" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="64" height="64" fill="#10231a" />
          <path d="M42 46C20 44 10 28 20 16C27 8 40 9 47 18" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
          <circle cx="42" cy="46" r="7" fill="#ff4b1f" />
        </svg>
      </div>
    ),
    { ...size }
  );
}

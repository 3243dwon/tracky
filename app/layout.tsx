import type { Metadata, Viewport } from "next";
import { LangProvider } from "@/components/Lang";
import "./globals.css";

const FONT = "https://fonts.googleapis.com/css2?family=Mona+Sans:wdth,wght@75..125,400..700&display=swap";
const TITLE = "Tracky: film a swing, see what it did";
const DESCRIPTION =
  "Tempo, hand speed and swing path from a phone clip. It runs in your browser, and your video never leaves your device.";

export const metadata: Metadata = {
  metadataBase: new URL("https://swing-cv-web.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Tracky",
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    siteName: "Tracky",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#9da7c9",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Loaded by the browser, like the MediaPipe WASM, so the build needs no network. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONT} />
      </head>
      <body>
        <LangProvider>{children}</LangProvider>
      </body>
    </html>
  );
}

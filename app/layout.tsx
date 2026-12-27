import type { Metadata, Viewport } from "next";
import { LangProvider } from "@/components/Lang";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";

const TITLE = "Tracky: see the swing you can't feel";
const DESCRIPTION =
  "A golf swing is over in 1.2 seconds. Film it on your phone and find the one thing to fix. It runs in your browser, and your video never leaves your device.";

export const metadata: Metadata = {
  metadataBase: new URL("https://tracky816.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Tracky",
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    locale: "en",
    alternateLocale: "zh_CN",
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
  themeColor: "#e4ebe5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <LangProvider>{children}</LangProvider>
      </body>
    </html>
  );
}

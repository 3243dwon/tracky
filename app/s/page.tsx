import type { Metadata } from "next";
import { notFound } from "next/navigation";
import App from "@/components/App";
import { unpack } from "@/lib/link";

type Props = { searchParams: Promise<{ c?: string | string[] }> };
const codeOf = async (p: Props["searchParams"]) => {
  const { c } = await p;
  return typeof c === "string" ? c : undefined;
};

const TITLE = "Match this swing";
const DESCRIPTION = "Someone swung at their camera. Swing at yours and see the two laid over each other. No club needed.";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const code = await codeOf(searchParams);
  if (!unpack(code)) return {};
  const images = [{ url: `/s/card?c=${code}`, width: 1200, height: 630, alt: "A swing drawn as a fan of lines, one for every moment" }];
  return {
    title: TITLE,
    description: DESCRIPTION,
    // One person's swing, sent to another. Not something to be found by searching.
    robots: { index: false },
    alternates: { canonical: null },
    openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Tracky", type: "website", images },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images },
  };
}

/** Where a shared swing opens. The swing is in the address, so there is nothing to look up. */
export default async function Page({ searchParams }: Props) {
  const code = await codeOf(searchParams);
  if (!unpack(code)) notFound();
  return <App rival={code} />;
}

import type { Metadata } from "next";
import { GeistPixelSquare } from "geist/font/pixel";
import { ChartNoAxesColumnIncreasing, ChevronsRight } from "lucide-react";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import LiquidChrome from "@/components/liquid-chrome";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://skinfast.app'),
  title: "SkinFast — CS2 Skin Prices & Tradeup Calculator",
  description: "Search CS2 skin prices and find the best tradeup contracts",
  alternates: {
    canonical: './',
  },
  openGraph: {
    siteName: 'SkinFast',
    type: 'website',
    locale: 'en_US',
    title: 'SkinFast — CS2 Skin Prices & Tradeup Calculator',
    description: 'Search CS2 skin prices and find the best tradeup contracts',
  },
  twitter: {
    card: 'summary',
    title: 'SkinFast — CS2 Skin Prices & Tradeup Calculator',
    description: 'Search CS2 skin prices and find the best tradeup contracts',
  },
  icons: {
    icon: [
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${GeistPixelSquare.variable} h-full antialiased dark`}
    >
      <body className="flex min-h-dvh flex-col bg-zinc-950 pt-(--header-height) text-zinc-100 [--header-height:4rem] sm:[--header-height:4.5rem]">
        <div aria-hidden className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,#45245c,transparent_65%)]">
          <LiquidChrome
            className="opacity-60 motion-reduce:hidden"
            color="#a171c1"
            color2="#4A4A4A"
            speed={0.28}
            timeScale={0.225}
          />
        </div>
        <header className="fixed inset-x-0 top-0 z-50 h-(--header-height) border-b border-white/10 bg-zinc-950/75 px-4 backdrop-blur-xl sm:px-8">
          <div className="mx-auto flex h-full max-w-6xl items-center justify-between">
            <Link href="/" className="flex h-11 items-center gap-1 text-xl text-white transition-colors hover:text-violet-200 sm:text-2xl">
              <ChevronsRight aria-hidden className="size-7 text-violet-300" strokeWidth={3} />
              SkinFast
            </Link>
            <nav>
              <Link href="/tradeups" className="flex h-11 items-center gap-2 rounded-xl border border-violet-300/25 bg-violet-300/10 px-3 text-sm font-medium text-violet-100 transition-colors hover:bg-violet-300/20 sm:px-4">
                <ChartNoAxesColumnIncreasing aria-hidden className="size-4 text-violet-300" />
                Best Tradeups
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
        <Analytics />
        <footer className="border-t border-white/10 bg-zinc-950/75 px-4 py-5 text-xs leading-5 text-zinc-400 backdrop-blur-xl sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-col items-center sm:flex-row sm:justify-between">
            <span>Prices from Steam Community Market</span>
            <span>Not affiliated with Valve</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

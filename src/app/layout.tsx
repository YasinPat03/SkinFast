import type { Metadata, Viewport } from "next";
import { GeistPixelSquare } from "geist/font/pixel";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@vercel/analytics/next";
import BackgroundToggle from "@/components/BackgroundToggle";
import LiquidChrome from "@/components/liquid-chrome";
import SiteHeader from "@/components/SiteHeader";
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

export const viewport: Viewport = {
  themeColor: '#09090b',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistPixelSquare.variable} h-full antialiased dark`}
    >
      <body className="flex min-h-dvh flex-col bg-zinc-950 pt-(--header-height) text-zinc-100 [--header-height:4rem]">
        <a href="#main" className="primary-action fixed top-2 left-2 z-60 not-focus:sr-only">Skip to content</a>
        <div aria-hidden className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,#45245c,transparent_65%)]">
          <LiquidChrome
            className="opacity-60"
            color="#a171c1"
            color2="#4A4A4A"
            speed={0.28}
            timeScale={0.225}
          />
        </div>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">{children}</main>
        <footer className="border-t border-white/10 bg-zinc-950 px-page text-sm text-zinc-400">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-section py-item-y">
            <p>Prices in USD from the Steam Community Market.</p>
            <BackgroundToggle />
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}

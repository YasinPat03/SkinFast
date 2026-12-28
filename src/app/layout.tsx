import type { Metadata, Viewport } from "next";
import { GeistPixelSquare } from "geist/font/pixel/square";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@vercel/analytics/next";
import LiquidChrome from "@/components/liquid-chrome";
import SiteHeader from "@/components/SiteHeader";
import { CURRENCY_BOOT_SCRIPT } from "@/lib/currency";
import { SITE_NAME, SITE_URL } from "@/lib/page-metadata";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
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
      // The script below adds an attribute before React starts.
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistPixelSquare.variable} h-full antialiased dark`}
    >
      <body className="flex min-h-dvh flex-col bg-zinc-950 pt-(--header-height) text-zinc-100 [--header-height:4rem]">
        <script dangerouslySetInnerHTML={{ __html: CURRENCY_BOOT_SCRIPT }} />
        {/* Nearly every picture comes from here. */}
        <link rel="preconnect" href="https://community.akamai.steamstatic.com" />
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
          <p className="mx-auto max-w-6xl py-item">Prices are from the Steam Community Market.</p>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}

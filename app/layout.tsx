import type { Metadata } from "next"
import { Comic_Relief, Huninn } from "next/font/google"
import Script from "next/script"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { PageTransition } from "@/components/page-transition"
import { SITE_URL } from "@/lib/site"
import "./globals.css"

const comicRelief = Comic_Relief({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-comic-relief",
  display: "swap",
  adjustFontFallback: false,
})

// 中文字切成很多小檔，瀏覽器只抓頁面上用到的
const openHuninn = Huninn({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-open-huninn",
  display: "swap",
  adjustFontFallback: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Yizhe | Blog", template: "%s | Yizhe" },
  description:
    "A personal space for ideas, notes, reflections, and everything I find worth keeping.",
  openGraph: { siteName: "Yizhe | Blog", locale: "zh_TW", type: "website" },
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="zh-Hant-TW"
      data-scroll-behavior="smooth"
      className={`${comicRelief.variable} ${openHuninn.variable}`}
    >
      <body className="min-h-screen antialiased flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-box focus:border-2 focus:border-ink focus:bg-surface focus:px-4 focus:py-2"
        >
          跳到主要內容
        </a>
        <Navbar />
        <main id="main" tabIndex={-1} className="outline-none flex-1 pt-[84px] sm:pt-[122px]">
          <PageTransition>{children}</PageTransition>
        </main>
        <Footer />
        <Script
          src="https://umami.yizhe.dev/script.js"
          data-website-id="c80974fa-589f-44c0-a999-4638d3e9b1a8"
          data-domains="blog.yizhe.dev"
        />
      </body>
    </html>
  )
}

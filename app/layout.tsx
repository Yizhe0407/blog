import type { Metadata } from "next"
import { Comic_Relief } from "next/font/google"
import localFont from "next/font/local"
import Script from "next/script"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { PageTransition } from "@/components/page-transition"
import "./globals.css"

const comicRelief = Comic_Relief({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-comic-relief",
  display: "swap",
  adjustFontFallback: false,
})

const openHuninn = localFont({
  src: "../public/fonts/jf-openhuninn-2.1.ttf",
  variable: "--font-open-huninn",
  display: "swap",
})

export const metadata: Metadata = {
  title: "Yizhe | Blog",
  description:
    "A personal space for ideas, notes, reflections, and everything I find worth keeping.",
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${comicRelief.variable} ${openHuninn.variable}`}
    >
      <body className="min-h-screen antialiased flex flex-col">
        <Navbar />
        <main className="flex-1 pt-[84px] sm:pt-[122px]">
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

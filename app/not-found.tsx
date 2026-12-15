import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

export const metadata: Metadata = { title: "404" }

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center px-6 py-24">
      <p className="comic-title text-[160px] sm:text-[200px] leading-none text-tan select-none">
        404
      </p>

      <h1
        className="mt-4 text-[17px] font-medium capitalize text-foreground"
      >
        The page you are looking for does not exist!
      </h1>

      <Link
        href="/"
        className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-[16px] font-bold capitalize text-white hover:bg-red transition-colors"
      >
        <ArrowLeft size={18} />
        Back to homepage
      </Link>
    </div>
  )
}

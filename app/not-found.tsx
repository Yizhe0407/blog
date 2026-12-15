import type { Metadata } from "next"
import { FlatTyre } from "@/components/flat-tyre"

export const metadata: Metadata = { title: "404" }

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center px-6 py-24">
      <FlatTyre />
    </div>
  )
}

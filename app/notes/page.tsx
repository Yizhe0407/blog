import type { Metadata } from "next"
import { getAllPosts } from "@/lib/posts"
import { NotesSearch } from "@/components/notes-search"

export const metadata: Metadata = {
  title: "Notes",
  description: "All notes by Yizhe.",
  alternates: { canonical: "/notes" },
}

export default function NotesPage() {
  const posts = getAllPosts()

  return (
    <div className="mx-auto max-w-[1440px] px-5 sm:px-8 md:px-12 lg:px-[72px] pb-16">
      {/* Page title */}
      <div className="text-center pt-8 pb-6">
        <h1
          className="text-[52px] sm:text-[72px] lg:text-[100px] comic-title uppercase leading-none"
        >
          NOTES
        </h1>
      </div>

      <NotesSearch posts={posts} />
    </div>
  )
}

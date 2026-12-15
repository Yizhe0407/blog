import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { getAllCategories, getPostsByCategory } from "@/lib/posts"
import { NoteCard } from "@/components/note-card"

export async function generateStaticParams() {
  return getAllCategories().map((cat) => ({ slug: cat.name }))
}

// 分類都在建置時產生，其他網址直接 404
export const dynamicParams = false

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const name = decodeURIComponent(slug)
  return {
    title: name.charAt(0).toUpperCase() + name.slice(1),
    description: `Notes about ${name}.`,
    alternates: { canonical: `/topics/${encodeURIComponent(name)}` },
  }
}

export default async function TopicPage({ params }: Props) {
  const slug = decodeURIComponent((await params).slug)
  const posts = getPostsByCategory(slug)
  if (posts.length === 0) notFound()

  return (
    <div className="mx-auto max-w-[1440px] px-5 sm:px-8 md:px-12 lg:px-[72px] pb-16">
      {/* Breadcrumb */}
      <nav
        className="flex items-center gap-1.5 pt-10 text-[13px] text-subtle"
        aria-label="Breadcrumb"
      >
        <Link href="/topics" className="hover:text-red transition-colors">
          Topics
        </Link>
        <ChevronRight size={12} className="shrink-0 text-line" aria-hidden="true" />
        <span className="capitalize text-subtle">{slug}</span>
      </nav>

      {/* Page title */}
      <div className="text-center pt-6 pb-10">
        <h1
          className="text-[52px] sm:text-[72px] lg:text-[100px] comic-title uppercase leading-none"
        >
          {slug}
        </h1>
        <p
          className="mt-4 text-[15px] text-subtle"
        >
          {posts.length} {posts.length === 1 ? "note" : "notes"}
        </p>
      </div>

      {/* Posts grid */}
      <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post) => (
          <NoteCard key={post.slug} post={post} />
        ))}
      </div>
    </div>
  )
}

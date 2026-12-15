import Link from "next/link"
import Image from "next/image"
import { Calendar, Clock } from "lucide-react"
import type { Post } from "@/lib/posts"
import { formatDate } from "@/lib/utils"

export function NoteCard({ post }: { post: Post }) {
  return (
    <Link href={`/notes/${post.slug}`} className="group block">
      {/* Image — standalone rounded box, no relation to a "card" container */}
      <div className="aspect-[3/2] w-full comic comic-lift rounded-card overflow-hidden bg-sand">
        {post.coverImage && (
          <Image
            src={post.coverImage}
            alt={post.title}
            width={600}
            height={400}
            sizes="(min-width: 1440px) 413px, (min-width: 1024px) 31vw, (min-width: 640px) 46vw, 92vw"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        )}
      </div>

      {/* Content floats below the image on the page background */}
      <div className="mt-8">
        {/* Category badge */}
        <span className="inline-flex items-center px-2 py-1 text-[12px] leading-none capitalize rounded-tag border-[1.5px] border-ink bg-tan font-bold text-ink">
          {post.category}
        </span>

        {/* Title */}
        <h2 className="mt-1 text-[27px] font-semibold leading-[1.4] text-foreground transition-colors group-hover:text-red line-clamp-2">
          {post.title}
        </h2>

        {/* Meta row */}
        <div className="mt-7 flex items-center gap-2 text-[12px] capitalize text-subtle">
          <Calendar size={12} className="shrink-0" />
          <time dateTime={post.date}>{formatDate(post.date)}</time>
          <span className="h-3 w-px bg-line" aria-hidden="true" />
          <Clock size={12} className="shrink-0" />
          <span>{post.readTime}</span>
        </div>

        {/* Excerpt */}
        <p className="mt-4 text-[15px] text-subtle leading-[1.5] line-clamp-2">
          {post.excerpt}
        </p>
      </div>
    </Link>
  )
}

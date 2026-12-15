"use client"

import { useState } from "react"
import { Search, X } from "lucide-react"
import { NoteCard } from "@/components/note-card"
import type { Post } from "@/lib/posts"

export function NotesSearch({ posts }: { posts: Post[] }) {
  const [query, setQuery] = useState("")

  const q = query.trim().toLowerCase()
  const filtered = q
    ? posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      )
    : posts

  return (
    <>
      {/* Search bar */}
      <div className="mx-auto max-w-[736px] mb-10">
        <div className="flex items-center gap-2 comic rounded-box bg-surface px-4 py-3 transition-colors focus-within:border-red">
          <Search size={18} className="text-subtle shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="搜尋文章"
            placeholder="搜尋標題、摘要、分類…"
            className="flex-1 bg-transparent text-[17px] text-foreground placeholder:text-subtle outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" aria-label="清除搜尋" onClick={() => setQuery("")} className="text-subtle hover:text-red transition-colors">
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {q && `找到 ${filtered.length} 篇文章`}
      </p>

      {/* Results */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((post) => (
            <NoteCard key={post.slug} post={post} />
          ))}
        </div>
      ) : (
        <p
          className="text-center text-subtle text-[16px] py-16"
        >
          找不到符合「{query}」的文章。
        </p>
      )}
    </>
  )
}

import fs from "fs"
import path from "path"
import matter from "gray-matter"

export type Post = {
  slug: string
  title: string
  category: string
  /** YYYY-MM-DD */
  date: string
  readTime: string
  excerpt: string
  coverImage?: string
}

const POSTS_DIR = path.join(process.cwd(), "content/notes")

export function parsePost(slug: string, raw: string): { meta: Post; content: string } {
  const { data, content } = matter(raw)
  return {
    meta: {
      slug,
      title: data.title ?? slug,
      category: data.category ?? "uncategorized",
      date: isoDate(slug, data.date),
      readTime: data.readTime ?? "",
      excerpt: data.excerpt ?? "",
      coverImage: data.coverImage,
    },
    content,
  }
}

/** YAML 會把沒加引號的日期讀成 Date（UTC 零點），加引號的是字串，統一成 YYYY-MM-DD。 */
function isoDate(slug: string, value: unknown): string {
  const date = value instanceof Date ? value : new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : NaN)
  if (Number.isNaN(date.getTime())) throw new Error(`${slug}.mdx 的 date 要寫成 YYYY-MM-DD，現在是：${value}`)
  return date.toISOString().slice(0, 10)
}

function readPost(slug: string) {
  return parsePost(slug, fs.readFileSync(path.join(POSTS_DIR, `${slug}.mdx`), "utf-8"))
}

function slugs(): string[] {
  return fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith(".mdx")).map((f) => f.replace(/\.mdx$/, ""))
}

export function getAllPosts(): Post[] {
  return slugs()
    .map((slug) => readPost(slug).meta)
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function getPostBySlug(slug: string): { meta: Post; content: string } | null {
  return slugs().includes(slug) ? readPost(slug) : null
}

/** 同分類的排前面，其餘照日期。 */
export function getRelatedPosts(post: Post): Post[] {
  const others = getAllPosts().filter((p) => p.slug !== post.slug)
  const same = (p: Post) => p.category === post.category
  return [...others.filter(same), ...others.filter((p) => !same(p))]
}

export type Category = { name: string; count: number }

export function getAllCategories(): Category[] {
  const posts = getAllPosts()
  const counts: Record<string, number> = {}
  for (const post of posts) {
    counts[post.category] = (counts[post.category] ?? 0) + 1
  }
  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function getPostsByCategory(category: string): Post[] {
  return getAllPosts().filter((p) => p.category === category)
}

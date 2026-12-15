import type { MetadataRoute } from "next"
import { getAllCategories, getAllPosts } from "@/lib/posts"
import { SITE_URL } from "@/lib/site"

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["", "/notes", "/topics"].map((p) => ({ url: SITE_URL + p })),
    ...getAllPosts().map((p) => ({ url: `${SITE_URL}/notes/${encodeURIComponent(p.slug)}`, lastModified: p.date })),
    ...getAllCategories().map((c) => ({ url: `${SITE_URL}/topics/${encodeURIComponent(c.name)}` })),
  ]
}

import type { BikeSpot } from "@/components/bike-hero"
import type { HotspotKey } from "@/lib/bike-sequence"
import { getAllCategories, getAllPosts } from "@/lib/posts"

/** 首頁 Hero 五個零件連到的站內入口，卡片文字都用真實資料。 */
export function homeSpots(): Record<HotspotKey, BikeSpot> {
  const posts = getAllPosts()
  const topics = getAllCategories()
  const latest = posts[0]
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

  return {
    frame: {
      part: "Frame",
      title: "Latest note",
      desc: latest ? latest.title : "Nothing here yet.",
      href: latest ? `/notes/${latest.slug}` : "/notes",
    },
    wheels: { part: "Wheels", title: "All notes", desc: plural(posts.length, "note"), href: "/notes" },
    drive: { part: "Drivetrain", title: "Topics", desc: plural(topics.length, "topic"), href: "/topics" },
    cockpit: {
      part: "Cockpit",
      title: "Portfolio ↗",
      desc: "yizhe.dev",
      href: "https://yizhe.dev/",
      external: true,
    },
    saddle: {
      part: "Saddle",
      title: "Random read",
      desc: "Let the bike pick one for you.",
      href: "/notes",
      random: posts.map((p) => `/notes/${p.slug}`),
    },
  }
}

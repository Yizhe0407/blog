import type { Metadata } from "next"
import Link from "next/link"
import {
  MessageCircle,
  GraduationCap,
  FolderOpen,
  Heart,
  Plane,
  BookOpen,
  FileText,
  Palette,
  Code2,
  Tag,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { getAllCategories } from "@/lib/posts"

const ICON_MAP: Record<string, LucideIcon> = {
  design: Palette,
  programming: Code2,
  thoughts: MessageCircle,
  learning: GraduationCap,
  projects: FolderOpen,
  life: Heart,
  travel: Plane,
  books: BookOpen,
  notes: FileText,
}

export const metadata: Metadata = {
  title: "Topics",
  description: "Notes by topic.",
  alternates: { canonical: "/topics" },
}

export default function TopicsPage() {
  const categories = getAllCategories()

  return (
    <div className="mx-auto max-w-[1440px] px-5 sm:px-8 md:px-12 lg:px-[72px] pb-16">
      {/* Page title */}
      <div className="text-center pt-8 pb-10">
        <h1
          className="text-[52px] sm:text-[72px] lg:text-[100px] comic-title uppercase leading-none"
        >
          TOPICS
        </h1>
        <p
          className="mt-4 text-[15px] text-subtle"
        >
          {categories.length} topics · {categories.reduce((s, c) => s + c.count, 0)} notes
        </p>
      </div>

      {/* Topics grid */}
      <div className="flex flex-wrap justify-center gap-5">
        {categories.map((cat) => {
          const Icon: LucideIcon = ICON_MAP[cat.name.toLowerCase()] ?? Tag
          return (
            <Link key={cat.name} href={`/topics/${encodeURIComponent(cat.name)}`} className="group block w-[calc(50%-10px)] sm:w-[calc(33.333%-14px)] lg:w-[calc(25%-15px)]">
              <div className="flex flex-col items-center justify-center gap-3 h-[152px] comic comic-lift rounded-box bg-surface group-hover:bg-red">
                <Icon
                  size={36}
                  className="text-brown transition-colors duration-200 group-hover:text-white"
                />
                <div className="flex flex-col items-center gap-0.5">
                  <span
                    className="text-[16px] font-bold capitalize text-foreground transition-colors duration-200 group-hover:text-white"
                  >
                    {cat.name}
                  </span>
                  <span
                    className="text-[12px] text-subtle transition-colors duration-200 group-hover:text-white/80"
                  >
                    {cat.count} {cat.count === 1 ? "note" : "notes"}
                  </span>
                </div>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

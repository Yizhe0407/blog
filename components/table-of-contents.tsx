"use client"

import { useEffect, useState } from "react"
import type { Heading } from "@/lib/headings"

/** 標題越過定位線（scroll-margin-top）就算進入那一節，點目錄也是捲到同一條線。 */
function useActiveHeading(headings: Heading[]) {
  const [activeId, setActiveId] = useState(headings[0]?.id)

  useEffect(() => {
    const els = headings.flatMap(({ id }) => document.getElementById(id) ?? [])
    if (els.length === 0) return
    // 捲動位置可能是小數，留 1px 誤差
    const line = parseFloat(getComputedStyle(els[0]).scrollMarginTop) + 1
    const observer = new IntersectionObserver(
      () => setActiveId((els.findLast((el) => el.getBoundingClientRect().top <= line) ?? els[0]).id),
      // 下緣放到很遠，定位線以下都算在範圍內，一次捲很遠也不會漏
      { rootMargin: `-${line}px 0px 1000000px 0px`, threshold: [0, 1] },
    )
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [headings])

  return activeId
}

function TocLinks({
  headings,
  activeId,
}: {
  headings: Heading[]
  activeId: string | undefined
}) {
  return (
    <ul className="space-y-0.5">
      {headings.map(({ level, text, id }) => {
        const isActive = activeId === id
        return (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={isActive || undefined}
              className={[
                "flex items-start gap-2 rounded-tag px-2.5 py-1.5 text-[12.5px] leading-[1.5] transition-all duration-150",
                level === 3 ? "ml-3.5" : "",
                isActive
                  ? "bg-sand font-bold text-foreground"
                  : "text-subtle hover:bg-sand hover:text-foreground",
              ].join(" ")}
            >
              <span
                className={[
                  "mt-[0.48em] shrink-0 rounded-full transition-colors duration-150",
                  level === 2 ? "h-[5px] w-[5px]" : "h-[3.5px] w-[3.5px]",
                  isActive ? "bg-red" : "bg-subtle",
                ].join(" ")}
                aria-hidden="true"
              />
              {text}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Desktop sidebar panel (used inside aside.hidden.xl:block) */
export function TableOfContents({ headings }: { headings: Heading[] }) {
  const activeId = useActiveHeading(headings)

  if (headings.length === 0) return null

  return (
    <div className="comic rounded-box max-h-[calc(100svh-150px)] overflow-y-auto bg-surface">
      <div className="px-5 pt-3.5 pb-1.5">
        <p
          className="text-lg font-semibold uppercase tracking-[0.12em] text-foreground"
        >
          目錄
        </p>
      </div>
      <nav aria-label="目錄" className="px-3.5 pt-1.5 pb-3">
        <TocLinks headings={headings} activeId={activeId} />
      </nav>
    </div>
  )
}

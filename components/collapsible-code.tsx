"use client"

import React, { useRef, useState } from "react"
import { flushSync } from "react-dom"

const COLLAPSE_THRESHOLD = 20

interface CollapsibleCodeProps extends React.HTMLAttributes<HTMLPreElement> {
  lineCount: number
  children?: React.ReactNode
}

const BOX = "comic rounded-box overflow-x-auto p-4 text-[13.5px] leading-[1.7]"

export function CollapsibleCode({ lineCount, children, ...props }: CollapsibleCodeProps) {
  const shouldCollapse = lineCount > COLLAPSE_THRESHOLD
  const [expanded, setExpanded] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const toggle = () => {
    flushSync(() => setExpanded(!expanded))
    // 收起後頁面變短，程式碼開頭若在畫面上方就捲回來，才不會掉到後面的段落
    const box = boxRef.current
    if (expanded && box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ behavior: "instant" })
  }

  if (!shouldCollapse) {
    return (
      <pre {...props} className={`my-5 ${BOX} ${props.className ?? ""}`}>
        {children}
      </pre>
    )
  }

  return (
    <div ref={boxRef} className="my-5 scroll-mt-[140px]">
      <div className="relative">
        <pre
          {...props}
          className={`${BOX} ${expanded ? "" : "max-h-[320px] overflow-y-hidden"} ${props.className ?? ""}`}
        >
          {children}
        </pre>

        {!expanded && (
          <div className="pointer-events-none absolute bottom-[2px] left-[2px] right-[2px] h-16 rounded-b-[10px] bg-gradient-to-t from-sand to-transparent" />
        )}
      </div>

      <button
        type="button"
        aria-expanded={expanded}
        onClick={toggle}
        className="mt-3 w-full rounded-box border-2 border-ink bg-surface py-1.5 text-[12.5px] font-bold text-ink hover:bg-red hover:text-white transition-colors"
      >
        {expanded ? "折疊程式碼" : `展開全部 ${lineCount} 行`}
      </button>
    </div>
  )
}

"use client"

import React, { useState } from "react"

const COLLAPSE_THRESHOLD = 20

interface CollapsibleCodeProps extends React.HTMLAttributes<HTMLPreElement> {
  lineCount: number
  children?: React.ReactNode
}

const BOX = "comic rounded-box overflow-x-auto p-4 text-[13.5px] leading-[1.7]"

export function CollapsibleCode({ lineCount, children, ...props }: CollapsibleCodeProps) {
  const shouldCollapse = lineCount > COLLAPSE_THRESHOLD
  const [expanded, setExpanded] = useState(false)

  if (!shouldCollapse) {
    return (
      <pre {...props} className={`my-5 ${BOX} ${props.className ?? ""}`}>
        {children}
      </pre>
    )
  }

  return (
    <div className="my-5">
      <div className="relative">
        <pre
          {...props}
          className={`${BOX} transition-all duration-300 ${
            expanded ? "" : "max-h-[320px]"
          } ${props.className ?? ""}`}
          style={{
            ...(props.style ?? {}),
            overflow: expanded ? "auto" : "hidden",
          }}
        >
          {children}
        </pre>

        {!expanded && (
          <div className="pointer-events-none absolute bottom-[2px] left-[2px] right-[2px] h-16 rounded-b-[10px] bg-gradient-to-t from-sand to-transparent" />
        )}
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="mt-3 w-full rounded-box border-2 border-ink bg-surface py-1.5 text-[12.5px] font-bold text-ink hover:bg-red hover:text-white transition-colors"
      >
        {expanded ? "折疊程式碼" : `展開全部 ${lineCount} 行`}
      </button>
    </div>
  )
}

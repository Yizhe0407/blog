"use client"

import { useState } from "react"
import Image from "next/image"
import { ImageIcon, ImageOff } from "lucide-react"

type Props = { src: string; alt: string; width: number; height: number }

export function MdxImage({ src, alt, width, height }: Props) {
  const [state, setState] = useState<"loading" | "done" | "error">("loading")

  if (state === "error") {
    return (
      <span
        role="img"
        aria-label={alt}
        className="my-6 flex flex-col items-center justify-center gap-2 rounded-box border-2 border-dashed border-line bg-sand px-6 py-10 text-center text-subtle"
      >
        <ImageOff size={28} strokeWidth={1.75} aria-hidden="true" />
        {alt && <span className="text-[15px] text-prose">{alt}</span>}
        <span className="text-[13px]">圖片載入失敗</span>
      </span>
    )
  }

  return (
    <span
      className="relative my-6 block overflow-hidden comic rounded-box bg-sand"
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      {state === "loading" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex animate-pulse items-center justify-center text-subtle"
        >
          <ImageIcon size={32} strokeWidth={1.5} />
        </span>
      )}
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(min-width: 868px) 820px, 100vw"
        // next/image 在水合前就壞掉的圖也會呼叫 onLoad，要看 naturalWidth 才知道成功沒
        onLoad={(e) => setState(e.currentTarget.naturalWidth > 0 ? "done" : "error")}
        onError={() => setState("error")}
        className={`relative block h-full w-full transition-opacity duration-300 ${state === "done" ? "opacity-100" : "opacity-0"}`}
      />
    </span>
  )
}

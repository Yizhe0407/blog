"use client"

import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"

import {
  type HotspotKey,
  type Layout,
  colorToHotspot,
  crossedCues,
  explodeProgress,
  frameSrc,
  frameSrcSet,
  highlightSrc,
  idmapSrc,
  nearHit,
  nearestAvailable,
  pickWidth,
  progressToFrame,
  cropStyle,
  sectionProgress,
  stepToward,
} from "@/lib/bike-sequence"
import { FRAME_COUNT, ID_COLORS, LAYOUTS } from "@/lib/bike-sequence.generated"
import { type Placement, type Rect, type Stage, cellMap, layoutLabels, panelUp } from "@/lib/bike-labels"
import { CHUNK_COUNT, createStrokeCanvas, fetchChunk, fillUrl, frameCache } from "@/lib/bike-strokes"

export type BikeSpot = {
  part: string
  title: string
  desc: string
  href: string
  external?: boolean
  /** 有給的話，點下去從中隨機挑一個。 */
  random?: string[]
}

interface Props {
  scrollHeight?: string
  className?: string
  children?: ReactNode
  spots: Record<HotspotKey, BikeSpot>
}

const PORTRAIT = "(max-aspect-ratio: 1/1)"
const LAST = FRAME_COUNT - 1
// 點在空白處時，離零件多近（CSS px）還算點到
const HIT_RADIUS = 12

const cropWidth = (layout: Layout) => LAYOUTS[layout].crop[2] - LAYOUTS[layout].crop[0]
const SIZES = {
  wide: `calc(min(100vw, 177.78svh) * ${cropWidth("wide").toFixed(3)})`,
  tall: `calc(min(100vw, 56.25svh) * ${cropWidth("tall").toFixed(3)})`,
}
const CROP_VARS = Object.fromEntries(
  (["wide", "tall"] as const).flatMap((l) => {
    const c = cropStyle(l)
    const [, y0, , y1] = LAYOUTS[l].ink
    return [
      [`--${l}-left`, c.left],
      [`--${l}-top`, c.top],
      [`--${l}-width`, c.width],
      [`--${l}-height`, c.height],
      [`--${l}-ink-y`, String((y0 + y1) / 2)],
      [`--${l}-ink-h`, String(y1 - y0)],
    ]
  }),
) as CSSProperties

const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribe(onChange: () => void) {
  const queries = [PORTRAIT, REDUCED].map((q) => window.matchMedia(q))
  queries.forEach((mq) => mq.addEventListener("change", onChange))
  return () => queries.forEach((mq) => mq.removeEventListener("change", onChange))
}

function layoutNow(): Layout {
  return window.matchMedia(PORTRAIT).matches ? "tall" : "wide"
}

function stillNow(): boolean {
  if (window.matchMedia(REDUCED).matches) return true
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return !!c && (c.saveData === true || c.effectiveType === "slow-2g" || c.effectiveType === "2g")
}

/**
 * 首頁 Hero：Blender 線稿筆畫用 WebGL 重畫。頁面頂端是組好的車，往下捲拆開，拆完後可以點零件。
 * client component 但不關 SSR，第 0 格會直接出現在 HTML 裡當 poster。
 */
export function BikeHero({ scrollHeight = "320vh", className, children, spots }: Props) {
  const router = useRouter()
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const framesRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const vectorRef = useRef<{ setFill: (img: HTMLImageElement) => void; redraw: (lit: HotspotKey | null) => void } | null>(null)
  const posterRef = useRef<HTMLImageElement>(null)
  const fadeRef = useRef<HTMLDivElement>(null)
  const cueRefs = useRef<(HTMLSpanElement | null)[]>([])
  const idmap = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null)
  const leaveTimer = useRef(0)
  const labelRefs = useRef<Partial<Record<HotspotKey, HTMLButtonElement | null>>>({})
  const panelRef = useRef<HTMLDivElement>(null)
  const stageMap = useRef<Stage | null>(null)
  const via = useRef("")

  const layout = useSyncExternalStore<Layout | null>(subscribe, layoutNow, () => null)
  const still = useSyncExternalStore(subscribe, stillNow, () => false)
  const [done, setDone] = useState(false)
  const [active, setActive] = useState<HotspotKey | null>(null)
  const [pinned, setPinned] = useState(false)
  const [randomHref, setRandomHref] = useState<string | null>(null)
  const [frame, setFrame] = useState<{ width: number; avif: boolean; vector: boolean } | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [placed, setPlaced] = useState<{ w: number; h: number; at: Partial<Record<HotspotKey, Placement>> } | null>(null)
  const [panelOnTop, setPanelOnTop] = useState(false)

  // 影格序列：建立一疊 <img>，用 visibility 切換，解碼交給瀏覽器管理
  useEffect(() => {
    const box = framesRef.current
    const stage = stageRef.current
    const section = sectionRef.current
    const poster = posterRef.current
    if (!layout || !box || !stage || !section || !poster) return

    const data = LAYOUTS[layout]
    const cropWidth = stage.clientWidth * (data.crop[2] - data.crop[0])
    const width = pickWidth(data.widths, cropWidth, window.devicePixelRatio || 1)
    // <picture> 會替不支援 AVIF 的瀏覽器挑 WebP，靜態圖跟著用同一種格式
    const avif = !/\.webp$/.test(poster.currentSrc)
    // 不動或沒有 WebGL2 時只顯示拆好的最後一格，用圖片比下載一整包筆畫省
    const canvas = canvasRef.current
    const strokes = !still && canvas ? createStrokeCanvas(canvas, "#f7f4ee", "#1f1c19", "#e04a2f") : null

    const imgs: HTMLImageElement[] = []
    const available = new Set<number>()
    let shown = -1
    let current = strokes ? 0 : LAST
    let target = current
    let raf = 0
    let tick = 0
    let cancelled = false
    const abort = new AbortController()

    let lit: HotspotKey | null = null
    setFrame({ width, avif, vector: !!strokes })
    const cache = frameCache()
    // 直式版面拆開時舞台會放大到全寬，算出全寬的大小與要往畫面中心移多少
    const row = stage.parentElement!
    const frame = row.parentElement!
    const fullWidth = () => (layout === "tall" ? Math.min(row.clientWidth, (frame.clientHeight * 9) / 16) : stage.clientWidth)
    const measure = () => {
      stage.style.setProperty("--shift", `${frame.clientHeight / 2 - (row.offsetTop + row.offsetHeight / 2)}px`)
    }
    // 緩衝區直接配全寬的大小，放大途中不用每格重新配置
    const sizeCanvas = () => {
      if (!canvas) return false
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const k = Math.max(1, fullWidth() / stage.clientWidth)
      const w = Math.round(canvas.clientWidth * k * dpr)
      const h = Math.round(canvas.clientHeight * k * dpr)
      if (w === canvas.width && h === canvas.height) return false
      canvas.width = w
      canvas.height = h
      return true
    }
    const drawStrokes = (i: number) => {
      const segs = strokes && canvas ? cache.get(i) : null
      if (!segs || !canvas) return
      const fw = data.width * (data.crop[2] - data.crop[0])
      const view: [number, number, number] = [data.crop[0] * data.width, data.crop[1] * data.height, canvas.width / fw]
      strokes!.draw(segs, view, [data.width, data.height], lit ? ID_COLORS[lit] : null)
      canvas.style.visibility = "visible"
    }
    if (strokes) {
      vectorRef.current = {
        setFill: (img) => {
          strokes.setFill(img)
          if (shown >= 0) drawStrokes(shown)
        },
        redraw: (key) => {
          lit = key
          if (shown >= 0) drawStrokes(shown)
        },
      }
    }
    const ro = new ResizeObserver(() => {
      if (sizeCanvas() && shown >= 0) drawStrokes(shown)
    })
    if (strokes && canvas) {
      sizeCanvas()
      ro.observe(canvas)
    }

    for (let i = 0; i < (strokes ? 0 : FRAME_COUNT); i++) {
      const img = document.createElement("img")
      img.referrerPolicy = "no-referrer"
      img.alt = ""
      img.decoding = "async"
      img.draggable = false
      img.className = "absolute inset-0 h-full w-full select-none"
      img.style.visibility = "hidden"
      box.appendChild(img)
      imgs.push(img)
    }

    const show = () => {
      const next = nearestAvailable(current, available)
      if (next === null || next === shown) return
      if (strokes) {
        shown = next
        drawStrokes(next)
        return
      }
      imgs[next].style.visibility = "visible"
      if (shown >= 0) imgs[shown].style.visibility = "hidden"
      const dir = shown < 0 ? 1 : Math.sign(next - shown) || 1
      shown = next
      // 先把接下來要播的幾格解好，換格時才不用當場解碼
      for (let k = 1; k <= 4; k++) {
        const n = next + dir * k
        if (available.has(n)) imgs[n].decode().catch(() => {})
      }
    }

    const load = (indices: number[]) =>
      Promise.all(
        indices.map(
          (i) =>
            new Promise<void>((resolve) => {
              const img = imgs[i]
              img.onload = () => {
                if (!cancelled) {
                  available.add(i)
                  show()
                }
                resolve()
              }
              img.onerror = () => resolve()
              img.src = frameSrc(layout, i, width, avif ? "avif" : "webp")
            }),
        ),
      )

    const playCues = (from: number, to: number) => {
      for (const i of crossedCues(from, to, data.cues)) {
        const el = cueRefs.current[i]
        if (!el) continue
        el.classList.remove("bike-cue-play")
        void el.offsetWidth
        el.classList.add("bike-cue-play")
      }
    }

    const step = () => {
      tick = 0
      const prev = current
      current = stepToward(current, target)
      stage.style.setProperty("--explode", String(current / LAST))
      playCues(prev, current)
      show()
      const finished = current === LAST
      setDone(finished)
      if (!finished) {
        setActive(null)
        setPinned(false)
      }
      if (current !== target) tick = requestAnimationFrame(step)
    }

    const update = () => {
      raf = 0
      const rect = section.getBoundingClientRect()
      const p = explodeProgress(sectionProgress(rect.top, section.offsetHeight, window.innerHeight))
      target = progressToFrame(p)
      // 直式版面的文案容器是 display: contents，透明度要設在文案本身
      for (const el of fadeRef.current?.children ?? []) (el as HTMLElement).style.opacity = String(Math.max(0, 1 - p / 0.15))
      if (!tick) step()
    }

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    const onResize = () => {
      measure()
      onScroll()
    }

    const loadChunk = (k: number) =>
      fetchChunk(layout, k, abort.signal).then((frames) => {
        if (cancelled) return
        cache.add(frames)
        frames.forEach((_, i) => available.add(i))
        show()
      })

    if (strokes) {
      loadChunk(0)
        .then(() => Promise.all(Array.from({ length: CHUNK_COUNT - 1 }, (_, k) => loadChunk(k + 1))))
        .catch(() => {})
      window.addEventListener("scroll", onScroll, { passive: true })
      window.addEventListener("resize", onResize)
      measure()
      update()
    } else {
      load([LAST]).then(() => {
        if (!cancelled) setDone(true)
      })
    }

    return () => {
      cancelled = true
      abort.abort()
      ro.disconnect()
      vectorRef.current = null
      strokes?.dispose()
      if (canvas) canvas.style.visibility = "hidden"
      cancelAnimationFrame(raf)
      cancelAnimationFrame(tick)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onResize)
      stage.style.removeProperty("--explode")
      for (const img of imgs) {
        img.onload = img.onerror = null
        img.remove()
      }
    }
  }, [layout, still])

  // 拆完才需要點擊判定圖
  useEffect(() => {
    if (!layout || !done) return
    let cancelled = false
    const img = new Image()
    // 圖在 R2，要讀像素就得用 CORS 載入，否則 canvas 會被標成不可讀
    img.crossOrigin = "anonymous"
    img.referrerPolicy = "no-referrer"
    const vector = !!vectorRef.current
    img.onload = () => {
      if (cancelled) return
      if (vector) vectorRef.current?.setFill(img)
      const canvas = document.createElement("canvas")
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(img, 0, 0)
      idmap.current = { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height }
      setMapReady(true)
    }
    img.src = vector ? fillUrl(layout) : idmapSrc(layout)
    return () => {
      cancelled = true
      idmap.current = null
      setMapReady(false)
    }
  }, [layout, done])

  // 標籤擺位要用實際的標籤大小，所以等字型載好、標籤量得到才算；舞台大小變了就重算
  useEffect(() => {
    const stage = stageRef.current
    if (!layout || !mapReady || !stage) return
    let cancelled = false
    let raf = 0
    const run = () => {
      const map = idmap.current
      const r = stage.getBoundingClientRect()
      if (cancelled || !map || !r.width) return
      const owner = cellMap(
        map,
        (i) => {
          const k = colorToHotspot(map.data[i * 4], map.data[i * 4 + 1], map.data[i * 4 + 2], map.data[i * 4 + 3])
          return k === "background" ? null : (k ?? "ink")
        },
        r.width,
        r.height,
      )
      // 導覽列與頁面上的文案也不能蓋；導覽列往下捲會滑走，用它沒位移時的位置
      const header = document.querySelector("header")
      const nav = header?.querySelector("nav")
      const navBox = header && nav
        ? [header.offsetLeft + nav.offsetLeft, header.offsetTop + nav.offsetTop, nav.offsetWidth, nav.offsetHeight]
        : null
      const avoid: Rect[] = [
        ...(navBox ? [[navBox[0], navBox[1], navBox[0] + navBox[2], navBox[1] + navBox[3]] as const] : []),
        // 拆完時文案已經淡出，只有不播動畫時才看得到
        ...Array.from(fadeRef.current?.children ?? [])
          .filter((el) => getComputedStyle(el).opacity !== "0")
          .map((el) => {
            const b = el.getBoundingClientRect()
            return [b.left, b.top, b.right, b.bottom] as const
          }),
      ]
        .filter(([x0, y0, x1, y1]) => x1 > x0 && y1 > y0)
        .map(([x0, y0, x1, y1]) => [x0 - r.left, y0 - r.top, x1 - r.left, y1 - r.top])
      const map2: Stage = { width: r.width, height: r.height, owner, avoid }
      const inputs = LAYOUTS[layout].hotspots.map((h) => {
        const b = labelRefs.current[h.key as HotspotKey]
        // 按鈕的實心陰影往右下多 3px
        const size = [(b?.offsetWidth ?? 0) + 3, (b?.offsetHeight ?? 0) + 3] as const
        return { key: h.key, size, anchors: h.anchors.map(([x, y]) => [x * r.width, y * r.height] as const) }
      })
      stageMap.current = map2
      const at = Object.fromEntries(layoutLabels(inputs, map2).map((p) => [p.key, p]))
      setPlaced({ w: r.width, h: r.height, at })
    }
    const schedule = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(run)
    }
    document.fonts.ready.then(schedule)
    const ro = new ResizeObserver(schedule)
    ro.observe(stage)
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      setPlaced(null)
    }
  }, [layout, mapReady])

  useEffect(() => {
    vectorRef.current?.redraw(active)
  }, [active])

  // 說明框的內容（最新文章標題）長短不一，打開時量實際大小再決定往上或往下展開
  useLayoutEffect(() => {
    const panel = panelRef.current
    const p = active && placed?.at[active]
    const stage = stageMap.current
    if (!panel || !p || !stage) return
    const others = Object.values(placed.at).filter((q) => q && q.key !== p.key).map((q) => q!.rect)
    setPanelOnTop(panelUp(p, [panel.offsetWidth + 3, panel.offsetHeight + 3], stage, others))
  }, [active, placed])

  // 說明的標籤捲出畫面就收起面板
  useEffect(() => {
    const label = active && pinned ? labelRefs.current[active] : null
    if (!label) return
    const onScroll = () => {
      const r = label.getBoundingClientRect()
      if (r.bottom < 0 || r.top > window.innerHeight) {
        setActive(null)
        setPinned(false)
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [active, pinned])

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActive(null)
        setPinned(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active])

  useEffect(() => {
    const timer = leaveTimer
    return () => window.clearTimeout(timer.current)
  }, [])

  const open = useCallback(
    (key: HotspotKey, pin: boolean) => {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = 0
      const list = spots[key].random
      setRandomHref(list && list.length > 0 ? list[Math.floor(Math.random() * list.length)] : null)
      setActive(key)
      setPinned(pin)
    },
    [spots],
  )

  const go = useCallback(
    (key: HotspotKey) => {
      const spot = spots[key]
      const list = spot.random
      // 說明框已經秀出抽到的文章，就去那篇
      const href =
        key === active && randomHref
          ? randomHref
          : list && list.length > 0
            ? list[Math.floor(Math.random() * list.length)]
            : spot.href
      if (spot.external) window.open(href, "_blank", "noopener,noreferrer")
      else router.push(href)
    },
    [router, spots, active, randomHref],
  )

  const hit = (e: ReactPointerEvent<HTMLDivElement>): HotspotKey | null => {
    const stage = stageRef.current
    const map = idmap.current
    if (!stage || !layout || !map) return null
    const r = stage.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return null
    const px = Math.min(map.w - 1, Math.floor(x * map.w))
    const py = Math.min(map.h - 1, Math.floor(y * map.h))
    const o = (py * map.w + px) * 4
    const k = colorToHotspot(map.data[o], map.data[o + 1], map.data[o + 2], map.data[o + 3])
    if (k === "background") return nearHit(map, px, py, Math.round((HIT_RADIUS * map.w) / r.width))
    return k
  }

  const keep = () => {
    window.clearTimeout(leaveTimer.current)
    leaveTimer.current = 0
  }

  // 滑過零件之間的空隙時不要閃一下
  const release = () => {
    if (leaveTimer.current) return
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = 0
      setActive(null)
    }, 80)
  }

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!done || e.pointerType !== "mouse" || pinned) return
    if ((e.target as Element).closest(".bike-label")) return keep()
    const k = hit(e)
    if (!k) return release()
    keep()
    if (k !== active) open(k, false)
  }

  const onClick = (e: ReactPointerEvent<HTMLDivElement>) => {
    // 標籤與說明框自己處理點擊；否則說明框底下是背景時會先被關掉，裡面的連結點不到
    if (!done || (e.target as Element).closest(".bike-label")) return
    const k = hit(e)
    if (!k) {
      setActive(null)
      setPinned(false)
      return
    }
    if (e.pointerType === "mouse") go(k)
    else open(k, true)
  }

  const data = layout ? LAYOUTS[layout] : null
  const tall = layout === "tall"
  const spot = active ? spots[active] : null
  const spotHref = spot ? randomHref ?? spot.href : ""

  return (
    <section
      ref={sectionRef}
      style={{ ...CROP_VARS, height: still ? "100svh" : scrollHeight }}
      className={`bike-hero relative ${className ?? ""}`}
    >
      {/* 直式版面上下是文案，車子在中間那一列置中，舞台超出的部分壓在文案底下 */}
      <div className="sticky top-0 h-screen h-[100svh] overflow-hidden portrait:grid portrait:grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="bike-row flex h-full w-full items-center justify-center portrait:row-start-2">
          <div
            ref={stageRef}
            className="bike-stage relative"
            onPointerMove={onMove}
            // 手指放開時也會送 pointerleave，只有滑鼠移開才算離開
            onPointerLeave={(e) => e.pointerType === "mouse" && !pinned && release()}
            onPointerUp={onClick}
            style={{ cursor: done && active ? "pointer" : undefined }}
          >
            <div className="bike-crop">
              <picture>
                <source media={PORTRAIT} type="image/avif" srcSet={frameSrcSet("tall", 0)} sizes={SIZES.tall} />
                <source media={PORTRAIT} type="image/webp" srcSet={frameSrcSet("tall", 0, "webp")} sizes={SIZES.tall} />
                <source type="image/avif" srcSet={frameSrcSet("wide", 0)} sizes={SIZES.wide} />
                <img
                  ref={posterRef}
                  src={frameSrc("wide", 0, LAYOUTS.wide.widths[0], "webp")}
                  srcSet={frameSrcSet("wide", 0, "webp")}
                  sizes={SIZES.wide}
                  alt="A line-art road bike that comes apart into its parts as you scroll"
                  className="absolute inset-0 h-full w-full select-none"
                  fetchPriority="high"
                  decoding="sync"
                  referrerPolicy="no-referrer"
                  draggable={false}
                />
              </picture>

              <div ref={framesRef} className="absolute inset-0" />
              <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" style={{ visibility: "hidden" }} />

              {layout && done && frame?.avif && !frame.vector && (
                <div className="pointer-events-none absolute inset-0">
                  {data!.hotspots.map((h) => (
                    // eslint-disable-next-line @next/next/no-img-element -- 影格已預先壓好尺寸，next/image 只會多一次重新編碼
                    <img
                      key={h.key}
                      src={highlightSrc(layout, h.key as HotspotKey, frame.width)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full"
                      style={{ visibility: active === h.key ? "visible" : "hidden" }}
                    />
                  ))}
                </div>
              )}
            </div>

            {data && (
              <>
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  {data.cues.map((c, i) => (
                    <span
                      key={i}
                      ref={(el) => {
                        cueRefs.current[i] = el
                      }}
                      className="bike-cue"
                      style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, "--r": `${c.rotate}deg` } as CSSProperties}
                    >
                      {c.text}
                    </span>
                  ))}
                </div>

                {placed && (
                  <svg
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox={`0 0 ${placed.w} ${placed.h}`}
                    aria-hidden="true"
                    data-on={done || undefined}
                  >
                    {data.hotspots.map((h, i) => {
                      const p = placed.at[h.key as HotspotKey]
                      if (!p) return null
                      return (
                        <path
                          key={h.key}
                          className="bike-leader"
                          style={{ transitionDelay: done ? `${i * 70}ms` : "0ms" }}
                          d={`M${p.label[0]} ${p.label[1]}H${p.bend[0]}L${p.anchor[0]} ${p.anchor[1]}`}
                          data-dim={(active && active !== h.key) || undefined}
                          data-active={active === h.key || undefined}
                        />
                      )
                    })}
                  </svg>
                )}

                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  {placed &&
                    data.hotspots.map((h, i) => {
                      const p = placed.at[h.key as HotspotKey]
                      if (!p) return null
                      return (
                        <span
                          key={h.key}
                          className="bike-dot"
                          data-on={done || undefined}
                          data-dim={(active && active !== h.key) || undefined}
                          data-active={active === h.key || undefined}
                          style={{ left: p.anchor[0], top: p.anchor[1], transitionDelay: done ? `${i * 70}ms` : "0ms" }}
                        />
                      )
                    })}
                </div>

                <ul className="absolute inset-0 m-0 list-none p-0" aria-label="Bike parts">
                  {data.hotspots.map((h, i) => {
                    const key = h.key as HotspotKey
                    const s = spots[key]
                    const p = placed?.at[key]
                    const expanded = active === key && !tall && !!p
                    // 還沒算好位置時也要渲染出來，才量得到大小
                    const pos: CSSProperties = p
                      ? {
                          left: p.label[0],
                          top: p.label[1],
                          transform: `translate(${p.side === "left" ? "-100%" : "0%"}, -50%)`,
                          "--room": `${p.side === "left" ? p.label[0] - 8 : placed!.w - p.label[0] - 8}px`,
                        } as CSSProperties
                      : { left: 0, top: 0, visibility: "hidden" }
                    return (
                      <li
                        key={key}
                        className="bike-label"
                        data-on={(done && !!p) || undefined}
                        data-active={active === key || undefined}
                        data-dim={(active && active !== key) || undefined}
                        style={{ ...pos, transitionDelay: done ? `${i * 70}ms` : "0ms" }}
                        data-side={p?.side}
                        data-up={(expanded && panelOnTop) || undefined}
                      >
                        <button
                          ref={(el) => {
                            labelRefs.current[key] = el
                          }}
                          type="button"
                          tabIndex={done ? 0 : -1}
                          onPointerEnter={(e) => e.pointerType === "mouse" && !pinned && open(key, false)}
                          onFocus={() => open(key, false)}
                          onPointerDown={(e) => {
                            via.current = e.pointerType
                          }}
                          onClick={() => {
                            // 鍵盤按 Enter 沒有 pointerdown，跟觸控一樣打開說明
                            const mouse = via.current === "mouse"
                            via.current = ""
                            if (mouse) go(key)
                            else open(key, true)
                          }}
                          aria-expanded={active === key}
                        >
                          <strong>{s.title}</strong>
                          <span>{s.part}</span>
                        </button>
                        {expanded && (
                          <div ref={panelRef} className="bike-label-panel">
                            <p className="bike-card-desc">{s.desc}</p>
                            <SpotLink spot={s} href={randomHref ?? s.href} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>

              </>
            )}
          </div>
        </div>

        <div ref={fadeRef} className="portrait:contents">
          {children}
        </div>

        {tall &&
          createPortal(
            <div
              className="bike-sheet"
              data-open={(spot && pinned) || undefined}
              role="dialog"
              aria-hidden={!(spot && pinned)}
              aria-label={spot?.title}
            >
              {spot && (
                <>
                  <button
                    type="button"
                    className="bike-sheet-close"
                    aria-label="Close"
                    onClick={() => {
                      setActive(null)
                      setPinned(false)
                    }}
                  >
                    ×
                  </button>
                  <p className="bike-card-part">{spot.part}</p>
                  <p className="bike-card-title">{spot.title}</p>
                  <p className="bike-card-desc">{spot.desc}</p>
                  <SpotLink spot={spot} href={spotHref} block />
                </>
              )}
            </div>,
            // 頁面轉場的 transform 會讓 fixed 跟著頁面捲，所以掛到 body
            document.body,
          )}
      </div>
    </section>
  )
}

function SpotLink({ spot, href, block }: { spot: BikeSpot; href: string; block?: boolean }) {
  const cls = block ? "bike-card-go bike-card-go-block" : "bike-card-go"
  if (spot.external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
        Open ↗
      </a>
    )
  }
  return (
    <Link href={href} className={cls}>
      Go →
    </Link>
  )
}

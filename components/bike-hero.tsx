"use client"

import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"

import {
  HERO_HEIGHT,
  type HotspotKey,
  LABEL_FRAMES,
  type Layout,
  approach,
  colorToHotspot,
  crossedCues,
  explodeProgress,
  frameSrc,
  frameSrcSet,
  highlightSrc,
  idmapSrc,
  labelProgress,
  nearHit,
  nearestAvailable,
  pickWidth,
  progressToFrame,
  cropStyle,
  sectionProgress,
} from "@/lib/bike-sequence"
import { FRAME_COUNT, ID_COLORS, LAYOUTS } from "@/lib/bike-sequence.generated"
import { type Placement, type Rect, type Stage, cellMap, layoutLabels, placePanel } from "@/lib/bike-labels"
import { type Crank, crankOf, loadCrank } from "@/lib/bike-crank"
import { type Gears, coversOf, emptyRide, gearsOf, hiddenMaps, isMoving, poseRide, rollRide, splitMoving, tapRide } from "@/lib/bike-ride"
import { BEAT_MS, TAPS, TAP_MS, type TapKey, emptyStir, stirPart, tapAt } from "@/lib/bike-taps"
import { CHUNK_COUNT, createStrokeCanvas, fetchChunk, fetchPoses, fillUrl, frameCache } from "@/lib/bike-strokes"
import { decodeFrame, poseAt } from "@/lib/bike-strokes-codec"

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
  className?: string
  children?: ReactNode
  spots: Record<HotspotKey, BikeSpot>
}

const PORTRAIT = "(max-aspect-ratio: 1/1)"
const LAST = FRAME_COUNT - 1
// 點在空白處時，離零件多近（CSS px）還算點到
const HIT_RADIUS = 12
// 組好的車離線條多近算點到；輻條之間、坐墊裡面這種空隙要點得到
const TAP_RADIUS = 20
// 擬聲字離點擊處多遠
const TAP_TEXT_GAP = 64
// 捲不到幾格時零件還看不出移動，仍算組好
const ASSEMBLED_UNTIL = 3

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

/** 導覽列沒滑走時在畫面上的位置；往下捲會滑走，所以不能量當下的位置。 */
function navRect(): Rect | null {
  const header = document.querySelector("header")
  const nav = header?.querySelector("nav")
  if (!header || !nav) return null
  const x = header.offsetLeft + nav.offsetLeft
  const y = header.offsetTop + nav.offsetTop
  return [x, y, x + nav.offsetWidth, y + nav.offsetHeight]
}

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
export function BikeHero({ className, children, spots }: Props) {
  const router = useRouter()
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const vectorRef = useRef<{ setFill: (img: HTMLImageElement) => void; redraw: (lit: HotspotKey | null) => void; showLabels: (ready: boolean) => void; stir: (key: TapKey) => readonly string[]; partAt: (x: number, y: number, reach: number) => TapKey | null } | null>(null)
  const posterRef = useRef<HTMLImageElement>(null)
  const fadeRef = useRef<HTMLDivElement>(null)
  const cueRefs = useRef<(HTMLSpanElement | null)[]>([])
  const idmap = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null)
  const leaveTimer = useRef(0)
  const labelRefs = useRef<Partial<Record<HotspotKey, HTMLButtonElement | null>>>({})
  const panelRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const stageMap = useRef<Stage | null>(null)
  const via = useRef("")
  const assembled = useRef(false)

  const layout = useSyncExternalStore<Layout | null>(subscribe, layoutNow, () => null)
  const prefersStill = useSyncExternalStore(subscribe, stillNow, () => false)
  // 筆畫下載不到就改用靜態圖
  const [failed, setFailed] = useState(false)
  const still = prefersStill || failed
  // 顯示卡資源被系統收回（手機切到背景常見）再還回來時加一，整個重畫
  const [glRound, setGlRound] = useState(0)
  const [done, setDone] = useState(false)
  // 開始拆就先載判定圖，拆完才來得及排標籤；之後一直留著，往回捲時標籤才有東西可以收
  const [opened, setOpened] = useState(false)
  const [active, setActive] = useState<HotspotKey | null>(null)
  const [pinned, setPinned] = useState(false)
  // 面板收起的動畫期間還要有內容
  const [sheetKey, setSheetKey] = useState<HotspotKey | null>(null)
  const [randomHref, setRandomHref] = useState<string | null>(null)
  const [frame, setFrame] = useState<{ layout: Layout; width: number; avif: boolean; vector: boolean } | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [placed, setPlaced] = useState<{ w: number; h: number; at: Partial<Record<HotspotKey, Placement>> } | null>(null)
  // 連點時前一個字還沒消失，所以同時可以有好幾個
  const [taps, setTaps] = useState<{ id: number; key: TapKey; text: readonly string[]; x: number; y: number; textY: number }[]>([])
  const tapId = useRef(0)
  const [overPart, setOverPart] = useState(false)
  const [panelAt, setPanelAt] = useState({ up: false, dx: 0 })

  // 捲動時用 WebGL 畫筆畫；不動或沒有 WebGL2 時只放一張拆好的圖
  useEffect(() => {
    const stage = stageRef.current
    const section = sectionRef.current
    const poster = posterRef.current
    if (!layout || !stage || !section || !poster) return

    const data = LAYOUTS[layout]
    const cropWidth = stage.clientWidth * (data.crop[2] - data.crop[0])
    const width = pickWidth(data.widths, cropWidth, window.devicePixelRatio || 1)
    // <picture> 會替不支援 AVIF 的瀏覽器挑 WebP，靜態圖跟著用同一種格式
    const avif = !/\.webp$/.test(poster.currentSrc)
    // 不動或沒有 WebGL2 時只顯示拆好的最後一格，用圖片比下載一整包筆畫省
    const canvas = canvasRef.current
    const strokes = !still && canvas ? createStrokeCanvas(canvas, "#f7f4ee", "#1f1c19", "#e04a2f") : null

    const available = new Set<number>()
    let shown = -1
    let drawn = -1
    let poses: Float32Array | null = null
    // 會動的零件的完整線條，載好才能點
    let moving: { gears: Gears; crank: Crank } | null = null
    // 時間軸：前面是拆車的格數，LAST 之後是標籤出場
    let head = 0
    let current = 0
    let target = 0
    let labelsReady = false
    let raf = 0
    let tick = 0
    let last = 0
    let cancelled = false
    const abort = new AbortController()

    let lit: HotspotKey | null = null
    let stirs: { key: TapKey; start: number }[] = []
    let stirTick = 0
    let stirLast = 0
    const ride = emptyRide()
    setFrame({ layout, width, avif, vector: !!strokes })
    const size = [data.width, data.height]
    const cache = frameCache((i, bytes) => decodeFrame(bytes, poseAt(poses!, FRAME_COUNT, i), size))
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
      const [x0, y0, x1, y1] = data.crop
      const full = fullWidth() * dpr
      const w = Math.round(full * (x1 - x0))
      const h = Math.round(full * (data.height / data.width) * (y1 - y0))
      if (w === canvas.width && h === canvas.height) return false
      canvas.width = w
      canvas.height = h
      return true
    }
    // 用最近一格的筆畫，重投影到目前捲到的時間點
    const drawStrokes = () => {
      const segs = strokes && canvas && poses && shown >= 0 ? cache.get(shown) : null
      if (!segs || !canvas || strokes!.lost()) return
      const fw = data.width * (data.crop[2] - data.crop[0])
      const view: [number, number, number] = [data.crop[0] * data.width, data.crop[1] * data.height, canvas.width / fw]
      const pose = poseAt(poses!, FRAME_COUNT, current)
      const stir = emptyStir()
      const now = performance.now()
      for (const s of stirs) stirPart(s.key, now - s.start, pose, stir)
      if (moving) poseRide(ride, pose, stir, moving.crank)
      const { still: lines, spins } = moving ? splitMoving(layout, ride, segs, pose, moving.gears, moving.crank) : { still: segs, spins: [] }
      strokes!.draw(lines, pose, view, size, lit ? ID_COLORS[lit] : null, stir, spins, moving ? coversOf(layout, ride, pose, moving.crank) : [])
      canvas.style.visibility = "visible"
    }
    const stirStep = () => {
      const now = performance.now()
      stirs = stirs.filter((s) => now - s.start < TAP_MS)
      rollRide(ride, stirLast ? Math.min(50, now - stirLast) : 16, assembled.current)
      stirLast = now
      drawStrokes()
      stirTick = stirs.length || isMoving(ride, assembled.current) ? requestAnimationFrame(stirStep) : 0
      if (!stirTick) stirLast = 0
    }
    if (strokes) {
      vectorRef.current = {
        setFill: (img) => {
          strokes.setFill(img)
          drawStrokes()
        },
        redraw: (key) => {
          lit = key
          drawStrokes()
        },
        showLabels: (ready) => {
          labelsReady = ready
          onScroll()
        },
        stir: (key) => {
          const text = tapRide(ride, key)
          stirs.push({ key, start: performance.now() })
          if (!stirTick) stirTick = requestAnimationFrame(stirStep)
          return text
        },
        partAt: (x, y, reach) => {
          const segs = poses && shown >= 0 ? cache.get(shown) : null
          return segs && moving && tapAt(segs, poseAt(poses!, FRAME_COUNT, current), size, x * data.width, y * data.height, reach * data.width)
        },
      }
    }
    const ro = new ResizeObserver(() => {
      if (sizeCanvas()) drawStrokes()
    })
    const onLost = (e: Event) => {
      // 不擋掉的話瀏覽器不會還回來
      e.preventDefault()
      canvas!.style.visibility = "hidden"
    }
    const onRestored = () => setGlRound((n) => n + 1)
    if (strokes && canvas) {
      sizeCanvas()
      ro.observe(canvas)
      canvas.addEventListener("webglcontextlost", onLost)
      canvas.addEventListener("webglcontextrestored", onRestored)
    }

    const show = () => {
      const next = nearestAvailable(current, available)
      if (next === null || (next === shown && current === drawn)) return
      shown = next
      drawn = current
      drawStrokes()
    }

    const playCues = (from: number, to: number) => {
      for (const i of crossedCues(from, to, data.cues)) {
        const el = cueRefs.current[i]
        if (!el) continue
        el.classList.remove("bike-cue-play")
        void el.offsetWidth
        el.classList.add("bike-cue-play")
      }
    }

    const step = (now: number) => {
      tick = 0
      const prev = current
      head = approach(head, target, last ? Math.min(50, now - last) : 16)
      current = Math.min(head, LAST)
      last = now
      stage.style.setProperty("--explode", String(current / LAST))
      stage.style.setProperty("--labels", String((head - current) / LABEL_FRAMES))
      assembled.current = current < ASSEMBLED_UNTIL
      if (!assembled.current) {
        setOverPart(false)
        setOpened(true)
      }
      if (!stirTick && isMoving(ride, assembled.current)) stirTick = requestAnimationFrame(stirStep)
      playCues(prev, current)
      show()
      // 車子還沒畫出來就不算拆完，標籤才不會浮在組好的車上
      const finished = current === LAST && shown >= 0
      setDone(finished)
      if (!finished) {
        setActive(null)
        setPinned(false)
      }
      if (head !== target) tick = requestAnimationFrame(step)
      else last = 0
    }

    const update = (now: number) => {
      raf = 0
      const rect = section.getBoundingClientRect()
      const progress = sectionProgress(rect.top, section.offsetHeight, window.innerHeight)
      const p = explodeProgress(progress)
      // 位置還沒排好就先停在拆完那格，排好再接著出場，捲太快才不會整組突然冒出來
      target = progressToFrame(p) + (labelsReady ? labelProgress(progress) * LABEL_FRAMES : 0)
      // 直式版面的文案容器是 display: contents，透明度要設在文案本身
      for (const el of fadeRef.current?.children ?? []) (el as HTMLElement).style.opacity = String(Math.max(0, 1 - p / 0.15))
      if (!tick) step(now)
    }

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    const onResize = () => {
      measure()
      onScroll()
    }

    const addFrames = (frames: Map<number, Uint8Array>) => {
      if (cancelled) return
      cache.add(frames)
      frames.forEach((_, i) => available.add(i))
      onScroll()
      show()
    }
    const loadChunk = (k: number) => fetchChunk(layout, k, abort.signal).then(addFrames)

    if (strokes) {
      Promise.all([fetchPoses(layout, abort.signal), fetchChunk(layout, 0, abort.signal)]).then(
        ([table, frames]) => {
          if (cancelled) return
          poses = table
          addFrames(frames)
          // 載不到只是不能點，車子照樣能看
          loadCrank(layout).then(
            (d) => {
              if (cancelled) return
              const first = poseAt(table, FRAME_COUNT, 0)
              moving = { gears: gearsOf(layout, first, size), crank: crankOf(d, first, size) }
              for (const [key, map] of hiddenMaps(layout, moving.crank)) strokes.setHidden(key, map)
            },
            () => {},
          )
          // 少了幾包也能用最近的一格重投影，不必整個放棄
          for (let k = 1; k < CHUNK_COUNT; k++) loadChunk(k).catch(() => {})
        },
        () => {
          if (!cancelled) setFailed(true)
        },
      )
      window.addEventListener("scroll", onScroll, { passive: true })
      window.addEventListener("resize", onResize)
      measure()
      update(performance.now())
    }

    return () => {
      cancelled = true
      abort.abort()
      ro.disconnect()
      canvas?.removeEventListener("webglcontextlost", onLost)
      canvas?.removeEventListener("webglcontextrestored", onRestored)
      vectorRef.current = null
      strokes?.dispose()
      if (canvas) canvas.style.visibility = "hidden"
      cancelAnimationFrame(raf)
      cancelAnimationFrame(tick)
      cancelAnimationFrame(stirTick)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onResize)
      stage.style.removeProperty("--explode")
      stage.style.removeProperty("--labels")
      assembled.current = false
    }
  }, [layout, still, glRound])

  // 還沒開始拆就不用載點擊判定圖
  useEffect(() => {
    if (!layout || !opened) return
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
      setPlaced(null)
    }
  }, [layout, still, opened, glRound])

  // 標籤擺位要用實際的標籤大小，所以等字型載好、標籤量得到才算；拆完的狀態下舞台大小變了就重算
  useEffect(() => {
    const stage = stageRef.current
    if (!layout || !mapReady || !done || !stage) return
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
      const nav = navRect()
      const avoid: Rect[] = [
        ...(nav ? [nav] : []),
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
    }
  }, [layout, mapReady, done])

  useEffect(() => {
    vectorRef.current?.showLabels(!!placed)
  }, [placed])

  useEffect(() => {
    vectorRef.current?.redraw(active)
  }, [active])

  // 說明框的內容（最新文章標題）長短不一，打開時量實際大小再決定放哪裡
  useLayoutEffect(() => {
    const panel = panelRef.current
    const p = active && placed?.at[active]
    const stage = stageMap.current
    if (!panel || !p || !stage) return
    const others = Object.values(placed.at).filter((q) => q && q.key !== p.key).map((q) => q!.rect)
    setPanelAt(placePanel(p, [panel.offsetWidth, panel.offsetHeight], stage, others))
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

  // 焦點在手機面板裡時還給原本的標籤，否則鍵盤與螢幕報讀會回到頁首
  const close = useCallback(() => {
    if (active && sheetRef.current?.contains(document.activeElement)) labelRefs.current[active]?.focus({ preventScroll: true })
    setActive(null)
    setPinned(false)
  }, [active])

  useEffect(() => {
    if (pinned) sheetRef.current?.focus({ preventScroll: true })
  }, [pinned])

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, close])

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
      if (pin) setSheetKey(key)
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

  const tapHit = (e: ReactPointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current
    if (!stage || !assembled.current) return null
    const r = stage.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const key = vectorRef.current?.partAt(x, y, TAP_RADIUS / r.width)
    if (!key) return null
    // 字放在點擊處上方，會碰到導覽列就改放下方
    const nav = navRect()
    const up = !nav || e.clientY - TAP_TEXT_GAP * 1.5 > nav[3]
    return { key, x, y, textY: y + ((up ? -1 : 1) * TAP_TEXT_GAP) / r.height }
  }

  const showParts = () => {
    setDone(true)
    setOpened(true)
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
    if (e.pointerType === "mouse") setOverPart(!!tapHit(e))
    if (!done || e.pointerType !== "mouse" || pinned) return
    if ((e.target as Element).closest(".bike-label")) return keep()
    const k = hit(e)
    if (!k) return release()
    keep()
    if (k !== active) open(k, false)
  }

  const onClick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const tap = e.button === 0 ? tapHit(e) : null
    if (tap && vectorRef.current) {
      const id = ++tapId.current
      const text = vectorRef.current.stir(tap.key)
      setTaps((list) => [...list.slice(-3), { ...tap, text, id }])
      return
    }
    // 標籤與說明框自己處理點擊；否則說明框底下是背景時會先被關掉，裡面的連結點不到
    if (!done || e.button !== 0 || (e.target as Element).closest(".bike-label")) return
    const k = hit(e)
    if (!k) return close()
    if (e.pointerType === "mouse") go(k)
    else open(k, true)
  }

  const data = layout ? LAYOUTS[layout] : null
  const tall = layout === "tall"
  // 剛換版面時 frame 還是上一個版面的，尺寸對不上
  const stillFrame = frame && frame.layout === layout && !frame.vector ? frame : null
  const sheet = sheetKey && spots[sheetKey]
  const sheetOpen = !!active && pinned

  return (
    <section
      ref={sectionRef}
      data-still={still || undefined}
      style={{ ...CROP_VARS, height: still ? undefined : HERO_HEIGHT }}
      className={`bike-hero relative select-none ${className ?? ""}`}
    >
      {/* 直式版面上下是文案，車子在中間那一列置中，舞台超出的部分壓在文案底下 */}
      <div className="bike-frame sticky top-0 h-screen h-[100svh] overflow-hidden portrait:grid portrait:grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="bike-row flex h-full w-full items-center justify-center portrait:row-start-2">
          <div
            ref={stageRef}
            className="bike-stage relative"
            onPointerMove={onMove}
            // 手指放開時也會送 pointerleave，只有滑鼠移開才算離開
            onPointerLeave={(e) => {
              if (e.pointerType !== "mouse") return
              setOverPart(false)
              if (!pinned) release()
            }}
            onPointerUp={onClick}
            style={{ cursor: overPart || (done && active) ? "pointer" : undefined }}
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

              {stillFrame && (
                // eslint-disable-next-line @next/next/no-img-element -- 影格已預先壓好尺寸，next/image 只會多一次重新編碼
                <img
                  src={frameSrc(stillFrame.layout, LAST, stillFrame.width, stillFrame.avif ? "avif" : "webp")}
                  alt=""
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="absolute inset-0 h-full w-full select-none"
                  onLoad={showParts}
                  onError={showParts}
                />
              )}
              <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" style={{ visibility: "hidden" }} />

              {done && stillFrame?.avif && (
                <div className="pointer-events-none absolute inset-0">
                  {data!.hotspots.map((h) => (
                    // eslint-disable-next-line @next/next/no-img-element -- 影格已預先壓好尺寸，next/image 只會多一次重新編碼
                    <img
                      key={h.key}
                      src={highlightSrc(stillFrame.layout, h.key as HotspotKey, stillFrame.width)}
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
                  {taps.map(({ id, key, text, x, y, textY }) => (
                    <div
                      key={id}
                      className="bike-tap"
                      onAnimationEnd={(e) => {
                        if (e.target === e.currentTarget) setTaps((list) => list.filter((t) => t.id !== id))
                      }}
                    >
                      <svg className="bike-burst" viewBox="-50 -50 100 100" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
                        {Array.from({ length: 8 }, (_, i) => (
                          <path key={i} d={i % 2 ? "M0 -22V-34" : "M0 -24V-44"} pathLength={1} transform={`rotate(${i * 45 + 22.5})`} />
                        ))}
                      </svg>
                      <span
                        className="bike-cue bike-tap-cue"
                        data-part={key}
                        style={{ "--x": `${x * 100}%`, "--len": text.join("").length, top: `${textY * 100}%`, "--r": `${TAPS[key].rotate}deg` } as CSSProperties}
                      >
                        {text.map((word, i) => (
                          <span key={i} style={{ animationDelay: `${i * BEAT_MS}ms` }}>
                            {word}
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>

                {placed && (
                  <svg
                    className="pointer-events-none absolute left-0 top-0 overflow-visible"
                    width={placed.w}
                    height={placed.h}
                    aria-hidden="true"
                  >
                    {data.hotspots.map((h, i) => {
                      const p = placed.at[h.key as HotspotKey]
                      if (!p) return null
                      return (
                        <path
                          key={h.key}
                          className="bike-leader"
                          style={{ "--i": i } as CSSProperties}
                          pathLength={1}
                          d={`M${p.anchor[0]} ${p.anchor[1]}L${p.bend[0]} ${p.bend[1]}H${p.label[0]}`}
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
                          data-dim={(active && active !== h.key) || undefined}
                          data-active={active === h.key || undefined}
                          style={{ left: p.anchor[0], top: p.anchor[1], "--i": i } as CSSProperties}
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
                        data-active={active === key || undefined}
                        data-dim={(active && active !== key) || undefined}
                        style={{ ...pos, "--i": i } as CSSProperties}
                        data-side={p?.side}
                        data-up={(expanded && panelAt.up) || undefined}
                        onBlur={(e) => {
                          // relatedTarget 是 null 代表點在空白處或切換視窗，不是用 Tab 離開
                          if (!tall && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close()
                        }}
                      >
                        <button
                          ref={(el) => {
                            labelRefs.current[key] = el
                          }}
                          type="button"
                          onPointerEnter={(e) => e.pointerType === "mouse" && !pinned && open(key, false)}
                          onFocus={() => !tall && open(key, false)}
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
                          <div ref={panelRef} className="bike-label-panel" style={{ translate: `${panelAt.dx}px 0` }}>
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
              ref={sheetRef}
              className="bike-sheet select-none"
              data-open={sheetOpen || undefined}
              role="dialog"
              tabIndex={-1}
              aria-hidden={!sheetOpen}
              aria-label={sheet?.title}
            >
              {sheet && (
                <>
                  <button type="button" className="bike-sheet-close" aria-label="Close" onClick={close}>
                    ×
                  </button>
                  <p className="bike-card-part">{sheet.part}</p>
                  <p className="bike-card-title">{sheet.title}</p>
                  <p className="bike-card-desc">{sheet.desc}</p>
                  <SpotLink spot={sheet} href={randomHref ?? sheet.href} block />
                </>
              )}
            </div>,
            // sticky 自成一個疊放層，留在裡面會被後面的區塊蓋住，所以掛到 body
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

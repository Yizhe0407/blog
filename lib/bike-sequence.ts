import { type Format, HERO_BASE, frameKey, highlightKey } from "@/lib/bike-files"
import { FRAME_COUNT, ID_COLORS, LAYOUTS } from "@/lib/bike-sequence.generated"

/**
 * 首頁腳踏車序列的純函式。index 0 = 組裝完成（頁面頂端），最後一格 = 完全拆開。
 * 刻意不用 Array.prototype.at 這類較新的 API，這個元件要在舊版 Safari 上也看得到車。
 */

export type Layout = keyof typeof LAYOUTS
export type HotspotKey = keyof typeof ID_COLORS
export type Hotspot = (typeof LAYOUTS)[Layout]["hotspots"][number]
export type Cue = (typeof LAYOUTS)[Layout]["cues"][number]

/** 各段要捲多遠（vh）：拆車、標籤出場、停住給人看和點。 */
const SCROLL = { explode: 136, labels: 72, hold: 72 }
const TRAVEL = SCROLL.explode + SCROLL.labels + SCROLL.hold
/** 加上 sticky 畫面自己的 100vh。 */
export const HERO_HEIGHT = `${TRAVEL + 100}vh`
export const EXPLODE_END = SCROLL.explode / TRAVEL
export const LABELS_END = (SCROLL.explode + SCROLL.labels) / TRAVEL
/** 標籤這段換算成幾格，每格的捲動距離跟拆車時一樣。 */
export const LABEL_FRAMES = ((FRAME_COUNT - 1) * SCROLL.labels) / SCROLL.explode

const fileUrl = (layout: Layout, key: string) => `${HERO_BASE}/${layout}/${(LAYOUTS[layout].files as Record<string, string>)[key]}`

/** 第一格與最後一格各有 AVIF 與 WebP，WebP 給不支援 AVIF 的瀏覽器。 */
export function frameSrc(layout: Layout, index: number, width: number, format: Format = "avif"): string {
  return fileUrl(layout, frameKey(index, width, format))
}

export function frameSrcSet(layout: Layout, index: number, format: Format = "avif"): string {
  return LAYOUTS[layout].widths.map((w) => `${frameSrc(layout, index, w, format)} ${w}w`).join(", ")
}

export function highlightSrc(layout: Layout, key: HotspotKey, width: number): string {
  return fileUrl(layout, highlightKey(key, width))
}

/** 影格只裁了有墨線的範圍；回傳它在完整畫面中的位置（百分比），給 CSS 定位用。 */
export function cropStyle(layout: Layout): { left: string; top: string; width: string; height: string } {
  const [x0, y0, x1, y1] = LAYOUTS[layout].crop
  const pct = (n: number) => `${Math.round(n * 1e4) / 100}%`
  return { left: pct(x0), top: pct(y0), width: pct(x1 - x0), height: pct(y1 - y0) }
}

export function idmapSrc(layout: Layout): string {
  return fileUrl(layout, "idmap.png")
}

/** 依顯示寬度與像素密度挑最小的夠用寬度，沒有夠用的就給最大的。 */
export function pickWidth(widths: readonly number[], cssWidth: number, dpr: number): number {
  const need = cssWidth * Math.max(1, dpr)
  for (let i = 0; i < widths.length; i++) {
    if (widths[i] >= need) return widths[i]
  }
  return widths[widths.length - 1]
}

export function sectionProgress(rectTop: number, sectionHeight: number, viewportHeight: number): number {
  const scrollable = sectionHeight - viewportHeight
  if (scrollable <= 0) return 0
  return clamp01(-rectTop / scrollable)
}

export function explodeProgress(progress: number, end: number = EXPLODE_END): number {
  return clamp01(progress / end)
}

export function labelProgress(progress: number): number {
  return clamp01((progress - EXPLODE_END) / (LABELS_END - EXPLODE_END))
}

/** 捲動進度換算成格數，可以是小數，落在兩格中間時由筆畫重投影補出來。 */
export function progressToFrame(progress: number, frameCount: number = FRAME_COUNT): number {
  if (frameCount <= 1) return 0
  return clamp01(progress) * (frameCount - 1)
}

/** 在已載入的影格中找最接近目標的一張；等距時取較小的索引。 */
export function nearestAvailable(target: number, available: ReadonlySet<number>): number | null {
  if (available.size === 0) return null
  if (available.has(target)) return target
  let best: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  available.forEach((index) => {
    const distance = Math.abs(index - target)
    if (distance < bestDistance || (distance === bestDistance && best !== null && index < best)) {
      best = index
      bestDistance = distance
    }
  })
  return best
}

/**
 * 顯示中的格數往目標靠近，經過 ms 毫秒後到哪裡。滾輪一格會讓目標一次跳好幾格，平滑追上去才不會頓。
 * 依實際時間衰減，螢幕更新率不同速度也一樣；差不到 0.02 格時看不出來，直接到位。
 */
export function approach(current: number, target: number, ms: number): number {
  const next = target + (current - target) * Math.exp(-ms / 80)
  return Math.abs(target - next) < 0.02 ? target : next
}

/** 從 prev 移到 next 時經過了哪些擬聲字（往回捲也算）。 */
export function crossedCues(prev: number, next: number, cues: readonly { frame: number }[]): number[] {
  if (prev === next) return []
  const lo = Math.min(prev, next)
  const hi = Math.max(prev, next)
  const hit: number[] = []
  cues.forEach((c, i) => {
    if (c.frame > lo && c.frame <= hi) hit.push(i)
  })
  return hit
}

/** 點擊判定圖上的顏色換算成熱區；黑色是擋在前面的其他零件，透明是背景。 */
export function colorToHotspot(r: number, g: number, b: number, a: number): HotspotKey | null | "background" {
  if (a < 128) return "background"
  let best: HotspotKey | null = null
  let bestDistance = 80 * 80
  for (const key of Object.keys(ID_COLORS) as HotspotKey[]) {
    const c = ID_COLORS[key]
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2
    if (d < bestDistance) {
      best = key
      bestDistance = d
    }
  }
  return best
}

/**
 * 點在背景上時找半徑內最近的零件。輪子輻條之間、線條邊緣都點得到，
 * 但車架三角內側、兩輪之間這種大片空白不會觸發。
 */
export function nearHit(
  map: { data: ArrayLike<number>; w: number; h: number },
  px: number,
  py: number,
  radius: number,
): HotspotKey | null {
  let best: HotspotKey | null = null
  let bestDistance = radius * radius + 1
  for (let y = Math.max(0, py - radius); y <= Math.min(map.h - 1, py + radius); y++) {
    for (let x = Math.max(0, px - radius); x <= Math.min(map.w - 1, px + radius); x++) {
      const d = (x - px) ** 2 + (y - py) ** 2
      if (d >= bestDistance) continue
      const o = (y * map.w + x) * 4
      const k = colorToHotspot(map.data[o], map.data[o + 1], map.data[o + 2], map.data[o + 3])
      if (k && k !== "background") {
        best = k
        bestDistance = d
      }
    }
  }
  return best
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  // section 剛好貼齊頂端時 -rectTop 是 -0
  if (value <= 0) return 0
  if (value > 1) return 1
  return value
}

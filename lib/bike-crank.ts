import { decodeFrame, unpackBase64, unpackChunk, unpackMask } from "@/lib/bike-strokes-codec"
import { partId } from "@/lib/bike-taps"

/** 出圖流程產生的曲柄資料：每隔固定角度描一次的線（packChunk，base64），左右兩側各有一組遮擋圖。 */
export type CrankData = {
  reach: number
  lines: string
  sides: Record<Side, { x: number; hidden: string; covers: readonly string[] }>
  behind: readonly number[]
  spindles: Record<"右卡踏" | "左卡踏", readonly [number, number]>
}
type Side = "right" | "left"
export const SIDES = ["right", "left"] as const
export const SIDE_PARTS = {
  right: (["大盤", "右卡踏"] as const).map(partId),
  left: (["曲柄", "五通螺絲", "左卡踏"] as const).map(partId),
}

/** 壓縮後約 75 KB，車子畫出來後才載。 */
export const loadCrank = (layout: "wide" | "tall"): Promise<CrankData> =>
  layout === "wide" ? import("@/lib/bike-crank.wide.generated").then((m) => m.CRANK) : import("@/lib/bike-crank.tall.generated").then((m) => m.CRANK)

/** 用到哪個角度才解哪個；pose 是第 0 格的姿勢。 */
export function crankOf({ reach, lines, sides, behind, spindles }: CrankData, pose: ArrayLike<number>, size: readonly number[]) {
  const frames = unpackChunk(unpackBase64(lines))
  const segs = new Map<number, Record<Side, Float32Array>>()
  const covers = new Map<string, Uint8Array>()
  return {
    steps: frames.size,
    reach,
    spindles,
    behind: Float32Array.from(behind),
    x: { right: sides.right.x, left: sides.left.x },
    hidden: { right: unpackMask(sides.right.hidden), left: unpackMask(sides.left.hidden) },
    linesAt(i: number) {
      const known = segs.get(i)
      if (known) return known
      const all = decodeFrame(frames.get(i)!, pose, size)
      const pick = (side: Side) => all.filter((_, n) => SIDE_PARTS[side].includes(all[n - (n % 9) + 8]))
      const made = { right: pick("right"), left: pick("left") }
      segs.set(i, made)
      return made
    },
    coverAt(side: Side, i: number) {
      const key = side + i
      const map = covers.get(key) ?? unpackMask(sides[side].covers[i])
      covers.set(key, map)
      return map
    },
  }
}
export type Crank = ReturnType<typeof crankOf>

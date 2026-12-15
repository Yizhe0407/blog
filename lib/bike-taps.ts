import { PARTS } from "@/lib/bike-parts.generated"
import { MAX_PARTS, OFFSETS, project } from "@/lib/bike-strokes-codec"

/** 組好的車可以點：點到哪個零件、跳什麼擬聲字、零件怎麼動。 */

type PartName = (typeof PARTS)[number]["name"]
type Group = { text: readonly string[]; rotate: number; parts: readonly PartName[] }

/** 兩拍的字分兩次跳出來，零件也跟著動兩下。每個零件都要屬於其中一組。 */
export const TAPS = {
  leftHood: { text: ["カチッ"], rotate: 8, parts: ["左變把", "左煞車把"] },
  rightHood: { text: ["カチッ"], rotate: 8, parts: ["右變把", "右煞車把"] },
  bar: { text: ["チリン", "チリン"], rotate: -6, parts: ["一體把", "墊片"] },
  saddle: { text: ["ポン", "ポン"], rotate: -8, parts: ["坐墊"] },
  bottles: { text: ["チャプ", "チャプ"], rotate: 6, parts: ["水壺1", "水壺2", "水壺架1", "水壺架2"] },
  drive: { text: ["カチャ", "カチャ"], rotate: 6, parts: ["大盤", "曲柄", "五通螺絲", "左卡踏", "右卡踏", "鏈條", "前變", "後變"] },
  front: { text: ["シュル", "シュル"], rotate: 8, parts: ["前輪", "前碟盤"] },
  rear: { text: ["シャラ", "シャラ"], rotate: -8, parts: ["後輪", "後碟盤", "飛輪"] },
  frame: { text: ["コン", "コン"], rotate: -5, parts: ["車架", "坐管", "前叉", "前叉遠側", "五通", "後卡鉗"] },
} as const satisfies Record<string, Group>

export type TapKey = keyof typeof TAPS

const KEYS = Object.keys(TAPS) as TapKey[]
export const partId = (name: PartName) => PARTS.findIndex((p) => p.name === name)
const ids = (key: TapKey) => TAPS[key].parts.map(partId)
const KEY_OF = PARTS.map((p) => KEYS.find((k) => (TAPS[k].parts as readonly string[]).includes(p.name)))

/**
 * 找離 (x, y) 最近的筆畫屬於哪一組零件，超過 reach 就算沒點到。單位是出圖像素。
 * 直接量畫面上的線，所以重出圖、換版面、零件正在動都不用另外維護點擊範圍。
 */
export function tapAt(segs: Float32Array, pose: ArrayLike<number>, size: readonly number[], x: number, y: number, reach: number): TapKey | null {
  let best = -1
  let near = reach
  for (let o = 0; o < segs.length; o += 9) {
    const part = segs[o + 8]
    const [ax, ay, as] = project(pose, part, segs[o], segs[o + 1], segs[o + 2], size)
    const [bx, by, bs] = project(pose, part, segs[o + 3], segs[o + 4], segs[o + 5], size)
    const [dx, dy] = [bx - ax, by - ay]
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(x - ax - dx * u, y - ay - dy * u) - Math.max(segs[o + 6] * as, segs[o + 7] * bs)
    if (d < near) {
      near = d
      best = part
    }
  }
  return best < 0 ? null : (KEY_OF[best] ?? null)
}

// 以下的位移與距離都是世界單位（車輪半徑約 33）：x 左右、-y 車頭方向、z 上下。

/** 第二拍晚多久。 */
export const BEAT_MS = 150
export const TAP_MS = 1500

/** 每下從 0 衝到 1 再彈回，尾巴會小小反彈。 */
function knocks(ms: number, beats: number): number {
  let sum = 0
  for (let i = 0; i < beats; i++) {
    const t = ms - i * BEAT_MS
    if (t > 0) sum += Math.sin(t / 32) * Math.exp(-t / 70) * 1.6
  }
  return sum
}

const rattle = (ms: number, period: number, fade: number) => (ms > 0 ? Math.sin((ms / period) * Math.PI * 2) * Math.exp(-ms / fade) : 0)

/** 零件的轉動與上色，格式對應 shader 的 turns 與 tints。 */
export type Stir = { turns: Float32Array; tints: Float32Array }
export const emptyStir = (): Stir => ({ turns: new Float32Array(MAX_PARTS * 3), tints: new Float32Array(MAX_PARTS) })

/** 把點下去 ms 毫秒後的位移疊進姿勢，上色疊進 stir。時間到了剛好回到原位。會轉的零件（輪子、曲柄、煞車把）有慣性，在 bike-ride.ts。 */
export function stirPart(key: TapKey, ms: number, pose: Float32Array, { tints }: Stir) {
  if (ms < 0 || ms >= TAP_MS) return
  const left = 1 - ms / TAP_MS
  const move = (parts: readonly number[], x: number, y: number, z: number) => {
    for (const p of parts) {
      pose[OFFSETS + p * 3] += x * left
      pose[OFFSETS + p * 3 + 1] += y * left
      pose[OFFSETS + p * 3 + 2] += z * left
    }
  }
  const tint = Math.min(1, ms / 40) * Math.min(1, Math.max(0, (720 - ms) / 320))
  for (const p of ids(key)) tints[p] = Math.max(tints[p], tint)

  switch (key) {
    case "bar":
      // 變把鎖在把手上，要一起晃
      move([...ids("bar"), ...ids("leftHood"), ...ids("rightHood")], (rattle(ms, 62, 170) + rattle(ms - BEAT_MS, 62, 170)) * 0.9, 0, 0)
      break
    case "saddle": {
      const k = knocks(ms, 2)
      move(ids("saddle"), 0, -0.7 * k, -2.4 * k)
      break
    }
    case "bottles": {
      // 兩支錯開晃，各自沿著貼著的管子上下
      const a = rattle(ms, 230, 320)
      const b = rattle(ms - 60, 230, 320)
      move([partId("水壺1")], 0, -1.3 * a, 1.5 * a)
      move([partId("水壺2")], 0, 0.5 * b, 1.7 * b)
      break
    }
    case "drive":
      move([partId("鏈條")], 0, 0, rattle(ms, 70, 220) * 0.8)
      break
    case "frame":
      move(PARTS.map((_, i) => i), knocks(ms, 2) * 0.9, 0, 0)
      break
  }
}

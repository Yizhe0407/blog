import { describe, expect, it } from "vitest"

import { PARTS } from "@/lib/bike-parts.generated"
import { FOCAL, MAX_PARTS, OFFSETS } from "@/lib/bike-strokes-codec"
import { TAPS, TAP_MS, type TapKey, emptyStir, stirPart, tapAt } from "@/lib/bike-taps"

const KEYS = Object.keys(TAPS) as TapKey[]
const part = (name: string) => PARTS.findIndex((p) => p.name === name)

// 鏡頭在原點往 -z 看，深度 10、焦距 100，所以世界座標 1 = 畫面 10px
const SIZE = [200, 100]
function pose() {
  const p = new Float32Array(OFFSETS + MAX_PARTS * 3)
  p.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])
  p[FOCAL] = 100
  return p
}
const line = (name: string, y: number) => [-5, y, -10, 5, y, -10, 0.1, 0.1, part(name)]

describe("TAPS", () => {
  it("每個零件剛好屬於一組", () => {
    const listed = KEYS.flatMap((k) => TAPS[k].parts as readonly string[])
    expect([...listed].sort()).toEqual(PARTS.map((p) => p.name).sort())
  })
})

describe("tapAt", () => {
  const segs = Float32Array.from([...line("坐墊", 3), ...line("前輪", -3)])

  it("找最近的筆畫", () => {
    expect(tapAt(segs, pose(), SIZE, 100, 22, 15)).toBe("saddle")
    expect(tapAt(segs, pose(), SIZE, 100, 75, 15)).toBe("front")
  })

  it("離太遠就沒點到，線的粗細算進去", () => {
    expect(tapAt(segs, pose(), SIZE, 100, 50, 15)).toBeNull()
    expect(tapAt(segs, pose(), SIZE, 100, 34.5, 15)).toBe("saddle")
    expect(tapAt(segs, pose(), SIZE, 190, 20, 15)).toBeNull()
  })

  it("零件移開後，點擊範圍跟著走", () => {
    const moved = pose()
    moved[OFFSETS + part("坐墊") * 3 + 1] = -3
    expect(tapAt(segs, moved, SIZE, 100, 20, 15)).toBeNull()
    expect(tapAt(segs, moved, SIZE, 100, 50, 15)).toBe("saddle")
  })

  it("單點的筆畫不會算成 NaN", () => {
    const dot = Float32Array.from([0, 0, -10, 0, 0, -10, 0.1, 0.1, part("車架")])
    expect(tapAt(dot, pose(), SIZE, 103, 50, 15)).toBe("frame")
  })
})

describe("stirPart", () => {
  const run = (key: TapKey, ms: number) => {
    const p = new Float32Array(OFFSETS + MAX_PARTS * 3)
    const stir = emptyStir()
    stirPart(key, ms, p, stir)
    return { moved: Math.max(...p.map(Math.abs)), tint: Math.max(...stir.tints) }
  }

  it.each(KEYS)("%s 會變紅，時間到回到原位", (key) => {
    expect(run(key, 90).tint).toBe(1)
    const end = run(key, TAP_MS - 1)
    expect(end.moved).toBeLessThan(0.02)
    expect(end.tint).toBe(0)
    expect(run(key, TAP_MS)).toEqual({ moved: 0, tint: 0 })
  })

  it.each(["bar", "saddle", "bottles", "drive", "frame"] as const)("%s 會晃", (key) => {
    expect(run(key, 90).moved).toBeGreaterThan(0.1)
  })
})

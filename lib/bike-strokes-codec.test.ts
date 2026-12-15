import { describe, expect, it } from "vitest"

import { OFFSETS, type Point, type Stroke, decodeFrame, encodeFrame, packChunk, poseAt, simplify, unpackChunk } from "@/lib/bike-strokes-codec"

describe("simplify", () => {
  it("drops points on a straight line", () => {
    const s: Point[] = [
      [0, 0, 2, 100],
      [5, 0, 2, 100],
      [10, 0, 2, 100],
    ]
    expect(simplify(s, 0.25)).toEqual([
      [0, 0, 2, 100],
      [10, 0, 2, 100],
    ])
  })

  it("keeps a point where the width changes", () => {
    const s: Point[] = [
      [0, 0, 2, 100],
      [5, 0, 3, 100],
      [10, 0, 2, 100],
    ]
    expect(simplify(s, 0.25)).toHaveLength(3)
  })

  it("keeps the shape of a closed stroke", () => {
    const circle: Point[] = Array.from({ length: 33 }, (_, i) => {
      const t = (i / 32) * Math.PI * 2
      return [100 + 50 * Math.cos(t), 100 + 50 * Math.sin(t), 2, 100]
    })
    const s = simplify(circle, 0.25)
    expect(s.length).toBeGreaterThan(8)
    expect(s[0][0]).toBeCloseTo(s[s.length - 1][0])
    expect(s[0][1]).toBeCloseTo(s[s.length - 1][1])
  })

  it("keeps a corner", () => {
    const s: Point[] = [
      [0, 0, 2, 100],
      [5, 5, 2, 100],
      [10, 0, 2, 100],
    ]
    expect(simplify(s, 0.25)).toHaveLength(3)
  })
})

const SIZE = [4000, 2000]

/** 鏡頭不旋轉，放在 (0, 0, 100) 往 -z 看；兩個零件。 */
function pose(offsets: number[], cameraX = 0): number[] {
  return [1, 0, 0, -cameraX, 0, 1, 0, 0, 0, 0, 1, -100, 1000, ...offsets]
}

/** 跟 shader 一樣的投影，回傳起點的 [x, y, 半寬]。 */
function project(segs: Float32Array, at: number, p: ArrayLike<number>): number[] {
  const s = segs.subarray(at * 9, at * 9 + 9)
  const q = [0, 1, 2].map((k) => s[k] + p[OFFSETS + s[8] * 3 + k])
  const cam = [0, 1, 2].map((r) => p[r * 4] * q[0] + p[r * 4 + 1] * q[1] + p[r * 4 + 2] * q[2] + p[r * 4 + 3])
  const k = p[12] / -cam[2]
  return [SIZE[0] / 2 + cam[0] * k, SIZE[1] / 2 - cam[1] * k, s[6] * k]
}

describe("encodeFrame / decodeFrame", () => {
  const still = pose([0, 0, 0, 0, 0, 0])

  it("round-trips to 0.5px and 1/8px", () => {
    const strokes: Stroke[] = [
      { part: 0, points: [[100.24, 50.26, 2.51, 90], [3000.1, 1999.9, 9.94, 110], [12.6, 7.4, 1.06, 100]] },
      { part: 1, points: [[400, 300, 3, 50]] },
    ]
    const segs = decodeFrame(encodeFrame(strokes, 0), still, SIZE)
    expect(segs).toHaveLength(27)
    const want = [[100, 50.5, 2.5], [3000, 2000, 10], [400, 300, 3]]
    want.forEach((w, i) => project(segs, i, still).forEach((v, k) => expect(v).toBeCloseTo(w[k], 2)))
    expect(segs[26]).toBe(1)
    expect(Array.from(segs.subarray(18, 21))).toEqual(Array.from(segs.subarray(21, 24)))
  })

  it("handles negative coordinates and an empty frame", () => {
    const segs = decodeFrame(encodeFrame([{ part: 0, points: [[-20, -3, 1, 100], [-40, 6, 1, 100]] }], 0), still, SIZE)
    expect(project(segs, 0, still)[0]).toBeCloseTo(-20, 2)
    expect(decodeFrame(encodeFrame([]), still, SIZE)).toHaveLength(0)
  })

  it("moves a stroke with its own part and the camera", () => {
    const now = pose([5, 0, 0, 0, 0, 0])
    const strokes: Stroke[] = [0, 1].map((part) => ({ part, points: [[2000, 1000, 2, 100]] }))
    const segs = decodeFrame(encodeFrame(strokes), now, SIZE)
    const later = pose([8, 0, 0, 0, 0, 0], 1)
    // 深度 100、焦距 1000：一個世界單位是 10px
    expect(project(segs, 0, later)[0]).toBeCloseTo(2020, 2)
    expect(project(segs, 1, later)[0]).toBeCloseTo(1990, 2)
  })
})

describe("poseAt", () => {
  const table = Float32Array.from([0, 10, 1, 20, 2, 30, 3, 40])

  it("returns the row itself on whole frames", () => {
    expect(Array.from(poseAt(table, 4, 2))).toEqual([2, 30])
    expect(Array.from(poseAt(table, 4, 3))).toEqual([3, 40])
  })

  it("follows straight motion exactly between frames", () => {
    expect(Array.from(poseAt(table, 4, 1.5))).toEqual([1.5, 25])
  })
})

describe("packChunk / unpackChunk", () => {
  it("keeps each frame's bytes and index", () => {
    const a = encodeFrame([{ part: 0, points: [[1, 2, 3, 4]] }])
    const b = encodeFrame([{ part: 2, points: [[4, 5, 6, 7], [7, 8, 6, 7]] }])
    const out = unpackChunk(packChunk([[6, a], [300, b]]))
    expect([...out.keys()]).toEqual([6, 300])
    expect(Array.from(out.get(6)!)).toEqual(Array.from(a))
    expect(Array.from(out.get(300)!)).toEqual(Array.from(b))
  })
})

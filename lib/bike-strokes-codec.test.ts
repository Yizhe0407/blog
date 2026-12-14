import { describe, expect, it } from "vitest"

import { decodeFrame, encodeFrame, packChunk, simplify, type Stroke, unpackChunk } from "@/lib/bike-strokes-codec"

describe("simplify", () => {
  it("drops points on a straight line", () => {
    const s: Stroke = [
      [0, 0, 2],
      [5, 0, 2],
      [10, 0, 2],
    ]
    expect(simplify(s, 0.25)).toEqual([
      [0, 0, 2],
      [10, 0, 2],
    ])
  })

  it("keeps a point where the width changes", () => {
    const s: Stroke = [
      [0, 0, 2],
      [5, 0, 3],
      [10, 0, 2],
    ]
    expect(simplify(s, 0.25)).toHaveLength(3)
  })

  it("keeps the shape of a closed stroke", () => {
    const circle: Stroke = Array.from({ length: 33 }, (_, i) => {
      const t = (i / 32) * Math.PI * 2
      return [100 + 50 * Math.cos(t), 100 + 50 * Math.sin(t), 2]
    })
    const s = simplify(circle, 0.25)
    expect(s.length).toBeGreaterThan(8)
    expect(s[0][0]).toBeCloseTo(s[s.length - 1][0])
    expect(s[0][1]).toBeCloseTo(s[s.length - 1][1])
  })

  it("keeps a corner", () => {
    const s: Stroke = [
      [0, 0, 2],
      [5, 5, 2],
      [10, 0, 2],
    ]
    expect(simplify(s, 0.25)).toHaveLength(3)
  })
})

describe("encodeFrame / decodeFrame", () => {
  it("round-trips to 0.5px and 1/8px", () => {
    const strokes: Stroke[] = [
      [
        [100.24, 50.26, 2.51],
        [3000.1, 1999.9, 9.94],
        [12.6, 7.4, 1.06],
      ],
      [[400, 300, 3]],
    ]
    const segs = decodeFrame(encodeFrame(strokes, 0))
    expect(Array.from(segs)).toEqual([
      100, 50.5, 3000, 2000, 2.5, 10,
      3000, 2000, 12.5, 7.5, 10, 1,
      400, 300, 400, 300, 3, 3,
    ])
  })

  it("handles negative coordinates and an empty frame", () => {
    expect(Array.from(decodeFrame(encodeFrame([[[-20, -3, 1], [-40, 6, 1]]], 0)))).toEqual([-20, -3, -40, 6, 1, 1])
    expect(decodeFrame(encodeFrame([]))).toHaveLength(0)
  })
})

describe("packChunk / unpackChunk", () => {
  it("keeps each frame's bytes and index", () => {
    const a = encodeFrame([[[1, 2, 3]]])
    const b = encodeFrame([[[4, 5, 6], [7, 8, 6]]])
    const out = unpackChunk(packChunk([[6, a], [300, b]]))
    expect([...out.keys()]).toEqual([6, 300])
    expect(Array.from(out.get(6)!)).toEqual(Array.from(a))
    expect(Array.from(out.get(300)!)).toEqual(Array.from(b))
  })
})

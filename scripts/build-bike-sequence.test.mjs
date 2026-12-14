import { describe, expect, it } from "vitest"

import {
  cropRegion,
  cueFrame,
  keptIndices,
  formatBytes,
  formatSizeReport,
  frameIndexOf,
  inkBounds,
  anchorPoints,
  orderInputs,
  parseHexColor,
  placeCue,
  planOutputs,
  qualityFor,
  renderGeneratedModule,
  summarize,
  unionBox,
} from "./build-bike-sequence.mjs"
import { frameKey, hashedName } from "../lib/bike-files.ts"

describe("母片檔名", () => {
  it("取出序號，忽略路徑與補零", () => {
    expect(frameIndexOf("src-007.png")).toBe(7)
    expect(frameIndexOf("/tmp/x/src-71.png")).toBe(71)
    expect(frameIndexOf("src-007.json")).toBeNull()
    expect(frameIndexOf("hl-frame.png")).toBeNull()
  })

  it("依序號而非字串排序，略過其他檔案", () => {
    expect(orderInputs(["src-10.png", "idmap.png", "src-9.png", "src-000.png", "src-001.json"])).toEqual([
      "src-000.png",
      "src-9.png",
      "src-10.png",
    ])
  })
})

describe("輸出規劃", () => {
  it("檔名含格數與寬度，實際檔名在副檔名前加內容雜湊", () => {
    expect(frameKey(0, 1200)).toBe("000-1200.avif")
    expect(frameKey(71, 720, "webp")).toBe("071-720.webp")
    expect(hashedName("000-1200.avif", "3f9a2c1b")).toBe("000-1200.3f9a2c1b.avif")
  })

  it("每種寬度輸出第一格與最後一格", () => {
    expect(planOutputs("tall", 72, [720, 1080]).map((p) => p.key)).toEqual([
      "000-720.avif",
      "071-720.avif",
      "000-1080.avif",
      "071-1080.avif",
    ])
  })

  it("只留第一格與最後一格", () => {
    expect(keptIndices(72)).toEqual([0, 71])
    expect(keptIndices(1)).toEqual([0])
  })

  it("第 0 格用 poster 品質", () => {
    expect(qualityFor(0, { quality: 78, posterQuality: 90 })).toBe(90)
    expect(qualityFor(1, { quality: 78, posterQuality: 90 })).toBe(78)
  })

  it("解析色碼", () => {
    expect(parseHexColor("#f7f4ee")).toEqual({ r: 247, g: 244, b: 238, alpha: 1 })
    expect(() => parseHexColor("#fff")).toThrow()
  })
})

describe("裁切", () => {
  it("找出大於門檻的像素外框", () => {
    const data = new Uint8Array(5 * 4)
    data[1 * 5 + 2] = 200
    data[3 * 5 + 4] = 9
    data[2 * 5 + 0] = 8
    expect(inkBounds(data, 5, 4)).toEqual([2, 1, 4, 3])
    expect(inkBounds(new Uint8Array(20), 5, 4)).toBeNull()
  })

  it("合併外框、加留白並夾在畫面內", () => {
    expect(cropRegion([[10, 20, 30, 40], null, [5, 25, 50, 35]], 4, 100, 100)).toEqual({ left: 1, top: 16, width: 54, height: 29 })
    expect(cropRegion([[0, 0, 99, 99]], 8, 100, 100)).toEqual({ left: 0, top: 0, width: 100, height: 100 })
    expect(() => cropRegion([null], 4, 100, 100)).toThrow()
  })
})

describe("unionBox", () => {
  const boxes = { a: [0.1, 0.2, 0.3, 0.4], b: [0.25, 0.1, 0.5, 0.35] }

  it("合併多個零件的外框", () => {
    expect(unionBox(boxes, ["a", "b"])).toEqual([0.1, 0.1, 0.5, 0.4])
  })

  it("略過不存在的零件，全都找不到就報錯", () => {
    expect(unionBox(boxes, ["a", "nope"])).toEqual([0.1, 0.2, 0.3, 0.4])
    expect(() => unionBox(boxes, ["nope"])).toThrow()
  })
})

describe("擬聲字", () => {
  it("進度換算成影格", () => {
    expect(cueFrame(0, 72)).toBe(0)
    expect(cueFrame(1, 72)).toBe(71)
    expect(cueFrame(0.5, 72)).toBe(36)
    expect(cueFrame(2, 72)).toBe(71)
  })

  it("貼在零件中心加上位移，並夾在畫面內", () => {
    const boxes = { p: [0.4, 0.4, 0.6, 0.6] }
    expect(placeCue({ part: "p", text: "x", rotate: 5, dx: 0.1, dy: -0.1 }, boxes)).toEqual({
      text: "x",
      rotate: 5,
      x: 0.6,
      y: 0.4,
    })
    expect(placeCue({ part: "p", text: "x", rotate: 0, dx: 1, dy: 1 }, boxes)).toMatchObject({ x: 0.95, y: 0.95 })
  })
})

describe("報告與產出模組", () => {
  it("formatBytes", () => {
    expect(formatBytes(512)).toBe("0.5 KB")
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.00 MB")
  })

  it("依版型與寬度彙總", () => {
    const s = summarize([
      { layout: "wide", width: 1280, index: 0, bytes: 100 },
      { layout: "wide", width: 1280, index: 1, bytes: 50 },
      { layout: "tall", width: 720, index: 0, bytes: 70 },
    ])
    expect(s).toEqual([
      { id: "wide 1280w", count: 2, total: 150, max: 100, poster: 100, avg: 75 },
      { id: "tall 720w", count: 1, total: 70, max: 70, poster: 70, avg: 70 },
    ])
    expect(formatSizeReport(s, 100)).toContain("超出上限")
  })

  it("產出可被 TypeScript 讀的常數", () => {
    const src = renderGeneratedModule({
      frameCount: 72,
      idColors: { frame: [255, 0, 0] },
      layouts: { wide: { width: 1920 } },
    })
    expect(src).not.toContain("VERSION")
    expect(src).toContain("export const FRAME_COUNT = 72")
    expect(src).toContain('{"frame":[255,0,0]} as const')
    expect(src).toContain('"width": 1920')
  })
})

describe("anchorPoints", () => {
  const w = 60
  const h = 30
  const paint = (data, x0, y0, x1, y1, c) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * w + x) * 4)
  }

  it("離邊緣最遠的點排第一，而且只算指定顏色", () => {
    const data = new Uint8ClampedArray(w * h * 4)
    paint(data, 4, 4, 10, 26, [255, 0, 0])
    paint(data, 30, 5, 50, 25, [255, 0, 0])
    paint(data, 52, 0, 60, 30, [0, 255, 0])
    const [first] = anchorPoints(data, w, h, [255, 0, 0])
    expect(first[0] * w).toBeGreaterThan(36)
    expect(first[0] * w).toBeLessThan(44)
    expect(first[1] * h).toBeGreaterThan(11)
    expect(first[1] * h).toBeLessThan(19)
  })

  it("候選點彼此隔開，而且都落在零件內部", () => {
    const data = new Uint8ClampedArray(w * h * 4)
    paint(data, 5, 5, 55, 25, [255, 0, 0])
    const points = anchorPoints(data, w, h, [255, 0, 0], { spread: 0.1 })
    expect(points.length).toBeGreaterThan(1)
    for (const [x, y] of points) {
      expect(x * w).toBeGreaterThan(5)
      expect(x * w).toBeLessThan(55)
      expect(y * h).toBeGreaterThan(5)
      expect(y * h).toBeLessThan(25)
    }
    for (let i = 0; i < points.length; i++)
      for (let j = i + 1; j < points.length; j++) expect(Math.hypot((points[i][0] - points[j][0]) * w, (points[i][1] - points[j][1]) * h)).toBeGreaterThanOrEqual(5.99)
  })

  it("沒有這個顏色時回傳空陣列", () => {
    expect(anchorPoints(new Uint8ClampedArray(w * h * 4), w, h, [255, 0, 0])).toEqual([])
  })
})

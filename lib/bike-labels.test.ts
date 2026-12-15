import { describe, expect, it } from "vitest"

import { CELL, LEADER, type Placement, type Rect, type Stage, cellMap, layoutLabels, overlaps, placePanel } from "./bike-labels"

const W = 800
const H = 500

/** 用矩形當零件的舞台。 */
function stageOf(parts: Record<string, Rect>, avoid: Rect[] = []): Stage {
  return {
    width: W,
    height: H,
    avoid,
    owner: (x, y) => Object.entries(parts).find(([, r]) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])?.[0] ?? null,
  }
}

const center = (r: Rect) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2] as const

const parts: Record<string, Rect> = {
  a: [200, 200, 320, 300],
  b: [420, 200, 540, 300],
  c: [330, 320, 410, 380],
}
const inputs = Object.entries(parts).map(([key, r]) => ({ key, anchors: [center(r)], size: [90, 30] as const }))

function along([a, b]: [readonly [number, number], readonly [number, number]], t: number) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const
}

describe("layoutLabels：硬性條件", () => {
  const stage = stageOf(parts)
  const out = layoutLabels(inputs, stage)

  it("每個熱區都找到位置", () => {
    expect(out.map((p) => p.key)).toEqual(["a", "b", "c"])
    expect(out.some((p) => p.stuck)).toBe(false)
  })

  it("標籤不壓到零件、彼此不重疊、不超出舞台", () => {
    for (const p of out) {
      for (const r of Object.values(parts)) expect(overlaps(p.rect, r)).toBe(false)
      expect(p.rect[0]).toBeGreaterThanOrEqual(0)
      expect(p.rect[2]).toBeLessThanOrEqual(W)
      for (const q of out) if (q !== p) expect(overlaps(p.rect, q.rect)).toBe(false)
    }
  })

  it("斜線不穿過別的零件", () => {
    for (const p of out) {
      for (let t = 0; t <= 1; t += 0.02) {
        const [x, y] = along([p.anchor, p.bend], t)
        const k = stage.owner(x, y)
        expect(k === null || k === p.key).toBe(true)
      }
    }
  })

  it("避開指定的區域（導覽列、頁面文案）", () => {
    const avoid: Rect[] = [[0, 0, W, 190]]
    for (const p of layoutLabels(inputs, stageOf(parts, avoid))) expect(overlaps(p.rect, avoid[0])).toBe(false)
  })
})

describe("layoutLabels：引線樣式", () => {
  const out = layoutLabels(inputs, stageOf(parts))

  it("斜線接一段固定 px 的水平肩，所有斜線同一個角度", () => {
    const angles = out.map((p) => Math.atan2(Math.abs(p.bend[1] - p.anchor[1]), Math.abs(p.bend[0] - p.anchor[0])))
    for (const p of out) {
      expect(p.bend[1]).toBe(p.label[1])
      expect(Math.abs(p.label[0] - p.bend[0])).toBeCloseTo(LEADER.shoulder)
    }
    for (const a of angles) expect(a).toBeCloseTo(angles[0])
  })

  it("引線至少有最短長度，點才不會把線蓋掉", () => {
    for (const p of out) expect(Math.hypot(p.bend[0] - p.anchor[0], p.bend[1] - p.anchor[1])).toBeGreaterThanOrEqual(LEADER.minLength - 0.01)
  })
})

describe("layoutLabels：評分", () => {
  it("緊湊：空間夠時用最短的引線", () => {
    const [p] = layoutLabels([{ key: "a", anchors: [[400, 250]], size: [60, 20] }], stageOf({ a: [380, 230, 420, 270] }))
    expect(Math.hypot(p.bend[0] - p.anchor[0], p.bend[1] - p.anchor[1])).toBeLessThan(LEADER.minLength + LEADER.step * 2)
  })

  it("不混淆：同樣能放時選離零件邊緣最遠的點（排最前面）", () => {
    const [p] = layoutLabels(
      [{ key: "a", anchors: [[400, 250], [385, 250]], size: [60, 20] }],
      stageOf({ a: [380, 230, 420, 270] }),
    )
    expect(p.anchor).toEqual([400, 250])
  })

  it("朝外：左半邊的零件標籤放左邊，右半邊放右邊", () => {
    const out = layoutLabels(
      [
        { key: "l", anchors: [[250, 250]], size: [60, 20] },
        { key: "r", anchors: [[550, 250]], size: [60, 20] },
      ],
      stageOf({ l: [230, 230, 270, 270], r: [530, 230, 570, 270] }),
    )
    expect(out.find((p) => p.key === "l")!.side).toBe("left")
    expect(out.find((p) => p.key === "r")!.side).toBe("right")
  })

  it("朝上：上下都放得下時引線往上拉", () => {
    const [p] = layoutLabels([{ key: "a", anchors: [[400, 250]], size: [60, 20] }], stageOf({ a: [380, 230, 420, 270] }))
    expect(p.bend[1]).toBeLessThan(p.anchor[1])
  })
})

describe("cellMap", () => {
  it("縮小後只剩不到一像素的細線仍然保留", () => {
    const w = 1000
    const h = 10
    const owner = cellMap({ w, h }, (i) => (i % w === 500 ? "a" : null), 100, 1)
    expect(owner(50, 0)).toBe("a")
    expect(owner(10, 0)).toBeNull()
  })

  it("同一格有兩個不同零件時當成 ink", () => {
    const owner = cellMap({ w: 2, h: 1 }, (i) => (i === 0 ? "a" : "b"), CELL, CELL)
    expect(owner(1, 1)).toBe("ink")
  })
})

describe("cellMap：判定圖比格子粗", () => {
  it("同一個零件裡面沒有空洞", () => {
    const at = cellMap({ w: 10, h: 10 }, () => "a", 99, 99)
    for (let x = 0; x < 99; x++) for (let y = 0; y < 99; y++) expect(at(x, y)).toBe("a")
  })
})

describe("placePanel", () => {
  const p: Placement = { key: "a", side: "right", anchor: [100, 250], bend: [140, 230], label: [152, 230], rect: [152, 215, 242, 245], cost: 0 }

  it("下方有線稿時往上展開", () => {
    expect(placePanel(p, [150, 80], stageOf({ x: [150, 260, 320, 340] }), [])).toEqual({ up: true, dx: 0 })
  })

  it("寧可壓到線稿也不蓋住別的標籤", () => {
    const below: Rect = [152, 255, 300, 340]
    expect(placePanel(p, [150, 80], stageOf({ x: [100, 120, 400, 210] }), [below])).toEqual({ up: true, dx: 0 })
  })

  it("上方會超出舞台時往下展開", () => {
    const top: Placement = { ...p, label: [152, 40], rect: [152, 25, 242, 55] }
    expect(placePanel(top, [150, 80], stageOf({}), [])).toEqual({ up: false, dx: 0 })
  })

  const near: Placement = { ...p, label: [152, 130], rect: [152, 115, 242, 145] }

  it("上方碰到導覽列時往旁邊讓開，不往下蓋住零件", () => {
    const stage = stageOf({ x: [150, 150, 320, 240] }, [[60, 10, 180, 70]])
    expect(placePanel(near, [150, 80], stage, [])).toEqual({ up: true, dx: 36 })
  })

  it("讓不開導覽列時往下展開，寧可壓到線稿", () => {
    const stage = stageOf({ x: [150, 150, 320, 240] }, [[0, 10, 600, 70]])
    expect(placePanel(near, [150, 80], stage, [])).toEqual({ up: false, dx: 0 })
  })
})

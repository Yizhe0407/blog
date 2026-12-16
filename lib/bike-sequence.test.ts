import { describe, expect, it } from "vitest"

import { FRAME_COUNT, LAYOUTS } from "@/lib/bike-sequence.generated"
import {
  approach,
  colorToHotspot,
  cropStyle,
  crossedCues,
  EXPLODE_END,
  LABELS_END,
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
  sectionProgress,
} from "@/lib/bike-sequence"

describe("資產路徑", () => {
  const name = /^https:\/\/img\.yizhe\.dev\/hero\/bike\/(wide|tall)\/[\w-]+\.[0-9a-f]{8}\.(avif|webp|png)$/

  it("指到 R2 上帶內容雜湊的檔，第一格與最後一格有 AVIF 與 WebP", () => {
    for (const i of [0, FRAME_COUNT - 1]) {
      for (const w of LAYOUTS.tall.widths) {
        expect(frameSrc("tall", i, w)).toMatch(name)
        expect(frameSrc("tall", i, w, "webp")).toMatch(/\.webp$/)
      }
    }
  })

  it("srcset 依產出模組的寬度由小到大", () => {
    expect(frameSrcSet("wide", 0, "webp")).toBe(LAYOUTS.wide.widths.map((w) => `${frameSrc("wide", 0, w, "webp")} ${w}w`).join(", "))
  })

  it("高亮圖與判定圖", () => {
    expect(highlightSrc("tall", "saddle", 720)).toMatch(name)
    expect(idmapSrc("wide")).toMatch(name)
  })

  it("裁切範圍換成百分比定位", () => {
    const [x0, y0, x1] = LAYOUTS.wide.crop
    const c = cropStyle("wide")
    expect(c.left).toBe(`${Math.round(x0 * 1e4) / 100}%`)
    expect(c.top).toBe(`${Math.round(y0 * 1e4) / 100}%`)
    expect(Number.parseFloat(c.width)).toBeCloseTo((x1 - x0) * 100, 1)
  })
})

describe("pickWidth", () => {
  const widths = [720, 1080]

  it("挑最小的夠用寬度", () => {
    expect(pickWidth(widths, 390, 1)).toBe(720)
    expect(pickWidth(widths, 390, 2)).toBe(1080)
  })

  it("都不夠就給最大的", () => {
    expect(pickWidth(widths, 390, 3)).toBe(1080)
  })

  it("像素密度小於 1 時當 1 算", () => {
    expect(pickWidth(widths, 700, 0.5)).toBe(720)
  })
})

describe("sectionProgress", () => {
  it("頂端是 0、捲完是 1、超出會夾住", () => {
    expect(sectionProgress(0, 3000, 1000)).toBe(0)
    expect(sectionProgress(-1000, 3000, 1000)).toBe(0.5)
    expect(sectionProgress(-2000, 3000, 1000)).toBe(1)
    expect(sectionProgress(-9000, 3000, 1000)).toBe(1)
    expect(sectionProgress(500, 3000, 1000)).toBe(0)
  })

  it("沒有可捲距離時是 0", () => {
    expect(sectionProgress(-100, 800, 1000)).toBe(0)
  })

  it("不會回傳 -0", () => {
    expect(Object.is(sectionProgress(0, 3000, 1000), 0)).toBe(true)
  })
})

describe("explodeProgress", () => {
  it("在 end 之前拆完，之後維持 1", () => {
    expect(explodeProgress(0, 0.5)).toBe(0)
    expect(explodeProgress(0.25, 0.5)).toBe(0.5)
    expect(explodeProgress(0.5, 0.5)).toBe(1)
    expect(explodeProgress(0.9, 0.5)).toBe(1)
  })
})

describe("labelProgress", () => {
  it("拆完才開始，捲到底之前就出完", () => {
    expect(labelProgress(0)).toBe(0)
    expect(labelProgress(EXPLODE_END)).toBe(0)
    expect(labelProgress((EXPLODE_END + LABELS_END) / 2)).toBeCloseTo(0.5)
    expect(labelProgress(LABELS_END)).toBe(1)
    expect(labelProgress(1)).toBe(1)
  })
})

describe("progressToFrame", () => {
  it("對應到 0..count-1", () => {
    expect(progressToFrame(0, 72)).toBe(0)
    expect(progressToFrame(1, 72)).toBe(71)
    expect(progressToFrame(0.5, 72)).toBe(35.5)
    expect(progressToFrame(-1, 72)).toBe(0)
    expect(progressToFrame(Number.NaN, 72)).toBe(0)
  })

  it("只有一格時永遠是 0", () => {
    expect(progressToFrame(0.7, 1)).toBe(0)
  })

  it("預設用產出模組的影格數", () => {
    expect(progressToFrame(1)).toBe(FRAME_COUNT - 1)
  })
})

describe("nearestAvailable", () => {
  it("沒有可用影格時回傳 null", () => {
    expect(nearestAvailable(3, new Set())).toBeNull()
  })

  it("目標在就直接用", () => {
    expect(nearestAvailable(3, new Set([0, 3, 6]))).toBe(3)
  })

  it("等距時取較小的索引，與插入順序無關", () => {
    expect(nearestAvailable(3, new Set([6, 0]))).toBe(0)
    expect(nearestAvailable(3, new Set([0, 6]))).toBe(0)
  })
})

describe("approach", () => {
  it("往目標靠近但不超過", () => {
    expect(approach(0, 10, 16)).toBeGreaterThan(0)
    expect(approach(0, 10, 1000)).toBe(10)
    expect(approach(10, 0, 16)).toBeLessThan(10)
    expect(approach(40, 40, 16)).toBe(40)
  })

  it("60Hz 與 120Hz 走的距離一樣", () => {
    expect(approach(approach(0, 71, 8), 71, 8)).toBeCloseTo(approach(0, 71, 16))
  })

  it("一秒內從頭追到尾，而且剛好停在目標", () => {
    let cur = 0
    for (let ms = 0; ms < 1000; ms += 16) cur = approach(cur, 71, 16)
    expect(cur).toBe(71)
  })
})

describe("crossedCues", () => {
  const cues = [{ frame: 9 }, { frame: 26 }, { frame: 43 }]

  it("往下捲經過的會觸發", () => {
    expect(crossedCues(0, 30, cues)).toEqual([0, 1])
  })

  it("往回捲也會觸發", () => {
    expect(crossedCues(50, 20, cues)).toEqual([1, 2])
  })

  it("停在原地不觸發，剛好停在觸發格算進去一次", () => {
    expect(crossedCues(9, 9, cues)).toEqual([])
    expect(crossedCues(8, 9, cues)).toEqual([0])
    expect(crossedCues(9, 10, cues)).toEqual([])
  })
})

describe("colorToHotspot", () => {
  it("透明是背景", () => {
    expect(colorToHotspot(0, 0, 0, 0)).toBe("background")
  })

  it("純色對應熱區，容忍縮圖造成的小偏差", () => {
    expect(colorToHotspot(255, 0, 0, 255)).toBe("frame")
    expect(colorToHotspot(1, 254, 1, 255)).toBe("wheels")
  })

  it("黑色是擋在前面的其他零件", () => {
    expect(colorToHotspot(0, 0, 0, 255)).toBeNull()
  })
})

describe("nearHit", () => {
  // 10×1 的判定圖：x=2 是車架（紅），x=7 是擋在前面的黑色零件，其餘透明
  const w = 10
  const data = new Uint8ClampedArray(w * 4)
  data.set([255, 0, 0, 255], 2 * 4)
  data.set([0, 0, 0, 255], 7 * 4)
  const map = { data, w, h: 1 }

  it("半徑內有零件就算點到", () => {
    expect(nearHit(map, 4, 0, 2)).toBe("frame")
    expect(nearHit(map, 0, 0, 2)).toBe("frame")
  })

  it("超出半徑不算", () => {
    expect(nearHit(map, 5, 0, 2)).toBeNull()
  })

  it("黑色的遮擋零件不算熱區", () => {
    expect(nearHit(map, 8, 0, 2)).toBeNull()
  })

  it("取最近的零件", () => {
    const two = new Uint8ClampedArray(w * 4)
    two.set([255, 0, 0, 255], 1 * 4)
    two.set([0, 255, 0, 255], 4 * 4)
    expect(nearHit({ data: two, w, h: 1 }, 3, 0, 3)).toBe("wheels")
  })
})

/**
 * 首頁 Hero 的標籤擺位，在瀏覽器量好每個標籤的實際大小後才算，單位都是舞台 px。
 *
 * 規則照外部標籤（external labeling）的慣例：
 * - 硬性條件：標籤不壓線稿、不互相重疊、不蓋到頁面文案與導覽列；引線不交叉、不穿過別的零件。
 * - 評分（越低越好）：引線短（緊湊）、點離零件邊緣遠（不混淆）、標籤朝車子外側、引線朝上。
 * 引線是一段斜線接一小段水平的肩，所有斜線同一個角度。
 */

export type Point = readonly [number, number]
export type Rect = readonly [number, number, number, number]
export type Side = "left" | "right"

export interface LabelInput {
  key: string
  /** 引線可以落的點，越前面離零件邊緣越遠。 */
  anchors: readonly Point[]
  size: readonly [number, number]
}

export interface Placement {
  key: string
  side: Side
  anchor: Point
  bend: Point
  label: Point
  rect: Rect
  cost: number
  stuck?: boolean
}

export interface Stage {
  width: number
  height: number
  /** 該點屬於哪個熱區，其他零件回傳 "ink"，紙底回傳 null。 */
  owner: (x: number, y: number) => string | null
  avoid?: readonly Rect[]
}

export const LEADER = {
  shoulder: 12,
  /** 點的半徑約 7px，再短就只看得到點 */
  minLength: 36,
  step: 8,
  gap: 8,
  angles: [30, 45, 60],
}

/** 判定格的邊長（px），取樣也照這個間距，細線才不會從取樣點之間漏掉。 */
export const CELL = 3

export const WEIGHT = { length: 1, unclear: 0.05, inward: 0.08, down: 0.03 }

export function layoutLabels(inputs: readonly LabelInput[], stage: Stage): Placement[] {
  const centerX = mean(inputs.flatMap((s) => s.anchors.slice(0, 1).map((a) => a[0]))) || stage.width / 2
  let best: Placement[] = []
  let total = Infinity
  for (const angle of LEADER.angles) {
    // 小標籤可選的位置多，大的先挑；有哪個被擠到沒地方，就把它挪到最前面重排
    let order = [...inputs].sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])
    for (let tries = 0; tries < inputs.length; tries++) {
      const run = place(order, stage, (angle * Math.PI) / 180, centerX)
      const cost = run.reduce((sum, p) => sum + p.cost, 0)
      if (cost < total) {
        total = cost
        best = run
      }
      const stuck = run.find((p) => p.stuck)
      if (!stuck) break
      order = [...order.filter((s) => s.key === stuck.key), ...order.filter((s) => s.key !== stuck.key)]
    }
  }
  return inputs.map((s) => best.find((p) => p.key === s.key)!)
}

function place(inputs: readonly LabelInput[], stage: Stage, angle: number, centerX: number): Placement[] {
  const placed: Placement[] = []
  const diag = Math.hypot(stage.width, stage.height)
  const maxLength = Math.min(stage.width, stage.height) * 0.45
  for (const { key, anchors, size } of inputs) {
    let best: Placement | null = null
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i]
      const unclear = anchors.length > 1 ? i / (anchors.length - 1) : 0
      for (let len = LEADER.minLength; len <= maxLength; len += LEADER.step) {
        if (best && (len / diag) * WEIGHT.length > best.cost) break
        for (const side of ["left", "right"] as const) {
          for (const up of [true, false]) {
            const dir = side === "left" ? -1 : 1
            const bend: Point = [anchor[0] + dir * len * Math.cos(angle), anchor[1] + (up ? -1 : 1) * len * Math.sin(angle)]
            const label: Point = [bend[0] + dir * LEADER.shoulder, bend[1]]
            const rect = labelRect(side, label, size)
            const inward = (side === "left") !== (anchor[0] < centerX)
            const cost =
              (len / diag) * WEIGHT.length +
              unclear * WEIGHT.unclear +
              (inward ? WEIGHT.inward : 0) +
              (up ? 0 : WEIGHT.down)
            if (best && cost >= best.cost) continue
            const c: Placement = { key, side, anchor, bend, label, rect, cost }
            if (!fits(c, stage, placed)) continue
            best = c
          }
        }
      }
    }
    placed.push(best ?? fallback(key, anchors[0], size, stage, placed))
  }
  return placed
}

export function labelRect(side: Side, [x, y]: Point, [w, h]: readonly [number, number]): Rect {
  return side === "left" ? [x - w, y - h / 2, x, y + h / 2] : [x, y - h / 2, x + w, y + h / 2]
}

function fits(c: Placement, stage: Stage, placed: readonly Placement[]): boolean {
  const g = LEADER.gap
  const [x0, y0, x1, y1] = c.rect
  if (x0 < g || y0 < g || x1 > stage.width - g || y1 > stage.height - g) return false
  if (placed.some((p) => overlaps(p.rect, c.rect, g))) return false
  if (stage.avoid?.some((r) => overlaps(r, c.rect, g))) return false
  if (inked(stage, pad(c.rect, g))) return false
  if (placed.some((p) => crosses(p, c) || hitsRect(p.rect, c) || hitsRect(c.rect, p))) return false
  return !blocked(stage, c)
}

export const overlaps = (a: Rect, b: Rect, gap = 0) => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap

const pad = (r: Rect, g: number): Rect => [r[0] - g, r[1] - g, r[2] + g, r[3] + g]

/** 範圍內壓到線稿的格數。 */
export function inked(stage: Pick<Stage, "owner">, [x0, y0, x1, y1]: Rect): number {
  let n = 0
  for (let x = x0; x <= x1 + CELL; x += CELL) {
    for (let y = y0; y <= y1 + CELL; y += CELL) if (stage.owner(Math.min(x, x1), Math.min(y, y1))) n++
  }
  return n
}

/**
 * 把判定圖彙整成舞台上 CELL px 一格的格子。格子裡只要有零件就算有，所以縮小後只剩不到一像素的鏈條也不會消失；
 * 同一格有兩個不同的零件就當成 "ink"，引線不會從兩個零件的交界穿過去。
 * kind 把判定圖的一個像素分類成熱區、"ink" 或 null（紙底）。
 */
export function cellMap(
  map: { w: number; h: number },
  kind: (i: number) => string | null,
  width: number,
  height: number,
): (x: number, y: number) => string | null {
  const gw = Math.ceil(width / CELL)
  const gh = Math.ceil(height / CELL)
  const grid: (string | null)[] = new Array(gw * gh).fill(null)
  const sx = width / map.w / CELL
  const sy = height / map.h / CELL
  // 第 i 個像素占哪幾格：到下一個像素的起點為止，判定圖比格子粗時才不會留下空洞
  const span = (i: number, scale: number, max: number) => {
    const from = Math.min(max - 1, Math.floor(i * scale))
    return [from, Math.min(max - 1, Math.max(from, Math.floor((i + 1) * scale) - 1))]
  }
  for (let y = 0; y < map.h; y++) {
    const [top, bottom] = span(y, sy, gh)
    for (let x = 0; x < map.w; x++) {
      const k = kind(y * map.w + x)
      if (!k) continue
      const [left, right] = span(x, sx, gw)
      for (let gy = top; gy <= bottom; gy++) {
        for (let gx = left; gx <= right; gx++) {
          const g = gy * gw + gx
          grid[g] = grid[g] === null || grid[g] === k ? k : "ink"
        }
      }
    }
  }
  return (x, y) => {
    const gx = Math.floor(x / CELL)
    const gy = Math.floor(y / CELL)
    return gx < 0 || gy < 0 || gx >= gw || gy >= gh ? null : grid[gy * gw + gx]
  }
}

/** 斜線壓到別的零件就不行；離開自己零件後又穿回來也不行。 */
function blocked(stage: Stage, { key, anchor, bend }: Placement): boolean {
  const steps = Math.ceil(Math.hypot(bend[0] - anchor[0], bend[1] - anchor[1]) / (CELL / 2))
  let left = false
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const k = stage.owner(anchor[0] + (bend[0] - anchor[0]) * t, anchor[1] + (bend[1] - anchor[1]) * t)
    if (k && k !== key) return true
    if (!k) left = true
    else if (left) return true
  }
  return false
}

const segs = (l: Placement): [Point, Point][] => [
  [l.anchor, l.bend],
  [l.bend, l.label],
]

function crosses(p: Placement, q: Placement) {
  return segs(p).some(([a, b]) => segs(q).some(([c, d]) => intersect(a, b, c, d)))
}

function hitsRect(rect: Rect, l: Placement) {
  return segs(l).some(([a, b]) => {
    for (let t = 0; t <= 1; t += 0.05) {
      const x = a[0] + (b[0] - a[0]) * t
      const y = a[1] + (b[1] - a[1]) * t
      if (x > rect[0] && x < rect[2] && y > rect[1] && y < rect[3]) return true
    }
    return false
  })
}

function intersect(a: Point, b: Point, c: Point, d: Point) {
  const cross = (o: Point, p: Point, q: Point) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0
}

/** 找不到好位置時貼著畫面邊緣放，至少不和別的標籤重疊。 */
function fallback(key: string, anchor: Point, size: readonly [number, number], stage: Stage, placed: readonly Placement[]): Placement {
  const side: Side = anchor[0] < stage.width / 2 ? "left" : "right"
  const x = side === "left" ? LEADER.gap + size[0] : stage.width - LEADER.gap - size[0]
  let y = Math.min(Math.max(anchor[1], size[1]), stage.height - size[1])
  while (placed.some((p) => overlaps(p.rect, labelRect(side, [x, y], size), LEADER.gap)) && y < stage.height - size[1]) y += size[1] / 2
  return { key, side, anchor, bend: [x, y], label: [x, y], rect: labelRect(side, [x, y], size), cost: 10, stuck: true }
}

/**
 * 展開的說明框放在標籤上方或下方，預設和標籤的內側邊對齊；撞到導覽列、文案或別的標籤時可以左右平移 dx 讓開，但不離開標籤。
 * 挑被擋住、蓋住別的標籤、壓到線稿比較少的；都一樣好就放下方、不平移。
 */
export function placePanel(p: Placement, [w, h]: readonly [number, number], stage: Stage, others: readonly Rect[]): { up: boolean; dx: number } {
  const g = LEADER.gap
  const avoid = stage.avoid ?? []
  const x0 = p.side === "left" ? p.rect[2] - w : p.rect[0]
  const touches = (dx: number) => x0 + dx < p.rect[2] && x0 + dx + w > p.rect[0]
  const shifts = [0, ...[...avoid, ...others].flatMap((r) => [r[2] + g - x0, r[0] - g - w - x0]).filter(touches)]
  let best = { up: false, dx: 0 }
  let least = Infinity
  for (const dx of shifts) {
    for (const up of [false, true]) {
      const y0 = up ? p.rect[1] - g - h : p.rect[3] + g
      const r: Rect = [x0 + dx, y0, x0 + dx + w, y0 + h]
      // 超出舞台或被導覽列蓋住就看不到，最糟；其次是蓋住別的標籤，壓到線稿只是暫時擋住車子
      const hidden = r[0] < 0 || r[1] < 0 || r[2] > stage.width || r[3] > stage.height || avoid.some((o) => overlaps(o, r))
      const covered = others.filter((o) => overlaps(o, r)).length
      const score = (hidden ? 1e9 : 0) + covered * 1e6 + inked(stage, r)
      if (score < least) {
        least = score
        best = { up, dx }
      }
    }
  }
  return best
}

function mean(xs: number[]) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0
}

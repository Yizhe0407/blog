/**
 * 線稿筆畫的二進位格式。出圖腳本產生、前端解碼都用這一份，所以不匯入任何東西，
 * 讓 Node 可以直接執行（scripts/build-bike-strokes.mjs）。
 *
 * 一格 = 四段 varint 串流的長度，接著四段串流：
 *   counts：筆畫數，接著每筆的點數
 *   x、y：座標 ×2（0.5px）後的差值，zigzag
 *   r：半寬 ×8 後的差值，zigzag
 * 差值在每一筆開頭歸零。四種數字分開放，壓縮率比交錯放好約 15%。
 *
 * 一包 = 格數，接著每格的 [索引, 位元組數]，再接各格內容。
 */

export type Point = [x: number, y: number, r: number]
export type Stroke = Point[]

const XY = 2
const R = 8

/** Douglas–Peucker，粗細變化超過 0.3px 的點一律保留。 */
export function simplify(points: Stroke, tol: number): Stroke {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay, ar] = points[a]
    const [bx, by] = points[b]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy)
    let far = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const [x, y, r] = points[i]
      // 封閉筆畫頭尾重合，沒有線可以量，改量到端點的距離
      const off = len > 1e-6 ? Math.abs((x - ax) * dy - (y - ay) * dx) / len : Math.hypot(x - ax, y - ay)
      const d = Math.abs(r - ar) > 0.3 ? Infinity : off
      if (d > far) {
        far = d
        at = i
      }
    }
    if (far > tol) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

class Writer {
  bytes: number[] = []
  uint(n: number) {
    while (n > 127) {
      this.bytes.push((n & 127) | 128)
      n = Math.floor(n / 128)
    }
    this.bytes.push(n)
  }
  int(n: number) {
    this.uint(n >= 0 ? n * 2 : -n * 2 - 1)
  }
}

class Reader {
  bytes: Uint8Array
  at: number
  constructor(bytes: Uint8Array, start = 0) {
    this.bytes = bytes
    this.at = start
  }
  uint() {
    let n = 0
    let mul = 1
    for (;;) {
      const b = this.bytes[this.at++]
      n += (b & 127) * mul
      if (b < 128) return n
      mul *= 128
    }
  }
  int() {
    const n = this.uint()
    return n % 2 ? -(n + 1) / 2 : n / 2
  }
}

export function encodeFrame(strokes: Stroke[], tol = 0.25): Uint8Array {
  const counts = new Writer()
  const xs = new Writer()
  const ys = new Writer()
  const rs = new Writer()
  counts.uint(strokes.length)
  for (const raw of strokes) {
    const s = simplify(raw, tol)
    counts.uint(s.length)
    let px = 0
    let py = 0
    let pr = 0
    for (const [x, y, r] of s) {
      const X = Math.round(x * XY)
      const Y = Math.round(y * XY)
      const Rr = Math.round(r * R)
      xs.int(X - px)
      ys.int(Y - py)
      rs.int(Rr - pr)
      px = X
      py = Y
      pr = Rr
    }
  }
  const head = new Writer()
  for (const w of [counts, xs, ys, rs]) head.uint(w.bytes.length)
  return Uint8Array.from([...head.bytes, ...counts.bytes, ...xs.bytes, ...ys.bytes, ...rs.bytes])
}

/** 解成 WebGL 用的線段：每段 [x0, y0, x1, y1, r0, r1]，單位是出圖像素。單點的筆畫變成一個圓點。 */
export function decodeFrame(bytes: Uint8Array): Float32Array {
  const head = new Reader(bytes)
  const lens = [head.uint(), head.uint(), head.uint(), head.uint()]
  let at = head.at
  const starts = lens.map((l) => {
    const s = at
    at += l
    return s
  })
  const counts = new Reader(bytes, starts[0])
  const xs = new Reader(bytes, starts[1])
  const ys = new Reader(bytes, starts[2])
  const rs = new Reader(bytes, starts[3])
  const n = counts.uint()
  const sizes: number[] = []
  let segs = 0
  for (let i = 0; i < n; i++) {
    const c = counts.uint()
    sizes.push(c)
    segs += Math.max(1, c - 1)
  }
  const out = new Float32Array(segs * 6)
  let o = 0
  for (const c of sizes) {
    let X = 0
    let Y = 0
    let Rr = 0
    let lx = 0
    let ly = 0
    let lr = 0
    for (let j = 0; j < c; j++) {
      X += xs.int()
      Y += ys.int()
      Rr += rs.int()
      const x = X / XY
      const y = Y / XY
      const r = Rr / R
      if (j > 0 || c === 1) {
        out.set(c === 1 ? [x, y, x, y, r, r] : [lx, ly, x, y, lr, r], o)
        o += 6
      }
      lx = x
      ly = y
      lr = r
    }
  }
  return out
}

export function packChunk(frames: [index: number, bytes: Uint8Array][]): Uint8Array {
  const head = new Writer()
  head.uint(frames.length)
  for (const [index, bytes] of frames) {
    head.uint(index)
    head.uint(bytes.length)
  }
  const out = new Uint8Array(head.bytes.length + frames.reduce((a, [, b]) => a + b.length, 0))
  out.set(head.bytes)
  let at = head.bytes.length
  for (const [, bytes] of frames) {
    out.set(bytes, at)
    at += bytes.length
  }
  return out
}

export function unpackChunk(bytes: Uint8Array): Map<number, Uint8Array> {
  const r = new Reader(bytes)
  const n = r.uint()
  const list: [number, number][] = []
  for (let i = 0; i < n; i++) list.push([r.uint(), r.uint()])
  const out = new Map<number, Uint8Array>()
  let at = r.at
  for (const [index, len] of list) {
    out.set(index, bytes.subarray(at, at + len))
    at += len
  }
  return out
}

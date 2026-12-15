/**
 * 線稿筆畫的二進位格式，與把筆畫還原成 3D 的計算。出圖腳本產生、前端解碼都用這一份，所以不匯入任何東西，
 * 讓 Node 可以直接執行（scripts/build-bike-strokes.mjs）。
 *
 * 一格 = 六段 varint 串流的長度，接著六段串流：
 *   counts：筆畫數，接著每筆的點數
 *   parts：每筆所屬的零件編號
 *   x、y：座標 ×2（0.5px）後的差值，zigzag
 *   r：半寬 ×8 後的差值，zigzag
 *   z：離鏡頭的深度 ×8 後的差值，zigzag
 * 差值在每一筆開頭歸零。各種數字分開放，壓縮率比交錯放好約 15%。
 *
 * 一包 = 格數，接著每格的 [索引, 位元組數]，再接各格內容。
 *
 * 姿勢表（poses.bin）= 每格一列 Float32：世界座標轉鏡頭座標的 3×4 矩陣、焦距（出圖像素）、每個零件的位移 xyz。
 * 零件拆開時只有平移，所以筆畫減掉當格的位移後，換上任意時間點的位移與鏡頭就是那一刻的線稿。
 */

export type Point = [x: number, y: number, r: number, z: number]
export type Stroke = { part: number; points: Point[] }

const XY = 2
const R = 8
const Z = 8

/** 零件數上限，shader 的陣列大小要寫死。 */
export const MAX_PARTS = 32
export const FOCAL = 12
export const OFFSETS = 13

/** Douglas–Peucker，粗細變化超過 0.3px 的點一律保留。 */
export function simplify(points: Point[], tol: number): Point[] {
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
  const parts = new Writer()
  const scales = [XY, XY, R, Z]
  const axes = scales.map(() => new Writer())
  counts.uint(strokes.length)
  for (const { part, points } of strokes) {
    const s = simplify(points, tol)
    counts.uint(s.length)
    parts.uint(part)
    const prev = [0, 0, 0, 0]
    for (const p of s) {
      scales.forEach((scale, k) => {
        const v = Math.round(p[k] * scale)
        axes[k].int(v - prev[k])
        prev[k] = v
      })
    }
  }
  const streams = [counts, parts, ...axes]
  const head = new Writer()
  for (const w of streams) head.uint(w.bytes.length)
  return Uint8Array.from([head, ...streams].flatMap((w) => w.bytes))
}

/**
 * 解成 WebGL 用的線段：每段 [起點 xyz, 終點 xyz, 兩端半寬, 零件編號]，單位是 Blender 的世界單位，
 * 座標是零件還沒拆開時的位置。pose 是這一格的姿勢，size 是出圖尺寸。單點的筆畫變成一個圓點。
 */
export function decodeFrame(bytes: Uint8Array, pose: ArrayLike<number>, size: readonly number[]): Float32Array {
  const head = new Reader(bytes)
  const lens = Array.from({ length: 6 }, () => head.uint())
  let at = head.at
  const [counts, parts, xs, ys, rs, zs] = lens.map((l) => {
    const r = new Reader(bytes, at)
    at += l
    return r
  })
  const n = counts.uint()
  const sizes: number[] = []
  let segs = 0
  for (let i = 0; i < n; i++) {
    const c = counts.uint()
    sizes.push(c)
    segs += Math.max(1, c - 1)
  }
  const out = new Float32Array(segs * 9)
  const focal = pose[FOCAL]
  let o = 0
  for (const c of sizes) {
    const part = parts.uint()
    const shift = OFFSETS + part * 3
    let X = 0
    let Y = 0
    let Rr = 0
    let D = 0
    let lx = 0
    let ly = 0
    let lz = 0
    let lr = 0
    for (let j = 0; j < c; j++) {
      X += xs.int()
      Y += ys.int()
      Rr += rs.int()
      D += zs.int()
      const depth = D / Z
      // 鏡頭座標減掉平移後，乘上旋轉矩陣的轉置就回到世界座標
      const cx = ((X / XY - size[0] / 2) * depth) / focal - pose[3]
      const cy = ((size[1] / 2 - Y / XY) * depth) / focal - pose[7]
      const cz = -depth - pose[11]
      const x = pose[0] * cx + pose[4] * cy + pose[8] * cz - pose[shift]
      const y = pose[1] * cx + pose[5] * cy + pose[9] * cz - pose[shift + 1]
      const z = pose[2] * cx + pose[6] * cy + pose[10] * cz - pose[shift + 2]
      const r = ((Rr / R) * depth) / focal
      if (j > 0 || c === 1) {
        out.set(c === 1 ? [x, y, z, x, y, z, r, r, part] : [lx, ly, lz, x, y, z, lr, r, part], o)
        o += 9
      }
      lx = x
      ly = y
      lz = z
      lr = r
    }
  }
  return out
}

/** 世界座標投影到出圖座標，跟 shader 的 project 同一個算法。第三個值是這個深度下一個世界單位等於幾個出圖像素。 */
export function project(pose: ArrayLike<number>, part: number, x: number, y: number, z: number, size: readonly number[]): [number, number, number] {
  const shift = OFFSETS + part * 3
  const X = x + pose[shift]
  const Y = y + pose[shift + 1]
  const Z = z + pose[shift + 2]
  const s = -pose[FOCAL] / (pose[8] * X + pose[9] * Y + pose[10] * Z + pose[11])
  return [
    size[0] / 2 + (pose[0] * X + pose[1] * Y + pose[2] * Z + pose[3]) * s,
    size[1] / 2 - (pose[4] * X + pose[5] * Y + pose[6] * Z + pose[7]) * s,
    s,
  ]
}

/** 任意時間點（可以是小數格）的姿勢，用 Catmull-Rom 內插；整數格就是原本那一列。 */
export function poseAt(poses: Float32Array, count: number, t: number): Float32Array {
  const width = poses.length / count
  const i = Math.min(count - 1, Math.max(0, Math.floor(t)))
  const u = t - i
  const row = (k: number) => Math.min(count - 1, Math.max(0, k)) * width
  const [p, a, b, n] = [row(i - 1), row(i), row(i + 1), row(i + 2)]
  const out = new Float32Array(width)
  for (let k = 0; k < width; k++) {
    const [w, x, y, z] = [poses[p + k], poses[a + k], poses[b + k], poses[n + k]]
    out[k] = x + 0.5 * u * (y - w + u * (2 * w - 5 * x + 4 * y - z + u * (3 * (x - y) + z - w)))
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

export const unpackBase64 = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0))

/** 遮擋圖（一格一位元，base64）攤成一格一個位元組，給貼圖用；255 是被擋住。 */
export function unpackMask(data: string): Uint8Array {
  const bits = unpackBase64(data)
  return Uint8Array.from({ length: bits.length * 8 }, (_, i) => ((bits[i >> 3] >> (i & 7)) & 1) * 255)
}

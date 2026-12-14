/**
 * 把 render-bike-frames.py 的 PNG 母片轉成首頁要用的圖，並產生前端用的資料模組。
 *
 *   node scripts/build-bike-sequence.mjs --in DIR --out DIR
 *
 * --in 底下要有 wide/ 與 tall/，各含 src-NNN.png、src-NNN.json、hl-<key>.png、idmap.png、focus.png。
 *
 * 裁切範圍取「整段動畫裡出現過墨線的範圍」，空白的紙底不用下載也不用解碼；寬度指裁切後的寬度。
 * 動畫由筆畫重畫，這裡只輸出第一格（poster）與最後一格（不播動畫時的靜態圖），各有 AVIF 與 WebP 備援。
 * 輸出到 --out/<版面>/，檔名帶內容雜湊（lib/bike-files.ts），由 bake-bike.mjs 上傳 R2。
 *
 * 參數：
 *   --widths-wide 1200,1800,2400   桌機序列寬度
 *   --widths-tall 720,1080,1440    手機序列寬度
 *   --quality 62              序列影格品質（AVIF）
 *   --poster-quality 72       第 0 格是 LCP 元素，會被盯著看，品質給高一點
 *   --background #f7f4ee      壓平底色。保留 alpha 實測體積會變 2.5 倍
 *   --max-bytes N             單一序列的總量上限，超過以非零碼結束
 *   --no-emit-module          不寫 lib/bike-sequence.generated.ts
 */

import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import sharp from "sharp"

import { frameKey, hashedName, highlightKey } from "../lib/bike-files.ts"

const LOG = "[build-bike]"
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const GENERATED_MODULE = path.join(REPO_ROOT, "lib", "bike-sequence.generated.ts")
const HOTSPOTS_FILE = path.join(REPO_ROOT, "scripts", "bike-hotspots.json")
const LAYOUTS = ["wide", "tall"]
const IDMAP_WIDTH = { wide: 480, tall: 270 }
const CROP_PAD = 8

// ── 純函式 ───────────────────────────────────────────────────────────────

export function frameIndexOf(filename) {
  const m = /^src-(\d+)\.png$/i.exec(path.basename(filename))
  return m ? Number.parseInt(m[1], 10) : null
}

export function orderInputs(filenames) {
  return filenames
    .map((name) => ({ name, index: frameIndexOf(name) }))
    .filter((entry) => entry.index !== null)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.name)
}

/** 寫到 dir 底下，檔名帶內容雜湊；回傳實際檔名。 */
export async function writeHashed(dir, key, buf) {
  const name = hashedName(key, createHash("sha256").update(buf).digest("hex").slice(0, 8))
  await writeFile(path.join(dir, name), buf)
  return name
}

/** 單一通道 raw 資料中大於門檻的像素外框 [x0, y0, x1, y1]（含），全空回傳 null。 */
export function inkBounds(data, width, height, threshold = 8) {
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      if (data[row + x] > threshold) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  return x1 < 0 ? null : [x0, y0, x1, y1]
}

/** 合併多個外框、加上留白並夾在畫面內，回傳 sharp extract 用的區域。 */
export function cropRegion(boxes, pad, width, height) {
  const found = boxes.filter(Boolean)
  if (found.length === 0) throw new Error("所有影格都是空的")
  const left = Math.max(0, Math.min(...found.map((b) => b[0])) - pad)
  const top = Math.max(0, Math.min(...found.map((b) => b[1])) - pad)
  const right = Math.min(width - 1, Math.max(...found.map((b) => b[2])) + pad)
  const bottom = Math.min(height - 1, Math.max(...found.map((b) => b[3])) + pad)
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/** 網站只用第 0 格（poster）與最後一格（不播動畫時的靜態圖），動畫本身由筆畫重畫。 */
export function planOutputs(layout, count, widths) {
  const plan = []
  for (const width of widths) {
    for (const index of keptIndices(count)) {
      plan.push({ layout, index, width, key: frameKey(index, width) })
    }
  }
  return plan
}

export function keptIndices(count) {
  return count > 1 ? [0, count - 1] : [0]
}

export function qualityFor(index, { quality, posterQuality }) {
  return index === 0 ? posterQuality : quality
}

export function parseHexColor(hex) {
  const clean = hex.replace(/^#/, "")
  if (!/^[0-9a-f]{6}$/i.test(clean)) throw new Error(`不是合法的六位色碼：${hex}`)
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
    alpha: 1,
  }
}

/** 多個零件外框（[x0, y0, x1, y1]，畫面比例）合成一個。缺的零件略過。 */
export function unionBox(boxes, parts) {
  const found = parts.map((p) => boxes[p]).filter(Boolean)
  if (found.length === 0) throw new Error(`找不到零件：${parts.join("、")}`)
  return [
    Math.min(...found.map((b) => b[0])),
    Math.min(...found.map((b) => b[1])),
    Math.max(...found.map((b) => b[2])),
    Math.max(...found.map((b) => b[3])),
  ]
}

const round4 = (n) => Math.round(n * 1e4) / 1e4
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

/**
 * 引線可以落的點：代表零件（focus.png 上該熱區的顏色）裡離邊緣最遠的幾個點，最遠的排最前面。
 * 離邊緣越遠，點越明確落在零件上（地圖標籤的 pole of inaccessibility）。
 * 相鄰的點至少隔 spread（畫面寬的比例），讓引線有不同方向可以拉。回傳畫面比例座標。
 */
export function anchorPoints(data, width, height, color, { count = 12, spread = 0.03, minDepth = 1.5 } = {}) {
  const inside = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    inside[i] = data[o + 3] >= 200 && Math.abs(data[o] - color[0]) < 24 && Math.abs(data[o + 1] - color[1]) < 24 && Math.abs(data[o + 2] - color[2]) < 24 ? 1 : 0
  }
  const depth = chamfer(inside, width, height)
  const order = []
  for (let i = 0; i < depth.length; i++) if (depth[i] >= minDepth) order.push(i)
  order.sort((p, q) => depth[q] - depth[p])
  const gap = spread * width
  const picked = []
  for (const i of order) {
    const x = i % width
    const y = Math.floor(i / width)
    if (picked.some(([px, py]) => Math.hypot(px - x, py - y) < gap)) continue
    picked.push([x, y])
    if (picked.length === count) break
  }
  return picked.map(([x, y]) => [round4((x + 0.5) / width), round4((y + 0.5) / height)])
}

/** 每個像素到最近的外部像素的距離（3-4 chamfer，單位約為像素）。 */
function chamfer(inside, width, height) {
  const d = new Float32Array(width * height)
  for (let i = 0; i < d.length; i++) d[i] = inside[i] ? 1e9 : 0
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : d[y * width + x])
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!d[i]) continue
      d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4)
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x
      if (!d[i]) continue
      d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4)
    }
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3
  return d
}

export function cueFrame(t, count) {
  return Math.round(clamp(t, 0, 1) * (count - 1))
}

export function placeCue(cue, boxes) {
  const b = unionBox(boxes, [cue.part])
  return {
    text: cue.text,
    rotate: cue.rotate,
    x: round4(clamp((b[0] + b[2]) / 2 + cue.dx, 0.05, 0.95)),
    y: round4(clamp((b[1] + b[3]) / 2 + cue.dy, 0.08, 0.95)),
  }
}

const KB = 1024
const MB = 1024 * 1024

export function formatBytes(n) {
  return n >= MB ? `${(n / MB).toFixed(2)} MB` : `${(n / KB).toFixed(1)} KB`
}

export function summarize(entries) {
  const groups = new Map()
  for (const e of entries) {
    const id = `${e.layout} ${e.width}w`
    const acc = groups.get(id) ?? { id, count: 0, total: 0, max: 0, poster: 0 }
    acc.count += 1
    acc.total += e.bytes
    acc.max = Math.max(acc.max, e.bytes)
    if (e.index === 0) acc.poster = e.bytes
    groups.set(id, acc)
  }
  return [...groups.values()].map((acc) => ({ ...acc, avg: acc.total / acc.count }))
}

export function formatSizeReport(summaries, maxBytes) {
  const lines = ["序列          張數   poster      平均/張     最大/張     總量", "─".repeat(66)]
  for (const s of summaries) {
    const flag = maxBytes && s.total > maxBytes ? "  ✗ 超出上限" : ""
    lines.push(
      [
        s.id.padEnd(13),
        String(s.count).padEnd(6),
        formatBytes(s.poster).padStart(9),
        formatBytes(s.avg).padStart(11),
        formatBytes(s.max).padStart(11),
        formatBytes(s.total).padStart(11),
      ].join(" ") + flag,
    )
  }
  return lines.join("\n")
}

export function renderGeneratedModule({ frameCount, layouts, idColors }) {
  return `// 由 scripts/build-bike-sequence.mjs 產生，請勿手動編輯。重新出圖：pnpm bake:bike

/** index 0 = 組裝完成（頁面頂端），最後一格 = 完全拆開。 */
export const FRAME_COUNT = ${frameCount}

export const ID_COLORS = ${JSON.stringify(idColors)} as const

export const LAYOUTS = ${JSON.stringify(layouts, null, 2)} as const
`
}

// ── CLI ──────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const opts = {
    in: null,
    out: null,
    widths: { wide: [1200, 1800, 2400], tall: [720, 1080, 1440] },
    quality: 62,
    posterQuality: 72,
    background: "#f7f4ee",
    maxBytes: null,
    emitModule: true,
  }
  const widths = (s) => s.split(",").map((x) => Number.parseInt(x.trim(), 10)).sort((a, b) => a - b)
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--in") opts.in = argv[++i]
    else if (a === "--out") opts.out = argv[++i]
    else if (a === "--widths-wide") opts.widths.wide = widths(argv[++i])
    else if (a === "--widths-tall") opts.widths.tall = widths(argv[++i])
    else if (a === "--quality") opts.quality = Number.parseInt(argv[++i], 10)
    else if (a === "--poster-quality") opts.posterQuality = Number.parseInt(argv[++i], 10)
    else if (a === "--background") opts.background = argv[++i]
    else if (a === "--max-bytes") opts.maxBytes = Number.parseInt(argv[++i], 10)
    else if (a === "--no-emit-module") opts.emitModule = false
    else throw new Error(`未知參數：${a}`)
  }
  if (!opts.in || !opts.out) throw new Error("--in 與 --out 為必填")
  for (const l of LAYOUTS) {
    if (opts.widths[l].some((w) => !Number.isFinite(w) || w <= 0)) throw new Error(`--widths-${l} 含無效值`)
  }
  return opts
}

async function encode(src, crop, width, quality, background, format = "avif") {
  const img = sharp(src).extract(crop).flatten({ background })
  // extract 必須在 resize 之前生效，所以先輸出成 buffer 再縮
  const cropped = await img.raw().toBuffer({ resolveWithObject: true })
  const scaled = sharp(cropped.data, { raw: cropped.info }).resize({ width })
  return format === "avif"
    ? scaled.avif({ quality, effort: 6 }).toBuffer()
    : scaled.webp({ quality: quality + 16, effort: 6, smartSubsample: true }).toBuffer()
}

async function readInk(file) {
  const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true })
  return inkBounds(data, info.width, info.height)
}

async function findCrop(inDir, names, width, height) {
  const boxes = []
  for (const name of names) boxes.push(await readInk(path.join(inDir, name)))
  return cropRegion(boxes, CROP_PAD, width, height)
}

async function readAnchors(inDir, config) {
  const { data, info } = await sharp(path.join(inDir, "focus.png"))
    .resize({ width: 640, kernel: "nearest" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return Object.fromEntries(config.hotspots.map((s) => [s.key, anchorPoints(data, info.width, info.height, s.idColor)]))
}

async function buildLayout(layout, opts, config, entries) {
  const inDir = path.join(path.resolve(opts.in), layout)
  const outDir = path.resolve(opts.out)
  const background = parseHexColor(opts.background)
  const files = orderInputs(await readdir(inDir))
  if (files.length === 0) throw new Error(`${inDir} 裡沒有 src-NNN.png`)
  const meta = await sharp(path.join(inDir, files[0])).metadata()
  const highlights = config.hotspots.map((s) => `hl-${s.key}.png`)
  const crop = await findCrop(inDir, [...files, ...highlights], meta.width, meta.height)
  const [ix0, iy0, ix1, iy1] = await readInk(path.join(inDir, files[0]))
  console.log(`${LOG} ${layout}：${files.length} 張 ${meta.width}x${meta.height}，裁切 ${crop.width}x${crop.height}`)
  const widths = opts.widths[layout].filter((w) => w <= crop.width)
  if (widths.length !== opts.widths[layout].length) console.warn(`${LOG} ${layout} 略過大於裁切寬度的尺寸`)

  const dir = path.join(outDir, layout)
  await mkdir(dir, { recursive: true })
  const names = {}
  const put = async (key, buf) => {
    names[key] = await writeHashed(dir, key, buf)
  }
  for (const item of planOutputs(layout, files.length, widths)) {
    const buf = await encode(path.join(inDir, files[item.index]), crop, item.width, qualityFor(item.index, opts), background)
    await put(item.key, buf)
    entries.push({ layout, index: item.index, width: item.width, bytes: buf.length })
  }
  for (const index of keptIndices(files.length)) {
    for (const width of widths) {
      await put(frameKey(index, width, "webp"), await encode(path.join(inDir, files[index]), crop, width, opts.quality, background, "webp"))
    }
  }
  for (const spot of config.hotspots) {
    for (const width of widths) {
      await put(highlightKey(spot.key, width), await encode(path.join(inDir, `hl-${spot.key}.png`), crop, width, opts.quality, background))
    }
  }

  const idW = IDMAP_WIDTH[layout]
  const idH = Math.round((idW * meta.height) / meta.width)
  await put(
    "idmap.png",
    await sharp(path.join(inDir, "idmap.png")).resize({ width: idW, height: idH, kernel: "nearest" }).png({ compressionLevel: 9 }).toBuffer(),
  )

  const lastIndex = files.length - 1
  const readBoxes = async (i) => JSON.parse(await readFile(path.join(inDir, `src-${String(i).padStart(3, "0")}.json`), "utf8"))
  const last = await readBoxes(lastIndex)
  const anchors = await readAnchors(inDir, config)
  const cues = []
  for (const cue of config.cues) {
    const frame = cueFrame(cue.t, files.length)
    cues.push({ frame, ...placeCue(cue, await readBoxes(frame)) })
  }

  return {
    frameCount: files.length,
    layout: {
      width: meta.width,
      height: meta.height,
      widths,
      crop: [crop.left / meta.width, crop.top / meta.height, (crop.left + crop.width) / meta.width, (crop.top + crop.height) / meta.height].map(round4),
      // 第 0 格墨線範圍，首頁直式版面靠它把車子放在上下文案正中間
      ink: [ix0 / meta.width, iy0 / meta.height, (ix1 + 1) / meta.width, (iy1 + 1) / meta.height].map(round4),
      idmap: [idW, idH],
      hotspots: config.hotspots.map((s) => ({ key: s.key, box: unionBox(last, s.parts).map(round4), anchors: anchors[s.key] })),
      cues,
      files: names,
    },
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const config = JSON.parse(await readFile(HOTSPOTS_FILE, "utf8"))
  const entries = []
  const layouts = {}
  let frameCount = null
  for (const l of LAYOUTS) {
    const r = await buildLayout(l, opts, config, entries)
    if (frameCount !== null && frameCount !== r.frameCount) throw new Error("wide 與 tall 的影格數不同")
    frameCount = r.frameCount
    layouts[l] = r.layout
  }

  const summaries = summarize(entries)
  console.log(`\n${formatSizeReport(summaries, opts.maxBytes)}\n`)

  if (opts.emitModule) {
    const idColors = Object.fromEntries(config.hotspots.map((s) => [s.key, s.idColor]))
    await writeFile(GENERATED_MODULE, renderGeneratedModule({ frameCount, layouts, idColors }), "utf8")
    console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, GENERATED_MODULE)}`)
  }

  const over = opts.maxBytes ? summaries.filter((s) => s.total > opts.maxBytes) : []
  if (over.length > 0) {
    console.error(`${LOG} 超出 --max-bytes：${over.map((s) => `${s.id}=${formatBytes(s.total)}`).join(", ")}`)
    process.exitCode = 1
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (invokedDirectly) {
  main().catch((err) => {
    console.error(`${LOG} ${err.message}`)
    process.exitCode = 1
  })
}

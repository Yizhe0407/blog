/**
 * 把 render-bike-frames.py --strokes 的 strokes-NNN.json 打包成前端用的筆畫檔，並產生資料模組。
 *
 *   node scripts/build-bike-strokes.mjs --in DIR --out DIR
 *
 * --in 底下要有 wide/ 與 tall/。每個版面輸出 poses.bin（每格的鏡頭與零件位移）與 sNN.bin：s00 是每 6 格一張的粗略包（先載，捲動馬上能動），
 * 其餘是夾在兩張粗略格中間的補格包。檔案內容已經是 brotli，上傳時要設 Content-Encoding: br。
 * 整包一起壓比每格分開壓小約 18%，分成這幾包只多 6%。
 *
 * 另外把 idmap.png（render-bike-frames.py --idmap）縮成一半存成 fill.png：拆完後 hover 的紅色填色與點擊判定都用它。
 * 輸出到 --out/<版面>/，檔名帶內容雜湊（lib/bike-files.ts），由 bake-bike.mjs 上傳 R2。
 */

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import zlib from "node:zlib"
import sharp from "sharp"

import { POSES_KEY, chunkKey } from "../lib/bike-files.ts"
import { MAX_PARTS, encodeFrame, packChunk } from "../lib/bike-strokes-codec.ts"
import { writeHashed } from "./build-bike-sequence.mjs"

const LOG = "[build-strokes]"
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const MODULE = path.join(REPO_ROOT, "lib", "bike-strokes.generated.ts")
const LAYOUTS = ["wide", "tall"]
const STRIDE = 6

function parseArgs(argv) {
  const opts = { in: null, out: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--in") opts.in = argv[++i]
    else if (a === "--out") opts.out = argv[++i]
    else throw new Error(`未知參數：${a}`)
  }
  if (!opts.in || !opts.out) throw new Error("--in 與 --out 為必填")
  return opts
}

/** 粗略包：每 STRIDE 格一張加最後一格；補格包：兩張粗略格之間的連續幾格。 */
export function chunkPlan(count, stride = STRIDE) {
  const coarse = []
  for (let i = 0; i < count; i += stride) coarse.push(i)
  if (coarse[coarse.length - 1] !== count - 1) coarse.push(count - 1)
  const gaps = []
  for (let k = 0; k + 1 < coarse.length; k++) {
    const run = []
    for (let i = coarse[k] + 1; i < coarse[k + 1]; i++) run.push(i)
    if (run.length) gaps.push(run)
  }
  return [coarse, ...gaps]
}

const brotli = (buf) =>
  zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 },
  })

async function buildLayout(layout, opts) {
  const inDir = path.join(path.resolve(opts.in), layout)
  const names = (await readdir(inDir)).filter((n) => /^strokes-\d+\.json$/.test(n)).sort()
  if (names.length === 0) throw new Error(`${inDir} 裡沒有 strokes-NNN.json`)
  const frames = []
  let size = null
  for (const name of names) {
    const d = JSON.parse(await readFile(path.join(inDir, name), "utf8"))
    size ??= [d.width, d.height]
    frames.push(encodeFrame([...d.outline, ...d.inner]))
  }
  const outDir = path.join(path.resolve(opts.out), layout)
  await mkdir(outDir, { recursive: true })
  const plan = chunkPlan(frames.length)
  const bytes = []
  const files = {}
  for (const [k, list] of plan.entries()) {
    const buf = brotli(packChunk(list.map((i) => [i, frames[i]])))
    files[chunkKey(k)] = await writeHashed(outDir, chunkKey(k), buf)
    bytes.push(buf.length)
  }
  const poses = JSON.parse(await readFile(path.join(inDir, "poses.json"), "utf8"))
  if (poses.length !== frames.length) throw new Error(`${layout} 的姿勢與筆畫格數不同`)
  if (poses[0].offsets.length > MAX_PARTS * 3) throw new Error(`零件超過 ${MAX_PARTS} 個`)
  const table = brotli(Buffer.from(Float32Array.from(poses.flatMap((p) => [...p.camera, p.focal, ...p.offsets])).buffer))
  files[POSES_KEY] = await writeHashed(outDir, POSES_KEY, table)
  // 判定色要保持純色：最近鄰縮圖、不用調色盤
  const fill = await sharp(path.join(inDir, "idmap.png"))
    .resize({ width: Math.round(size[0] / 2), kernel: "nearest" })
    .png({ compressionLevel: 9, effort: 10 })
    .toBuffer()
  files["fill.png"] = await writeHashed(outDir, "fill.png", fill)
  const total = bytes.reduce((a, b) => a + b, 0)
  console.log(`${LOG} ${layout}：${frames.length} 格，${plan.length} 包，共 ${(total / 1024 / 1024).toFixed(2)} MB（粗略包 ${(bytes[0] / 1024).toFixed(0)} KB）`)
  return { count: frames.length, size, plan, bytes, files }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const out = {}
  for (const l of LAYOUTS) out[l] = await buildLayout(l, opts)
  if (out.wide.count !== out.tall.count) throw new Error("wide 與 tall 的影格數不同")
  const layouts = Object.fromEntries(LAYOUTS.map((l) => [l, { size: out[l].size, bytes: out[l].bytes, files: out[l].files }]))
  const text = `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 每一包含有的影格；第 0 包是粗略包。 */
export const STROKE_CHUNKS: readonly (readonly number[])[] = ${JSON.stringify(out.wide.plan)}

export const STROKE_LAYOUTS = ${JSON.stringify(layouts, null, 2)} as const
`
  await writeFile(MODULE, text, "utf8")
  console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, MODULE)}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`${LOG} ${err.message}`)
    process.exitCode = 1
  })
}

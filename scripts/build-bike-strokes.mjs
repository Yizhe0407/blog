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
 * parts.json（零件編號對應的名稱與中心）寫成 lib/bike-parts.generated.ts。
 * wheels.json（完整的輻條、輪框線與遮擋圖）寫成 lib/bike-wheels.generated.ts。
 * levers.json（煞車把的遮擋圖與它後面的線）寫成 lib/bike-levers.generated.ts。
 * gears.json（鏈條、飛輪、碟盤的完整線條與遮擋圖）寫成 lib/bike-gears.generated.ts。
 * crank.json（曲柄每個角度的線條與遮擋圖）寫成 lib/bike-crank.<版面>.generated.ts，各版面分開，前端只載一份。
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
const PARTS_MODULE = path.join(REPO_ROOT, "lib", "bike-parts.generated.ts")
const WHEELS_MODULE = path.join(REPO_ROOT, "lib", "bike-wheels.generated.ts")
const LEVERS_MODULE = path.join(REPO_ROOT, "lib", "bike-levers.generated.ts")
const GEARS_MODULE = path.join(REPO_ROOT, "lib", "bike-gears.generated.ts")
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

/** 兩個版面用同一份模型，零件的順序與位置必須一樣。 */
export async function writeParts(inDir, file = PARTS_MODULE) {
  const [wide, tall] = await Promise.all(LAYOUTS.map((l) => readFile(path.join(path.resolve(inDir), l, "parts.json"), "utf8").then(JSON.parse)))
  if (JSON.stringify(wide) !== JSON.stringify(tall)) throw new Error("wide 與 tall 的零件不同")
  const rows = wide.map((p) => `  ${JSON.stringify(p)},`).join("\n")
  await writeFile(file, `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 順序就是筆畫與姿勢表裡的零件編號；center 是組好時的中心，x 左右、-y 車頭方向、z 上下。 */
export const PARTS = [
${rows}
] as const
`, "utf8")
  console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, file)}`)
}

/** 輻條兩個版面一樣；輪框線與遮擋圖跟鏡頭有關，各版面一份。 */
export async function writeWheels(inDir, file = WHEELS_MODULE) {
  const [wide, tall] = await Promise.all(LAYOUTS.map((l) => readFile(path.join(path.resolve(inDir), l, "wheels.json"), "utf8").then(JSON.parse)))
  const keys = ["front", "rear"]
  for (const k of keys) if (JSON.stringify(wide[k].spokes) !== JSON.stringify(tall[k].spokes)) throw new Error("wide 與 tall 的輻條不同")
  const rows = (pick) => keys.map((k) => `  ${k}: ${JSON.stringify(pick(k))},`).join("\n")
  await writeFile(file, `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 每根輻條的花鼓端與輪框端，世界座標 xyz。 */
export const SPOKES = {
${rows((k) => wide[k].spokes)}
}

/** 遮擋圖涵蓋輪心周圍多大（世界單位）、一邊幾格。 */
export const HIDDEN_REACH = ${wide.reach}
export const HIDDEN_SIZE = ${wide.size}

/** 第 0 格從鏡頭看過去，輪子平面上被其他零件擋住的地方：一格一位元，y、z 由小到大，base64。 */
export const HIDDEN = {
  wide: {
${rows((k) => wide[k].hidden)}
  },
  tall: {
${rows((k) => tall[k].hidden)}
  },
}

/** 整圈輪框內緣線：輪子平面上從車尾方向（+y）往上轉一圈，等分角度的半徑；看得到輪框的哪一邊跟鏡頭有關，各版面一份。 */
export const RIMS = {
  wide: {
${rows((k) => wide[k].rim)}
  },
  tall: {
${rows((k) => tall[k].rim)}
  },
}
`, "utf8")
  console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, file)}`)
}

/** 跟鏡頭有關，各版面一份。 */
export async function writeLevers(inDir, file = LEVERS_MODULE) {
  const read = await Promise.all(LAYOUTS.map((l) => readFile(path.join(path.resolve(inDir), l, "levers.json"), "utf8").then(JSON.parse)))
  const rows = (pick) => LAYOUTS.map((l, i) => `  ${l}: {\n${["front", "rear"].map((k) => `    ${k}: ${JSON.stringify(pick(read[i][k]))},`).join("\n")}\n  },`).join("\n")
  await writeFile(file, `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 遮擋圖涵蓋煞車把中心周圍多大（世界單位）、一邊幾格。 */
export const COVER_REACH = ${read[0].reach}
export const COVER_SIZE = ${read[0].size}

/** 第 0 格從鏡頭看過去，煞車把中心的平面上被煞車把擋住的地方，格式同 bike-wheels 的 HIDDEN。front 是左手的前煞。 */
export const COVER = {
${rows((v) => v.cover)}
}

/** 煞車把後面的線，每段 [起點 xyz, 終點 xyz, 兩端半寬, 零件編號]。 */
export const BEHIND = {
${rows((v) => v.behind.flat())}
}
`, "utf8")
  console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, file)}`)
}

/** 線條用一格筆畫的格式（encodeFrame），base64；鏈條的路徑與齒盤半徑兩個版面一樣。 */
export async function writeGears(inDir, file = GEARS_MODULE) {
  const [wide, tall] = await Promise.all(LAYOUTS.map((l) => readFile(path.join(path.resolve(inDir), l, "gears.json"), "utf8").then(JSON.parse)))
  if (JSON.stringify([wide.loop, wide.ring, wide.cog]) !== JSON.stringify([tall.loop, tall.ring, tall.cog])) throw new Error("wide 與 tall 的鏈條不同")
  const lines = (g) => Buffer.from(encodeFrame(g.strokes)).toString("base64")
  const masks = (g) => Object.entries(g.masks).map(([k, m]) => `    ${k}: ${JSON.stringify(m)},`).join("\n")
  await writeFile(file, `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 鏈條、飛輪與兩個碟盤各自單獨描的完整線條，第 0 格的鏡頭；格式是一格筆畫（bike-strokes-codec），base64。 */
export const GEAR_LINES = {
  wide: "${lines(wide)}",
  tall: "${lines(tall)}",
}

/** 各零件中心的平面上被其他零件擋住的地方，格式同 bike-wheels 的 HIDDEN；reach 是涵蓋多大。 */
export const GEAR_MASKS = {
  wide: {
${masks(wide)}
  },
  tall: {
${masks(tall)}
  },
}

/** 滾子中心 [y, z, y, z, …] 排成一圈，順序是踩踏板時鏈條走的方向。 */
export const CHAIN_LOOP = ${JSON.stringify(wide.loop)}

/** 鏈條繞在大盤與飛輪上的半徑。 */
export const RING_RADIUS = ${wide.ring}
export const COG_RADIUS = ${wide.cog}
`, "utf8")
  console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, file)}`)
}

export async function writeCrank(inDir, dir = path.join(REPO_ROOT, "lib")) {
  for (const layout of LAYOUTS) {
    const { reach, frames, sides, behind, spindles } = JSON.parse(await readFile(path.join(path.resolve(inDir), layout, "crank.json"), "utf8"))
    const lines = Buffer.from(packChunk(frames.map((f, i) => [i, encodeFrame(f)]))).toString("base64")
    const file = path.join(dir, `bike-crank.${layout}.generated.ts`)
    await writeFile(file, `// 由 scripts/build-bike-strokes.mjs 產生，不要手改。格式見 bike-crank.ts。
import type { CrankData } from "@/lib/bike-crank"

export const CRANK: CrankData = ${JSON.stringify({ reach, lines, sides, behind: behind.flat(), spindles })}
`, "utf8")
    console.log(`${LOG} 已寫出 ${path.relative(REPO_ROOT, file)}`)
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  await writeParts(opts.in)
  await writeWheels(opts.in)
  await writeLevers(opts.in)
  await writeGears(opts.in)
  await writeCrank(opts.in)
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

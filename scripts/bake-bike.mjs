/**
 * 一鍵重出首頁腳踏車：Blender 出圖與匯出線稿筆畫 → 轉檔 → 筆畫打包 → 上傳 R2 → 更新資料模組。
 *
 *   pnpm bake:bike [-- --count 72]
 *
 * 桌機、手機各一個 Blender 行程並行，合計 7 個執行緒（約 70% CPU，避免電腦過熱）。
 * 所有檔案上傳到 R2 的 blog-images/hero/bike/<版面>/，檔名帶內容雜湊，不會蓋掉線上正在用的檔；需要先 npx wrangler login。
 * 部署後用 pnpm clean:bike 刪掉舊版本的檔。
 * 環境變數 BIKE_BLEND、BLENDER_BIN 可覆寫路徑。
 * 注意：Documents 根目錄下有一份同名但沒有動畫與相機的 bike_exploded.blend，要用 CANNONDALE 資料夾裡的。
 */

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const LOG = "[bake-bike]"
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const blend = process.env.BIKE_BLEND ?? "/Users/yizhe/Documents/CANNONDALE SUPERSIX EVO LAB71/bike_exploded.blend"
const blender = process.env.BLENDER_BIN ?? "/Applications/Blender.app/Contents/MacOS/Blender"
const BUCKET = "blog-images"
const THREADS = { wide: 4, tall: 3 }

function parseArgs(argv) {
  const opts = { count: 72 }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--") continue
    if (argv[i] === "--count") opts.count = Number.parseInt(argv[++i], 10)
    else throw new Error(`未知參數：${argv[i]}`)
  }
  return opts
}

function run(cmd, args, label) {
  return new Promise((resolve, reject) => {
    // Blender 的輸出很吵，只留腳本自己印的 [render-bike] 進度
    const quiet = cmd === blender
    const child = spawn(cmd, args, { cwd: REPO_ROOT, stdio: ["ignore", quiet ? "pipe" : "inherit", "inherit"] })
    child.stdout?.on("data", (d) => {
      for (const line of String(d).split("\n")) if (line.startsWith("[")) console.log(line)
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (label) console.log(`${LOG} ${label} 結束（${code}）`)
      resolve(code)
    })
  })
}

async function renderJob(layout, outDir, extra) {
  const args = ["-b", blend, "-t", String(THREADS[layout]), "--python-exit-code", "1", "--python", "scripts/render-bike-frames.py", "--"]
  const code = await run(blender, [...args, "--layout", layout, "--out", outDir, ...extra])
  if (code !== 0) throw new Error(`Blender 失敗：${layout} ${extra.join(" ")}`)
}

const TYPES = { ".bin": "application/octet-stream", ".avif": "image/avif", ".webp": "image/webp", ".png": "image/png" }

async function upload(dir) {
  for (const layout of ["wide", "tall"]) {
    for (const name of await readdir(path.join(dir, layout))) {
      const ext = path.extname(name)
      const key = `${BUCKET}/hero/bike/${layout}/${name}`
      const code = await run("npx", ["-y", "wrangler@4.173.1", "r2", "object", "put", key, "--remote",
        "--file", path.join(dir, layout, name), "--content-type", TYPES[ext],
        ...(ext === ".bin" ? ["--content-encoding", "br"] : []),
        "--cache-control", "public, max-age=31536000, immutable"])
      if (code !== 0) throw new Error(`上傳失敗：${key}`)
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!existsSync(blender)) throw new Error(`找不到 Blender：${blender}`)
  if (!existsSync(blend)) throw new Error(`找不到 .blend：${blend}`)

  const src = await mkdtemp(path.join(tmpdir(), "bike-src-"))
  console.log(`${LOG} 出圖到 ${src}`)
  try {
    const count = ["--count", String(opts.count)]
    await Promise.all(
      ["wide", "tall"].map(async (layout) => {
        const dir = path.join(src, layout)
        await renderJob(layout, dir, count)
        await renderJob(layout, dir, [...count, "--extras"])
        await renderJob(layout, dir, [...count, "--strokes"])
      }),
    )
    const out = path.join(src, "site")
    const node = (script) => [process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", script, "--in", src, "--out", out]]
    if ((await run(...node("scripts/build-bike-sequence.mjs"), "轉檔")) !== 0) throw new Error("轉檔失敗")
    if ((await run(...node("scripts/build-bike-strokes.mjs"), "筆畫")) !== 0) throw new Error("筆畫打包失敗")
    await upload(out)
    console.log(`${LOG} 已上傳 R2：${BUCKET}/hero/bike/`)
  } catch (err) {
    console.error(`${LOG} 中途失敗，檔案留在 ${src}`)
    throw err
  }
  await rm(src, { recursive: true, force: true })
}

main().catch((err) => {
  console.error(`${LOG} ${err.message}`)
  process.exitCode = 1
})

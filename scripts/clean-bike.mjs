/**
 * 刪掉 R2 上舊版本的首頁腳踏車檔案：舊版資料模組引用、目前的資料模組沒有引用的檔。
 *
 *   pnpm clean:bike -- <上一次部署的 git ref>
 *
 * 新版部署上線之後再跑；還沒部署就刪，線上正在用的檔會不見。
 */

import { execFileSync, spawnSync } from "node:child_process"
import { readFile } from "node:fs/promises"

const LOG = "[clean-bike]"
const BUCKET = "blog-images"
const MODULES = [
  ["lib/bike-sequence.generated.ts", /LAYOUTS = (.*) as const/s],
  ["lib/bike-strokes.generated.ts", /STROKE_LAYOUTS = (.*) as const/s],
]

/** 資料模組引用的檔案，回傳 "<版面>/<檔名>"。 */
function referencedFiles(sources) {
  const keys = new Set()
  for (const [text, re] of sources) {
    const m = re.exec(text)
    // 讀不懂就停，否則目前的檔會被當成沒人用而刪掉
    if (!m) throw new Error(`資料模組格式不符：${re}`)
    for (const [layout, data] of Object.entries(JSON.parse(m[1]))) {
      for (const name of Object.values(data.files ?? {})) keys.add(`${layout}/${name}`)
    }
  }
  return keys
}

async function main() {
  const ref = process.argv.slice(2).find((a) => a !== "--")
  if (!ref) throw new Error("要給上一次部署的 git ref，例如 pnpm clean:bike -- HEAD~1")
  const old = referencedFiles(MODULES.map(([file, re]) => [execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" }), re]))
  const now = referencedFiles(await Promise.all(MODULES.map(async ([file, re]) => [await readFile(file, "utf8"), re])))
  const stale = [...old].filter((k) => !now.has(k))
  console.log(`${LOG} ${ref} 引用 ${old.size} 個，目前引用 ${now.size} 個，要刪 ${stale.length} 個`)
  for (const key of stale) {
    const r = spawnSync("npx", ["-y", "wrangler@4.173.1", "r2", "object", "delete", `${BUCKET}/hero/bike/${key}`, "--remote"], { stdio: "ignore" })
    if (r.status !== 0) throw new Error(`刪除失敗：${key}`)
    console.log(`${LOG} 已刪 ${key}`)
  }
}

main().catch((err) => {
  console.error(`${LOG} ${err.message}`)
  process.exitCode = 1
})

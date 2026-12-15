/**
 * 首頁腳踏車在 R2 上的檔名。出圖腳本與前端共用，兩邊才不會對不上。
 * 實際檔名在副檔名前多一段內容雜湊（000-1200.3f9a2c1b.avif），所以可以永久快取，重出圖也不會蓋掉線上的檔。
 * img.yizhe.dev 有防盜連，Referer 不是 yizhe.dev（包含 localhost）讀圖會 403，所以 Hero 的圖片請求都設 referrerPolicy="no-referrer"。
 */

export const HERO_BASE = "https://img.yizhe.dev/hero/bike"

export type Format = "avif" | "webp"

export function frameKey(index: number, width: number, format: Format = "avif"): string {
  return `${String(index).padStart(3, "0")}-${width}.${format}`
}

export function highlightKey(spot: string, width: number): string {
  return `hl-${spot}-${width}.avif`
}

export function chunkKey(chunk: number): string {
  return `s${String(chunk).padStart(2, "0")}.bin`
}

/** 每格的鏡頭與各零件位移。 */
export const POSES_KEY = "poses.bin"

export function hashedName(key: string, hash: string): string {
  const dot = key.lastIndexOf(".")
  return `${key.slice(0, dot)}.${hash}${key.slice(dot)}`
}

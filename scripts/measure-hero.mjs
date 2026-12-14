/**
 * 首頁 Hero 的載入與捲動量測：桌機、手機各跑一次。
 * 網路限速 10 Mbps、延遲 60ms；手機另外把 CPU 降速 4 倍。GPU 用本機真的 GPU（Metal）。
 *
 * 需要 playwright-core（repo 沒裝），而 ESM 的 import 從腳本所在目錄找套件，所以要複製到另一個目錄跑：
 *   D=$(mktemp -d) && cp scripts/measure-hero.mjs $D && (cd $D && npm i playwright-core@1 && node measure-hero.mjs http://localhost:3123)
 *
 * 先 pnpm build && pnpm start（dev server 的 JS 沒壓縮，數字不準）。
 */
import { chromium } from "playwright-core"
const base = process.argv[2]
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--use-angle=metal"] })
const CHUNKS = 13
const runs = [["desktop", "/", 1440, 900, 2, 1], ["phone", "/", 390, 844, 3, 4]]
for (const [label, path, w, h, dpr, cpu] of runs) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: w < 600, hasTouch: w < 600 })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send("Network.enable")
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true })
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 })
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu })
  const t0 = Date.now()
  await page.goto(base + path, { waitUntil: "commit" })
  let ready = -1
  for (let i = 0; i < 600; i++) {
    // 筆畫包全部下載完，整段動畫才都能播
    const ok = await page.evaluate((n) => performance.getEntriesByType("resource").filter((e) => /\/s\d+\.bin/.test(e.name)).length >= n, CHUNKS).catch(() => false)
    if (ok) { ready = Date.now() - t0; break }
    await page.waitForTimeout(50)
  }
  const lcp = await page.evaluate(() => new Promise((r) => { new PerformanceObserver((l) => { const e = l.getEntries(); r(Math.round(e[e.length - 1].startTime)) }).observe({ type: "largest-contentful-paint", buffered: true }); setTimeout(() => r(-1), 2000) }))
  await page.waitForTimeout(500)
  await page.evaluate(() => { window.__gaps = []; let last = 0; const tick = (t) => { if (last) window.__gaps.push(t - last); last = t; requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
  for (let i = 0; i < 16; i++) { await page.evaluate(() => window.scrollBy(0, 100)); await page.waitForTimeout(60) }
  await page.waitForTimeout(800)
  for (let i = 0; i < 16; i++) { await page.evaluate(() => window.scrollBy(0, -100)); await page.waitForTimeout(60) }
  await page.waitForTimeout(800)
  const r = await page.evaluate(() => {
    const g = window.__gaps
    const res = performance.getEntriesByType("resource")
    const kb = (re) => Math.round(res.filter((e) => re.test(e.name)).reduce((a, e) => a + e.encodedBodySize, 0) / 1024)
    return { n: g.length, over20: g.filter((x) => x > 20).length, over33: g.filter((x) => x > 33).length, worst: Math.round(Math.max(...g)), assets: kb(/\/hero\/bike\//), js: kb(/\.js/) }
  })
  console.log(label.padEnd(17), `LCP ${lcp}ms · full anim ready ${ready}ms · assets ${r.assets}KB · JS ${r.js}KB · frames >20ms ${r.over20}/${r.n} (>33ms ${r.over33}) · worst ${r.worst}ms`)
  await ctx.close()
}
await browser.close()

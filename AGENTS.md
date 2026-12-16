# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
# Blog 專案 AGENTS 指南

## 回覆語言
- 一律使用繁體中文。

## 專案定位
- 此專案是個人部落格（Next.js App Router），內容來自 `content/notes/*.mdx`。
- 主要頁面：首頁、Notes 列表、單篇文章、Topics。
- 導覽列含外部 Portfolio 連結，網站定位也包含將讀者引導至作品集。

## 技術棧（目前版本）
- Next.js 16.5.1（App Router）
- React 19.3.1
- TypeScript 6（strict 開啟）；typescript-eslint 還不支援 7，先停在 6
- Tailwind CSS 4
- MDX（`next-mdx-remote` 的 `compileMDX`；`shiki` 是 `rehype-pretty-code` 的 peer dependency，不能移除）
- `gray-matter`（解析 frontmatter）
- `lucide-react`（圖示）
- `sharp`（首頁 Hero 轉檔）、`vitest`（單元測試）
- ESLint 10、lucide-react 1（沒有品牌圖示，footer 的 GitHub／Instagram／LinkedIn 在 `lib/social-links.ts` 用 `createLucideIcon` 自建）
- Docker：`node:26-alpine`，pnpm 12 用 `npm install -g` 安裝（Node 25 起沒有 corepack）

## 常用指令（優先使用 pnpm）
```bash
pnpm dev
pnpm lint
pnpm build
pnpm start
pnpm test                              # vitest
pnpm bake:bike                         # 重出首頁腳踏車並上傳 R2（需要本機 Blender 與 wrangler login）
pnpm clean:bike -- <上次部署的 ref>     # 新版部署後刪掉 R2 上舊版的檔
```

## 目錄重點
- `app/`
	- `layout.tsx`：全域字型、Navbar、PageTransition、Footer。
	- `page.tsx`：首頁（BikeHero 捲動拆解 Hero + 最新文章卡片）。
	- `notes/page.tsx`：文章列表頁。
	- `notes/[slug]/page.tsx`：文章詳頁（`generateStaticParams`、`notFound`、MDX 編譯、相關文章、目錄）。
	- `topics/page.tsx`：主題入口卡片頁。
	- 新增頁面要設 `title` 與 canonical，並加進 `sitemap.ts`。
- `components/`
	- `navbar.tsx`、`page-transition.tsx`、`table-of-contents.tsx`、`bike-hero.tsx`、`flat-tyre.tsx` 為 client component，其餘維持 server component 友善設計。
	- `bike-hero.tsx`：首頁 Hero，說明見下方「首頁腳踏車 Hero」。
	- `flat-tyre.tsx`：404 頁的爆胎輪子與打氣筒，整組是一顆按鈕，點三下打飽，六秒後開始漏氣；輪胎、氣嘴、氣管每格由 `draw` 算出；擬聲字沿用 Hero 的 `bike-cue` 樣式。
- `content/notes/*.mdx`：文章內容來源。
- `lib/posts.ts`：文章清單、單篇讀取、frontmatter 解析與日期檢查。
- `lib/headings.ts`：rehype 外掛，替標題加 id 並收集目錄。
- `lib/site.ts`：網站網址，`metadataBase`、`app/sitemap.ts`、`app/robots.ts` 共用。
- `lib/home-spots.ts`：五個零件熱區的標題、說明與連結，由 `getAllPosts`／`getAllCategories` 組出來。
- `mdx-components.tsx`：MDX 元件樣式。
- `.claude/launch.json`：預覽伺服器設定，`blog` 是 `pnpm start -p 3123`，`blog-dev` 是 `pnpm dev -p 3124`。

## 首頁腳踏車 Hero
- 畫面：往下捲車子轉身拆開，拆完後零件可 hover／點擊（桌機浮動說明框、手機底部面板）。
	- 線稿是 Blender Grease Pencil 匯出的向量筆畫，用 WebGL2 畫（`lib/bike-strokes.ts`，編解碼在 `lib/bike-strokes-codec.ts`）。
	- 捲動是連續的：格數可以是小數。每筆筆畫帶深度與零件編號，解碼時還原成 3D，shader 再套上當下的零件位移與鏡頭（`poses.bin`，由 `poseAt` 內插）重新投影；72 格只決定用哪一格的筆畫，換格看不出來。零件拆開時只能平移，要加旋轉得連姿勢表與解碼一起改（組好時的轉動走 shader 的 `turns`，不經過姿勢表）。
	- 追趕目標用依實際時間的衰減（`approach`），60Hz 與 120Hz 速度一樣；差不到 0.02 格就直接到位，`done` 才會準確觸發。
	- 所有檔案都在 R2：`img.yizhe.dev/hero/bike/{wide,tall}/`，檔名帶內容雜湊（命名在 `lib/bike-files.ts`），一年 immutable 快取；網站只透過 generated 模組裡的 `files` 對照表找實際檔名。
	- 姿勢表 `poses.bin` 與筆畫包 `sNN.bin` 內容已是 brotli，上傳時帶 `Content-Encoding: br`。
	- 手機（直式）版面是三列 grid：上方標語、車子、下方標語。車子依第 0 格墨線範圍（generated 的 `ink`）在中間那列置中，矮螢幕會縮小，上下至少各留 24px；往下捲拆開時文案淡出，舞台隨 `--explode`（目前格數／最後一格，可以是小數）放大到全寬並移到畫面中心（`--shift`，JS 在縮放視窗時量），canvas 緩衝區一開始就配全寬的大小（`globals.css` 的 `.bike-row`／`.bike-stage`）。桌機與橫放仍是文案絕對定位在角落。
	- 第 0 格點陣圖由 SSR 輸出當 poster；`prefers-reduced-motion`、省流量、2G、沒有 WebGL2 或筆畫下載失敗時只顯示拆好的最後一格（點陣圖加 `hl-<熱區>.avif` 高亮、`idmap.png` 判定）。
	- hover 的紅色填色與點擊判定讀 `fill.png`（idmap 縮半），要畫進 canvas 讀像素，所以用 CORS 載入；筆畫包用 `fetch` 也是跨網域。`img.yizhe.dev` 要對 `/hero/bike/*` 固定回 `Access-Control-Allow-Origin: *`（Cloudflare Response Header Transform Rule）：R2 依 Origin 回的 CORS 標頭會被 Cloudflare 快取混用，不可靠。
	- `img.yizhe.dev` 開著防盜連：Referer 不是 yizhe.dev（包含 localhost）讀圖片會 403，所以 Hero 的 `<img>` 與 `Image` 都設 `referrerPolicy="no-referrer"`。
	- WebGL context 被系統收回再還回來時（手機切到背景），`glRound` 加一整個重建。
- 組好時點零件會跳擬聲字，零件自己動並變紅（`lib/bike-taps.ts`）：
	- 點到哪個零件是量畫面上最近的筆畫（`tapAt`），沒有另外維護點擊範圍，重出圖不用調。
	- 零件用名稱找（`TAPS` 的 `parts`），編號、中心在 `lib/bike-parts.generated.ts`，由出圖流程產生；模型增減零件後，測試會要求把新零件分到其中一組。
	- 晃動與上色在 `stirPart`：位移疊進姿勢表的零件位移，上色走 shader 的 `tints`，時間到自己回到原位。
	- 輪子、曲柄、煞車把有慣性，狀態與物理在 `lib/bike-ride.ts`：連點會累積轉速（有上限），踩踏板時大盤往前轉整數圈再停回線稿的角度，帶動鏈條、飛輪與後輪，踏板停下後輪繼續滑行，煞住後輪踏板也會停，左手煞前輪、右手煞後輪（那顆輪子在轉時擬聲字換成 `BRAKE_TEXT`）。氣嘴比較重，所以輪子最後一定晃回線稿的角度。
	- 完整的線條與線稿的筆觸有細微差異，所以只在輪子或踏板開始轉與開始拆車時切換（`drawn`），停著不動時換會看到線條跳一下。
	- 線稿只有看得到的線，輪子轉動時由 `splitMoving` 拿掉輻條、氣嘴與輪框線，改畫從模型匯出的完整輻條與輪框線（`lib/bike-wheels.generated.ts`），shader 再依遮擋圖裁掉被前叉、鏈條擋住的部分。遮擋圖是第 0 格從鏡頭看出去算的，重出圖時會一起更新。
	- 碟盤跟著輪子轉，飛輪與鏈條跟著踏板走，也是改畫單獨描的完整線條再依遮擋圖裁切（`lib/bike-gears.generated.ts`）。鏈條不是旋轉：每個端點掛在最近的一節上，沿滾子排成的路徑往前走（`runChain`）。
	- 大盤、曲柄與踏板（`lib/bike-crank.ts`）的輪廓會隨角度變，所以每 15 度各描一次完整的線，中間的角度用最近那一份再轉一點；踏板保持水平，只平移。左右兩側各有一張「被車子擋住」的圖，與每個角度一張「擋住車子」的圖；曲柄讓開後要補的線在 `behind`。桌機與手機各一個 generated 檔，車子畫出來後才載（壓縮後約 75 KB），載好才能點。
	- 會動又擋在別人前面的零件（煞車把、曲柄）都走 `coversOf`，shader 把點轉回遮擋圖的角度再查。遮擋圖四邊必須是空的，不然邊緣會被拉成白色條紋；曲柄的出圖時會檢查。
	- 煞車把在模型裡跟握把是同一個物件。線稿照整支變把描，匯出時才把每一筆切成握把或煞車把（`cut_lever`）；拆成兩個物件描的話，接縫會多出線。線稿也沒有被煞車把擋住的線，所以另外匯出那些線與煞車把的遮擋圖（`lib/bike-levers.generated.ts`），拉動時由 `coversOf` 補線與遮擋。
	- 開始拆解（第 3 格起）就不能點，拆完後點擊改為連到文章。只有字，沒有聲音。
	- 首頁文字都設 `select-none`，連點車子時才不會反白。
- 標籤擺位在瀏覽器執行（`lib/bike-labels.ts`）：
	- 量出標籤按鈕的實際 px 大小，把判定圖彙整成 3px 一格，再挑位置；縮放視窗時重排。
	- 硬性條件：引線不穿過別的零件、標籤不壓線稿、不重疊、不交叉，避開導覽列與頁面文案。
	- 評分：長度、代表點深度、朝外、朝上，權重在 `WEIGHT`，每項都有測試（`lib/bike-labels.test.ts`）。
	- 只在拆完的狀態下量；判定圖與位置載入後就留著，往回捲時標籤才收得起來。判定圖在開始拆車時就先載。
	- 出場跟著捲動：拆完後五組依點、線、標籤出現，往回捲倒著收，之後停住給人互動。三段各捲多遠在 `lib/bike-sequence.ts` 的 `SCROLL`，區塊高度由它算出。拆車與標籤共用一條時間軸（`head`），所以標籤收完車子才開始組回去；位置還沒排好時停在拆完那格等。進度是 `--labels`，`globals.css` 的動畫停著不播，用負的 `animation-delay` 指定播到哪；看不看得見、能不能點都由同一個動畫決定，不另外記狀態。靜態版沒有 `--labels`，直接全部出現。
	- 說明框打開時才量它的大小，決定往上或往下展開，碰到導覽列或文案時左右讓開（`placePanel`）。
	- 候選代表點是出圖時從 `focus.png` 算的 pole of inaccessibility（`scripts/build-bike-sequence.mjs` 的 `anchorPoints`），存在 `lib/bike-sequence.generated.ts`。
- 出圖流程（`pnpm bake:bike`，`scripts/bake-bike.mjs` 串起來）：
	- `scripts/render-bike-frames.py`：每格依零件的凸包頂點取景並反覆修正到置中（不用外框盒，外框盒的角離零件太遠會讓車子偏移縮小）；出點陣母片（全部格數，用來算裁切範圍與擬聲字位置）、高亮圖、`idmap.png`、`focus.png`（只塗每個熱區的代表零件）、筆畫 JSON 與 `poses.json`。取景貼緊最外側的零件，最外側換人時鏡頭會急轉，所以位置再沿時間平滑（`camera_path`），頭尾兩格不變。
	- `scripts/build-bike-sequence.mjs`：只把第 0 格與最後一格轉成 AVIF/WebP、算代表點與第 0 格墨線範圍，產生 `lib/bike-sequence.generated.ts`。
	- `scripts/build-bike-strokes.mjs`：打包筆畫與姿勢表、輸出 `fill.png`，產生 `lib/bike-strokes.generated.ts`、`lib/bike-parts.generated.ts`（零件編號對應的名稱與中心）、`lib/bike-wheels.generated.ts`（完整的輻條、輪框線與遮擋圖）、`lib/bike-gears.generated.ts`（碟盤、飛輪、鏈條的完整線條、遮擋圖與鏈條路徑）、`lib/bike-levers.generated.ts`（煞車把的遮擋圖與後面的線）與 `lib/bike-crank.<版面>.generated.ts`（曲柄各角度的線條與遮擋圖）。
	- 這些 generated 檔不要手改。
- 熱區設定在 `scripts/bike-hotspots.json`：每個熱區的零件、代表零件（`focus`）、判定色與擬聲字。
- R2 上每個版面（wide 桌機 16:9、tall 手機 9:16）有：三種寬度的第 0 格、最後一格（AVIF 與 WebP）與 `hl-<熱區>.avif`，`idmap.png`、`fill.png`、`poses.bin`，以及 13 包筆畫。repo 裡沒有 Hero 圖檔。
- `scripts/measure-hero.mjs`：限速下量 Hero 載入與捲動，用法寫在檔頭；先 `pnpm build && pnpm start`，dev 的數字不準。
- 踩過的坑：
	- Blender：原模型的左右變把標反了，出圖腳本一開頭就改正，之後的名稱都以騎士的左右為準；相機 scale 是 300，取 `matrix_world` 旋轉前要設回 1；取景時先關 Line Art 的 `show_viewport`，否則每次 `view_layer.update()` 都重算；零件本身有旋轉，不能把 `rotation_euler` 歸零。
	- sharp：同一條 pipeline 裡 `extract` 接 `resize` 會被重新排序，要先輸出成 buffer 再縮；判定圖不能用調色盤壓縮，純色會被混掉。
	- App 內建 Browser 面板被隱藏時 CSS 動畫不會播放，截到半透明畫面不是 bug。無頭 Chrome 要加 `--use-angle=metal` 才會用真的 GPU。

## MDX 與資料規範
- 文章檔名即 slug（例如 `my-post.mdx` -> `/notes/my-post`）。
- frontmatter 欄位預期包含：`title`、`category`、`date`、`readTime`、`excerpt`。
- `date` 寫 `YYYY-MM-DD`，格式不對或沒寫建置就會報錯；畫面上的格式由 `lib/utils.ts` 的 `formatDate` 決定。
- 目錄（TOC）只收二、三級標題。
- 內文圖片寫完整網址（目前放 `img.yizhe.dev`）。`lib/image-size.ts` 的 rehype 外掛在編譯時抓檔頭補寬高，再交給 `next/image` 由伺服器代抓、縮圖，所以不受 `img.yizhe.dev` 防盜連影響。
- 標題 id 在編譯時由 `rehypeHeadings` 產生（保留中文，重複的加編號），目錄用同一份結果，不要另外從 Markdown 原文抓標題。

## 實作守則
- 非必要不要加入 `"use client"`；先以 Server Components 為預設。
- 匯入路徑使用 `@/*` alias。
- 沿用現有視覺語言：線稿漫畫風，墨色 2px 粗框、不加陰影（`comic`、`comic-lift`、`comic-title`，在 `app/globals.css`），暖色底、紅色當互動強調色；大標與擬聲字的外框用 `-webkit-text-stroke` 加 `paint-order`，不要用多層 `text-shadow` 拼，圓角會有鋸齒；字型是 Huninn（即 jf open 粉圓，內文）與 Comic Relief（大標），都用 `next/font/google`，中文切成小檔只抓用到的。
- 小字的文字對比要 4.5 以上，次要文字用 `subtle`；程式碼配色在 `lib/code-theme.ts`。
- 顏色與圓角只用 `globals.css` 的 token（`ink`、`red`、`tan`、`brown`、`sand`、`line`、`surface`、`subtle`、`prose`；`rounded-tag`／`box`／`card`），不寫死色碼。
- 外部連結一律加 `target="_blank"` 與 `rel="noopener noreferrer"`。
- 優先小步修改，避免無關重構。

## 已知耦合點（修改時需同步）
- 重出 Hero 會上傳新檔名的檔，不會蓋掉線上正在用的；新版部署後再用 `pnpm clean:bike` 刪掉舊檔，部署前刪會讓線上壞掉。
- 出圖用的 .blend 是 `~/Documents/CANNONDALE SUPERSIX EVO LAB71/bike_exploded.blend`；`~/Documents/bike_exploded.blend` 是空殼，不要用。
- Blender 合計最多 7 個執行緒（約 70% CPU，避免過熱）；`bake-bike.mjs` 已固定桌機 4、手機 3。
- 熱區 key（`frame`、`wheels`、`drive`、`cockpit`、`saddle`）同時出現在 `scripts/bike-hotspots.json` 與 `lib/home-spots.ts`，增減時兩邊一起改並重出圖。

## CI/CD
- `.github/workflows/ci.yml`：push 與 PR 到 `main` 時在 GitHub 上跑 lint、test、build；push 到 `main` 通過後，由部署主機上的 self-hosted runner 執行 `docker compose up --wait`，等容器的 healthcheck 通過，再打 `localhost:3000` 確認。main 的部署排隊跑，不會中斷前一次。
- 部署主機要替 blog 這個 repo 註冊 runner（runner 綁 repo，portfolio 的不能共用）。
- R2 舊版 Hero 檔不在 CI 清，部署後手動跑 `pnpm clean:bike`。

## 交付前檢查
- 至少執行一次 `pnpm lint` 與 `pnpm test`。
- 若有路由/建置層級變更，執行 `pnpm build`。
- 新增文章時確認 frontmatter 完整、slug 可訪問、TOC 錨點正確。
- 檢查桌機與手機版排版是否維持可讀性；改到 Hero 時，桌機、窄桌機與手機都要看拆完後的標籤與說明框。

## 變更原則
- 優先維持現有 API 與 UI 行為。
- 若需引入新依賴，必須有明確必要性並與現有技術棧相容。
- 文件、註解與 commit 訊息建議使用繁體中文，方便專案維護一致性。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

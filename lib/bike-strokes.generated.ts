// 由 scripts/build-bike-strokes.mjs 產生，不要手改。

/** 每一包含有的影格；第 0 包是粗略包。 */
export const STROKE_CHUNKS: readonly (readonly number[])[] = [[0,6,12,18,24,30,36,42,48,54,60,66,71],[1,2,3,4,5],[7,8,9,10,11],[13,14,15,16,17],[19,20,21,22,23],[25,26,27,28,29],[31,32,33,34,35],[37,38,39,40,41],[43,44,45,46,47],[49,50,51,52,53],[55,56,57,58,59],[61,62,63,64,65],[67,68,69,70]]

export const STROKE_LAYOUTS = {
  "wide": {
    "size": [
      3840,
      2160
    ],
    "bytes": [
      191882,
      64015,
      66415,
      69902,
      71691,
      69615,
      68250,
      65773,
      65770,
      66285,
      65700,
      66575,
      55716
    ],
    "files": {
      "s00.bin": "s00.e53a94f0.bin",
      "s01.bin": "s01.7c4327a5.bin",
      "s02.bin": "s02.187b3231.bin",
      "s03.bin": "s03.06edeb27.bin",
      "s04.bin": "s04.5228a7a4.bin",
      "s05.bin": "s05.41e82170.bin",
      "s06.bin": "s06.e15bf638.bin",
      "s07.bin": "s07.a16110ce.bin",
      "s08.bin": "s08.40c8f65e.bin",
      "s09.bin": "s09.a6c8ffc5.bin",
      "s10.bin": "s10.c9bc9438.bin",
      "s11.bin": "s11.5058a449.bin",
      "s12.bin": "s12.00c1f113.bin",
      "fill.png": "fill.78fe7b05.png"
    }
  },
  "tall": {
    "size": [
      2160,
      3840
    ],
    "bytes": [
      204047,
      66645,
      68779,
      73775,
      76552,
      80236,
      78765,
      74735,
      75604,
      73833,
      70017,
      62794,
      51769
    ],
    "files": {
      "s00.bin": "s00.29146d17.bin",
      "s01.bin": "s01.897d6cb4.bin",
      "s02.bin": "s02.5a7ae1e4.bin",
      "s03.bin": "s03.4c175541.bin",
      "s04.bin": "s04.85703d91.bin",
      "s05.bin": "s05.88a3c229.bin",
      "s06.bin": "s06.b649bde0.bin",
      "s07.bin": "s07.00bbcb4e.bin",
      "s08.bin": "s08.7dd44102.bin",
      "s09.bin": "s09.4497e791.bin",
      "s10.bin": "s10.ec8553f9.bin",
      "s11.bin": "s11.ee1ab54c.bin",
      "s12.bin": "s12.802219db.bin",
      "fill.png": "fill.c4da21a7.png"
    }
  }
} as const

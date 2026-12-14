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
      185089,
      61765,
      63964,
      66132,
      68376,
      67378,
      65115,
      63068,
      63365,
      64489,
      64736,
      65975,
      54331
    ],
    "files": {
      "s00.bin": "s00.106dbd16.bin",
      "s01.bin": "s01.a6a0512b.bin",
      "s02.bin": "s02.4329f42b.bin",
      "s03.bin": "s03.ca134a4e.bin",
      "s04.bin": "s04.e4ed37ac.bin",
      "s05.bin": "s05.190e48c0.bin",
      "s06.bin": "s06.c5475da0.bin",
      "s07.bin": "s07.bec00259.bin",
      "s08.bin": "s08.8dd649a9.bin",
      "s09.bin": "s09.0e2e27c6.bin",
      "s10.bin": "s10.4e2ca110.bin",
      "s11.bin": "s11.12c41f12.bin",
      "s12.bin": "s12.82a2f499.bin",
      "fill.png": "fill.85eac904.png"
    }
  },
  "tall": {
    "size": [
      2160,
      3840
    ],
    "bytes": [
      200869,
      66285,
      70563,
      77329,
      77056,
      75461,
      74870,
      71018,
      72366,
      69443,
      69463,
      63405,
      52394
    ],
    "files": {
      "s00.bin": "s00.5b449904.bin",
      "s01.bin": "s01.d903b4b0.bin",
      "s02.bin": "s02.a43431b7.bin",
      "s03.bin": "s03.ad103554.bin",
      "s04.bin": "s04.94cd8a63.bin",
      "s05.bin": "s05.88ccde41.bin",
      "s06.bin": "s06.7f236f29.bin",
      "s07.bin": "s07.6415a116.bin",
      "s08.bin": "s08.7d33d706.bin",
      "s09.bin": "s09.ce293ae2.bin",
      "s10.bin": "s10.ce504569.bin",
      "s11.bin": "s11.1030c943.bin",
      "s12.bin": "s12.c5cfb835.bin",
      "fill.png": "fill.183b0257.png"
    }
  }
} as const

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
      191793,
      64389,
      66363,
      70054,
      71310,
      69941,
      67838,
      65587,
      66044,
      66083,
      66287,
      66600,
      55679
    ],
    "files": {
      "s00.bin": "s00.b73c7a55.bin",
      "s01.bin": "s01.5413d874.bin",
      "s02.bin": "s02.3baa64c6.bin",
      "s03.bin": "s03.80cfc9e8.bin",
      "s04.bin": "s04.516b599e.bin",
      "s05.bin": "s05.86fec013.bin",
      "s06.bin": "s06.de228efb.bin",
      "s07.bin": "s07.27d1a704.bin",
      "s08.bin": "s08.010188ba.bin",
      "s09.bin": "s09.6cf034fb.bin",
      "s10.bin": "s10.6566437f.bin",
      "s11.bin": "s11.2f3fbc3d.bin",
      "s12.bin": "s12.bbf3d496.bin",
      "fill.png": "fill.78fe7b05.png"
    }
  },
  "tall": {
    "size": [
      2160,
      3840
    ],
    "bytes": [
      208740,
      66645,
      68779,
      73775,
      75892,
      80970,
      82910,
      78908,
      77547,
      76925,
      72250,
      65895,
      54543
    ],
    "files": {
      "s00.bin": "s00.a63ebf0a.bin",
      "s01.bin": "s01.897d6cb4.bin",
      "s02.bin": "s02.5a7ae1e4.bin",
      "s03.bin": "s03.4c175541.bin",
      "s04.bin": "s04.7bdb16ee.bin",
      "s05.bin": "s05.84c2a24c.bin",
      "s06.bin": "s06.ebd64b76.bin",
      "s07.bin": "s07.e37bddb0.bin",
      "s08.bin": "s08.753054d1.bin",
      "s09.bin": "s09.f7e108dd.bin",
      "s10.bin": "s10.30045784.bin",
      "s11.bin": "s11.8163ff45.bin",
      "s12.bin": "s12.67db2749.bin",
      "fill.png": "fill.e50eea89.png"
    }
  }
} as const

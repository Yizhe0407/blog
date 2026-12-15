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
      259833,
      87465,
      90926,
      93696,
      95856,
      94678,
      92758,
      89820,
      90483,
      90600,
      90060,
      90616,
      74536
    ],
    "files": {
      "s00.bin": "s00.b77c98c7.bin",
      "s01.bin": "s01.790ec616.bin",
      "s02.bin": "s02.f83566af.bin",
      "s03.bin": "s03.8c8f2664.bin",
      "s04.bin": "s04.43e6a482.bin",
      "s05.bin": "s05.9e92b3c5.bin",
      "s06.bin": "s06.e528dc26.bin",
      "s07.bin": "s07.6f758e74.bin",
      "s08.bin": "s08.37f56d06.bin",
      "s09.bin": "s09.d4fa5438.bin",
      "s10.bin": "s10.c7adfe90.bin",
      "s11.bin": "s11.ab34fc55.bin",
      "s12.bin": "s12.a51afa2c.bin",
      "poses.bin": "poses.f57c7484.bin",
      "fill.png": "fill.b13ed6f2.png"
    }
  },
  "tall": {
    "size": [
      2160,
      3840
    ],
    "bytes": [
      280203,
      90822,
      93093,
      99123,
      102149,
      107281,
      109309,
      106771,
      104313,
      102688,
      97580,
      91961,
      75196
    ],
    "files": {
      "s00.bin": "s00.67c56aca.bin",
      "s01.bin": "s01.4c9c7047.bin",
      "s02.bin": "s02.6776c958.bin",
      "s03.bin": "s03.1881b1ef.bin",
      "s04.bin": "s04.d9904483.bin",
      "s05.bin": "s05.e0772d41.bin",
      "s06.bin": "s06.41a5ec79.bin",
      "s07.bin": "s07.d393ad47.bin",
      "s08.bin": "s08.ec145c5b.bin",
      "s09.bin": "s09.edb29b76.bin",
      "s10.bin": "s10.3571ae5b.bin",
      "s11.bin": "s11.7648fc56.bin",
      "s12.bin": "s12.4fa0c0e0.bin",
      "poses.bin": "poses.fbfa10cf.bin",
      "fill.png": "fill.8ddaa657.png"
    }
  }
} as const

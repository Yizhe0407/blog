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
      259192,
      87039,
      90247,
      94067,
      95788,
      94736,
      92723,
      89515,
      90518,
      90382,
      90127,
      90777,
      74286
    ],
    "files": {
      "s00.bin": "s00.77658b91.bin",
      "s01.bin": "s01.b93a2ecc.bin",
      "s02.bin": "s02.2ccf42bb.bin",
      "s03.bin": "s03.e3c77246.bin",
      "s04.bin": "s04.e0c57565.bin",
      "s05.bin": "s05.24cff4ab.bin",
      "s06.bin": "s06.c122346f.bin",
      "s07.bin": "s07.fe4df00a.bin",
      "s08.bin": "s08.51bfc06d.bin",
      "s09.bin": "s09.14f2d76d.bin",
      "s10.bin": "s10.ae1a99dc.bin",
      "s11.bin": "s11.9e091b47.bin",
      "s12.bin": "s12.279a2d92.bin",
      "poses.bin": "poses.d1e57fa8.bin",
      "fill.png": "fill.b13ed6f2.png"
    }
  },
  "tall": {
    "size": [
      2160,
      3840
    ],
    "bytes": [
      280013,
      90479,
      93369,
      98586,
      101475,
      107350,
      109030,
      106819,
      104545,
      102576,
      97440,
      91767,
      75124
    ],
    "files": {
      "s00.bin": "s00.dfcdff3d.bin",
      "s01.bin": "s01.e9a2335f.bin",
      "s02.bin": "s02.5ffc0e32.bin",
      "s03.bin": "s03.805aa92e.bin",
      "s04.bin": "s04.845d5d18.bin",
      "s05.bin": "s05.02da0b8c.bin",
      "s06.bin": "s06.42998a7b.bin",
      "s07.bin": "s07.3433b8d4.bin",
      "s08.bin": "s08.b579c021.bin",
      "s09.bin": "s09.cb173f79.bin",
      "s10.bin": "s10.0ad54597.bin",
      "s11.bin": "s11.d21ba421.bin",
      "s12.bin": "s12.e49e38ef.bin",
      "poses.bin": "poses.36929368.bin",
      "fill.png": "fill.8ddaa657.png"
    }
  }
} as const

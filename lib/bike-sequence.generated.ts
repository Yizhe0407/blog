// 由 scripts/build-bike-sequence.mjs 產生，請勿手動編輯。重新出圖：pnpm bake:bike

/** index 0 = 組裝完成（頁面頂端），最後一格 = 完全拆開。 */
export const FRAME_COUNT = 72

export const ID_COLORS = {"frame":[255,0,0],"wheels":[0,255,0],"drive":[0,0,255],"cockpit":[255,255,0],"saddle":[255,0,255]} as const

export const LAYOUTS = {
  "wide": {
    "width": 3840,
    "height": 2160,
    "widths": [
      1200,
      1800,
      2400
    ],
    "crop": [
      0.1693,
      0.1329,
      0.8315,
      0.8676
    ],
    "ink": [
      0.2682,
      0.1366,
      0.7323,
      0.8639
    ],
    "idmap": [
      480,
      270
    ],
    "hotspots": [
      {
        "key": "frame",
        "box": [
          0.3413,
          0.4115,
          0.6407,
          0.794
        ],
        "anchors": [
          [
            0.5633,
            0.4819
          ],
          [
            0.4273,
            0.4764
          ],
          [
            0.418,
            0.6653
          ],
          [
            0.4602,
            0.6708
          ],
          [
            0.432,
            0.5292
          ],
          [
            0.5398,
            0.5208
          ],
          [
            0.4992,
            0.6042
          ],
          [
            0.5383,
            0.4514
          ],
          [
            0.4961,
            0.4569
          ],
          [
            0.4445,
            0.5875
          ],
          [
            0.3617,
            0.6181
          ],
          [
            0.4633,
            0.4625
          ]
        ]
      },
      {
        "key": "wheels",
        "box": [
          0.1593,
          0.4735,
          0.8328,
          0.882
        ],
        "anchors": [
          [
            0.7195,
            0.5514
          ],
          [
            0.8133,
            0.6569
          ],
          [
            0.6461,
            0.6819
          ],
          [
            0.818,
            0.7097
          ],
          [
            0.7539,
            0.5569
          ],
          [
            0.8086,
            0.7653
          ],
          [
            0.7805,
            0.8181
          ],
          [
            0.6898,
            0.5653
          ],
          [
            0.782,
            0.5819
          ],
          [
            0.6664,
            0.5986
          ],
          [
            0.6508,
            0.7375
          ],
          [
            0.6789,
            0.8069
          ]
        ]
      },
      {
        "key": "drive",
        "box": [
          0.2026,
          0.5989,
          0.4881,
          0.8659
        ],
        "anchors": [
          [
            0.4383,
            0.7597
          ],
          [
            0.4695,
            0.7653
          ]
        ]
      },
      {
        "key": "cockpit",
        "box": [
          0.5119,
          0.2135,
          0.673,
          0.3581
        ],
        "anchors": [
          [
            0.5336,
            0.2764
          ],
          [
            0.5648,
            0.2681
          ],
          [
            0.5695,
            0.3236
          ],
          [
            0.5945,
            0.2875
          ],
          [
            0.5414,
            0.3458
          ]
        ]
      },
      {
        "key": "saddle",
        "box": [
          0.3316,
          0.1379,
          0.4133,
          0.3453
        ],
        "anchors": [
          [
            0.3461,
            0.1542
          ],
          [
            0.3914,
            0.1542
          ]
        ]
      }
    ],
    "cues": [
      {
        "frame": 9,
        "text": "カチッ",
        "rotate": -10,
        "x": 0.6111,
        "y": 0.5541
      },
      {
        "frame": 26,
        "text": "ガシャン",
        "rotate": 8,
        "x": 0.4466,
        "y": 0.7521
      },
      {
        "frame": 43,
        "text": "スポッ",
        "rotate": -6,
        "x": 0.4433,
        "y": 0.1425
      }
    ],
    "files": {
      "000-1200.avif": "000-1200.0bbf42b4.avif",
      "071-1200.avif": "071-1200.1f1457fc.avif",
      "000-1800.avif": "000-1800.2fcbc8a0.avif",
      "071-1800.avif": "071-1800.4423c73b.avif",
      "000-2400.avif": "000-2400.004e07dc.avif",
      "071-2400.avif": "071-2400.e35de1b0.avif",
      "000-1200.webp": "000-1200.99e2b7f5.webp",
      "000-1800.webp": "000-1800.59c7ec67.webp",
      "000-2400.webp": "000-2400.2c3f7f33.webp",
      "071-1200.webp": "071-1200.410d6337.webp",
      "071-1800.webp": "071-1800.b658cff0.webp",
      "071-2400.webp": "071-2400.7b851b5a.webp",
      "hl-frame-1200.avif": "hl-frame-1200.e9c23ff5.avif",
      "hl-frame-1800.avif": "hl-frame-1800.5f6f5807.avif",
      "hl-frame-2400.avif": "hl-frame-2400.84975633.avif",
      "hl-wheels-1200.avif": "hl-wheels-1200.01c6537b.avif",
      "hl-wheels-1800.avif": "hl-wheels-1800.bb4d1818.avif",
      "hl-wheels-2400.avif": "hl-wheels-2400.b0ce3490.avif",
      "hl-drive-1200.avif": "hl-drive-1200.b66ee6f3.avif",
      "hl-drive-1800.avif": "hl-drive-1800.e08f4829.avif",
      "hl-drive-2400.avif": "hl-drive-2400.c8c3b6f4.avif",
      "hl-cockpit-1200.avif": "hl-cockpit-1200.69d6885d.avif",
      "hl-cockpit-1800.avif": "hl-cockpit-1800.e3ce181b.avif",
      "hl-cockpit-2400.avif": "hl-cockpit-2400.897ef9d1.avif",
      "hl-saddle-1200.avif": "hl-saddle-1200.4a81c270.avif",
      "hl-saddle-1800.avif": "hl-saddle-1800.b6e75c85.avif",
      "hl-saddle-2400.avif": "hl-saddle-2400.f9bc6804.avif",
      "idmap.png": "idmap.21f534b5.png"
    }
  },
  "tall": {
    "width": 2160,
    "height": 3840,
    "widths": [
      720,
      1080,
      1440
    ],
    "crop": [
      0.1287,
      0.1148,
      0.8755,
      0.8846
    ],
    "ink": [
      0.1324,
      0.232,
      0.8718,
      0.7664
    ],
    "idmap": [
      270,
      480
    ],
    "hotspots": [
      {
        "key": "frame",
        "box": [
          0.2678,
          0.4215,
          0.6865,
          0.6303
        ],
        "anchors": [
          [
            0.5617,
            0.4591
          ],
          [
            0.557,
            0.4424
          ],
          [
            0.4227,
            0.5505
          ],
          [
            0.3805,
            0.4512
          ],
          [
            0.5352,
            0.4732
          ],
          [
            0.3883,
            0.4811
          ],
          [
            0.5164,
            0.4873
          ],
          [
            0.4977,
            0.5013
          ],
          [
            0.4773,
            0.5163
          ],
          [
            0.4586,
            0.5303
          ],
          [
            0.3914,
            0.5514
          ],
          [
            0.5258,
            0.4416
          ]
        ]
      },
      {
        "key": "wheels",
        "box": [
          0.2052,
          0.5613,
          0.7996,
          0.8416
        ],
        "anchors": [
          [
            0.757,
            0.7579
          ],
          [
            0.7445,
            0.7737
          ],
          [
            0.718,
            0.786
          ],
          [
            0.5914,
            0.6393
          ],
          [
            0.7555,
            0.7166
          ],
          [
            0.7602,
            0.7333
          ],
          [
            0.6711,
            0.7913
          ],
          [
            0.6289,
            0.6419
          ],
          [
            0.5617,
            0.6437
          ],
          [
            0.7414,
            0.6973
          ],
          [
            0.657,
            0.6481
          ],
          [
            0.5367,
            0.6542
          ]
        ]
      },
      {
        "key": "drive",
        "box": [
          0.2158,
          0.5128,
          0.51,
          0.886
        ],
        "anchors": [
          [
            0.382,
            0.8089
          ],
          [
            0.3633,
            0.7957
          ],
          [
            0.3508,
            0.779
          ],
          [
            0.4102,
            0.8159
          ]
        ]
      },
      {
        "key": "cockpit",
        "box": [
          0.4063,
          0.1141,
          0.7393,
          0.2995
        ],
        "anchors": [
          [
            0.4977,
            0.2526
          ],
          [
            0.4898,
            0.2342
          ],
          [
            0.5242,
            0.2447
          ],
          [
            0.4742,
            0.2755
          ],
          [
            0.5852,
            0.2518
          ],
          [
            0.6023,
            0.2737
          ],
          [
            0.582,
            0.2869
          ],
          [
            0.5539,
            0.2474
          ],
          [
            0.5555,
            0.2948
          ]
        ]
      },
      {
        "key": "saddle",
        "box": [
          0.2166,
          0.1869,
          0.3379,
          0.3255
        ],
        "anchors": [
          [
            0.2773,
            0.2069
          ],
          [
            0.2414,
            0.2069
          ],
          [
            0.3055,
            0.1999
          ]
        ]
      }
    ],
    "cues": [
      {
        "frame": 9,
        "text": "カチッ",
        "rotate": -10,
        "x": 0.6171,
        "y": 0.5428
      },
      {
        "frame": 26,
        "text": "ガシャン",
        "rotate": 8,
        "x": 0.3307,
        "y": 0.7658
      },
      {
        "frame": 43,
        "text": "スポッ",
        "rotate": -6,
        "x": 0.3177,
        "y": 0.1528
      }
    ],
    "files": {
      "000-720.avif": "000-720.7bcec902.avif",
      "071-720.avif": "071-720.3dd90baa.avif",
      "000-1080.avif": "000-1080.4d04f7c9.avif",
      "071-1080.avif": "071-1080.c1b9db5d.avif",
      "000-1440.avif": "000-1440.acab27a6.avif",
      "071-1440.avif": "071-1440.879f868e.avif",
      "000-720.webp": "000-720.3319cba3.webp",
      "000-1080.webp": "000-1080.665168bf.webp",
      "000-1440.webp": "000-1440.600ced53.webp",
      "071-720.webp": "071-720.1a8d5ce1.webp",
      "071-1080.webp": "071-1080.8308c0fc.webp",
      "071-1440.webp": "071-1440.a7edc181.webp",
      "hl-frame-720.avif": "hl-frame-720.2e60b1c2.avif",
      "hl-frame-1080.avif": "hl-frame-1080.c3ce3397.avif",
      "hl-frame-1440.avif": "hl-frame-1440.467a7b4c.avif",
      "hl-wheels-720.avif": "hl-wheels-720.ac44766e.avif",
      "hl-wheels-1080.avif": "hl-wheels-1080.274d41e7.avif",
      "hl-wheels-1440.avif": "hl-wheels-1440.d1efb586.avif",
      "hl-drive-720.avif": "hl-drive-720.84c2afb9.avif",
      "hl-drive-1080.avif": "hl-drive-1080.a37f10ac.avif",
      "hl-drive-1440.avif": "hl-drive-1440.25172096.avif",
      "hl-cockpit-720.avif": "hl-cockpit-720.677be3e8.avif",
      "hl-cockpit-1080.avif": "hl-cockpit-1080.d83c40e0.avif",
      "hl-cockpit-1440.avif": "hl-cockpit-1440.18942bd1.avif",
      "hl-saddle-720.avif": "hl-saddle-720.47ce8195.avif",
      "hl-saddle-1080.avif": "hl-saddle-1080.18c7af71.avif",
      "hl-saddle-1440.avif": "hl-saddle-1440.b01f96cd.avif",
      "idmap.png": "idmap.f023bf4f.png"
    }
  }
} as const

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
      0.1828,
      0.1356,
      0.8253,
      0.8458
    ],
    "idmap": [
      480,
      270
    ],
    "hotspots": [
      {
        "key": "frame",
        "box": [
          0.3505,
          0.4053,
          0.6406,
          0.7753
        ],
        "anchors": [
          [
            0.5664,
            0.4736
          ],
          [
            0.4336,
            0.4681
          ],
          [
            0.4664,
            0.6569
          ],
          [
            0.4242,
            0.6514
          ],
          [
            0.4383,
            0.5236
          ],
          [
            0.543,
            0.5097
          ],
          [
            0.4977,
            0.6042
          ],
          [
            0.5336,
            0.4431
          ],
          [
            0.4883,
            0.4514
          ],
          [
            0.4508,
            0.5764
          ],
          [
            0.5242,
            0.5514
          ],
          [
            0.3695,
            0.6069
          ]
        ]
      },
      {
        "key": "wheels",
        "box": [
          0.1736,
          0.4656,
          0.8264,
          0.86
        ],
        "anchors": [
          [
            0.8117,
            0.6764
          ],
          [
            0.807,
            0.7319
          ],
          [
            0.7164,
            0.5403
          ],
          [
            0.7492,
            0.5458
          ],
          [
            0.6867,
            0.5569
          ],
          [
            0.7789,
            0.5708
          ],
          [
            0.6633,
            0.5903
          ],
          [
            0.8008,
            0.6153
          ],
          [
            0.6492,
            0.6375
          ],
          [
            0.6492,
            0.7153
          ],
          [
            0.7898,
            0.7792
          ],
          [
            0.6773,
            0.7875
          ]
        ]
      },
      {
        "key": "drive",
        "box": [
          0.2161,
          0.5868,
          0.4932,
          0.8452
        ],
        "anchors": [
          [
            0.4477,
            0.7431
          ],
          [
            0.4789,
            0.7458
          ],
          [
            0.4242,
            0.7097
          ]
        ]
      },
      {
        "key": "cockpit",
        "box": [
          0.5161,
          0.2132,
          0.6719,
          0.353
        ],
        "anchors": [
          [
            0.5367,
            0.2736
          ],
          [
            0.5695,
            0.3208
          ],
          [
            0.568,
            0.2653
          ],
          [
            0.5961,
            0.2847
          ]
        ]
      },
      {
        "key": "saddle",
        "box": [
          0.3413,
          0.14,
          0.4203,
          0.3409
        ],
        "anchors": [
          [
            0.3539,
            0.1542
          ],
          [
            0.3852,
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
        "x": 0.6014,
        "y": 0.5066
      },
      {
        "frame": 26,
        "text": "ガシャン",
        "rotate": 8,
        "x": 0.4574,
        "y": 0.7197
      },
      {
        "frame": 43,
        "text": "スポッ",
        "rotate": -6,
        "x": 0.4546,
        "y": 0.1447
      }
    ],
    "files": {
      "000-1200.avif": "000-1200.078a4911.avif",
      "000-1200.webp": "000-1200.c14ed0ec.webp",
      "071-1200.avif": "071-1200.90e7592a.avif",
      "071-1200.webp": "071-1200.9d20a2b7.webp",
      "hl-frame-1200.avif": "hl-frame-1200.e662ee23.avif",
      "hl-wheels-1200.avif": "hl-wheels-1200.bbfa8698.avif",
      "hl-drive-1200.avif": "hl-drive-1200.796b6752.avif",
      "hl-cockpit-1200.avif": "hl-cockpit-1200.a3033e0d.avif",
      "hl-saddle-1200.avif": "hl-saddle-1200.65c4e959.avif",
      "000-1800.avif": "000-1800.d6557384.avif",
      "000-1800.webp": "000-1800.4e4cc730.webp",
      "071-1800.avif": "071-1800.01ef3277.avif",
      "071-1800.webp": "071-1800.00dd4756.webp",
      "hl-frame-1800.avif": "hl-frame-1800.949d3dca.avif",
      "hl-wheels-1800.avif": "hl-wheels-1800.9bb9f5f3.avif",
      "hl-drive-1800.avif": "hl-drive-1800.622c3e52.avif",
      "hl-cockpit-1800.avif": "hl-cockpit-1800.8cf579d8.avif",
      "hl-saddle-1800.avif": "hl-saddle-1800.e191fd4d.avif",
      "000-2400.avif": "000-2400.69053238.avif",
      "000-2400.webp": "000-2400.99037ec9.webp",
      "071-2400.avif": "071-2400.57c3a4a6.avif",
      "071-2400.webp": "071-2400.f2d9da26.webp",
      "hl-frame-2400.avif": "hl-frame-2400.3e82928c.avif",
      "hl-wheels-2400.avif": "hl-wheels-2400.431df652.avif",
      "hl-drive-2400.avif": "hl-drive-2400.4f7f3cfe.avif",
      "hl-cockpit-2400.avif": "hl-cockpit-2400.1efc468f.avif",
      "hl-saddle-2400.avif": "hl-saddle-2400.9f0f2a80.avif",
      "idmap.png": "idmap.e37ed48d.png"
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
      0.1153,
      0.1221,
      0.8653,
      0.8776
    ],
    "idmap": [
      270,
      480
    ],
    "hotspots": [
      {
        "key": "frame",
        "box": [
          0.2688,
          0.4216,
          0.6819,
          0.6274
        ],
        "anchors": [
          [
            0.5586,
            0.4583
          ],
          [
            0.5539,
            0.4416
          ],
          [
            0.4242,
            0.5496
          ],
          [
            0.3805,
            0.4512
          ],
          [
            0.5352,
            0.4706
          ],
          [
            0.3883,
            0.4811
          ],
          [
            0.4898,
            0.5048
          ],
          [
            0.5164,
            0.4846
          ],
          [
            0.4711,
            0.5189
          ],
          [
            0.4523,
            0.533
          ],
          [
            0.393,
            0.5505
          ],
          [
            0.5227,
            0.4416
          ]
        ]
      },
      {
        "key": "wheels",
        "box": [
          0.2068,
          0.5601,
          0.7932,
          0.8358
        ],
        "anchors": [
          [
            0.7492,
            0.7579
          ],
          [
            0.7227,
            0.7781
          ],
          [
            0.6945,
            0.7851
          ],
          [
            0.7555,
            0.7412
          ],
          [
            0.5898,
            0.6366
          ],
          [
            0.7523,
            0.7184
          ],
          [
            0.6211,
            0.6384
          ],
          [
            0.5602,
            0.6402
          ],
          [
            0.7398,
            0.6982
          ],
          [
            0.6508,
            0.7851
          ],
          [
            0.6492,
            0.6446
          ],
          [
            0.5227,
            0.6621
          ]
        ]
      },
      {
        "key": "drive",
        "box": [
          0.2174,
          0.5119,
          0.5086,
          0.8798
        ],
        "anchors": [
          [
            0.3805,
            0.8018
          ],
          [
            0.3508,
            0.7755
          ],
          [
            0.407,
            0.8098
          ],
          [
            0.3758,
            0.7851
          ],
          [
            0.3508,
            0.7983
          ]
        ]
      },
      {
        "key": "cockpit",
        "box": [
          0.4056,
          0.1201,
          0.7341,
          0.3012
        ],
        "anchors": [
          [
            0.4945,
            0.2553
          ],
          [
            0.4883,
            0.2368
          ],
          [
            0.5211,
            0.2474
          ],
          [
            0.4648,
            0.2799
          ],
          [
            0.5836,
            0.2544
          ],
          [
            0.5961,
            0.279
          ],
          [
            0.5727,
            0.2913
          ],
          [
            0.5508,
            0.25
          ]
        ]
      },
      {
        "key": "saddle",
        "box": [
          0.2183,
          0.19,
          0.3382,
          0.3267
        ],
        "anchors": [
          [
            0.2773,
            0.2096
          ],
          [
            0.2461,
            0.2087
          ],
          [
            0.3055,
            0.2025
          ]
        ]
      }
    ],
    "cues": [
      {
        "frame": 9,
        "text": "カチッ",
        "rotate": -10,
        "x": 0.6022,
        "y": 0.526
      },
      {
        "frame": 26,
        "text": "ガシャン",
        "rotate": 8,
        "x": 0.3554,
        "y": 0.7287
      },
      {
        "frame": 43,
        "text": "スポッ",
        "rotate": -6,
        "x": 0.3329,
        "y": 0.1548
      }
    ],
    "files": {
      "000-720.avif": "000-720.5be1abea.avif",
      "000-720.webp": "000-720.154c4c7d.webp",
      "071-720.avif": "071-720.291f66fe.avif",
      "071-720.webp": "071-720.4a7fed15.webp",
      "hl-frame-720.avif": "hl-frame-720.93f74ca9.avif",
      "hl-wheels-720.avif": "hl-wheels-720.e1ab7539.avif",
      "hl-drive-720.avif": "hl-drive-720.6490d04b.avif",
      "hl-cockpit-720.avif": "hl-cockpit-720.fd6931be.avif",
      "hl-saddle-720.avif": "hl-saddle-720.4743b7d8.avif",
      "000-1080.avif": "000-1080.e7b0e4d9.avif",
      "000-1080.webp": "000-1080.56c812f8.webp",
      "071-1080.avif": "071-1080.3e8a2d91.avif",
      "071-1080.webp": "071-1080.71d63ad3.webp",
      "hl-frame-1080.avif": "hl-frame-1080.95df69db.avif",
      "hl-wheels-1080.avif": "hl-wheels-1080.d65e0936.avif",
      "hl-drive-1080.avif": "hl-drive-1080.05e466f3.avif",
      "hl-cockpit-1080.avif": "hl-cockpit-1080.6f36bf23.avif",
      "hl-saddle-1080.avif": "hl-saddle-1080.4eece767.avif",
      "000-1440.avif": "000-1440.112f0962.avif",
      "000-1440.webp": "000-1440.ff2f7ffc.webp",
      "071-1440.avif": "071-1440.6896bbf8.avif",
      "071-1440.webp": "071-1440.0e960497.webp",
      "hl-frame-1440.avif": "hl-frame-1440.da9a5d71.avif",
      "hl-wheels-1440.avif": "hl-wheels-1440.fb8c8e55.avif",
      "hl-drive-1440.avif": "hl-drive-1440.a7d78766.avif",
      "hl-cockpit-1440.avif": "hl-cockpit-1440.4220dfd4.avif",
      "hl-saddle-1440.avif": "hl-saddle-1440.fec7083d.avif",
      "idmap.png": "idmap.bbecd196.png"
    }
  }
} as const

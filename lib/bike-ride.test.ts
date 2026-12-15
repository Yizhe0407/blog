import { describe, expect, it } from "vitest"

import { PARTS } from "@/lib/bike-parts.generated"
import { SIDE_PARTS, crankOf, loadCrank } from "@/lib/bike-crank"
import { type Ride, coversOf, emptyRide, gearsOf, hiddenMaps, isMoving, isRolling, poseRide, rollRide, runChain, splitMoving, tapRide } from "@/lib/bike-ride"
import { CHAIN_LOOP, COG_RADIUS, RING_RADIUS } from "@/lib/bike-gears.generated"
import { FOCAL, MAX_PARTS, OFFSETS } from "@/lib/bike-strokes-codec"
import { type TapKey, emptyStir, partId } from "@/lib/bike-taps"
import { HIDDEN_REACH, HIDDEN_SIZE } from "@/lib/bike-wheels.generated"

const run = (ride: Ride, ms: number, assembled = true) => {
  for (let t = 0; t < ms; t += 16) rollRide(ride, 16, assembled)
  return ride
}
const tapped = (...keys: TapKey[]) => {
  const ride = emptyRide()
  for (const k of keys) tapRide(ride, k)
  return ride
}
const rollTime = (ride: Ride) => {
  let ms = 0
  for (; isRolling(ride.wheels.front) && ms < 60000; ms += 16) rollRide(ride, 16, true)
  return ms
}

const pose = new Float32Array(OFFSETS + MAX_PARTS * 3)
// 桌機第 0 格的鏡頭；完整的線條是從這裡看出去編碼的，換一個就解不回原位
pose.set([0.624695, -0.7808688, 0, -16.0510674, 0.2925186, 0.2340148, 0.9271839, -38.1123123, -0.724009, -0.5792072, 0.3746065, -328.529602])
pose[FOCAL] = 4266.6667
const gears = gearsOf("wide", pose, [3840, 2160])
const crank = crankOf(await loadCrank("wide"), pose, [3840, 2160])

describe("輪子", () => {
  it("點前輪只有前輪轉，踩踏板帶動後輪", () => {
    const front = run(tapped("front"), 300)
    expect(front.wheels.front.speed).toBeGreaterThan(4)
    expect(front.wheels.rear.speed).toBe(0)
    const drive = run(tapped("drive"), 300)
    expect(drive.wheels.rear.speed).toBeGreaterThan(4)
    expect(drive.wheels.front.speed).toBe(0)
  })

  it("連點轉得更快更久，但有上限", () => {
    expect(rollTime(tapped("front", "front", "front"))).toBeGreaterThan(rollTime(tapped("front")) * 1.2)
    const many = tapped(...Array<TapKey>(20).fill("front"))
    let top = 0
    for (let i = 0; i < 200; i++) top = Math.max(top, run(many, 16).wheels.front.speed)
    expect(top).toBeLessThanOrEqual(14)
  })

  it.each(["front", "rear", "drive", "leftHood", "rightHood"] as const)("點 %s 最後一定停回線稿的位置", (key) => {
    expect(isMoving(run(tapped(key), 20000), true)).toBe(false)
  })

  it("更新率不同，結果差不多", () => {
    const [a, b] = [tapped("front"), tapped("front")]
    for (let t = 0; t < 960; t += 16) rollRide(a, 16, true)
    for (let t = 0; t < 960; t += 8) rollRide(b, 8, true)
    expect(Math.abs(a.wheels.front.speed - b.wheels.front.speed)).toBeLessThan(0.1)
  })

  it("開始拆車時很快轉回原位", () => {
    expect(isMoving(run(run(tapped("front", "drive"), 700), 2500, false), false)).toBe(false)
    const ride = run(run(tapped("front"), 700), 600, false)
    expect(ride.wheels.front).toEqual({ angle: 0, speed: 0, push: 0, drawn: false })
  })
})

describe("煞車", () => {
  const both = () => run(tapped("front", "front", "drive", "drive"), 800)

  it.each([
    ["leftHood", "front", "rear", "左煞車把", "右煞車把", "前碟盤", "後碟盤"],
    ["rightHood", "rear", "front", "右煞車把", "左煞車把", "後碟盤", "前碟盤"],
  ] as const)("%s 只煞 %s，半秒內停住", (hood, braked, free, lever, otherLever, disc, otherDisc) => {
    const ride = both()
    tapRide(ride, hood)
    run(ride, 100)
    const stir = emptyStir()
    poseRide(ride, pose.slice(), stir, crank)
    expect(stir.turns[partId(lever) * 3 + 2]).toBeGreaterThan(0.2)
    expect(stir.turns[partId(otherLever) * 3 + 2]).toBe(0)
    expect(stir.tints[partId(disc)]).toBeGreaterThan(0.8)
    expect(stir.tints[partId(otherDisc)]).toBe(0)
    run(ride, 350)
    expect(isRolling(ride.wheels[braked])).toBe(false)
    expect(isRolling(ride.wheels[free])).toBe(true)
    expect(run(ride, 600).brakes[braked].lever).toBe(0)
  })

  it("只有拉著的煞車把要遮線與補線，放開後就沒有", () => {
    const ride = tapped("rightHood")
    expect(coversOf("tall", ride, pose, crank)).toEqual([])
    const [cover, ...rest] = coversOf("tall", run(ride, 100), pose, crank)
    expect(rest).toEqual([])
    expect(cover.slot).toBe(1)
    expect(cover.angle).toBeGreaterThan(0.2)
    expect(cover.segs.length).toBeGreaterThan(0)
    expect(cover.segs.length % 9).toBe(0)
    expect(coversOf("tall", run(ride, 1500), pose, crank)).toEqual([])
  })

  it("那顆輪子在轉才有煞車聲", () => {
    const ride = run(tapped("front"), 300)
    expect(tapRide(ride, "leftHood")).toEqual(["キキッ"])
    expect(tapRide(ride, "rightHood")).toEqual(["カチッ"])
  })

  it("左右對得上模型：騎士右手邊跟傳動同一側", () => {
    const side = (name: string) => Math.sign(PARTS.find((p) => p.name === name)!.center[0])
    for (const name of ["變把", "煞車把"]) {
      expect(side(`右${name}`)).toBe(side("鏈條"))
      expect(side(`左${name}`)).toBe(-side("鏈條"))
    }
  })
})

describe("傳動", () => {
  const chain = partId("鏈條")
  const link = (i: number) => [CHAIN_LOOP[i * 2], CHAIN_LOOP[i * 2 + 1]]
  // 一節鏈條外側的一小段線
  const bit = (i: number) => Float32Array.from([-4, link(i)[0], link(i)[1] + 0.4, -4, link(i + 1)[0], link(i + 1)[1] + 0.4, 0.5, 0.5, chain])

  it("鏈條沒動時跟原本一樣，走一整圈也回到原位", () => {
    const segs = bit(20)
    const around = Array.from({ length: CHAIN_LOOP.length / 2 }, (_, i) => {
      const [a, b] = [link(i), link((i + 1) % (CHAIN_LOOP.length / 2))]
      return Math.hypot(b[0] - a[0], b[1] - a[1])
    }).reduce((a, b) => a + b)
    for (const d of [0, around]) runChain(segs, d).forEach((v, i) => expect(v).toBeCloseTo(segs[i], 2))
  })

  it("往前踩時大盤上緣的鏈條往車頭走，離鏈條的距離不變", () => {
    const [, by, bz] = PARTS[partId("五通螺絲")].center
    const top = Array.from({ length: CHAIN_LOOP.length / 2 }, (_, i) => i).find((i) => Math.abs(link(i)[0] - by) < 1 && link(i)[1] > bz)!
    const segs = bit(top)
    const moved = runChain(segs, 1)
    expect(moved[1]).toBeLessThan(segs[1] - 0.8)
    const r = (s: Float32Array) => Math.hypot(s[1] - by, s[2] - bz)
    expect(r(moved)).toBeCloseTo(r(segs), 0)
  })

  it("飛輪跟鏈條走一樣的長度，碟盤跟著自己的輪子", () => {
    const ride = run(tapped("drive", "front"), 200)
    const stir = emptyStir()
    poseRide(ride, pose.slice(), stir, crank)
    const angle = (name: Parameters<typeof partId>[0]) => stir.turns[partId(name) * 3 + 2]
    expect(ride.crank.run).toBeCloseTo(ride.crank.angle * RING_RADIUS, 3)
    expect(angle("飛輪") * COG_RADIUS).toBeCloseTo(ride.crank.run, 3)
    expect(angle("前碟盤")).toBeCloseTo(ride.wheels.front.angle, 4)
    expect(angle("後碟盤")).toBeCloseTo(ride.wheels.rear.angle, 4)
  })

  it("踩踏板後改畫完整的線，停下後維持，拆車才換回來", () => {
    const ride = run(tapped("drive"), 20000)
    const keys = (r: Ride) => splitMoving("wide", r, bit(3), pose, gears, crank).spins.map((s) => s.key)
    expect(keys(ride)).toEqual(["rear", "rearDisc", "cassette", "chain", "crankRight", "crankLeft"])
    expect(splitMoving("wide", ride, bit(3), pose, gears, crank).still.length).toBe(0)
    expect(isMoving(ride, true)).toBe(false)
    expect(keys(run(ride, 1500, false))).toEqual([])
  })
})

describe("踏板", () => {
  const turned = (...keys: TapKey[]) => run(tapped(...keys), 30000).crank.run / RING_RADIUS / (Math.PI * 2)

  it("只往前轉，轉整數圈後停回線稿的角度，連點轉更多圈", () => {
    const ride = tapped("drive")
    let last = 0
    for (let i = 0; i < 1000; i++) {
      run(ride, 16)
      expect(ride.crank.run).toBeGreaterThanOrEqual(last)
      last = ride.crank.run
    }
    expect(ride.crank).toMatchObject({ angle: 0, speed: 0 })
    expect(turned("drive")).toBeGreaterThan(0.99)
    expect(turned("drive")).toBeCloseTo(Math.round(turned("drive")), 3)
    expect(turned("drive", "drive", "drive")).toBeGreaterThan(turned("drive") + 0.9)
  })

  it("慢下來時不會突然變速", () => {
    const ride = run(tapped("drive", "drive"), 600)
    for (let i = 0; i < 1000; i++) {
      const before = ride.crank.speed
      expect(Math.abs(run(ride, 16).crank.speed - before)).toBeLessThan(0.15)
    }
  })

  it("後輪不會比鏈條帶的慢，煞住後輪時踏板也停，放開後可以再踩", () => {
    const ride = tapped("drive", "drive")
    for (let i = 0; i < 100; i++) expect(run(ride, 16).wheels.rear.speed).toBeGreaterThanOrEqual((ride.crank.speed * RING_RADIUS) / COG_RADIUS - 1e-6)
    tapRide(ride, "rightHood")
    expect(run(ride, 450).crank.speed).toBe(0)
    tapRide(run(ride, 1000), "drive")
    expect(run(ride, 20000).crank).toMatchObject({ angle: 0, speed: 0 })
  })

  it("換到下一個角度描的線時，曲柄與踏板的位置接得上", () => {
    const at = (angle: number) => {
      const ride = emptyRide()
      Object.assign(ride.crank, { angle, drawn: true })
      const [p, stir] = [pose.slice(), emptyStir()]
      poseRide(ride, p, stir, crank)
      const pedal = partId("右卡踏")
      const lines = splitMoving("wide", ride, new Float32Array(), p, gears, crank).spins.find((s) => s.key === "crankRight")!.segs
      const ys = Array.from({ length: lines.length / 9 }, (_, i) => lines.subarray(i * 9, i * 9 + 9)).filter((s) => s[8] === pedal).flatMap((s) => [s[1], s[4]])
      return { rest: stir.turns[partId("大盤") * 3 + 2], front: Math.min(...ys) + p[OFFSETS + pedal * 3 + 1] }
    }
    const half = Math.PI / crank.steps
    for (let i = 0; i < crank.steps; i++) {
      const edge = (i * 2 + 1) * half - (i * 2 + 1 > crank.steps ? Math.PI * 2 : 0)
      const [a, b] = [at(edge - 1e-4), at(edge + 1e-4)]
      expect(a.rest).toBeCloseTo(half, 3)
      expect(b.rest).toBeCloseTo(-half, 3)
      expect(Math.abs(a.front - b.front)).toBeLessThan(0.6)
    }
  })

  it("每個角度兩側都有線與遮擋圖", () => {
    for (let i = 0; i < crank.steps; i++)
      for (const side of ["right", "left"] as const) {
        expect(crank.linesAt(i)[side].length).toBeGreaterThan(0)
        expect(crank.coverAt(side, i).some((v) => v === 255)).toBe(true)
        expect([...crank.linesAt(i)[side]].filter((_, n) => n % 9 === 8).every((p) => SIDE_PARTS[side].includes(p))).toBe(true)
      }
  })
})

describe("splitMoving", () => {
  const [y, z] = [-56.85, 33.12]
  const front = partId("前輪")
  const around = (r: number, deg: number, part: number) => {
    const [a, b] = [(deg * Math.PI) / 180, ((deg + 2) * Math.PI) / 180]
    return [0, y + r * Math.cos(a), z + r * Math.sin(a), 0, y + r * Math.cos(b), z + r * Math.sin(b), 0.5, 0.5, part]
  }
  const art = Float32Array.from([...around(1, 0, front), ...around(12, 0, front), ...around(26.5, 0, front), ...around(33, 0, front), ...around(12, 0, partId("前叉"))])

  it("沒在轉就原封不動", () => {
    expect(splitMoving("wide", emptyRide(), art, pose, gears, crank)).toEqual({ still: art, spins: [] })
  })

  it("停下後維持完整的輻條，開始拆車才換回線稿", () => {
    const ride = run(tapped("front"), 20000)
    expect(isMoving(ride, true)).toBe(false)
    expect(splitMoving("wide", ride, art, pose, gears, crank).spins.map((s) => s.key)).toEqual(["front", "frontDisc"])
    expect(isMoving(ride, false)).toBe(true)
    expect(splitMoving("wide", run(ride, 16, false), art, pose, gears, crank).still).toBe(art)
  })

  it("留下花鼓、外胎與別的零件，輻條與輪框線換成完整的", () => {
    const { still, spins } = splitMoving("wide", run(tapped("front"), 300), art, pose, gears, crank)
    expect([...still].filter((_, i) => i % 9 === 8)).toEqual([front, front, partId("前叉")])
    expect(spins.map((s) => s.key)).toEqual(["front", "frontDisc"])
    const rows = Array.from({ length: spins[0].segs.length / 9 }, (_, i) => spins[0].segs.subarray(i * 9, i * 9 + 9))
    const ends = rows.map((s) => Math.hypot(s[4] - y, s[5] - z))
    // 24 根輻條加氣嘴在最後，前面是輪框線
    expect(ends.slice(-25).every((r) => Math.abs(r - 26) < 0.1)).toBe(true)
    expect(ends.length).toBe(120 + 25)
    // 整圈相接，沒有缺口
    rows.slice(0, -25).forEach((s, i, rim) => expect([...s.subarray(3, 6)]).toEqual([...rim[(i + 1) % rim.length].subarray(0, 3)]))
  })
})

describe("hiddenMaps", () => {
  const at = (map: Uint8Array, y: number, z: number) => {
    const cell = (v: number) => Math.floor(((v / HIDDEN_REACH) * 0.5 + 0.5) * HIDDEN_SIZE)
    return map[cell(z) * HIDDEN_SIZE + cell(y)]
  }
  it.each(["wide", "tall"] as const)("%s：前叉擋住輪心上方，下方沒東西擋", (layout) => {
    const map = hiddenMaps(layout, crank).find(([k]) => k === "front")![1]
    expect(map.length).toBe(HIDDEN_SIZE ** 2)
    expect(map.some((v) => v === 255)).toBe(true)
    for (let y = -15; y <= 15; y += 3) expect(at(map, y, -18)).toBe(0)
  })
})

import { PARTS } from "@/lib/bike-parts.generated"
import { type Crank, SIDES, SIDE_PARTS } from "@/lib/bike-crank"
import { OFFSETS, decodeFrame, unpackBase64, unpackMask } from "@/lib/bike-strokes-codec"
import { CHAIN_LOOP, COG_RADIUS, GEAR_LINES, GEAR_MASKS, RING_RADIUS } from "@/lib/bike-gears.generated"
import { BEHIND, COVER, COVER_REACH } from "@/lib/bike-levers.generated"
import type { Cover, Spin, SpinKey } from "@/lib/bike-strokes"
import { type Stir, TAPS, type TapKey, partId } from "@/lib/bike-taps"
import { HIDDEN, HIDDEN_REACH, RIMS, SPOKES } from "@/lib/bike-wheels.generated"

/**
 * 組好的車會自己動的部分：兩顆輪子有慣性，踩踏板帶動鏈條、飛輪與後輪，變把可以煞車。
 * 角度是弧度、速度是 rad/s，正的是前進方向；輪子 0 度時氣嘴在正下方，跟線稿一樣。
 */
type Turning = { angle: number; speed: number }
/** drawn：已經改畫完整的線條（輻條與碟盤、鏈條與飛輪）。只在開始轉與拆車時切換，停著不動時換會看到線條跳一下。 */
type Drawn = Turning & { drawn: boolean }
type Wheel = Drawn & { push: number }
/** run：鏈條總共走了多遠；parking：正在慢下來，準備停回線稿的角度。 */
type Pedals = Wheel & { run: number; parking: boolean }
/** lever：煞車把拉了多少，0–1；ms：還要拉多久。 */
type Brake = { lever: number; ms: number }
type Key = "front" | "rear"
export type Ride = { wheels: Record<Key, Wheel>; brakes: Record<Key, Brake>; crank: Pedals }

const KEYS = ["front", "rear"] as const
const WHEEL_PART = { front: partId("前輪"), rear: partId("後輪") }
// 左手前煞、右手後煞
const HOODS: Partial<Record<TapKey, Key>> = { leftHood: "front", rightHood: "rear" }
const LEVER_PART = { front: partId("左煞車把"), rear: partId("右煞車把") }
const HOOD_PARTS = (["左變把", "左煞車把", "右變把", "右煞車把"] as const).map(partId)
const CLAMPED = { front: [partId("前碟盤")], rear: [partId("後碟盤"), partId("後卡鉗")] }
const BRAKE_TEXT = ["キキッ"] as const

const PUSH = 8
// 再快的話，輻條每格會轉超過半組，看起來像倒轉
const TOP_SPEED = 14
const DRAG = 0.45
// 氣嘴比較重，輪子慢下來後會晃回正下方
const VALVE_PULL = 3
const SLOW_DRAG = 2
const BRAKE_MS = 450
const BRAKE = 42
const LEVER = 0.3
// 飛輪比大盤小，踏板轉一圈後輪轉兩圈多
const GEAR_RATIO = RING_RADIUS / COG_RADIUS
const PEDAL_PUSH = 3.2
const PEDAL_TOP = TOP_SPEED / GEAR_RATIO
const PEDAL_DRAG = 0.8
// 慢到這個速度就維持著，等轉到能停回原位的地方再慢慢停
const PEDAL_CRUISE = 2.4
const PEDAL_PARK = 2.2

const stopped = (): Wheel => ({ angle: 0, speed: 0, push: 0, drawn: false })
export const emptyRide = (): Ride => ({
  wheels: { front: stopped(), rear: stopped() },
  brakes: { front: { lever: 0, ms: 0 }, rear: { lever: 0, ms: 0 } },
  crank: { ...stopped(), run: 0, parking: false },
})

export const isRolling = ({ push, speed }: Wheel) => push > 1 || Math.abs(speed) > 2

/** 點零件帶來的動作，回傳要跳的擬聲字：那顆輪子在轉時按變把是煞車聲。 */
export function tapRide(ride: Ride, key: TapKey): readonly string[] {
  const { wheels, brakes, crank } = ride
  if (key === "front" || key === "rear") Object.assign(wheels[key], { push: wheels[key].push + PUSH, drawn: true })
  if (key === "drive") {
    Object.assign(crank, { push: crank.push + PEDAL_PUSH, parking: false, drawn: true })
    wheels.rear.drawn = true
  }
  const braked = HOODS[key]
  if (braked) brakes[braked].ms = BRAKE_MS
  return braked && isRolling(wheels[braked]) ? BRAKE_TEXT : TAPS[key].text
}

/** 還需要繼續推進嗎；開始拆車後，完整的線條要換回線稿才算結束。 */
export const isMoving = ({ wheels, brakes, crank }: Ride, assembled: boolean) =>
  crank.speed !== 0 ||
  crank.push !== 0 ||
  (crank.drawn && !assembled) ||
  KEYS.some((k) => {
    const w = wheels[k]
    return w.angle !== 0 || w.speed !== 0 || w.push !== 0 || (w.drawn && !assembled) || brakes[k].lever !== 0 || brakes[k].ms > 0
  })

const TURN = Math.PI * 2
const atRest = (t: Turning) => Math.abs(t.angle) < 0.0004 && Math.abs(t.speed) < 0.002

/** 踩下去的力道分幾格給出去，這次拿到多少。 */
function give(t: { push: number }, dt: number): number {
  const given = t.push < 0.05 ? t.push : t.push * (1 - Math.exp(-dt / 0.08))
  t.push -= given
  return given
}

/** 踏板只往前轉，最後停回線稿的角度；被煞停的話就停在那裡。 */
function turnPedals(c: Pedals, dt: number, assembled: boolean) {
  if (!assembled) {
    // 花紋每兩節重複一次，只要退回最近的一樣的位置
    const fade = Math.exp(-dt / 0.06)
    Object.assign(c, { angle: c.angle * fade, run: (c.run % (PITCH * 2)) * fade, speed: 0, push: 0, parking: false })
    if (atRest(c)) Object.assign(c, { angle: 0, run: 0, drawn: false })
    return
  }
  const pushing = c.push > 0
  c.speed = Math.min(PEDAL_TOP, c.speed + give(c, dt))
  if (c.speed === 0) return
  const slowed = c.speed - PEDAL_DRAG * c.speed * dt
  const left = c.angle < 0 ? -c.angle : TURN - c.angle
  c.speed = pushing ? slowed : Math.max(slowed, Math.min(c.speed, PEDAL_CRUISE))
  // 離原位還遠才開始準備停，太近就再轉一圈
  if (!pushing && c.speed <= Math.min(PEDAL_CRUISE, PEDAL_PARK * left)) c.parking = true
  if (c.parking) c.speed = Math.min(c.speed, PEDAL_PARK * left)
  const turned = c.parking && left < 0.0004 ? left : c.speed * dt
  c.angle += turned
  c.run += turned * RING_RADIUS
  if (turned === left) Object.assign(c, { angle: 0, speed: 0, parking: false })
  else if (c.angle > Math.PI) c.angle -= TURN
}

/** 踏板在轉時，後輪不會比鏈條帶的慢；煞住後輪時踏板也踩不動。 */
function chainDrive(w: Wheel, c: Pedals, braking: boolean) {
  if (c.speed === 0) return
  if (!braking) w.speed = Math.max(w.speed, c.speed * GEAR_RATIO)
  else if (w.speed < c.speed * GEAR_RATIO) Object.assign(c, { speed: Math.max(0, w.speed) / GEAR_RATIO, push: 0, parking: false })
}

/** 往前推進 ms 毫秒。assembled 為 false 時（開始拆車）很快轉回原位，線稿才接得上。 */
export function rollRide(ride: Ride, ms: number, assembled: boolean) {
  for (let left = ms; left > 0; left -= 8) {
    const step = Math.min(8, left)
    const dt = step / 1000
    turnPedals(ride.crank, dt, assembled)

    for (const key of KEYS) {
      const brake = ride.brakes[key]
      brake.ms = assembled ? Math.max(0, brake.ms - step) : 0
      brake.lever += ((brake.ms > 0 ? 1 : 0) - brake.lever) * (1 - Math.exp(-step / 45))
      if (brake.ms === 0 && brake.lever < 0.01) brake.lever = 0

      const w = ride.wheels[key]
      if (!assembled) {
        Object.assign(w, { angle: w.angle * Math.exp(-step / 60), speed: 0, push: 0 })
        if (atRest(w)) Object.assign(w, { angle: 0, drawn: false })
        continue
      }
      w.speed = Math.min(TOP_SPEED, w.speed + give(w, dt))
      w.speed -= (VALVE_PULL * Math.sin(w.angle) + (DRAG + (Math.abs(w.speed) < 2.5 ? SLOW_DRAG : 0)) * w.speed) * dt
      if (brake.lever > 0) w.speed = Math.sign(w.speed) * Math.max(0, Math.abs(w.speed) - BRAKE * brake.lever * dt)
      w.angle += w.speed * dt
      if (key === "rear") chainDrive(w, ride.crank, brake.lever > 0)
      if (Math.abs(w.angle) > Math.PI) w.angle -= Math.sign(w.angle) * Math.PI * 2
      if (w.push === 0 && atRest(w)) Object.assign(w, { angle: 0, speed: 0 })
    }
  }
}

const [, CRANK_Y, CRANK_Z] = PARTS[partId("五通螺絲")].center
// 煞車把的軸在頂端
const LEVER_Y = -62.5
const LEVER_Z = 81.5

/** 曲柄目前用哪個角度描的線，與還要再轉多少。 */
function crankStep({ angle }: Pedals, steps: number): [index: number, rest: number] {
  const i = Math.round((angle / TURN) * steps)
  return [(i + steps) % steps, angle - (i / steps) * TURN]
}

/** 那一側遮擋圖的中心；敲車架時整台車會晃，要跟著移。 */
function crankHub(side: (typeof SIDES)[number], pose: ArrayLike<number>, crank: Crank): [number, number, number] {
  const o = OFFSETS + partId("五通螺絲") * 3
  return [crank.x[side] + pose[o], CRANK_Y + pose[o + 1], CRANK_Z + pose[o + 2]]
}

/** 把曲柄、飛輪、碟盤與煞車把的轉動疊進 stir，踏板保持水平所以是位移，疊進 pose；輻條與鏈條另外算，見 splitMoving。 */
export function poseRide(ride: Ride, pose: Float32Array, { turns, tints }: Stir, crank: Crank) {
  const [step, rest] = crankStep(ride.crank, crank.steps)
  for (const name of ["大盤", "曲柄", "五通螺絲"] as const) turns.set([CRANK_Y, CRANK_Z, rest], partId(name) * 3)
  const from = (step / crank.steps) * TURN
  for (const name of ["右卡踏", "左卡踏"] as const) {
    const [y, z] = [crank.spindles[name][0] - CRANK_Y, crank.spindles[name][1] - CRANK_Z]
    const at = (a: number) => [Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z]
    const [a, b] = [at(from), at(from + rest)]
    pose[OFFSETS + partId(name) * 3 + 1] += b[0] - a[0]
    pose[OFFSETS + partId(name) * 3 + 2] += b[1] - a[1]
  }
  const [, hubY, hubZ] = center("rear")
  turns.set([hubY, hubZ, ride.crank.run / COG_RADIUS], gearPart("cassette") * 3)
  for (const key of KEYS) {
    const [, y, z] = center(key)
    turns.set([y, z, ride.wheels[key].angle], gearPart(DISC[key]) * 3)
    const { lever } = ride.brakes[key]
    turns.set([LEVER_Y, LEVER_Z, LEVER * lever], LEVER_PART[key] * 3)
    for (const p of CLAMPED[key]) tints[p] = Math.max(tints[p], lever)
  }
}

const BEHIND_SEGS = {
  wide: { front: Float32Array.from(BEHIND.wide.front), rear: Float32Array.from(BEHIND.wide.rear) },
  tall: { front: Float32Array.from(BEHIND.tall.front), rear: Float32Array.from(BEHIND.tall.rear) },
}

const NONE = new Float32Array()
const COVER_MAPS = {
  wide: { front: unpackMask(COVER.wide.front), rear: unpackMask(COVER.wide.rear) },
  tall: { front: unpackMask(COVER.tall.front), rear: unpackMask(COVER.tall.rear) },
}

/** 會動又擋在前面的煞車把與曲柄：它們讓開的地方要補上後面的線，壓過去的地方要遮掉。 */
export function coversOf(layout: Layout, ride: Ride, pose: ArrayLike<number>, crank: Crank): Cover[] {
  const levers = KEYS.filter((key) => ride.brakes[key].lever > 0).map((key): Cover => {
    const part = LEVER_PART[key]
    const [x, y, z] = PARTS[part].center
    const o = OFFSETS + part * 3
    const [dx, dy, dz] = [pose[o], pose[o + 1], pose[o + 2]]
    return {
      slot: key === "front" ? 0 : 1,
      map: COVER_MAPS[layout][key],
      reach: COVER_REACH,
      center: [x + dx, y + dy, z + dz],
      pivot: [LEVER_Y + dy, LEVER_Z + dz],
      angle: LEVER * ride.brakes[key].lever,
      segs: BEHIND_SEGS[layout][key],
      parts: HOOD_PARTS,
    }
  })
  // 後輪的輻條是完整的，也要靠它裁掉曲柄後面的部分
  if (!ride.wheels.rear.drawn && !ride.crank.drawn) return levers
  const [step, rest] = crankStep(ride.crank, crank.steps)
  const cranks = SIDES.map((side, i): Cover => {
    const hub = crankHub(side, pose, crank)
    return {
      slot: 2 + i,
      map: crank.coverAt(side, step),
      reach: crank.reach,
      center: hub,
      pivot: [hub[1], hub[2]],
      angle: rest,
      segs: ride.crank.drawn && side === "right" ? crank.behind : NONE,
      parts: [...SIDE_PARTS.right, ...SIDE_PARTS.left],
    }
  })
  return [...levers, ...cranks]
}

// 花鼓以內與輪框以外都是圓的，轉起來看不出來，留著原本的線；中間的輻條、氣嘴與輪框線重畫
const HUB = 2.9
const RIM = 26
const RIM_OUTER = 28
const HALF = 0.5
// 氣嘴從輪框往內凸出多少
const VALVE_IN = 23.4

type Layout = keyof typeof RIMS
const center = (key: Key) => PARTS[WHEEL_PART[key]].center

const spokesOf = (key: Key) => {
  const [x, y, z] = center(key)
  const lines = SPOKES[key].map(([ax, ay, az, bx, by, bz]) => {
    const [ra, rb] = [Math.hypot(ay - y, az - z), Math.hypot(by - y, bz - z)]
    const at = (r: number) => {
      const u = (r - ra) / (rb - ra)
      return [ax + (bx - ax) * u, ay + (by - ay) * u - y, az + (bz - az) * u - z]
    }
    return [...at(HUB), ...at(RIM)]
  })
  return [...lines, [x, 0, -VALVE_IN, x, 0, -RIM]]
}
const rimOf = (layout: Layout, key: Key) => {
  const [x, y, z] = center(key)
  const points = RIMS[layout][key].map((r, i, all) => {
    const a = (i / all.length) * Math.PI * 2
    return [x, y + r * Math.cos(a), z + r * Math.sin(a)]
  })
  return points.flatMap((p, i) => [...p, ...points[(i + 1) % points.length], HALF, HALF, WHEEL_PART[key]])
}
const RIM_SEGS = {
  wide: { front: rimOf("wide", "front"), rear: rimOf("wide", "rear") },
  tall: { front: rimOf("tall", "front"), rear: rimOf("tall", "rear") },
}
const LINES = { front: spokesOf("front"), rear: spokesOf("rear") }

const GEARS = { frontDisc: "前碟盤", rearDisc: "後碟盤", cassette: "飛輪", chain: "鏈條" } as const
type Gear = keyof typeof GEARS
const GEAR_KEYS = Object.keys(GEARS) as Gear[]
const DISC = { front: "frontDisc", rear: "rearDisc" } as const
const gearPart = (key: Gear) => partId(GEARS[key])
export type Gears = Record<Gear, Float32Array>

/** 解開碟盤、飛輪與鏈條的完整線條；pose 是第 0 格的姿勢。 */
export function gearsOf(layout: Layout, pose: ArrayLike<number>, size: readonly number[]): Gears {
  const segs = decodeFrame(unpackBase64(GEAR_LINES[layout]), pose, size)
  return Object.fromEntries(GEAR_KEYS.map((key) => [key, segs.filter((_, n) => segs[n - (n % 9) + 8] === gearPart(key))])) as Gears
}

const ROLLERS = CHAIN_LOOP.length / 2
const roller = (i: number) => {
  const k = (((i % ROLLERS) + ROLLERS) % ROLLERS) * 2
  return [CHAIN_LOOP[k], CHAIN_LOOP[k + 1]] as const
}
// 滾子間距幾乎一樣，所以走多遠可以直接換成幾顆滾子
const PITCH = Array.from({ length: ROLLERS }, (_, i) => Math.hypot(roller(i + 1)[0] - roller(i)[0], roller(i + 1)[1] - roller(i)[1])).reduce((a, b) => a + b) / ROLLERS

/** 鏈條上第 at 顆滾子（可以是小數）的位置與行進方向。 */
function linkAt(at: number) {
  const i = Math.floor(at)
  const u = at - i
  const [a, b, c, d] = [roller(i - 1), roller(i), roller(i + 1), roller(i + 2)]
  const ty = (c[0] - a[0]) * (1 - u) + (d[0] - b[0]) * u
  const tz = (c[1] - a[1]) * (1 - u) + (d[1] - b[1]) * u
  const len = Math.hypot(ty, tz)
  return { y: b[0] + (c[0] - b[0]) * u, z: b[1] + (c[1] - b[1]) * u, ty: ty / len, tz: tz / len }
}

/** 每個端點掛在最近的一節鏈條上：第幾顆滾子、沿行進方向與垂直方向各差多少。 */
function hang(segs: Float32Array): Float32Array {
  const out = new Float32Array((segs.length / 9) * 6)
  for (let n = 0; n < out.length / 3; n++) {
    const o = Math.floor(n / 2) * 9 + (n % 2) * 3
    const [y, z] = [segs[o + 1], segs[o + 2]]
    let at = 0
    let best = Infinity
    for (let i = 0; i < ROLLERS; i++) {
      const [ay, az] = roller(i)
      const [by, bz] = roller(i + 1)
      const u = Math.min(1, Math.max(0, ((y - ay) * (by - ay) + (z - az) * (bz - az)) / ((by - ay) ** 2 + (bz - az) ** 2)))
      const d = Math.hypot(y - ay - (by - ay) * u, z - az - (bz - az) * u)
      if (d < best) [best, at] = [d, i + u]
    }
    const l = linkAt(at)
    out.set([at, (y - l.y) * l.ty + (z - l.z) * l.tz, (z - l.z) * l.ty - (y - l.y) * l.tz], n * 3)
  }
  return out
}
const hung = new WeakMap<Float32Array, Float32Array>()

/** 鏈條沿自己的路徑往前走 distance。 */
export function runChain(segs: Float32Array, distance: number): Float32Array {
  const spots = hung.get(segs) ?? hang(segs)
  hung.set(segs, spots)
  const out = segs.slice()
  for (let n = 0; n < spots.length / 3; n++) {
    const l = linkAt(spots[n * 3] + distance / PITCH)
    const [along, off] = [spots[n * 3 + 1], spots[n * 3 + 2]]
    const o = Math.floor(n / 2) * 9 + (n % 2) * 3
    out[o + 1] = l.y + along * l.ty - off * l.tz
    out[o + 2] = l.z + along * l.tz + off * l.ty
  }
  return out
}

/** 線稿裡要拿掉、改畫完整線條的部分。 */
const drawnKeys = ({ wheels, crank }: Ride): SpinKey[] => [
  ...KEYS.filter((k) => wheels[k].drawn).flatMap((k) => [k, DISC[k]]),
  ...(crank.drawn ? (["cassette", "chain", "crankRight", "crankLeft"] as const) : []),
]

/** 去掉線稿裡這幾顆輪子的輻條、氣嘴與輪框線，以及整個碟盤、飛輪、鏈條、曲柄。 */
function bareOf(segs: Float32Array, keys: readonly SpinKey[]): Float32Array {
  const hubs = new Map(KEYS.filter((k) => keys.includes(k)).map((k) => [WHEEL_PART[k], center(k)]))
  const gears = new Set([
    ...GEAR_KEYS.filter((k) => keys.includes(k)).map(gearPart),
    ...(keys.includes("crankRight") ? [...SIDE_PARTS.right, ...SIDE_PARTS.left] : []),
  ])
  return segs.filter((_, n) => {
    const i = n - (n % 9)
    if (gears.has(segs[i + 8])) return false
    const hub = hubs.get(segs[i + 8])
    if (!hub) return true
    const r = Math.hypot((segs[i + 1] + segs[i + 4]) / 2 - hub[1], (segs[i + 2] + segs[i + 5]) / 2 - hub[2])
    return r < HUB || r > RIM_OUTER
  })
}

// 線稿沒換就不用每格重算
const bare = new WeakMap<Float32Array, Map<string, Float32Array>>()
function cachedBare(segs: Float32Array, keys: readonly SpinKey[]): Float32Array {
  const known = bare.get(segs) ?? new Map<string, Float32Array>()
  bare.set(segs, known)
  const name = keys.join()
  const still = known.get(name) ?? bareOf(segs, keys)
  known.set(name, still)
  return still
}

/** 把線稿拆成不動的線與改畫完整線條的零件；完整的線條交給 draw 依遮擋圖裁掉被擋住的部分。碟盤與飛輪的轉動在 poseRide。 */
export function splitMoving(layout: Layout, ride: Ride, segs: Float32Array, pose: ArrayLike<number>, gears: Gears, crank: Crank): { still: Float32Array; spins: Spin[] } {
  const keys = drawnKeys(ride)
  if (!keys.length) return { still: segs, spins: [] }
  const spins = keys.map((key): Spin => {
    if (key === "crankRight" || key === "crankLeft") {
      const side = key === "crankRight" ? "right" : "left"
      const [step] = crankStep(ride.crank, crank.steps)
      return { key, segs: crank.linesAt(step)[side], hub: crankHub(side, pose, crank), reach: crank.reach }
    }
    const wheel = key === "front" || key === "rear"
    const part = wheel ? WHEEL_PART[key] : gearPart(key)
    const [x, y, z] = PARTS[part].center
    const o = OFFSETS + part * 3
    const hub: Spin["hub"] = [x + pose[o], y + pose[o + 1], z + pose[o + 2]]
    if (!wheel) return { key, segs: key === "chain" ? runChain(gears.chain, ride.crank.run) : gears[key], hub, reach: GEAR_MASKS[layout][key].reach }
    const [c, s] = [Math.cos(ride.wheels[key].angle), Math.sin(ride.wheels[key].angle)]
    const spokes = LINES[key].flatMap(([ax, ay, az, bx, by, bz]) => [
      ax, y + c * ay - s * az, z + s * ay + c * az,
      bx, y + c * by - s * bz, z + s * by + c * bz,
      HALF, HALF, part,
    ])
    return { key, segs: Float32Array.from([...RIM_SEGS[layout][key], ...spokes]), hub, reach: HIDDEN_REACH }
  })
  return { still: cachedBare(segs, keys), spins }
}

export const hiddenMaps = (layout: Layout, crank: Crank) =>
  [
    ...KEYS.map((key) => [key, unpackMask(HIDDEN[layout][key])] as const),
    ...GEAR_KEYS.map((key) => [key, unpackMask(GEAR_MASKS[layout][key].hidden)] as const),
    ["crankRight", crank.hidden.right] as const,
    ["crankLeft", crank.hidden.left] as const,
  ]

"use client"

import { type CSSProperties, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

const GROUND = 176
const CX = 86
const TYRE = 78
const RIM = 52
const PUMPS = 3
// 打飽後轉多久才開始漏，漏光要多久
const FULL_MS = 6000
const LEAK_MS = 1500
const TURN = Math.PI * 2

// 單位是 em，svg 裡 200 單位 = 1em。字型給「4」的左右留白不一樣，所以照字的墨線（左緣 0.0044、寬 0.599）排，輪子兩邊才等距
const DIGIT = { width: "0.599em", textIndent: "-0.0044em" }
const GAP = 0.05
// 氣管畫在輪子的座標裡，終點是隔一個 4 的打氣筒底座
const PUMP = 172 + 200 * (GAP * 2 + 0.599) + 48
const DROP = 212

const n = (v: number) => v.toFixed(1)

/** air 0 = 沒氣，1 = 打飽，彈過頭可以超過 1。沒氣時輪圈往下沉，輪胎貼地的部分壓平並往兩側鼓。hose 1 = 氣管接著，0 = 掉在地上。 */
function draw(air: number, spin: number, hose: number, shiver = 0) {
  const cx = CX + shiver
  const cy = GROUND - RIM - 8 - (TYRE - RIM - 8) * air
  const at = (radius: number, angle: number) => `${n(cx + radius * Math.cos(angle))} ${n(cy + radius * Math.sin(angle))}`
  const tyre = Array.from({ length: 90 }, (_, i) => {
    const a = (i * Math.PI) / 45
    const x = Math.cos(a)
    const y = Math.sin(a)
    const bulge = Math.max(0, 1 - air) * 10 * Math.max(0, y) ** 2 * Math.sign(x) * Math.min(1, Math.abs(x) * 2.2)
    return `${n(cx + TYRE * x + bulge)} ${n(Math.min(GROUND, cy + TYRE * y))}`
  })
  // 氣嘴在正下方、兩根輻條的正中間，打氣頭才不會壓到輻條
  const spokes = Array.from({ length: 8 }, (_, i) => `M${n(cx)} ${n(cy)}L${at(RIM, ((i + 0.5) * Math.PI) / 4 + spin)}`)
  const valve = Math.PI / 2 + spin
  // 打氣頭接著時套在氣嘴上，脫落後立在地上；氣管從側邊出來，垂到地面再接回打氣筒
  const hx = DROP + (CX - DROP) * hose
  const hy = 174 + (cy + RIM - 18 - 174) * hose - 22 * Math.sin(Math.PI * hose)
  return {
    axle: `translate(${n(cx)} ${n(cy)})`,
    // 中間挖空，氣管才能從輪胎後面穿出去
    tyre: `M${tyre.join("L")}ZM${n(cx - RIM)} ${n(cy)}a${RIM} ${RIM} 0 1 0 ${2 * RIM} 0a${RIM} ${RIM} 0 1 0 ${-2 * RIM} 0Z`,
    spokes: spokes.join(""),
    valve: `M${at(RIM - 2, valve)}L${at(RIM - 14, valve)}`,
    head: `translate(${n(hx)} ${n(hy)})`,
    hose: `M${PUMP} 158C${PUMP - 26} 158 ${PUMP - 24} 187 ${PUMP - 56} 187H${DROP + 34}C${n(222 - 50 * hose)} 187 ${n(hx + 18 + 40 * hose)} ${n(hy)} ${n(hx)} ${n(hy)}`,
  }
}

const FLAT = draw(0, 0, 1)

/** 404 的 0 是一顆沒氣的輪胎，點三下打氣筒就轉起來，過一會兒又漏光。 */
export function FlatTyre() {
  const [count, setCount] = useState(0)
  const [leaking, setLeaking] = useState(false)
  const full = count === PUMPS
  const state = useRef({ air: 0, push: 0, spin: 0, speed: 0, hose: 1, park: 0, parkMs: 0 })
  const tyreRef = useRef<SVGPathElement>(null)
  const spokesRef = useRef<SVGPathElement>(null)
  const valveRef = useRef<SVGPathElement>(null)
  const hoseRef = useRef<SVGPathElement>(null)
  const headRef = useRef<SVGRectElement>(null)
  const axleRef = useRef<SVGCircleElement>(null)
  const handleRef = useRef<SVGGElement>(null)
  const cueRef = useRef<HTMLSpanElement>(null)
  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

  const shout = (text: string) => {
    const el = cueRef.current
    if (!el) return
    el.textContent = text
    el.classList.remove("bike-cue-play")
    void el.offsetWidth
    el.classList.add("bike-cue-play")
  }

  useEffect(() => {
    const s = state.current
    const goal = count / PUMPS
    const instant = still()
    const from = s.air
    let raf = 0
    let last = 0
    let spent = 0
    // 停輪時補到整圈，氣嘴才會回到氣管接得到的地方
    if (!full && s.speed > 0) {
      s.park = Math.ceil((s.spin + s.speed * 300) / TURN) * TURN
      s.parkMs = (s.park - s.spin) / s.speed
    }
    const step = (now: number) => {
      const ms = last ? Math.min(32, now - last) : 16
      last = now
      spent += ms
      if (instant) {
        Object.assign(s, { air: goal, push: 0, spin: 0, speed: 0, hose: full ? 0 : 1 })
      } else {
        if (leaking) {
          const u = Math.min(1, spent / LEAK_MS)
          s.air = from * (1 - u) ** 1.6
          s.push = 0
        } else {
          // 彈簧：每打一下會彈過頭再穩下來
          s.push += ((goal - s.air) * 0.00022 - s.push * 0.0095) * ms
          s.air += s.push * ms
        }
        if (full) {
          s.speed = Math.min(0.009, s.speed + ms * 6e-6)
          s.spin += s.speed * ms
        } else if (s.speed > 0) {
          s.spin = s.park + (s.spin - s.park) * Math.exp(-ms / s.parkMs)
          if (s.park - s.spin < 0.004) Object.assign(s, { spin: 0, speed: 0 })
        }
        const hook = full || s.speed > 0 ? 0 : 1
        s.hose += (hook - s.hose) * (1 - Math.exp(-ms / 70))
        if (Math.abs(hook - s.hose) < 0.004) s.hose = hook
      }
      const shiver = leaking && s.air > 0.02 && !instant ? Math.sin(spent / 11) * 1.1 : 0
      const d = draw(s.air, s.spin, s.hose, shiver)
      tyreRef.current?.setAttribute("d", d.tyre)
      spokesRef.current?.setAttribute("d", d.spokes)
      valveRef.current?.setAttribute("d", d.valve)
      hoseRef.current?.setAttribute("d", d.hose)
      headRef.current?.setAttribute("transform", d.head)
      axleRef.current?.setAttribute("transform", d.axle)
      const settled = Math.abs(goal - s.air) < 0.001 && Math.abs(s.push) < 1e-5 && (leaking ? spent >= LEAK_MS : true)
      if (instant || (settled && !full && s.speed === 0 && s.hose === 1)) return
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [count, full, leaking])

  useEffect(() => {
    if (!full) return
    const timer = setTimeout(() => {
      setLeaking(true)
      setCount(0)
      shout("プシュー")
    }, FULL_MS)
    return () => clearTimeout(timer)
  }, [full])

  const pump = () => {
    if (!still()) {
      handleRef.current?.animate(
        [
          { transform: "none", easing: "cubic-bezier(0.5, 0, 0.8, 0.4)" },
          { transform: "translateY(40px)", offset: 0.35, easing: "cubic-bezier(0.2, 0.8, 0.3, 1.2)" },
          { transform: "none" },
        ],
        { duration: 380 },
      )
    }
    if (full) {
      // 已經打飽，再壓只會讓輪胎彈一下
      state.current.push += 0.0022
      shout("パンパン")
      return
    }
    setLeaking(false)
    setCount(count + 1)
    shout(count + 1 === PUMPS ? "パンパン" : "シュコ")
  }

  return (
    <>
      <p className="sr-only">404</p>
      <button
        type="button"
        onClick={pump}
        aria-label="Pump up the tyre"
        data-leaking={leaking || undefined}
        className="flat-tyre comic-title relative flex cursor-pointer touch-manipulation items-end rounded-card text-[min(32vw,160px)] sm:text-[200px] leading-none text-tan select-none"
        style={{ gap: `${GAP}em` }}
      >
        <span aria-hidden="true" style={DIGIT}>4</span>
        <svg viewBox="0 0 172 190" className="h-[0.95em] w-[0.86em] overflow-visible" aria-hidden="true">
          <path ref={spokesRef} d={FLAT.spokes} strokeWidth="3.5" />
          <path ref={valveRef} d={FLAT.valve} strokeWidth="6" />
          <path ref={hoseRef} d={FLAT.hose} strokeWidth="5" />
          <rect ref={headRef} x="-7" y="-11" width="14" height="22" rx="4" transform={FLAT.head} className="fill-red" strokeWidth="5" />
          <path ref={tyreRef} d={FLAT.tyre} className="fill-tan" fillRule="evenodd" strokeWidth="6.5" />
          <circle ref={axleRef} r="7" transform={FLAT.axle} className="fill-ink" />
        </svg>
        <span aria-hidden="true" style={DIGIT}>4</span>
        <svg viewBox="0 0 100 190" className="h-[0.95em] w-[0.5em] overflow-visible" aria-hidden="true">
          <g ref={handleRef}>
            <path d="M56 80V34" strokeWidth="6" />
            <rect x="26" y="20" width="60" height="15" rx="7.5" className="flat-tyre-grip" strokeWidth="5" />
          </g>
          <rect x="46" y="74" width="20" height="94" rx="4" className="fill-surface" strokeWidth="5" />
          <path d="M28 176Q28 166 38 166H74Q84 166 84 176Z" className="fill-tan" strokeWidth="5" />
          <circle cx="56" cy="138" r="17" className="fill-surface" strokeWidth="5" />
          <path
            d="M56 138V127"
            className="flat-tyre-needle"
            style={{ "--turn": `${-120 + (240 * count) / PUMPS}deg` } as CSSProperties}
            strokeWidth="4"
          />
        </svg>
        <span
          ref={cueRef}
          aria-hidden="true"
          className="bike-cue pointer-events-none left-[44%] top-[-6%]"
          style={{ "--r": "-8deg" } as CSSProperties}
        />
      </button>
      <p className="sr-only" role="status">
        {full ? "The tyre is full." : leaking ? "The tyre is flat again." : count > 0 ? `${count} of ${PUMPS} pumps` : ""}
      </p>

      <h1 className="mt-8 text-[17px] font-medium capitalize text-foreground">
        The page you are looking for does not exist!
      </h1>

      <Link
        href="/"
        className={`mt-8 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-[16px] font-bold capitalize text-white hover:bg-red transition-colors ${full ? "bg-red" : "bg-ink"}`}
      >
        <ArrowLeft size={18} />
        Back to homepage
      </Link>
    </>
  )
}

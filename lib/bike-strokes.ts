import { FOCAL, MAX_PARTS, OFFSETS, unpackChunk } from "@/lib/bike-strokes-codec"
import { HERO_BASE, POSES_KEY, chunkKey } from "@/lib/bike-files"
import type { Stir } from "@/lib/bike-taps"
import { STROKE_CHUNKS, STROKE_LAYOUTS } from "@/lib/bike-strokes.generated"

/** 改畫完整線條的零件：線段（格式同 decodeFrame）、中心的世界座標與遮擋圖涵蓋的半徑。 */
export type Spin = { key: SpinKey; segs: Float32Array; hub: [number, number, number]; reach: number }
export type SpinKey = "front" | "rear" | "frontDisc" | "rearDisc" | "cassette" | "chain" | "crankRight" | "crankLeft"

/**
 * 會動又擋在前面的零件（煞車把、曲柄）：其他零件的線落在遮擋圖上就不畫。
 * map 是某個角度的遮擋圖，center 是它的中心，從那個角度再繞 pivot（y、z）轉了 angle；
 * segs 是它讓開後要補的線，parts 是疊在它上面不用遮的零件。
 */
export type Cover = { slot: number; map: Uint8Array; reach: number; center: [number, number, number]; pivot: [number, number]; angle: number; segs: Float32Array; parts: readonly number[] }
const COVERS = 4

const fileUrl = (layout: "wide" | "tall", key: string) => `${HERO_BASE}/${layout}/${(STROKE_LAYOUTS[layout].files as Record<string, string>)[key]}`

export function strokeChunkUrl(layout: "wide" | "tall", chunk: number): string {
  return fileUrl(layout, chunkKey(chunk))
}

/** 拆好狀態的零件判定圖（出圖的一半大小）：hover 的紅色填色與點擊判定共用。要畫進 canvas 讀像素，所以用 CORS 讀。 */
export function fillUrl(layout: "wide" | "tall"): string {
  return fileUrl(layout, "fill.png")
}

/** 下載並拆開一包，回傳每格尚未解碼的位元組（解碼留到要畫的時候）。 */
export async function fetchChunk(layout: "wide" | "tall", chunk: number, signal?: AbortSignal): Promise<Map<number, Uint8Array>> {
  const res = await fetch(strokeChunkUrl(layout, chunk), { signal })
  if (!res.ok) throw new Error(`stroke chunk ${chunk}: ${res.status}`)
  return unpackChunk(new Uint8Array(await res.arrayBuffer()))
}

/** 每格的鏡頭與零件位移，格式見 bike-strokes-codec.ts。 */
export async function fetchPoses(layout: "wide" | "tall", signal?: AbortSignal): Promise<Float32Array> {
  const res = await fetch(fileUrl(layout, POSES_KEY), { signal })
  if (!res.ok) throw new Error(`poses: ${res.status}`)
  return new Float32Array(await res.arrayBuffer())
}

export const CHUNK_COUNT = STROKE_CHUNKS.length

const VERT = `#version 300 es
in vec2 corner;
in vec3 from;
in vec3 to;
in vec2 rad;
in float part;
uniform vec4 camera[3];
uniform float focal;
uniform vec3 offsets[${MAX_PARTS}];
// 每個零件繞左右軸轉多少：軸心 y、z、角度
uniform vec3 turns[${MAX_PARTS}];
uniform float tints[${MAX_PARTS}];
// 1 = 疊在最上面，不會被 covers 擋住
uniform float above[${MAX_PARTS}];
uniform vec2 frame;
uniform vec4 view;
uniform vec2 size;
out vec2 vPos;
flat out vec4 vSeg;
flat out vec2 vRad;
flat out float vTint;
flat out float vAbove;
vec3 turned(vec3 p) {
  vec3 t = turns[int(part + 0.5)];
  vec2 q = p.yz - t.xy;
  float c = cos(t.z);
  float s = sin(t.z);
  return vec3(p.x, t.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y));
}
// 回傳出圖座標，z 是這個深度下一個世界單位等於幾個出圖像素
vec3 project(vec3 p) {
  vec4 q = vec4(turned(p) + offsets[int(part + 0.5)], 1.0);
  float s = -focal / dot(camera[2], q);
  return vec3(frame.x * 0.5 + dot(camera[0], q) * s, frame.y * 0.5 - dot(camera[1], q) * s, s);
}
void main() {
  vec3 p0 = project(from);
  vec3 p1 = project(to);
  vec2 a = (p0.xy - view.xy) * view.z;
  vec2 b = (p1.xy - view.xy) * view.z;
  vec2 r = rad * vec2(p0.z, p1.z) * view.z;
  float m = max(r.x, r.y) + 1.0;
  vec2 d = b - a;
  float len = length(d);
  vec2 t = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  vec2 p = mix(a - t * m, b + t * m, corner.x * 0.5 + 0.5) + n * m * corner.y;
  vPos = p;
  vSeg = vec4(a, b);
  vRad = r;
  vTint = tints[int(part + 0.5)];
  vAbove = above[int(part + 0.5)];
  gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`

// 每段是兩端圓頭、粗細線性變化的膠囊，覆蓋率當 alpha 就有反鋸齒。
// 鏈條這種細到只剩一條線的零件，底下的紅色會整個被墨線蓋住，所以那段墨線直接畫紅：
// 點在熱區上，且某個方向的兩側都不是熱區，就算細
const FRAG = `#version 300 es
precision highp float;
uniform vec3 ink;
uniform vec3 red;
uniform sampler2D fill;
uniform vec4 view;
uniform vec2 frame;
uniform vec3 key;
uniform bool lit;
// 畫輻條、碟盤、飛輪與鏈條時：零件中心、遮擋圖與它涵蓋的半徑（0 = 畫的是線稿）
uniform vec3 hub;
uniform float reach;
uniform sampler2D hidden;
// 會動又擋在前面的零件：遮擋圖、中心、軸心 y z 與角度、遮擋圖涵蓋的半徑（0 = 沒有）
${Array.from({ length: COVERS }, (_, i) => `uniform sampler2D cover${i};`).join("\n")}
uniform vec3 centers[${COVERS}];
uniform vec3 pivots[${COVERS}];
uniform float reaches[${COVERS}];
uniform vec4 camera[3];
uniform float focal;
in vec2 vPos;
flat in vec4 vSeg;
flat in vec2 vRad;
flat in float vTint;
flat in float vAbove;
out vec4 color;
float hit(vec2 s) {
  vec4 c = texture(fill, s / frame);
  return c.a * (1.0 - smoothstep(0.2, 0.4, distance(c.rgb, key)));
}
float thin(vec2 s) {
  float on = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    on = max(on, hit(s + vec2(cos(a), sin(a)) * 3.0));
  }
  float t = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 0.785398;
    vec2 d = vec2(cos(a), sin(a)) * 14.0;
    t = max(t, (1.0 - hit(s + d)) * (1.0 - hit(s - d)));
  }
  return on * t;
}
// 從鏡頭穿過這個像素的視線，打在左右位置 x 的平面上的哪裡（y、z）
vec2 onPlane(float x) {
  vec2 s = view.xy + vPos / view.z - frame * 0.5;
  vec4 a = focal * camera[0] + s.x * camera[2];
  vec4 b = focal * camera[1] - s.y * camera[2];
  vec2 k = -vec2(a.x * x + a.w, b.x * x + b.w);
  return vec2(k.x * b.z - a.z * k.y, a.y * k.y - k.x * b.y) / (a.y * b.z - a.z * b.y);
}
float clearOf(sampler2D map, vec2 p, float size) {
  return 1.0 - smoothstep(0.3, 0.7, texture(map, p / size * 0.5 + 0.5).r);
}
// 遮擋圖是轉之前的樣子，所以把點轉回去再查
float clearOfCover(sampler2D map, int i) {
  if (reaches[i] == 0.0) return 1.0;
  vec3 pivot = pivots[i];
  vec2 q = onPlane(centers[i].x) - pivot.xy;
  float c = cos(pivot.z);
  float s = sin(pivot.z);
  return clearOf(map, pivot.xy + vec2(c * q.x + s * q.y, c * q.y - s * q.x) - centers[i].yz, reaches[i]);
}
float shown() {
  float seen = reach > 0.0 ? clearOf(hidden, onPlane(hub.x) - hub.yz, reach) : 1.0;
  if (vAbove > 0.5) return seen;
  return seen${Array.from({ length: COVERS }, (_, i) => ` * clearOfCover(cover${i}, ${i})`).join("")};
}
void main() {
  vec2 pa = vPos - vSeg.xy;
  vec2 ba = vSeg.zw - vSeg.xy;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float d = length(pa - ba * h) - mix(vRad.x, vRad.y, h);
  vec3 c = lit ? mix(ink, red, step(0.5, thin(view.xy + vPos / view.z))) : mix(ink, red, vTint);
  color = vec4(c, 1.0) * clamp(0.5 - d, 0.0, 1.0) * shown();
}`

const FILL_VERT = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`

// 判定圖上顏色等於目前熱區的地方塗紅；線性取樣讓邊緣柔一點，反正會被墨線蓋住
const FILL_FRAG = `#version 300 es
precision highp float;
uniform sampler2D fill;
uniform vec4 view;
uniform vec2 size;
uniform vec2 frame;
uniform vec3 key;
uniform vec3 red;
out vec4 color;
float hit(vec2 p) {
  vec4 c = texture(fill, (view.xy + p / view.z) / frame);
  return c.a * (1.0 - smoothstep(0.2, 0.4, distance(c.rgb, key)));
}
void main() {
  float m = hit(vec2(gl_FragCoord.x, size.y - gl_FragCoord.y));
  color = vec4(red * m, m);
}`

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)

/**
 * 在 canvas 上畫筆畫。view = 畫面左上角在出圖座標中的位置與縮放（出圖像素 → canvas 像素）。
 * 回傳 null 表示瀏覽器不支援 WebGL2。
 */
export function createStrokeCanvas(canvas: HTMLCanvasElement, paper: string, ink: string, red: string) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: true })
  if (!gl || gl.isContextLost()) return null
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader")
    return s
  }
  const link = (vs: string, fs: string) => {
    const p = gl.createProgram()!
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs))
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(p)
    return p
  }
  const fillProg = link(FILL_VERT, FILL_FRAG)
  const fillVao = gl.createVertexArray()
  gl.bindVertexArray(fillVao)
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const fc = gl.getAttribLocation(fillProg, "corner")
  gl.enableVertexAttribArray(fc)
  gl.vertexAttribPointer(fc, 2, gl.FLOAT, false, 0, 0)
  gl.useProgram(fillProg)
  gl.uniform3fv(gl.getUniformLocation(fillProg, "red"), hex(red))
  const fView = gl.getUniformLocation(fillProg, "view")
  const fSize = gl.getUniformLocation(fillProg, "size")
  const fFrame = gl.getUniformLocation(fillProg, "frame")
  const fKey = gl.getUniformLocation(fillProg, "key")
  let fillTex: WebGLTexture | null = null

  const prog = link(VERT, FRAG)
  gl.useProgram(prog)

  const corners = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, corners)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const segments = () => {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, corners)
    const lc = gl.getAttribLocation(prog, "corner")
    gl.enableVertexAttribArray(lc)
    gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const [name, size, at] of [["from", 3, 0], ["to", 3, 12], ["rad", 2, 24], ["part", 1, 32]] as const) {
      const loc = gl.getAttribLocation(prog, name)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, at)
      gl.vertexAttribDivisor(loc, 1)
    }
    return { vao, buffer }
  }
  const lines = segments()
  const spokes = segments()
  const masks: WebGLTexture[] = []
  const hiddenTex: Partial<Record<Spin["key"], WebGLTexture>> = {}
  const coverTex: WebGLTexture[] = []
  const newMask = () => {
    const tex = gl.createTexture()
    masks.push(tex)
    return tex
  }
  // 遮擋圖一格一個位元組，255 是被擋住；貼在第 unit 個貼圖單元
  const paste = (unit: number, tex: WebGLTexture, map: Uint8Array) => {
    const size = Math.sqrt(map.length)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, map)
    gl.activeTexture(gl.TEXTURE0)
  }
  let uploaded: Float32Array | null = null

  const uCamera = gl.getUniformLocation(prog, "camera")
  const uFocal = gl.getUniformLocation(prog, "focal")
  const uOffsets = gl.getUniformLocation(prog, "offsets")
  const uTurns = gl.getUniformLocation(prog, "turns")
  const uTints = gl.getUniformLocation(prog, "tints")

  const uView = gl.getUniformLocation(prog, "view")
  const uSize = gl.getUniformLocation(prog, "size")
  const uFrame = gl.getUniformLocation(prog, "frame")
  const uKey = gl.getUniformLocation(prog, "key")
  const uLit = gl.getUniformLocation(prog, "lit")
  gl.uniform3fv(gl.getUniformLocation(prog, "ink"), hex(ink))
  gl.uniform3fv(gl.getUniformLocation(prog, "red"), hex(red))
  gl.uniform1i(gl.getUniformLocation(prog, "hidden"), 1)
  const uHub = gl.getUniformLocation(prog, "hub")
  const uReach = gl.getUniformLocation(prog, "reach")
  for (let i = 0; i < COVERS; i++) gl.uniform1i(gl.getUniformLocation(prog, `cover${i}`), 2 + i)
  const uAbove = gl.getUniformLocation(prog, "above")
  const uCenters = gl.getUniformLocation(prog, "centers")
  const uPivots = gl.getUniformLocation(prog, "pivots")
  const uReaches = gl.getUniformLocation(prog, "reaches")
  // 每個位置目前貼的遮擋圖，角度換了才重貼
  const pasted: (Uint8Array | undefined)[] = []
  const bg = hex(paper)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  return {
    setFill(img: HTMLImageElement) {
      fillTex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, fillTex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    },
    /** 零件平面上被其他零件擋住的地方（bike-ride.ts 的 hiddenMaps）。 */
    setHidden(key: Spin["key"], map: Uint8Array) {
      paste(1, (hiddenTex[key] ??= newMask()), map)
    },
    /** data：筆畫（decodeFrame），pose：要畫的那一刻的姿勢（poseAt），lit：要塗紅的熱區在判定圖上的顏色（0–255），frame：出圖尺寸，stir：點零件時的轉動與上色（bike-taps.ts），spins：改畫完整線條的零件，covers：會動又擋在前面的零件。 */
    draw(
      data: Float32Array,
      pose: Float32Array,
      view: [x: number, y: number, scale: number],
      frame: readonly number[],
      lit: readonly number[] | null,
      stir: Stir,
      spins: readonly Spin[],
      covers: readonly Cover[],
    ) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(bg[0], bg[1], bg[2], 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (lit && fillTex) {
        gl.useProgram(fillProg)
        gl.bindVertexArray(fillVao)
        gl.bindTexture(gl.TEXTURE_2D, fillTex)
        gl.uniform4f(fView, view[0], view[1], view[2], 0)
        gl.uniform2f(fSize, canvas.width, canvas.height)
        gl.uniform2f(fFrame, frame[0], frame[1])
        gl.uniform3f(fKey, lit[0] / 255, lit[1] / 255, lit[2] / 255)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.useProgram(prog)
      gl.uniform4f(uView, view[0], view[1], view[2], 0)
      gl.uniform2f(uSize, canvas.width, canvas.height)
      gl.uniform1i(uLit, lit && fillTex ? 1 : 0)
      gl.uniform2f(uFrame, frame[0], frame[1])
      gl.uniform4fv(uCamera, pose.subarray(0, FOCAL))
      gl.uniform1f(uFocal, pose[FOCAL])
      gl.uniform3fv(uOffsets, pose.subarray(OFFSETS))
      gl.uniform3fv(uTurns, stir.turns)
      gl.uniform1fv(uTints, stir.tints)
      if (lit && fillTex) {
        gl.uniform3f(uKey, lit[0] / 255, lit[1] / 255, lit[2] / 255)
      }
      const above = new Float32Array(MAX_PARTS)
      const centers = new Float32Array(COVERS * 3)
      const pivots = new Float32Array(COVERS * 3)
      const reaches = new Float32Array(COVERS)
      for (const { slot, map, reach, center, pivot, angle, parts } of covers) {
        for (const p of parts) above[p] = 1
        centers.set(center, slot * 3)
        pivots.set([...pivot, angle], slot * 3)
        reaches[slot] = reach
        if (pasted[slot] !== map) paste(2 + slot, (coverTex[slot] ??= newMask()), map)
        pasted[slot] = map
      }
      gl.uniform1fv(uAbove, above)
      gl.uniform3fv(uCenters, centers)
      gl.uniform3fv(uPivots, pivots)
      gl.uniform1fv(uReaches, reaches)
      // 輻條先畫，前叉與鏈條的線才會疊在上面
      gl.bindVertexArray(spokes.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, spokes.buffer)
      gl.activeTexture(gl.TEXTURE1)
      for (const spin of spins) {
        gl.bindTexture(gl.TEXTURE_2D, hiddenTex[spin.key] ?? null)
        gl.uniform3fv(uHub, spin.hub)
        gl.uniform1f(uReach, spin.reach)
        gl.bufferData(gl.ARRAY_BUFFER, spin.segs, gl.DYNAMIC_DRAW)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, spin.segs.length / 9)
      }
      gl.activeTexture(gl.TEXTURE0)
      gl.uniform1f(uReach, 0)
      for (const { segs } of covers) {
        if (!segs.length) continue
        gl.bufferData(gl.ARRAY_BUFFER, segs, gl.DYNAMIC_DRAW)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, segs.length / 9)
      }
      gl.bindVertexArray(lines.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, lines.buffer)
      if (data !== uploaded) {
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
        uploaded = data
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 9)
    },
    lost: () => gl.isContextLost(),
    dispose() {
      gl.deleteBuffer(corners)
      gl.deleteBuffer(quad)
      gl.deleteVertexArray(fillVao)
      gl.deleteProgram(fillProg)
      if (fillTex) gl.deleteTexture(fillTex)
      for (const { vao, buffer } of [lines, spokes]) {
        gl.deleteBuffer(buffer)
        gl.deleteVertexArray(vao)
      }
      for (const tex of masks) gl.deleteTexture(tex)
      gl.deleteProgram(prog)
    },
  }
}

/** 解碼結果留最近幾格，來回捲動時不用重解。 */
export function frameCache(decode: (i: number, bytes: Uint8Array) => Float32Array, limit = 8) {
  const raw = new Map<number, Uint8Array>()
  const done = new Map<number, Float32Array>()
  return {
    add(frames: Map<number, Uint8Array>) {
      frames.forEach((v, k) => raw.set(k, v))
    },
    get(i: number): Float32Array | null {
      const hit = done.get(i)
      if (hit) {
        done.delete(i)
        done.set(i, hit)
        return hit
      }
      const bytes = raw.get(i)
      if (!bytes) return null
      const segs = decode(i, bytes)
      done.set(i, segs)
      if (done.size > limit) done.delete(done.keys().next().value!)
      return segs
    },
  }
}

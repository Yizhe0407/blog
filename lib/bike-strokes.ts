import { decodeFrame, unpackChunk } from "@/lib/bike-strokes-codec"
import { HERO_BASE, chunkKey } from "@/lib/bike-files"
import { STROKE_CHUNKS, STROKE_LAYOUTS } from "@/lib/bike-strokes.generated"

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

export const CHUNK_COUNT = STROKE_CHUNKS.length

const VERT = `#version 300 es
in vec2 corner;
in vec4 seg;
in vec2 rad;
uniform vec4 view;
uniform vec2 size;
out vec2 vPos;
flat out vec4 vSeg;
flat out vec2 vRad;
void main() {
  vec2 a = (seg.xy - view.xy) * view.z;
  vec2 b = (seg.zw - view.xy) * view.z;
  vec2 r = rad * view.z;
  float m = max(r.x, r.y) + 1.0;
  vec2 d = b - a;
  float len = length(d);
  vec2 t = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  vec2 p = mix(a - t * m, b + t * m, corner.x * 0.5 + 0.5) + n * m * corner.y;
  vPos = p;
  vSeg = vec4(a, b);
  vRad = r;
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
in vec2 vPos;
flat in vec4 vSeg;
flat in vec2 vRad;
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
void main() {
  vec2 pa = vPos - vSeg.xy;
  vec2 ba = vSeg.zw - vSeg.xy;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float d = length(pa - ba * h) - mix(vRad.x, vRad.y, h);
  vec3 c = lit ? mix(ink, red, step(0.5, thin(view.xy + vPos / view.z))) : ink;
  color = vec4(c, 1.0) * clamp(0.5 - d, 0.0, 1.0);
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
 * 在 canvas 上畫一格筆畫。view = 畫面左上角在出圖座標中的位置與縮放（出圖像素 → canvas 像素）。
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

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const corners = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, corners)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const lc = gl.getAttribLocation(prog, "corner")
  gl.enableVertexAttribArray(lc)
  gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0)
  const segs = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, segs)
  const ls = gl.getAttribLocation(prog, "seg")
  const lr = gl.getAttribLocation(prog, "rad")
  gl.enableVertexAttribArray(ls)
  gl.vertexAttribPointer(ls, 4, gl.FLOAT, false, 24, 0)
  gl.vertexAttribDivisor(ls, 1)
  gl.enableVertexAttribArray(lr)
  gl.vertexAttribPointer(lr, 2, gl.FLOAT, false, 24, 16)
  gl.vertexAttribDivisor(lr, 1)

  const uView = gl.getUniformLocation(prog, "view")
  const uSize = gl.getUniformLocation(prog, "size")
  const uFrame = gl.getUniformLocation(prog, "frame")
  const uKey = gl.getUniformLocation(prog, "key")
  const uLit = gl.getUniformLocation(prog, "lit")
  gl.uniform3fv(gl.getUniformLocation(prog, "ink"), hex(ink))
  gl.uniform3fv(gl.getUniformLocation(prog, "red"), hex(red))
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
    /** lit：要塗紅的熱區在判定圖上的顏色（0–255），frame：出圖尺寸。 */
    draw(data: Float32Array, view: [x: number, y: number, scale: number], frame: readonly number[], lit?: readonly number[] | null) {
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
      gl.bindVertexArray(vao)
      gl.uniform4f(uView, view[0], view[1], view[2], 0)
      gl.uniform2f(uSize, canvas.width, canvas.height)
      gl.uniform1i(uLit, lit && fillTex ? 1 : 0)
      if (lit && fillTex) {
        gl.uniform2f(uFrame, frame[0], frame[1])
        gl.uniform3f(uKey, lit[0] / 255, lit[1] / 255, lit[2] / 255)
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, segs)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 6)
    },
    lost: () => gl.isContextLost(),
    dispose() {
      gl.deleteBuffer(corners)
      gl.deleteBuffer(quad)
      gl.deleteVertexArray(fillVao)
      gl.deleteProgram(fillProg)
      if (fillTex) gl.deleteTexture(fillTex)
      gl.deleteBuffer(segs)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(prog)
    },
  }
}

/** 解碼結果留最近幾格，來回捲動時不用重解。 */
export function frameCache(limit = 8) {
  const raw = new Map<number, Uint8Array>()
  const done = new Map<number, Float32Array>()
  return {
    add(frames: Map<number, Uint8Array>) {
      frames.forEach((v, k) => raw.set(k, v))
    },
    has: (i: number) => raw.has(i),
    keys: () => new Set(raw.keys()),
    get(i: number): Float32Array | null {
      const hit = done.get(i)
      if (hit) {
        done.delete(i)
        done.set(i, hit)
        return hit
      }
      const bytes = raw.get(i)
      if (!bytes) return null
      const segs = decodeFrame(bytes)
      done.set(i, segs)
      if (done.size > limit) done.delete(done.keys().next().value!)
      return segs
    },
  }
}

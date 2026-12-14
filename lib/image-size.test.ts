import sharp from "sharp"
import { afterEach, describe, expect, it, vi } from "vitest"
import { readSize, rehypeImageSize } from "@/lib/image-size"

function jpeg(width: number, height: number, orientation?: number) {
  const img = sharp({ create: { width, height, channels: 3, background: "#fff" } }).jpeg()
  return (orientation ? img.withMetadata({ orientation }) : img).toBuffer()
}

function tree(...srcs: unknown[]) {
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "p",
        children: srcs.map((src) => ({ type: "element", tagName: "img", properties: { src, alt: "" } })),
      },
    ],
  }
}

function imgs(t: ReturnType<typeof tree>) {
  return t.children[0].children.map((c) => c.properties)
}

function serve(buf: Buffer, status = 206) {
  const fn = vi.fn(async () => new Response(new Uint8Array(buf), { status }))
  vi.stubGlobal("fetch", fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe("readSize", () => {
  it("讀出寬高", async () => {
    expect(await readSize(await jpeg(40, 30))).toEqual({ width: 40, height: 30 })
  })

  it("EXIF 轉 90 度時對調寬高", async () => {
    expect(await readSize(await jpeg(40, 30, 6))).toEqual({ width: 30, height: 40 })
  })

  it("EXIF 轉 180 度時不對調", async () => {
    expect(await readSize(await jpeg(40, 30, 3))).toEqual({ width: 40, height: 30 })
  })

  it("只有檔頭也讀得到", async () => {
    const buf = await jpeg(400, 300)
    expect(await readSize(buf.subarray(0, 1024))).toEqual({ width: 400, height: 300 })
  })
})

describe("rehypeImageSize", () => {
  it("替每張圖補上寬高，只抓檔頭", async () => {
    const fetch = serve(await jpeg(40, 30))
    const t = tree("https://img.test/a.jpg", "https://img.test/b.jpg")
    await rehypeImageSize()(t)
    expect(imgs(t)).toEqual([
      { src: "https://img.test/a.jpg", alt: "", width: 40, height: 30 },
      { src: "https://img.test/b.jpg", alt: "", width: 40, height: 30 },
    ])
    expect(fetch).toHaveBeenCalledWith("https://img.test/a.jpg", { headers: { Range: "bytes=0-131071" } })
  })

  it("同一張圖只抓一次", async () => {
    const fetch = serve(await jpeg(40, 30))
    await rehypeImageSize()(tree("https://img.test/same.jpg", "https://img.test/same.jpg"))
    await rehypeImageSize()(tree("https://img.test/same.jpg"))
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("伺服器不支援 Range 時用整個檔案", async () => {
    serve(await jpeg(40, 30), 200)
    const t = tree("https://img.test/full.jpg")
    await rehypeImageSize()(t)
    expect(imgs(t)[0]).toMatchObject({ width: 40, height: 30 })
  })

  it("抓不到時報錯，下次重抓", async () => {
    serve(Buffer.from("blocked"), 403)
    await expect(rehypeImageSize()(tree("https://img.test/retry.jpg"))).rejects.toThrow("HTTP 403")
    serve(await jpeg(40, 30))
    const t = tree("https://img.test/retry.jpg")
    await rehypeImageSize()(t)
    expect(imgs(t)[0]).toMatchObject({ width: 40, height: 30 })
  })

  it("相對路徑報錯", async () => {
    await expect(rehypeImageSize()(tree("/a.jpg"))).rejects.toThrow("完整網址")
  })
})

import sharp from "sharp"

export type Size = { width: number; height: number }

type Node = {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

const HEAD_BYTES = 128 * 1024
const cache = new Map<string, Promise<Size>>()

export async function readSize(buf: Buffer): Promise<Size> {
  const { width, height, orientation } = await sharp(buf).metadata()
  if (!width || !height) throw new Error("讀不到圖片尺寸")
  // EXIF 5–8 是轉 90 度的照片，next/image 會轉正，寬高要對調
  return orientation && orientation >= 5 ? { width: height, height: width } : { width, height }
}

async function fetchSize(src: string): Promise<Size> {
  if (!/^https?:\/\//.test(src)) throw new Error(`內文圖片要用完整網址：${src}`)
  // 檔頭就有尺寸，不必下載整張原檔
  const res = await fetch(src, { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` } })
  if (!res.ok) throw new Error(`讀不到 ${src} 的尺寸：HTTP ${res.status}`)
  return readSize(Buffer.from(await res.arrayBuffer()))
}

function sizeOf(src: string): Promise<Size> {
  let size = cache.get(src)
  if (!size) {
    size = fetchSize(src).catch((err) => {
      cache.delete(src)
      throw err
    })
    cache.set(src, size)
  }
  return size
}

function images(node: Node, out: Node[] = []): Node[] {
  if (node.type === "element" && node.tagName === "img") out.push(node)
  node.children?.forEach((child) => images(child, out))
  return out
}

/** 替 MDX 裡的 img 補上寬高，next/image 才能用 */
export function rehypeImageSize() {
  return async (tree: Node) => {
    await Promise.all(
      images(tree).map(async (img) => {
        const props = (img.properties ??= {})
        if (typeof props.src !== "string") return
        Object.assign(props, await sizeOf(props.src))
      }),
    )
  }
}

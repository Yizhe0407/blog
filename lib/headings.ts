export type Heading = { level: 2 | 3; text: string; id: string }

type Node = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "")
}

const textOf = (node: Node): string => node.value ?? node.children?.map(textOf).join("") ?? ""

/** 替文章標題加上 id，並把二、三級標題收進 headings 給目錄用；目錄和錨點同一個來源，不會對不上。 */
export function rehypeHeadings(headings: Heading[]) {
  return (tree: Node) => {
    const used = new Set<string>()
    const visit = (node: Node) => {
      const level = Number(/^h([1-6])$/.exec(node.tagName ?? "")?.[1])
      // 註腳區的標題已經有 id，註腳靠它對應，也不進目錄
      if (level && !node.properties?.id) {
        const text = textOf(node).trim()
        const base = slugify(text) || "section"
        let id = base
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`
        used.add(id)
        node.properties = { ...node.properties, id }
        if (level === 2 || level === 3) headings.push({ level, text, id })
      } else {
        node.children?.forEach(visit)
      }
    }
    visit(tree)
  }
}

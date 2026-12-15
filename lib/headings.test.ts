import { describe, expect, it } from "vitest"

import { type Heading, rehypeHeadings, slugify } from "@/lib/headings"

const text = (value: string) => ({ type: "text", value })
const el = (tagName: string, ...children: object[]) => ({ type: "element", tagName, children })

function run(...children: object[]) {
  const headings: Heading[] = []
  const tree = { type: "root", children } as Parameters<ReturnType<typeof rehypeHeadings>>[0]
  rehypeHeadings(headings)(tree)
  return { headings, tree }
}

describe("slugify", () => {
  it("保留中文", () => {
    expect(slugify("基礎語法速查")).toBe("基礎語法速查")
    expect(slugify("認識 Emmet：為什麼你需要它？")).toBe("認識-emmet為什麼你需要它")
  })

  it("標點去掉後頭尾不留連字號", () => {
    expect(slugify("（Hello）  World - 2 ！")).toBe("hello-world-2")
    expect(slugify("第一天 2023/6/4")).toBe("第一天-202364")
  })
})

describe("rehypeHeadings", () => {
  it("目錄與標題用同一個 id", () => {
    const { headings, tree } = run(el("h2", text("開始")), el("p", text("內文")), el("h3", text("步驟")))
    expect(headings).toEqual([
      { level: 2, text: "開始", id: "開始" },
      { level: 3, text: "步驟", id: "步驟" },
    ])
    expect(tree.children![0].properties).toEqual({ id: "開始" })
  })

  it("重複的標題加上編號，而且不撞到原本就有的", () => {
    const { headings } = run(el("h2", text("A")), el("h2", text("A")), el("h2", text("A 2")))
    expect(headings.map((h) => h.id)).toEqual(["a", "a-2", "a-2-2"])
  })

  it("標題裡的行內程式碼也算文字", () => {
    const { headings } = run(el("h3", text("往上爬一層（"), el("code", text("^")), text("）")))
    expect(headings[0]).toEqual({ level: 3, text: "往上爬一層（^）", id: "往上爬一層" })
  })

  it("只有符號的標題也有 id", () => {
    expect(run(el("h2", text("？！")), el("h2", text("…"))).headings.map((h) => h.id)).toEqual(["section", "section-2"])
  })

  it("已經有 id 的標題不動，也不進目錄", () => {
    const label = { ...el("h2", text("註腳")), properties: { id: "footnote-label" } }
    const { headings, tree } = run(label)
    expect(headings).toEqual([])
    expect(tree.children![0].properties).toEqual({ id: "footnote-label" })
  })

  it("程式碼區塊裡的 ## 不是標題", () => {
    expect(run(el("pre", el("code", text("## 註解")))).headings).toEqual([])
  })
})

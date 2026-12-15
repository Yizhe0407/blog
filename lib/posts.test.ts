import { describe, expect, it } from "vitest"

import { getPostBySlug, parsePost } from "@/lib/posts"
import { formatDate } from "@/lib/utils"

const post = (date: string) => parsePost("a", `---\ntitle: 標題\n${date}\n---\n內文`)

describe("parsePost", () => {
  it("日期有沒有加引號都一樣", () => {
    expect(post("date: 2024-01-01").meta.date).toBe("2024-01-01")
    expect(post('date: "2024-01-01"').meta.date).toBe("2024-01-01")
  })

  it("日期格式不對或沒寫就報錯，並指出哪一篇", () => {
    expect(() => post('date: "4 June 2023"')).toThrow("a.mdx")
    expect(() => post('date: "2024-13-01"')).toThrow("YYYY-MM-DD")
    expect(() => post("category: x")).toThrow("YYYY-MM-DD")
  })
})

describe("getPostBySlug", () => {
  it("不能用相對路徑讀到文章資料夾以外的檔", () => {
    expect(getPostBySlug("vscode-emmet")?.meta.slug).toBe("vscode-emmet")
    expect(getPostBySlug("../notes/vscode-emmet")).toBeNull()
  })
})

describe("formatDate", () => {
  it("不受時區影響", () => {
    expect(formatDate("2023-06-04")).toBe("4 June 2023")
  })
})

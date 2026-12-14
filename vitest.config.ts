import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

const repoRoot = fileURLToPath(new URL(".", import.meta.url))

export default defineConfig({
  resolve: {
    // 對齊 tsconfig.json 的 paths，讓測試可以用 @/ 匯入
    alias: {
      "@": repoRoot,
    },
  },
  test: {
    include: ["**/*.test.{ts,tsx,mjs}"],
    exclude: ["node_modules/**", ".next/**"],
  },
})

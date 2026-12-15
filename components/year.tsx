"use client"

import { useSyncExternalStore } from "react"

const year = () => new Date().getFullYear()

/** 頁面是建置時產生的靜態檔，年份要在瀏覽器算，跨年才不會停在舊的。 */
export function Year() {
  return useSyncExternalStore(() => () => {}, year, year)
}

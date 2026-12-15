import rosePineDawn from "shiki/themes/rose-pine-dawn.mjs"

// 原本的顏色是配白底的，放在 --sand 底色上對比不足 4.5，同色相調深
const DARKER: Record<string, string> = {
  "#797593": "#67637d",
  "#9893a5": "#696572",
  "#56949f": "#406e76",
  "#907aa9": "#705f84",
  "#ea9d34": "#8a5d1f",
  "#d7827e": "#905754",
}

export const codeTheme: typeof rosePineDawn = JSON.parse(
  JSON.stringify(rosePineDawn).replace(/#[0-9a-f]{6}(?=")/gi, (c) => DARKER[c.toLowerCase()] ?? c),
)

"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Home } from "lucide-react"

const navLinks = [
  { label: "Notes",     href: "/notes",              external: false },
  { label: "Topics",   href: "/topics",             external: false },
  { label: "Portfolio", href: "https://yizhe.dev/", external: true  },
]

export function Navbar() {
  const pathname = usePathname()
  const [visible, setVisible] = useState(true)
  const [lastPath, setLastPath] = useState(pathname)
  if (lastPath !== pathname) {
    setLastPath(pathname)
    setVisible(true)
  }

  // Active index among the 3 nav links (-1 = none, e.g. on home page)
  const activeNavIndex = navLinks.findIndex(
    ({ href, external }) =>
      !external && (pathname === href || pathname.startsWith(href + "/")),
  )
  const isHome = pathname === "/"

  useEffect(() => {
    let lastY = window.scrollY
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const y = window.scrollY
        const delta = y - lastY
        if (Math.abs(delta) < 5) return
        setVisible(delta < 0 || y < 80)
        lastY = y
      })
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      cancelAnimationFrame(raf)
    }
  }, [pathname])

  return (
    <header
      className="pointer-events-none fixed top-0 left-0 right-0 z-50 flex justify-center pt-8 px-3 sm:px-6 will-change-transform motion-safe:transition-transform motion-safe:duration-350 ease-[cubic-bezier(0.4,0,0.2,1)]"
      style={{ transform: visible ? "translateY(0)" : "translateY(-100%)" }}
      onFocus={() => setVisible(true)}
    >
      <nav aria-label="主選單" className="pointer-events-auto flex items-center gap-1 comic rounded-card bg-surface/95 backdrop-blur-sm px-4 sm:px-6 py-4 h-[72px] w-full max-w-[380px]">

        {/* Home icon with its own underline */}
        <Link
          href="/"
          className="relative flex items-center justify-center w-11 h-11 shrink-0 mr-3"
          aria-label="Home"
          aria-current={isHome ? "page" : undefined}
        >
          <Home size={20} className="text-foreground" />
          <span
            className="absolute bottom-0 left-2 right-2 h-[3px] rounded-full bg-red"
            style={{
              opacity: isHome ? 1 : 0,
              transition: "opacity 0.25s ease",
            }}
          />
        </Link>

        {/* Nav links with a single shared sliding underline */}
        <div className="flex flex-1 relative">
          {navLinks.map(({ label, href, external }, i) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : i === activeNavIndex ? true : undefined}
              {...(external && { target: "_blank", rel: "noopener noreferrer" })}
              className="flex-1 flex items-center justify-center px-3 py-2 font-[family-name:var(--font-open-huninn)] text-[13.5px] font-semibold text-subtle hover:text-foreground transition-colors"
            >
              {label}
            </Link>
          ))}

          {/*
            Single underline element that slides between links.
            Width = 1/3 of container - 24px (px-3 on each side).
            translateX per step: element's own 100% + 24px (adds back the padding).
            GPU-composited: only transform + opacity change.
          */}
          <span
            className="absolute bottom-[-4px] h-[3px] rounded-full bg-red pointer-events-none"
            style={{
              left: "12px",
              width: "calc(33.333% - 24px)",
              transform: `translateX(calc(${activeNavIndex * 100}% + ${activeNavIndex * 24}px))`,
              opacity: activeNavIndex >= 0 ? 1 : 0,
              transition:
                "transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease",
              willChange: "transform",
            }}
          />
        </div>
      </nav>
    </header>
  )
}

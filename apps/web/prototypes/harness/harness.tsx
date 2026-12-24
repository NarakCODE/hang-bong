import * as React from "react"
import { createRoot } from "react-dom/client"

/** Links that leave the page. The prototype says where they go. */
export const LeaveContext = React.createContext<(where: string) => void>(
  () => {}
)
export const useLeave = () => React.useContext(LeaveContext)

export interface VariantProps {
  dark: boolean
  onToggleTheme: () => void
}

export interface Variant {
  name: string
  render: React.ComponentType<VariantProps>
}

function initialVariant(count: number) {
  const query = new URLSearchParams(location.search).get("v")
  const n = parseInt(query ?? location.hash.replace("#v", ""), 10)
  return n >= 1 && n <= count ? n - 1 : 0
}

function initialDark() {
  const set = document.documentElement.dataset.theme
  if (set) return set === "dark"
  return matchMedia("(prefers-color-scheme: dark)").matches
}

function App({ variants }: { variants: readonly Variant[] }) {
  const [current, setCurrent] = React.useState(() => initialVariant(variants.length))
  const [epoch, setEpoch] = React.useState(0)
  const [dark, setDark] = React.useState(initialDark)
  const [notice, setNotice] = React.useState<{ id: number; text: string } | null>(null)
  const picker = React.useRef<HTMLElement>(null)
  const highlight = React.useRef<HTMLSpanElement>(null)

  React.useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])

  // The viewer's own light or dark setting wins when it changes.
  React.useEffect(() => {
    const watch = new MutationObserver(() => setDark(initialDark()))
    watch.observe(document.documentElement, { attributeFilter: ["data-theme"] })
    return () => watch.disconnect()
  }, [])

  const select = React.useCallback((i: number) => {
    setCurrent(i)
    setEpoch((n) => n + 1)
  }, [])

  React.useLayoutEffect(() => {
    function move() {
      const el = picker.current?.querySelectorAll<HTMLElement>(
        ".proto-picker-item:not(.proto-picker-replay)"
      )[current]
      if (!el || !highlight.current) return
      highlight.current.style.width = `${el.offsetWidth}px`
      highlight.current.style.transform = `translateX(${el.offsetLeft}px)`
    }
    move()
    window.scrollTo(0, 0)
    try {
      const url = new URL(location.href)
      url.searchParams.set("v", String(current + 1))
      url.hash = `v${current + 1}`
      history.replaceState(null, "", url)
    } catch {
      // Some viewers don't allow it. The picker still works.
    }
    window.addEventListener("resize", move)
    return () => window.removeEventListener("resize", move)
  }, [current])

  React.useEffect(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => picker.current?.setAttribute("data-ready", ""))
    )
  }, [])

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // Arrow keys belong to a focused segmented control.
      if (el.closest('[role="radiogroup"], [role="toolbar"]') && e.key.startsWith("Arrow")) return
      const n = parseInt(e.key, 10)
      if (n >= 1 && n <= variants.length) select(n - 1)
      else if (e.key === "ArrowRight") select((current + 1) % variants.length)
      else if (e.key === "ArrowLeft")
        select((current - 1 + variants.length) % variants.length)
      else if (e.key === "r" || e.key === "R") setEpoch((v) => v + 1)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [current, select, variants])

  React.useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2600)
    return () => clearTimeout(t)
  }, [notice])

  const leave = React.useCallback((where: string) => {
    setNotice({ id: Date.now(), text: `On the live site, this opens ${where}.` })
  }, [])

  const Variant = variants[current]!.render

  return (
    <LeaveContext.Provider value={leave}>
      <Variant
        key={epoch}
        dark={dark}
        onToggleTheme={() => setDark((v) => !v)}
      />
      <div role="status" className="proto-notice-wrap">
        {notice ? (
          <span key={notice.id} className="proto-notice">
            {notice.text}
          </span>
        ) : null}
      </div>
      <nav ref={picker} className="proto-picker" aria-label="Prototype variants">
        <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
        {variants.map((v, i) => (
          <button
            key={v.name}
            type="button"
            className="proto-picker-item"
            data-active={i === current ? "" : undefined}
            aria-current={i === current ? "true" : undefined}
            onClick={() => select(i)}
          >
            {v.name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={() => setEpoch((v) => v + 1)}
        >
          ↻
        </button>
      </nav>
    </LeaveContext.Provider>
  )
}

export function runPrototype(variants: readonly Variant[]) {
  createRoot(document.getElementById("stage")!).render(<App variants={variants} />)
}

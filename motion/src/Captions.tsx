import type { Caption } from "@remotion/captions"
import { measureText } from "@remotion/layout-utils"
import { useMemo } from "react"
import { useCurrentFrame, useVideoConfig } from "remotion"
import type { Rect } from "./geometry.ts"
import { color, fontFamily } from "./theme.ts"

const FONT_SIZE = 52
const FONT_WEIGHT = 500
const PADDING = 28
const MAX_LINES = 2
/** Clear the box when nobody speaks for this long. */
const LINGER_MS = 400
const PAUSE_MS = 700

type Page = { lines: Caption[][]; startMs: number; endMs: number }

const lineWidth = (words: Caption[]) =>
  measureText({
    text: words
      .map((w) => w.text)
      .join("")
      .trim(),
    fontFamily,
    fontSize: FONT_SIZE,
    fontWeight: FONT_WEIGHT,
    validateFontIsLoaded: true,
  }).width

/** Breaks lines up front, so highlighting a word can never move another. */
export const paginate = (captions: Caption[], maxWidth: number): Page[] => {
  const pages: Page[] = []
  let page: Page | null = null
  for (const word of captions) {
    const lines = page?.lines
    const line = lines?.at(-1)
    const paused = page !== null && word.startMs - page.endMs > PAUSE_MS
    if (!page || !lines || !line || paused) {
      page = { lines: [[word]], startMs: word.startMs, endMs: word.endMs }
      pages.push(page)
      continue
    }
    if (lineWidth([...line, word]) <= maxWidth) {
      line.push(word)
    } else if (lines.length < MAX_LINES) {
      lines.push([word])
    } else {
      page = { lines: [[word]], startMs: word.startMs, endMs: word.endMs }
      pages.push(page)
      continue
    }
    page.endMs = word.endMs
  }
  return pages
}

export const Captions = ({
  captions,
  slot,
}: {
  captions: Caption[]
  slot: Rect
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const pages = useMemo(
    () => paginate(captions, slot.width - PADDING * 2),
    [captions, slot.width]
  )
  const now = (frame / fps) * 1000
  const page = pages.findLast((p) => p.startMs <= now)
  if (!page || now > page.endMs + LINGER_MS) return null

  return (
    <div
      style={{
        position: "absolute",
        left: slot.x,
        top: slot.y,
        width: slot.width,
        height: slot.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        borderRadius: 28,
        backgroundColor: color.ink,
        color: color.white,
        fontFamily,
        fontSize: FONT_SIZE,
        fontWeight: FONT_WEIGHT,
        // Tall enough for stacked Khmer consonants and vowel signs.
        lineHeight: "84px",
        whiteSpace: "pre",
      }}
    >
      {page.lines.map((line, lineIndex) => (
        <div key={lineIndex}>
          {line.map((word, index) => (
            <span
              key={index}
              style={{
                color:
                  word.startMs <= now && now < word.endMs
                    ? color.captionActive
                    : color.white,
              }}
            >
              {index === 0 ? word.text.trimStart() : word.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

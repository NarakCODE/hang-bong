import { AbsoluteFill, Img } from "remotion"
import { z } from "zod"
import { color, fontFamily } from "./theme.ts"

const GAP = 24
const LABEL_HEIGHT = 56
const TITLE_HEIGHT = 72

export const contactSheetSchema = z.object({
  title: z.string(),
  columns: z.number().int().min(1),
  cellWidth: z.number(),
  /** Width divided by height of every image. */
  aspect: z.number(),
  /** Images are data URLs, so nothing has to be copied into public/. */
  cells: z.array(z.object({ label: z.string(), image: z.string() })),
})

type Props = z.infer<typeof contactSheetSchema>

export const sheetSize = (p: Props) => {
  const rows = Math.ceil(p.cells.length / p.columns)
  const cellHeight = p.cellWidth / p.aspect + LABEL_HEIGHT
  return {
    width: Math.round(p.columns * (p.cellWidth + GAP) + GAP),
    height: Math.round(TITLE_HEIGHT + rows * (cellHeight + GAP) + GAP),
  }
}

export const ContactSheet = (props: Props) => (
  <AbsoluteFill
    style={{
      backgroundColor: color.white,
      color: color.textPrimary,
      fontFamily,
      fontWeight: 500,
      fontSize: 26,
      padding: GAP,
    }}
  >
    <div style={{ height: TITLE_HEIGHT - GAP, whiteSpace: "nowrap" }}>
      {props.title}
    </div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: GAP }}>
      {props.cells.map((cell, index) => (
        <div key={index} style={{ width: props.cellWidth }}>
          <Img
            src={cell.image}
            style={{
              display: "block",
              width: props.cellWidth,
              height: props.cellWidth / props.aspect,
              outline: `1px solid ${color.borderLight}`,
            }}
          />
          <div
            style={{ height: LABEL_HEIGHT, lineHeight: `${LABEL_HEIGHT}px` }}
          >
            {cell.label}
          </div>
        </div>
      ))}
    </div>
  </AbsoluteFill>
)

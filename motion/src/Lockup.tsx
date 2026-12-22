import { color, fontFamily } from "./theme.ts"

// The Crown split mark, from apps/web/public/brand/hangbong/mark.svg.
const MARK =
  "M112 48H174A32 32 0 0 1 206 80V91A32 32 0 0 1 174 123H112A8 8 0 0 1 104 115V56A8 8 0 0 1 112 48ZM136 73H169A9 9 0 0 1 178 82V89A9 9 0 0 1 169 98H136A4 4 0 0 1 132 94V77A4 4 0 0 1 136 73ZM58 48H70A8 8 0 0 1 78 56V133H174A32 32 0 0 1 206 165V176A32 32 0 0 1 174 208H112A8 8 0 0 1 104 200V158H78V200A8 8 0 0 1 70 208H58A8 8 0 0 1 50 200V56A8 8 0 0 1 58 48ZM136 158H169A9 9 0 0 1 178 167V174A9 9 0 0 1 169 183H136A4 4 0 0 1 132 179V162A4 4 0 0 1 136 158Z"

export const Lockup = ({ size }: { size: number }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.26 }}>
    <svg width={size} height={size} viewBox="0 0 256 256">
      <rect width="256" height="256" rx="56" fill={color.blue} />
      <path fill={color.white} fillRule="evenodd" d={MARK} />
    </svg>
    <span
      style={{
        fontFamily,
        fontWeight: 500,
        fontSize: size * 0.76,
        letterSpacing: "-0.02em",
        color: color.white,
      }}
    >
      HangBong
    </span>
  </div>
)

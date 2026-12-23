import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"

const OUT_DIR = path.resolve(
  import.meta.dirname,
  "../assets/telegram-emoji-pack"
)

const ICONS = [
  {
    name: "01-brand-hangbong.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
      <defs>
        <linearGradient id="hb-bg" x1="0" y1="0" x2="0" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#0047FF"/>
          <stop offset="50%" stop-color="#146EFF"/>
          <stop offset="100%" stop-color="#0EA5E9"/>
        </linearGradient>
        <linearGradient id="hb-fg" x1="0" y1="30" x2="0" y2="98" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="55%" stop-color="#EFF8FF"/>
          <stop offset="100%" stop-color="#BAE6FD"/>
        </linearGradient>
      </defs>
      <g transform="translate(4 4) scale(0.71875)">
        <rect width="128" height="128" rx="32" fill="url(#hb-bg)"/>
        <g fill="url(#hb-fg)">
          <path d="M27,30 H32 A4,4 0 0 1 36,34 V58 H47 V34 A4,4 0 0 1 51,30 H56 A4,4 0 0 1 60,34 V94 A4,4 0 0 1 56,98 H51 A4,4 0 0 1 47,94 V70 H36 V94 A4,4 0 0 1 32,98 H27 A4,4 0 0 1 23,94 V34 A4,4 0 0 1 27,30 Z"/>
          <path d="M70,30 H86 A19,19 0 0 1 97.66,64 A19,19 0 0 1 86,98 H70 A4,4 0 0 1 66,94 V89 A4,4 0 0 1 70,85 H85 A7.5,7.5 0 0 0 85,70 H70 A4,4 0 0 1 66,66 V62 A4,4 0 0 1 70,58 H85 A7.5,7.5 0 0 0 85,43 H70 A4,4 0 0 1 66,39 V34 A4,4 0 0 1 70,30 Z"/>
        </g>
      </g>
    </svg>`,
  },
  {
    name: "02-products.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/>
        <path d="M3 6h18"/>
        <path d="M16 10a4 4 0 0 1-8 0"/>
      </g>
    </svg>`,
  },
  {
    name: "03-add-funds.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/>
        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>
      </g>
    </svg>`,
  },
  {
    name: "04-profile.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
        <circle cx="12" cy="7" r="4"/>
      </g>
    </svg>`,
  },
  {
    name: "05-orders.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/>
        <path d="M12 22V12"/>
        <polyline points="3.29 7 12 12 20.71 7"/>
        <path d="m7.5 4.27 9 5.15"/>
      </g>
    </svg>`,
  },
  {
    name: "06-keys.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/>
        <path d="m21 2-9.6 9.6"/>
        <circle cx="7.5" cy="15.5" r="5.5"/>
      </g>
    </svg>`,
  },
  {
    name: "07-support.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>
      </g>
    </svg>`,
  },
  {
    name: "08-khqr.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#1647FF"/>
      <g transform="translate(4 4) scale(0.667)" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect width="5" height="5" x="3" y="3" rx="1"/>
        <rect width="5" height="5" x="16" y="3" rx="1"/>
        <rect width="5" height="5" x="3" y="16" rx="1"/>
        <path d="M21 16h-3a2 2 0 0 0-2 2v3"/>
        <path d="M21 21v.01"/>
        <path d="M12 7v3a2 2 0 0 1-2 2H7"/>
        <path d="M3 12h.01"/>
        <path d="M12 3h.01"/>
        <path d="M12 16v.01"/>
        <path d="M16 12h1"/>
        <path d="M21 12v.01"/>
        <path d="M12 21v-1"/>
      </g>
    </svg>`,
  },
  {
    name: "09-refresh.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#E4E4E7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
        <path d="M21 3v5h-5"/>
        <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
        <path d="M8 16H3v5"/>
      </g>
    </svg>`,
  },
  {
    name: "10-check.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M20 6 9 17l-5-5"/>
      </g>
    </svg>`,
  },
  {
    name: "11-cross.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(3 3) scale(0.75)">
        <path d="M18 6 6 18"/>
        <path d="m6 6 12 12"/>
      </g>
    </svg>`,
  },
]

await mkdir(OUT_DIR, { recursive: true })
for (const icon of ICONS) {
  const png = await sharp(Buffer.from(icon.svg)).resize(100, 100).png().toBuffer()
  await writeFile(path.join(OUT_DIR, icon.name), png)
}
console.log(`Exported ${ICONS.length} Telegram 100x100 PNG icons to ${OUT_DIR}`)

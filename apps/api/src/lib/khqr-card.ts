import QRCode from "qrcode"
import sharp from "sharp"

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export async function renderKhqrCard(input: {
  payload: string
  merchantName: string
  amountLabel: string
}): Promise<Buffer> {
  const qr = await QRCode.toBuffer(input.payload, {
    type: "png",
    width: 520,
    margin: 2,
    errorCorrectionLevel: "M",
  })
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="680" height="980">
  <rect width="680" height="980" fill="#ffffff"/>
  <rect width="680" height="168" fill="#E1232A"/>
  <text x="40" y="108" fill="#ffffff" font-family="Arial, sans-serif" font-size="64" font-weight="700">KHQR</text>
  <text x="40" y="230" fill="#111111" font-family="Arial, sans-serif" font-size="32" font-weight="700">${escapeXml(input.merchantName.slice(0, 25))}</text>
  <text x="40" y="278" fill="#111111" font-family="Arial, sans-serif" font-size="40" font-weight="700">${escapeXml(input.amountLabel)}</text>
  <text x="340" y="900" fill="#444444" font-family="Arial, sans-serif" font-size="22" text-anchor="middle">Scan with any Bakong app</text>
</svg>`
  return sharp({
    create: {
      width: 680,
      height: 980,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([
      { input: Buffer.from(svg), top: 0, left: 0 },
      { input: qr, top: 320, left: 80 },
    ])
    .png()
    .toBuffer()
}

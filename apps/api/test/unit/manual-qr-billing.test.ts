import assert from "node:assert/strict"
import { describe, it } from "node:test"
import sharp from "sharp"

import { renderManualQrCard } from "../../src/lib/khqr-card.js"
import { formatPaymentRequestTelegramHtml } from "../../src/modules/inbox/chat-commerce-pure.js"
import { normalizeUploadedImage } from "../../src/lib/image-upload.js"

describe("Manual QR card rendering, formatting & image validation", () => {
  it("composites uploaded reusable QR image with exact order amount and bank metadata", async () => {
    const sampleQr = await sharp({
      create: {
        width: 300,
        height: 300,
        channels: 4,
        background: { r: 240, g: 240, b: 240, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const card = await renderManualQrCard({
      qrImageBuffer: sampleQr,
      bankName: "ABA Bank",
      accountName: "HangBong Coffee Co.",
      accountNumberMasked: "••• 8899",
      amountLabel: "$18.50",
      subtitle: "Include order #HB-1234 in remark",
    })
    const meta = await sharp(card).metadata()
    assert.equal(meta.format, "png")
    assert.equal(meta.width, 680)
    assert.equal(meta.height, 980)
  })

  it("formats Telegram payment request caption with bank details and instructions", () => {
    const html = formatPaymentRequestTelegramHtml({
      title: "Order #HB-001",
      amountMinor: 2500,
      currency: "USD",
      bankName: "ACLEDA Bank",
      accountName: "Sokha Shop",
      accountNumberMasked: "012-xxx-789",
      instructions: "Put phone number in remark",
    })
    assert.match(html, /<b>Order #HB-001<\/b>/)
    assert.match(html, /\$25\.00/)
    assert.match(html, /ACLEDA Bank/)
    assert.match(html, /Sokha Shop · 012-xxx-789/)
    assert.match(html, /Put phone number in remark/)
  })

  it("validates and hashes uploaded slip images deterministically", async () => {
    const png = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const out1 = await normalizeUploadedImage({
      imageBase64: png.toString("base64"),
      contentType: "image/png",
    })
    const out2 = await normalizeUploadedImage({
      imageBase64: png.toString("base64"),
      contentType: "image/png",
    })
    assert.equal(out1.sha256, out2.sha256)
    assert.equal(out1.contentType, "image/png")
    assert.equal(out1.ext, "png")
  })
})

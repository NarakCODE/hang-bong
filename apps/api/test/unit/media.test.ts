import assert from "node:assert/strict"
import { describe, it } from "node:test"
import sharp from "sharp"

import {
  extractMediaKeyFromUrl,
  getR2ConfigStatus,
  inferContentType,
  parseByteRangeHeader,
  resolveMediaUrlWithConfig,
  safeMediaKey,
} from "../../src/lib/media-pure.js"

describe("media helpers", () => {
  it("detects enabled, partial, and disabled S3/R2 configuration", () => {
    assert.deepEqual(
      getR2ConfigStatus({
        endpoint: "https://account.r2.cloudflarestorage.com",
        bucket: "hangbong-preprod-media",
        accessKeyId: "key",
        secretAccessKey: "secret",
      }),
      { status: "enabled", missing: [] }
    )
    assert.deepEqual(
      getR2ConfigStatus({
        endpoint: "https://account.r2.cloudflarestorage.com",
        bucket: "",
        accessKeyId: "key",
        secretAccessKey: "secret",
      }),
      { status: "partial", missing: ["S3_BUCKET"] }
    )
    assert.deepEqual(getR2ConfigStatus({}), {
      status: "disabled",
      missing: [
        "S3_ENDPOINT",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
      ],
    })
  })

  it("resolves r2: keys to S3_PUBLIC_BASE_URL or durable API /media/* URLs", () => {
    assert.equal(
      resolveMediaUrlWithConfig("r2:stores/s1/products/p1.jpg", {
        apiPublicUrl: "https://api.example.com",
      }),
      "https://api.example.com/media/stores/s1/products/p1.jpg"
    )
    assert.equal(
      resolveMediaUrlWithConfig("r2:stores/s1/products/p1.jpg", {
        apiPublicUrl: "https://api.example.com",
        s3PublicBaseUrl: "https://cdn.example.com",
      }),
      "https://cdn.example.com/stores/s1/products/p1.jpg"
    )
    assert.equal(
      resolveMediaUrlWithConfig("https://cdn.example.com/custom.webp", {
        apiPublicUrl: "https://api.example.com",
      }),
      "https://cdn.example.com/custom.webp"
    )
  })

  it("rejects Telegram bot token URLs and traversal keys", () => {
    assert.equal(
      resolveMediaUrlWithConfig(
        "https://api.telegram.org/file/bot12345678:AAH_secretTokenValue12345/a.jpg",
        { apiPublicUrl: "https://api.example.com" }
      ),
      null
    )
    assert.equal(
      resolveMediaUrlWithConfig("r2:../etc/passwd", {
        apiPublicUrl: "https://api.example.com",
      }),
      null
    )
    assert.equal(safeMediaKey("../secret"), null)
    assert.equal(safeMediaKey("/abs/path.png"), null)
    assert.equal(safeMediaKey("stores\\s1\\a.png"), null)
    assert.equal(safeMediaKey("stores/s1/a.png"), "stores/s1/a.png")
  })

  it("extracts media keys from r2: and /media/* URLs", () => {
    assert.equal(
      extractMediaKeyFromUrl("r2:stores/s1/products/a.jpg", "https://api.example.com"),
      "stores/s1/products/a.jpg"
    )
    assert.equal(
      extractMediaKeyFromUrl(
        "https://api.example.com/media/stores/s1/products/a.jpg",
        "https://api.example.com"
      ),
      "stores/s1/products/a.jpg"
    )
    assert.equal(
      extractMediaKeyFromUrl("/media/stores/s1/products/a.jpg", "https://api.example.com"),
      "stores/s1/products/a.jpg"
    )
    assert.equal(
      extractMediaKeyFromUrl("https://evil.example.com/media/stores/s1/a.jpg", "https://api.example.com"),
      null
    )
  })

  it("infers image and audio content types from key extensions", () => {
    assert.equal(inferContentType("stores/1/a.png"), "image/png")
    assert.equal(inferContentType("stores/1/a.webp"), "image/webp")
    assert.equal(inferContentType("stores/1/a.gif"), "image/gif")
    assert.equal(inferContentType("stores/1/a.avif"), "image/avif")
    assert.equal(inferContentType("stores/1/a.jpg"), "image/jpeg")
    assert.equal(inferContentType("private/inbox/1/voice.m4a"), "audio/mp4")
    assert.equal(inferContentType("private/inbox/1/voice.mp3"), "audio/mpeg")
    assert.equal(inferContentType("private/inbox/1/voice.ogg"), "audio/ogg")
    assert.equal(inferContentType("private/inbox/1/voice.wav"), "audio/wav")
    assert.equal(inferContentType("private/inbox/1/voice.webm"), "audio/webm")
    assert.equal(inferContentType("stores/1/unknown"), "image/jpeg")
  })

  it("parses single HTTP byte ranges for audio seeking cleanly", () => {
    assert.equal(parseByteRangeHeader(undefined, 1024), null)
    assert.deepEqual(parseByteRangeHeader("bytes=0-255", 1024), {
      status: "ok",
      start: 0,
      end: 255,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=512-", 1024), {
      status: "ok",
      start: 512,
      end: 1023,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=-100", 1024), {
      status: "ok",
      start: 924,
      end: 1023,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=1024-2048", 1024), {
      status: "invalid",
    })
    assert.deepEqual(parseByteRangeHeader("bytes=400-100", 1024), {
      status: "invalid",
    })
  })

  it("validates and normalizes PNG/JPEG images via sharp", async () => {
    const png = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 4,
        background: { r: 20, g: 40, b: 80, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer()
    const meta = await sharp(png).metadata()
    assert.equal(meta.width, 16)
    assert.equal(meta.hasAlpha, true)

    const jpeg = await sharp(png)
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer()
    const jpegMeta = await sharp(jpeg).metadata()
    assert.equal(jpegMeta.format, "jpeg")
  })
})

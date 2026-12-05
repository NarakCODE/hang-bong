import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  fetchSafeMetaImage,
  isAllowedMetaMediaUrl,
  isBlockedIpAddress,
} from "../src/media-fetch.js"

describe("SSRF-safe Meta media downloader", () => {
  it("allows only HTTPS Meta CDN hosts without credentials or non-443 ports", () => {
    assert.ok(
      isAllowedMetaMediaUrl(
        "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=123"
      )
    )
    assert.ok(
      isAllowedMetaMediaUrl("https://scontent.xx.fbcdn.net/v/t1.15752-9/photo.jpg")
    )
    assert.equal(
      isAllowedMetaMediaUrl("http://lookaside.fbsbx.com/photo.jpg"),
      null
    )
    assert.equal(
      isAllowedMetaMediaUrl("https://user:pass@lookaside.fbsbx.com/photo.jpg"),
      null
    )
    assert.equal(
      isAllowedMetaMediaUrl("https://lookaside.fbsbx.com:8443/photo.jpg"),
      null
    )
    assert.equal(isAllowedMetaMediaUrl("https://169.254.169.254/latest"), null)
    assert.equal(isAllowedMetaMediaUrl("https://evil.example.com/photo.jpg"), null)
  })

  it("blocks private, loopback, link-local, CGNAT, and IPv4-mapped IPv6 addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.1.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "::1",
      "fe80::1",
      "fc00::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
    ]) {
      assert.equal(isBlockedIpAddress(ip), true, `Expected ${ip} to be blocked`)
    }
    assert.equal(isBlockedIpAddress("157.240.1.35"), false)
    assert.equal(isBlockedIpAddress("2a03:2880:f11c:8083:face:b00c:0:25de"), false)
  })

  it("rejects DNS resolving to private IP, unsafe redirects, oversized payloads, and non-image bytes", async () => {
    await assert.rejects(
      () =>
        fetchSafeMetaImage("https://lookaside.fbsbx.com/a.png", {
          lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
          fetchImpl: async () => new Response(),
        }),
      /Blocked private or invalid Meta media IP/i
    )

    await assert.rejects(
      () =>
        fetchSafeMetaImage("https://lookaside.fbsbx.com/a.png", {
          lookupAll: async () => [{ address: "157.240.1.35", family: 4 }],
          fetchImpl: async () =>
            new Response(null, {
              status: 302,
              headers: { location: "http://169.254.169.254/latest/meta-data" },
            }),
        }),
      /Blocked non-allowlisted Meta media URL/i
    )

    await assert.rejects(
      () =>
        fetchSafeMetaImage("https://lookaside.fbsbx.com/a.png", {
          lookupAll: async () => [{ address: "157.240.1.35", family: 4 }],
          maxBytes: 4,
          fetchImpl: async () =>
            new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
              status: 200,
              headers: { "content-length": "8" },
            }),
        }),
      /size out of bounds|max byte limit/i
    )

    await assert.rejects(
      () =>
        fetchSafeMetaImage("https://lookaside.fbsbx.com/a.png", {
          lookupAll: async () => [{ address: "157.240.1.35", family: 4 }],
          fetchImpl: async () =>
            new Response(Buffer.from("<html>not an image</html>", "utf8"), {
              status: 200,
            }),
        }),
      /not a supported image/i
    )
  })

  it("downloads valid PNG over allowlisted HTTPS host with public DNS IP", async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ])
    const result = await fetchSafeMetaImage("https://scontent.xx.fbcdn.net/photo.png", {
      lookupAll: async () => [{ address: "157.240.1.35", family: 4 }],
      fetchImpl: async () => new Response(pngBytes, { status: 200 }),
    })
    assert.equal(result.mimeType, "image/png")
    assert.equal(result.ext, "png")
    assert.deepEqual(result.bytes, pngBytes)
  })
})

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  normalizeProfileAvatarPatch,
  resolveUserProfileMedia,
} from "../../src/lib/profile-pure.js"

const googleRow = {
  provider: "google" as const,
  avatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
  email: "merchant@gmail.com",
}

describe("user profile avatar helpers", () => {
  it("falls back to Google avatar, prioritizes custom uploads, and allows suppressing OAuth fallback", () => {
    assert.deepEqual(
      resolveUserProfileMedia(null, [googleRow], (v) =>
        v?.startsWith("r2:") ? `https://cdn.example.com/${v.slice(3)}` : v
      ),
      {
        avatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
        googleAvatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
        linkedProviders: ["google"],
        avatarSource: "google",
      }
    )

    assert.deepEqual(
      resolveUserProfileMedia("r2:users/u1/custom.jpg", [googleRow], (v) =>
        v?.startsWith("r2:") ? `https://cdn.example.com/${v.slice(3)}` : v
      ),
      {
        avatarUrl: "https://cdn.example.com/users/u1/custom.jpg",
        googleAvatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
        linkedProviders: ["google"],
        avatarSource: "custom",
      }
    )

    assert.deepEqual(resolveUserProfileMedia("", [googleRow]), {
      avatarUrl: null,
      googleAvatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
      linkedProviders: ["google"],
      avatarSource: "none",
    })

    for (const stored of [
      "users/u1/custom.webp",
      "http://api:4000/media/users/u1/custom.webp",
      "/api/media/users/u1/custom.webp",
    ]) {
      assert.deepEqual(resolveUserProfileMedia(stored, [googleRow]), {
        avatarUrl: "/media/users/u1/custom.webp",
        googleAvatarUrl: "https://lh3.googleusercontent.com/a/google-photo",
        linkedProviders: ["google"],
        avatarSource: "custom",
      })
    }
  })

  it("validates avatar patch ownership and safe origins", () => {
    const config = {
      apiPublicUrl: "http://127.0.0.1:4000",
      s3PublicBaseUrl: "https://media.hangbong.app",
    }

    assert.deepEqual(
      normalizeProfileAvatarPatch(null, "u1", [googleRow], config),
      { ok: true, value: null }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch("", "u1", [googleRow], config),
      { ok: true, value: "" }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch(
        "http://127.0.0.1:4000/media/users/u1/avatar.jpg",
        "u1",
        [googleRow],
        config
      ),
      { ok: true, value: "http://127.0.0.1:4000/media/users/u1/avatar.jpg" }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch(
        "https://media.hangbong.app/users/u1/avatar.jpg",
        "u1",
        [googleRow],
        config
      ),
      { ok: true, value: "r2:users/u1/avatar.jpg" }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch(googleRow.avatarUrl, "u1", [googleRow], config),
      { ok: true, value: googleRow.avatarUrl }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch(
        "http://127.0.0.1:4000/media/users/u2/avatar.jpg",
        "u1",
        [googleRow],
        config
      ),
      { ok: false }
    )
    assert.deepEqual(
      normalizeProfileAvatarPatch(
        "https://evil.example/tracker.png",
        "u1",
        [googleRow],
        config
      ),
      { ok: false }
    )
  })

  it("falls back to Facebook avatar when linked", () => {
    const facebookRow = {
      provider: "facebook" as const,
      avatarUrl: "https://platform-lookaside.fbsbx.com/avatar.jpg",
      email: "merchant@example.com",
    }
    assert.deepEqual(resolveUserProfileMedia(null, [facebookRow]), {
      avatarUrl: "https://platform-lookaside.fbsbx.com/avatar.jpg",
      googleAvatarUrl: null,
      linkedProviders: ["facebook"],
      avatarSource: "facebook",
    })
  })
})

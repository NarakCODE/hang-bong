import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { SettingsProfileSection } from "@/components/dashboard/settings-profile-section"
import { meSchema, meToSessionUser } from "@/lib/models/session"

test("meToSessionUser preserves Google/custom avatar fields and defaults missing fields", () => {
  const userId = "11111111-1111-4111-8111-111111111111"
  const googleParsed = meSchema.parse({
    userId,
    email: "owner@gmail.com",
    displayName: "Sophea Meas",
    avatarUrl: "https://lh3.googleusercontent.com/a/photo",
    googleAvatarUrl: "https://lh3.googleusercontent.com/a/photo",
    avatarSource: "google",
    linkedProviders: ["google"],
    hasPassword: false,
    platformRole: "user",
    mfaEnabled: false,
    amr: ["oauth"],
    onboardingComplete: true,
  })
  const mapped = meToSessionUser(googleParsed)
  assert.equal(mapped.avatarUrl, "https://lh3.googleusercontent.com/a/photo")
  assert.equal(mapped.avatarSource, "google")
  assert.deepEqual(mapped.linkedProviders, ["google"])

  const legacyParsed = meSchema.parse({
    userId,
    email: "legacy@hangbong.test",
    displayName: "Legacy User",
    platformRole: "user",
    mfaEnabled: false,
    amr: ["pwd"],
    onboardingComplete: true,
  })
  const legacyMapped = meToSessionUser(legacyParsed)
  assert.equal(legacyMapped.avatarUrl, null)
  assert.equal(legacyMapped.avatarSource, "none")
  assert.deepEqual(legacyMapped.linkedProviders, [])
  assert.equal(legacyMapped.approvalStatus, "approved")

  const pendingParsed = meSchema.parse({
    userId,
    email: "pending@hangbong.test",
    displayName: "Pending Shop",
    platformRole: "user",
    mfaEnabled: false,
    amr: ["pwd"],
    approvalStatus: "rejected",
    reviewNote: "Missing tax doc",
    onboardingComplete: false,
  })
  const pendingMapped = meToSessionUser(pendingParsed)
  assert.equal(pendingMapped.approvalStatus, "rejected")
  assert.equal(pendingMapped.reviewNote, "Missing tax doc")
})

test("SettingsProfileSection renders Google avatar, upload controls, and Google fallback action for custom uploads", () => {
  const googleHtml = renderToStaticMarkup(
    React.createElement(SettingsProfileSection, {
      user: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "owner@gmail.com",
        displayName: "Sophea Meas",
        avatarUrl: "https://lh3.googleusercontent.com/a/photo",
        googleAvatarUrl: "https://lh3.googleusercontent.com/a/photo",
        avatarSource: "google",
        linkedProviders: ["google"],
        hasPassword: false,
        platformRole: "user",
        mfaEnabled: false,
        amr: ["oauth"],
        onboardingComplete: true,
      },
    })
  )
  assert.match(googleHtml, /Using your Google profile photo\./)
  assert.match(googleHtml, /https:\/\/lh3\.googleusercontent\.com\/a\/photo/)
  assert.match(googleHtml, /data-slot="lightbox-trigger"/)
  assert.match(googleHtml, /Preview Sophea Meas/)
  assert.match(googleHtml, /Upload new/)
  assert.match(googleHtml, /id="profile-mfa"/)
  assert.match(googleHtml, /<input id="profile-mfa"(?![^>]*checked)[^>]*role="switch"/)
  assert.match(googleHtml, /Extra verification step at sign-in\./)
  assert.doesNotMatch(googleHtml, /Not enabled/)
  assert.doesNotMatch(googleHtml, /Use Google photo/)
  assert.doesNotMatch(googleHtml, /Save profile/)
  assert.doesNotMatch(googleHtml, /Sign-in methods/)

  const customHtml = renderToStaticMarkup(
    React.createElement(SettingsProfileSection, {
      user: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "owner@gmail.com",
        displayName: "Sophea Meas",
        avatarUrl: "/media/users/u1/avatar.jpg",
        googleAvatarUrl: "https://lh3.googleusercontent.com/a/photo",
        avatarSource: "custom",
        linkedProviders: ["google"],
        hasPassword: true,
        platformRole: "user",
        mfaEnabled: true,
        amr: ["pwd", "otp"],
        onboardingComplete: true,
      },
    })
  )
  assert.match(customHtml, /Custom uploaded photo\./)
  assert.match(customHtml, /\/api\/media\/users\/u1\/avatar\.jpg/)
  assert.match(customHtml, /Use Google photo/)
  assert.match(customHtml, /<input id="profile-mfa"[^>]*role="switch"[^>]*checked/)
  assert.match(customHtml, /It stays on once enabled\./)
  assert.doesNotMatch(customHtml, /Not enabled/)
  assert.doesNotMatch(customHtml, /Sign-in methods/)
  assert.doesNotMatch(customHtml, /Password/)
})

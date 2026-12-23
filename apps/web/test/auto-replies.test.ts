import assert from "node:assert/strict"
import test from "node:test"
import {
  defaultBotUiConfig,
  updateStoreGrowthConfigBodySchema,
  type StoreRole,
} from "@hangbong/contracts"

import {
  applyReviewForm,
  buildCommentsPatch,
  buildReminderPatch,
  resolveAutoReplyTab,
  resolveOldWebhooksHref,
  toReviewForm,
  visibleAutoReplyTabs,
} from "@/lib/auto-replies"
import { hasStorePermission } from "@/lib/hangbong-types"
import { merchantRouteAllowed } from "@/lib/models/access"
import { buildMerchantPageSearchGroups } from "@/lib/page-search"
import { buildSettingsRedirectHref } from "@/lib/settings-navigation"

const tabsFor = (role: StoreRole) =>
  visibleAutoReplyTabs({
    canEditReplies: hasStorePermission(role, "builder:edit"),
    canManageBot: hasStorePermission(role, "settings:bot"),
  })

test("auto-reply tabs and pages keep each role's access", () => {
  assert.deepEqual(tabsFor("owner"), [
    "keywords",
    "comments",
    "ai",
    "follow-ups",
  ])
  assert.deepEqual(tabsFor("manager"), ["keywords", "comments", "follow-ups"])
  assert.deepEqual(tabsFor("catalog_editor"), [
    "keywords",
    "comments",
    "follow-ups",
  ])
  assert.deepEqual(tabsFor("cashier"), [])

  for (const [role, autoReplies, developer] of [
    ["owner", true, true],
    ["manager", true, true],
    ["catalog_editor", true, false],
    ["cashier", false, false],
    ["fulfillment", false, false],
  ] as const) {
    assert.equal(
      merchantRouteAllowed(role, "/dashboard/auto-replies"),
      autoReplies,
      role
    )
    assert.equal(
      merchantRouteAllowed(role, "/settings/developer"),
      developer,
      role
    )
    // The old address stays open to everyone who could use it.
    assert.equal(merchantRouteAllowed(role, "/settings/webhooks"), autoReplies)

    const hrefs = new Set(
      buildMerchantPageSearchGroups({ role, locale: "en" }).flatMap((group) =>
        group.items.map((item) => item.href)
      )
    )
    assert.equal(hrefs.has("/dashboard/auto-replies"), autoReplies, role)
    assert.equal(hrefs.has("/settings/developer"), developer, role)
    assert.equal(hrefs.has("/settings/webhooks"), false)
  }
})

test("old auto-reply and webhook links open the right place", () => {
  assert.equal(resolveOldWebhooksHref(true), "/settings/developer")
  assert.equal(resolveOldWebhooksHref(false), "/dashboard/auto-replies")

  const owner = { store: true, channels: true, delivery: true }
  assert.equal(
    buildSettingsRedirectHref(new URLSearchParams("tab=ai&x=1"), owner),
    "/dashboard/auto-replies?tab=ai&x=1"
  )
  assert.equal(
    buildSettingsRedirectHref(new URLSearchParams("tab=ai"), {
      ...owner,
      channels: false,
    }),
    "/settings/profile"
  )

  assert.equal(resolveAutoReplyTab("ai", tabsFor("owner")), "ai")
  assert.equal(resolveAutoReplyTab("ai", tabsFor("manager")), "keywords")
  assert.equal(resolveAutoReplyTab(null, []), null)
})

test("each auto-reply form saves only its own settings", () => {
  const reminder = buildReminderPatch({
    enabled: true,
    delayMinutes: "9999",
    messageTemplate: "  Hi {{name}}  ",
  })
  assert.deepEqual(reminder, {
    unpaidReminder: {
      enabled: true,
      delayMinutes: 1440,
      messageTemplate: "Hi {{name}}",
    },
  })

  const comments = buildCommentsPatch({
    enabled: true,
    autoHidePhoneComments: true,
    autoReplyOnComment: true,
    publicReplyTemplate: " Thanks ",
    sendPrivateDm: false,
    replyTemplate: "",
    replyToKeywordComments: true,
    replyToAllComments: false,
    defaultReplyTemplate: "Hello",
  })
  assert.deepEqual(Object.keys(comments), ["liveCommentCapture"])
  assert.equal(comments.liveCommentCapture?.publicReplyTemplate, "Thanks")
  assert.equal(comments.liveCommentCapture?.replyTemplate, undefined)

  for (const patch of [reminder, comments]) {
    assert.equal(
      updateStoreGrowthConfigBodySchema.safeParse(patch).success,
      true
    )
  }
})

test("review requests keep the rest of the bot config", () => {
  const config = {
    ...defaultBotUiConfig("Roast Co"),
    checkoutFlowMode: "mini_app" as const,
  }
  const form = toReviewForm(config)
  assert.deepEqual(form, { url: "", delayMinutes: "30", cooldownDays: "30" })

  const next = applyReviewForm(config, {
    url: " https://g.page/r/roast/review ",
    delayMinutes: "45",
    cooldownDays: "900",
  })
  assert.deepEqual(next, {
    ...config,
    googleMapsReviewUrl: "https://g.page/r/roast/review",
    reviewPromptDelayMinutes: 45,
    reviewCooldownDays: 365,
  })
  assert.equal(applyReviewForm(config, { ...form, url: "not a link" }), null)
})

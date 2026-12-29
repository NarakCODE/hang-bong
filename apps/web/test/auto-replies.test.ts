import assert from "node:assert/strict"
import test from "node:test"
import {
  KHMER_BUYING_INTENT_PRESETS,
  defaultBotUiConfig,
  updateStoreGrowthConfigBodySchema,
  type StoreRole,
} from "@hangbong/contracts"

import {
  applyReviewForm,
  autoReplyPostRuleHref,
  buildCommentsPatch,
  buildReminderPatch,
  mergeKhmerBuyingIntentPresets,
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
    canViewQuickReplies: hasStorePermission(role, "inbox:view"),
  })

test("auto-reply tabs and pages keep each role's access", () => {
  assert.deepEqual(tabsFor("owner"), [
    "keywords",
    "comments",
    "ai",
    "follow-ups",
    "quick-replies",
  ])
  assert.deepEqual(tabsFor("manager"), [
    "keywords",
    "comments",
    "follow-ups",
    "quick-replies",
  ])
  assert.deepEqual(tabsFor("catalog_editor"), [
    "keywords",
    "comments",
    "follow-ups",
  ])
  assert.deepEqual(tabsFor("cashier"), ["quick-replies"])

  for (const [role, autoReplies, automation, developer] of [
    ["owner", true, true, true],
    ["manager", true, true, true],
    ["catalog_editor", true, true, false],
    ["cashier", false, true, false],
    ["fulfillment", false, true, false],
  ] as const) {
    assert.equal(
      merchantRouteAllowed(role, "/dashboard/auto-replies"),
      autoReplies,
      role
    )
    assert.equal(
      merchantRouteAllowed(role, "/dashboard/automation"),
      automation,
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
    assert.equal(hrefs.has("/dashboard/automation"), automation, role)
    assert.equal(hrefs.has("/settings/developer"), developer, role)
    assert.equal(hrefs.has("/settings/webhooks"), false)
  }
})

test("old auto-reply and webhook links open the right place", () => {
  assert.equal(resolveOldWebhooksHref(true), "/settings/developer")
  assert.equal(resolveOldWebhooksHref(false), "/dashboard/automation")

  const owner = { store: true, channels: true, delivery: true }
  assert.equal(
    buildSettingsRedirectHref(new URLSearchParams("tab=ai&x=1"), owner),
    "/dashboard/automation?tab=ai&x=1"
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
  assert.equal(
    autoReplyPostRuleHref({ plannedPostId: "p-1", externalPostId: "ext_2" }),
    "/dashboard/automation?tab=keywords&plannedPostId=p-1&externalPostId=ext_2"
  )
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
    surfaceUnmatchedComments: true,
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

test("mergeKhmerBuyingIntentPresets adds missing presets without overwriting custom rules", () => {
  const customRule = {
    id: "custom-1",
    enabled: true,
    matchType: "contains" as const,
    keywords: ["promo"],
    replyText: "Promo active",
    productId: null,
    attachStorefrontButton: false,
  }
  const first = mergeKhmerBuyingIntentPresets([customRule])
  assert.equal(first.addedCount, KHMER_BUYING_INTENT_PRESETS.length)
  assert.equal(first.rules.length, 1 + KHMER_BUYING_INTENT_PRESETS.length)
  assert.equal(first.rules[0]?.id, "custom-1")

  // Re-running is idempotent even if the seller customized a preset's replyText.
  const customized = first.rules.map((r) =>
    r.id === "kh-price-inquiry" ? { ...r, replyText: "Custom price reply" } : r
  )
  const second = mergeKhmerBuyingIntentPresets(customized)
  assert.equal(second.addedCount, 0)
  assert.equal(
    second.rules.find((r) => r.id === "kh-price-inquiry")?.replyText,
    "Custom price reply"
  )
})

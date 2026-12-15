import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { BotMenuItem } from "@hangbong/contracts"

import {
  BOT_MENU_ACTION_GROUPS,
  getMenuItemIssues,
  isMenuItemValid,
  sanitizeMenuItemForAction,
} from "../components/dashboard/bot-menu-editor-helpers"

describe("bot-menu-editor helpers", () => {
  it("excludes retired wallet, transactions, and keys options from action groups", () => {
    const exposedActions = BOT_MENU_ACTION_GROUPS.flatMap((g) => [...g.actions])
    assert.equal(exposedActions.includes("wallet"), false)
    assert.equal(exposedActions.includes("transactions"), false)
    assert.equal(exposedActions.includes("keys"), false)
    assert.deepEqual(exposedActions, [
      "catalog",
      "miniapp",
      "orders",
      "support",
      "reply",
      "url",
      "profile",
      "language",
    ])
  })

  it("validates required label, replyText, url, duplicates, and retired legacy actions", () => {
    const items: BotMenuItem[] = [
      { label: "Products", action: "catalog", span: "full" },
      { label: "   ", action: "reply", span: "half", replyText: "" },
      { label: "Map", action: "url", span: "half", url: "ftp://example.com" },
      { label: "Products", action: "orders", span: "half" },
      { label: "Legacy", action: "wallet", span: "half" },
    ]

    const replyIssues = getMenuItemIssues(items[1]!, 1, items)
    assert.ok(replyIssues.labelError)
    assert.ok(replyIssues.replyError)
    assert.equal(isMenuItemValid(items[1]!), false)

    const urlIssues = getMenuItemIssues(items[2]!, 2, items)
    assert.ok(urlIssues.urlError)
    assert.equal(isMenuItemValid(items[2]!), false)

    const duplicateIssues = getMenuItemIssues(items[3]!, 3, items)
    assert.equal(duplicateIssues.warnings.length, 1)

    const legacyIssues = getMenuItemIssues(items[4]!, 4, items)
    assert.equal(legacyIssues.warnings.length, 1)
  })

  it("sanitizes item payload when switching between actions", () => {
    const start: BotMenuItem = {
      label: "Hours",
      action: "reply",
      span: "full",
      replyText: "8AM to 8PM",
    }

    const asUrl = sanitizeMenuItemForAction(start, "url")
    assert.equal(asUrl.action, "url")
    assert.equal(asUrl.replyText, undefined)
    assert.equal(asUrl.url, "")
    assert.equal(asUrl.span, "full")

    const asOrders = sanitizeMenuItemForAction(
      { ...asUrl, url: "https://example.com" },
      "orders"
    )
    assert.equal(asOrders.action, "orders")
    assert.equal(asOrders.url, undefined)
    assert.equal(asOrders.replyText, undefined)
    assert.equal(isMenuItemValid(asOrders), true)
  })
})

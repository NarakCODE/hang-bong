import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { defaultBotUiConfig } from "@hangbong/contracts"

import {
  buildHorizontalBezier,
  createNewMenuItem,
  describeActionPreview,
  formatWelcomeMessage,
  getCommandIssues,
} from "../components/dashboard/bot-canvas-helpers"

describe("bot-canvas-helpers", () => {
  it("formats bilingual welcome message matching Telegram bot renderer", () => {
    const base = defaultBotUiConfig("Sokha Coffee")
    assert.equal(
      formatWelcomeMessage({ ...base, language: "both" }),
      `${base.welcomeText}\n\n${base.welcomeTextKm}`
    )
    assert.equal(
      formatWelcomeMessage({ ...base, language: "km" }),
      base.welcomeTextKm
    )
    assert.equal(
      formatWelcomeMessage({ ...base, language: "en" }),
      base.welcomeText
    )
  })

  it("validates Telegram slash commands and duplicates", () => {
    const cmds = [
      { command: "start", description: "Open menu" },
      { command: "Bad-Cmd", description: "" },
      { command: "start", description: "Dup" },
    ]
    assert.deepEqual(getCommandIssues(cmds[0]!, 0, cmds), {
      commandError: "Duplicate command",
      descriptionError: undefined,
    })
    assert.equal(
      Boolean(getCommandIssues(cmds[1]!, 1, cmds).commandError),
      true
    )
    assert.equal(
      Boolean(getCommandIssues(cmds[1]!, 1, cmds).descriptionError),
      true
    )
  })

  it("builds valid SVG cubic Bezier paths and action previews", () => {
    const d = buildHorizontalBezier(100, 50, 300, 150)
    assert.match(d, /^M 100 50 C \d+(\.\d+)? 50, \d+(\.\d+)? 150, 300 150$/)
    const cfg = defaultBotUiConfig("Sokha Coffee")
    const reply = createNewMenuItem("reply", 2)
    assert.equal(reply.action, "reply")
    assert.equal(describeActionPreview(reply, cfg), reply.replyText)
  })
})

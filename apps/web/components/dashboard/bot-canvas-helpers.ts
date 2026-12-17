import type {
  BotMenuAction,
  BotMenuItem,
  BotUiConfig,
} from "@hangbong/contracts"

export const ACTIVE_BOT_ACTIONS: readonly BotMenuAction[] = [
  "catalog",
  "miniapp",
  "orders",
  "support",
  "reply",
  "url",
  "profile",
  "language",
]

export type SelectedNodeTarget =
  | { kind: "trigger" }
  | { kind: "commands" }
  | { kind: "defaults" }
  | { kind: "keyboard" }
  | { kind: "item"; index: number }

export function buildHorizontalBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.48)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

export function formatWelcomeMessage(config: BotUiConfig): string {
  if (config.language === "km") {
    return config.welcomeTextKm?.trim() || config.welcomeText
  }
  if (config.language === "both" && config.welcomeTextKm?.trim()) {
    return `${config.welcomeText}\n\n${config.welcomeTextKm}`
  }
  return config.welcomeText
}

export function getCommandIssues(
  cmd: BotUiConfig["commands"][number],
  index: number,
  commands: readonly BotUiConfig["commands"][number][]
): { commandError?: string; descriptionError?: string } {
  const normalized = cmd.command.trim()
  let commandError: string | undefined
  if (!normalized || !/^[a-z0-9_]{1,32}$/.test(normalized)) {
    commandError = "Use 1–32 lowercase letters, numbers, or _"
  } else if (
    commands.some(
      (other, idx) => idx !== index && other.command.trim() === normalized
    )
  ) {
    commandError = "Duplicate command"
  }
  const descriptionError =
    cmd.description.trim().length === 0
      ? "Enter a command description"
      : undefined
  return { commandError, descriptionError }
}

export function createNewMenuItem(
  action: BotMenuAction = "reply",
  index = 0
): BotMenuItem {
  if (action === "url") {
    return {
      label: `External link ${index + 1}`,
      action: "url",
      span: "half",
      url: "https://example.com",
    }
  }
  if (action === "reply") {
    return {
      label: `Quick reply ${index + 1}`,
      action: "reply",
      span: "half",
      replyText: "Thanks for tapping! Here is the info you requested.",
    }
  }
  const defaults: Partial<Record<BotMenuAction, string>> = {
    catalog: "Products",
    miniapp: "Mini App",
    orders: "My orders",
    support: "Support",
    profile: "Profile",
    language: "Language",
  }
  return {
    label: defaults[action] ?? `Button ${index + 1}`,
    action,
    span: "half",
  }
}

export function describeActionPreview(
  item: BotMenuItem,
  config: BotUiConfig
): string {
  switch (item.action) {
    case "catalog":
      return `Shows ${config.catalogPageSize} items in ${config.catalogView === "image" ? "photo cards" : "compact list"}`
    case "miniapp":
      return `Launches Telegram Mini App (“${config.menuButtonText}”)`
    case "orders":
      return "Lists shopper's recent orders & KHQR payment status"
    case "support":
      return (
        config.supportText?.trim() ||
        "Connects shopper directly to your team inbox"
      )
    case "reply":
      return item.replyText?.trim() || "Missing reply message"
    case "url":
      return item.url?.trim() || "Missing https:// URL"
    case "profile":
      return "Shows saved phone, address, and Telegram profile"
    case "language":
      return "Switches shopper chat between English and Khmer"
    default:
      return "Runs configured Telegram action"
  }
}

import * as React from "react"

import { cx } from "@workspace/ui/utils/cx"
import { getPasswordStrength } from "@/components/auth/password-strength"
import { HangBongLogo, HangBongMark } from "@/components/brand/hangbong-logo"

import {
  FullForm,
  HomeLink,
  isCode,
  isEmail,
  isNewPassword,
  Notice,
  screenTitle,
  ThemeButton,
  useAuthFlow,
  type Flow,
} from "./flow"
import type { VariantProps } from "../harness/harness"

interface Line {
  id: string
  own?: boolean
  text: string
}

/** Follows a value once the person stops typing. */
function useSettled(value: string, ms = 500) {
  const [settled, setSettled] = React.useState(value)
  React.useEffect(() => {
    const t = setTimeout(() => setSettled(value), value ? ms : 0)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

/** What the chat says, worked out from the form as it is now. */
function useLines({ screen, values, errors }: Flow): Line[] {
  const name = useSettled(values.name.trim())
  const email = useSettled(values.email.trim())
  const password = useSettled(values.password)
  const hasEmail = isEmail(email)
  const lines: Line[] = []

  if (screen === "signup") {
    lines.push({ id: "hi", text: "Hi, I'm HangBong. I'll help you open a shop in Telegram." })
    lines.push({ id: "name?", text: "What should I call you?" })
    if (name.length > 1) {
      lines.push({ id: "name", own: true, text: name })
      lines.push({ id: "email?", text: `Good to meet you, ${name}. Which email do you check every day?` })
    }
    if (name.length > 1 && hasEmail) {
      lines.push({ id: "email", own: true, text: email })
      lines.push({ id: "send", text: "Great. I'll send a six-digit code there to make sure it's you." })
    }
  } else if (screen === "signin") {
    lines.push({ id: "back", text: "Welcome back! Which email did you sign up with?" })
    if (hasEmail) {
      lines.push({ id: "email", own: true, text: email })
      lines.push({ id: "pass?", text: "And your password? I can't see it from here." })
    }
    if (hasEmail && password) {
      lines.push({ id: "pass", own: true, text: "••••••••" })
      lines.push({ id: "ready", text: "Thanks. Press Sign in and I'll open the shop." })
    }
  } else if (screen === "forgot") {
    lines.push({ id: "forgot", text: "No problem, it happens. Which email is your shop under?" })
    if (hasEmail) {
      lines.push({ id: "email", own: true, text: email })
      lines.push({ id: "send", text: "If there's a shop with that email, I'll send it a code." })
    }
  } else if (isCode(screen)) {
    lines.push({ id: "sent", text: `I've sent six digits to ${values.email}.` })
    lines.push({ id: "spam", text: "It can take a minute. If you don't see it, look in spam." })
    if (values.code.length === 6) lines.push({ id: "code", own: true, text: values.code })
  } else if (isNewPassword(screen)) {
    lines.push({ id: "last", text: "That's you. Last thing: pick a password with 10 characters or more." })
    if (password) {
      const { level } = getPasswordStrength(password)
      lines.push({ id: "dots", own: true, text: "•".repeat(Math.min(password.length, 14)) })
      lines.push({
        id: level,
        text:
          level === "strong"
            ? "That's a strong one."
            : level === "fair"
              ? "That works. A number or two would make it stronger."
              : "A little longer, please.",
      })
    }
  }

  const problem = errors.name ?? errors.email ?? errors.password ?? errors.confirm ?? errors.code
  if (problem) lines.push({ id: `problem-${problem}`, text: `One thing to fix. ${problem}` })
  return lines
}

/** A chat beside the form answers as it is filled in, the way the shop will. */
export function CompanionAuth(props: VariantProps) {
  const flow = useAuthFlow()
  const lines = useLines(flow)
  const latest = lines.filter((l) => !l.own).at(-1)!

  return (
    <div className="grid min-h-dvh bg-background-full text-text-primary lg:grid-cols-2">
      {/* The form has its own labels and errors, so the chat stays quiet for screen readers. */}
      <aside aria-hidden className="chat-wall sticky top-0 hidden h-dvh flex-col lg:flex">
        <div className="flex h-18 shrink-0 items-center gap-3 bg-background-full px-8">
          <HangBongMark className="size-10" />
          <div>
            <p className="text-body-semibold">HangBong</p>
            <p className="text-body-2-regular text-text-secondary">Helps you sign in</p>
          </div>
        </div>
        <div key={flow.screen} className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col justify-end gap-2.5 overflow-hidden px-8 pb-28">
          {lines.map((l) => (
            <Bubble key={l.id} line={l} />
          ))}
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col px-5 pb-24 sm:px-10">
        <div className="flex h-18 shrink-0 items-center justify-between">
          <HomeLink>
            <HangBongLogo />
          </HomeLink>
          <ThemeButton {...props} />
        </div>
        <main aria-label={screenTitle(flow.screen)} className="mx-auto w-full max-w-sm pt-[4svh] pb-8 lg:pt-[14svh]">
          <div aria-hidden className="chat-wall mb-6 flex min-h-24 items-end gap-2 rounded-2xl p-3 lg:hidden">
            <HangBongMark className="size-8" />
            <Bubble key={latest.id} line={latest} />
          </div>
          <h1 className="text-title-1-semibold tracking-tight">{screenTitle(flow.screen)}</h1>
          <Notice flow={flow} className="mt-4" />
          <div className="mt-6">
            <FullForm flow={flow} />
          </div>
        </main>
      </div>
    </div>
  )
}

function Bubble({ line }: { line: Line }) {
  return (
    <p
      data-own={line.own ? "" : undefined}
      className={cx(
        "hb-bubble w-fit max-w-[85%] rounded-2xl px-4 py-2.5 text-headline-regular wrap-anywhere",
        line.own
          ? "self-end rounded-br-xs bg-accent-600 text-white"
          : "rounded-bl-xs bg-background-full"
      )}
    >
      {line.text}
    </p>
  )
}

import * as React from "react"
import { RiMailLine, RiMoonLine, RiSunLine, RiUserLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { SocialButton } from "@workspace/ui/components/base/social-button/social-button"
import { cx } from "@workspace/ui/utils/cx"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { AuthNotice } from "@/components/auth/auth-notice"
import { PasswordField } from "@/components/auth/password-field"
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter"

import { useLeave, type VariantProps } from "../harness/harness"

/** The same screens and rules as the real forms. Nothing is sent anywhere. */
export type Screen =
  | "signin"
  | "signup"
  | "signup-code"
  | "signup-password"
  | "forgot"
  | "forgot-code"
  | "forgot-password"

export type Field = "name" | "email" | "code" | "password" | "confirm"
type Values = Record<Field, string>
type Errors = Partial<Values>

const EMPTY: Values = { name: "", email: "", code: "", password: "", confirm: "" }

/** Kept outside React, so switching versions stays on the same screen. */
const kept: { screen: Screen; values: Values } = { screen: "signin", values: EMPTY }

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
export const isCode = (s: Screen) => s.endsWith("-code")
export const isNewPassword = (s: Screen) => s.endsWith("-password")
export const isEntry = (s: Screen) => s === "signin" || s === "signup"

function check(screen: Screen, v: Values): Errors {
  const e: Errors = {}
  if (screen === "signup" && !v.name.trim()) e.name = "Enter your full name."
  if (screen === "signin" || screen === "signup" || screen === "forgot") {
    if (!v.email.trim()) e.email = "Enter your work email."
    else if (!isEmail(v.email)) e.email = "Enter a valid work email address."
  }
  if (screen === "signin" && !v.password) e.password = "Enter your password."
  if (isCode(screen) && !/^\d{6}$/.test(v.code)) e.code = "Enter the 6-digit verification code."
  if (isNewPassword(screen)) {
    if (v.password.length < 10) e.password = "Password must be at least 10 characters."
    if (v.password !== v.confirm) e.confirm = "Passwords do not match."
  }
  return e
}

export function useAuthFlow() {
  const leave = useLeave()
  const [screen, setScreen] = React.useState<Screen>(kept.screen)
  const [values, setValues] = React.useState<Values>(kept.values)
  const [errors, setErrors] = React.useState<Errors>({})
  const [notice, setNotice] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [cooldown, setCooldown] = React.useState(isCode(kept.screen) ? 30 : 0)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)

  React.useEffect(() => {
    kept.screen = screen
    kept.values = values
  }, [screen, values])
  React.useEffect(() => () => clearTimeout(timer.current), [])

  const cooling = cooldown > 0
  React.useEffect(() => {
    if (!cooling) return
    const t = setInterval(() => setCooldown((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(t)
  }, [cooling])

  function go(next: Screen, message: string | null = null) {
    clearTimeout(timer.current)
    setPending(false)
    setErrors({})
    setNotice(message)
    setValues((v) => ({ ...v, code: "", password: "", confirm: "" }))
    if (isCode(next)) setCooldown(30)
    setScreen(next)
  }

  function set(field: Field, value: string) {
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  function submit(event?: React.FormEvent) {
    event?.preventDefault()
    if (pending) return
    const found = check(screen, values)
    setErrors(found)
    if (Object.keys(found).length) return
    setPending(true)
    timer.current = setTimeout(() => {
      setPending(false)
      if (screen === "signin") leave("your dashboard")
      else if (screen === "signup") go("signup-code")
      else if (screen === "signup-code") go("signup-password", "Email verified.")
      else if (screen === "signup-password") leave("shop setup")
      else if (screen === "forgot") go("forgot-code")
      else if (screen === "forgot-code") go("forgot-password")
      else go("signin", "Your password was updated. Sign in with your new password.")
    }, 600)
  }

  function resend() {
    setCooldown(30)
    setNotice("We sent a new code.")
  }

  return { screen, values, errors, notice, pending, cooldown, go, set, setErrors, submit, resend }
}

export type Flow = ReturnType<typeof useAuthFlow>

export function screenTitle(screen: Screen): string {
  if (screen === "signin") return "Sign in to HangBong"
  if (screen === "signup") return "Create your account"
  if (screen === "forgot") return "Reset your password"
  if (isCode(screen)) return "Check your email"
  return screen === "signup-password" ? "Create your password" : "Choose a new password"
}

export function ScreenHint({ flow }: { flow: Flow }) {
  const email = <span className="wrap-anywhere text-text-primary">{flow.values.email}</span>
  if (isCode(flow.screen)) return <>Enter the 6-digit code we sent to {email}.</>
  if (isNewPassword(flow.screen)) return <>This is for {email}.</>
  if (flow.screen === "forgot") return <>We'll email you a code to set a new one.</>
  if (flow.screen === "signup") return <>Free for up to 20 products. No card needed.</>
  return <>Your orders, stock and chats are waiting.</>
}

export function EmailInput({ flow, autoFocus }: { flow: Flow; autoFocus?: boolean }) {
  return (
    <Input
      label="Work email"
      type="email"
      name="email"
      leadingIcon={RiMailLine}
      validationBehavior="aria"
      autoComplete="email"
      placeholder="name@company.com"
      value={flow.values.email}
      onChange={(v) => flow.set("email", v)}
      isRequired
      autoFocus={autoFocus}
      isInvalid={Boolean(flow.errors.email)}
      errorMessage={flow.errors.email}
    />
  )
}

export function NameInput({ flow, autoFocus }: { flow: Flow; autoFocus?: boolean }) {
  return (
    <Input
      label="Full name"
      name="displayName"
      leadingIcon={RiUserLine}
      validationBehavior="aria"
      autoComplete="name"
      placeholder="Sok Dara"
      value={flow.values.name}
      onChange={(v) => flow.set("name", v)}
      isRequired
      autoFocus={autoFocus}
      isInvalid={Boolean(flow.errors.name)}
      errorMessage={flow.errors.name}
    />
  )
}

/** Password with "Forgot password?" beside its label. */
export function PasswordInput({ flow, autoFocus }: { flow: Flow; autoFocus?: boolean }) {
  return (
    <div className="relative">
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        placeholder="Enter your password"
        value={flow.values.password}
        onChange={(v) => flow.set("password", v)}
        isRequired
        autoFocus={autoFocus}
        isInvalid={Boolean(flow.errors.password)}
        errorMessage={flow.errors.password}
      />
      <TextButton className="absolute end-0 top-0" onClick={() => flow.go("forgot")}>
        Forgot password?
      </TextButton>
    </div>
  )
}

/** The code screen, and the screen where a new password is set. */
export function LaterScreen({ flow, align = "start" }: { flow: Flow; align?: "start" | "center" }) {
  const form = React.useRef<HTMLFormElement>(null)
  if (isCode(flow.screen))
    return (
      <>
        <form ref={form} noValidate onSubmit={flow.submit} className="flex flex-col gap-4">
          <AuthCodeField
            align={align}
            value={flow.values.code}
            onChange={(v) => flow.set("code", v)}
            onComplete={() => form.current?.requestSubmit()}
            errorMessage={flow.errors.code}
            autoFocus
          />
          <p className={cx("text-body-regular text-text-secondary", align === "center" && "text-center")}>
            In this prototype, any six digits work.
          </p>
          <LoadingButton type="submit" isLoading={flow.pending} className="w-full">
            Verify code
          </LoadingButton>
        </form>
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-2">
          <TextButton disabled={flow.cooldown > 0} onClick={flow.resend} className="tabular-nums">
            {flow.cooldown > 0 ? `Resend code in ${flow.cooldown}s` : "Resend code"}
          </TextButton>
          <TextButton onClick={() => flow.go(flow.screen === "signup-code" ? "signup" : "forgot")}>
            Use a different email
          </TextButton>
        </div>
      </>
    )
  return (
    <form noValidate onSubmit={flow.submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <PasswordField
          label="New password"
          name="password"
          autoComplete="new-password"
          placeholder="At least 10 characters"
          value={flow.values.password}
          onChange={(v) => flow.set("password", v)}
          isRequired
          autoFocus
          isInvalid={Boolean(flow.errors.password)}
          errorMessage={flow.errors.password}
        />
        <PasswordStrengthMeter password={flow.values.password} />
      </div>
      <PasswordField
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="Re-enter your password"
        value={flow.values.confirm}
        onChange={(v) => flow.set("confirm", v)}
        isRequired
        isInvalid={Boolean(flow.errors.confirm)}
        errorMessage={flow.errors.confirm}
      />
      <LoadingButton type="submit" isLoading={flow.pending} className="w-full">
        {flow.screen === "signup-password" ? "Create account" : "Save password"}
      </LoadingButton>
    </form>
  )
}

/** Every screen with all of its fields at once, as the real forms do. */
export function FullForm({ flow, align }: { flow: Flow; align?: "start" | "center" }) {
  if (!isEntry(flow.screen) && flow.screen !== "forgot")
    return <LaterScreen flow={flow} align={align} />
  return (
    <>
      <form noValidate onSubmit={flow.submit} className="flex flex-col gap-4">
        {flow.screen === "signup" ? <NameInput flow={flow} /> : null}
        <EmailInput flow={flow} />
        {flow.screen === "signin" ? <PasswordInput flow={flow} /> : null}
        <LoadingButton type="submit" isLoading={flow.pending} className="w-full">
          {flow.screen === "signin" ? "Sign in" : "Send verification code"}
        </LoadingButton>
      </form>
      {isEntry(flow.screen) ? (
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Social />
        </div>
      ) : null}
      <SwitchLine flow={flow} className="mt-6" />
    </>
  )
}

export function Social({ full }: { full?: boolean }) {
  const leave = useLeave()
  return (
    <>
      {(["telegram", "google"] as const).map((brand) => (
        <SocialButton
          key={brand}
          brand={brand}
          appearance="white"
          fullWidth
          onClick={() => leave(brand === "telegram" ? "Telegram sign-in" : "Google sign-in")}
        >
          {full ? undefined : brand === "telegram" ? "Telegram" : "Google"}
        </SocialButton>
      ))}
    </>
  )
}

export function SwitchLine({ flow, className }: { flow: Flow; className?: string }) {
  const signup = flow.screen === "signup"
  return (
    <p className={cx("text-body-regular text-text-secondary", className)}>
      {flow.screen === "forgot" ? "Remembered it?" : signup ? "Already have a shop?" : "New to HangBong?"}{" "}
      <TextButton
        className="text-body-medium text-accent-600 hover:text-accent-700"
        onClick={() => flow.go(flow.screen === "signin" ? "signup" : "signin")}
      >
        {flow.screen === "signin" ? "Create an account" : "Sign in"}
      </TextButton>
    </p>
  )
}

export function Notice({ flow, className }: { flow: Flow; className?: string }) {
  return flow.notice ? (
    <AuthNotice tone="success" className={className}>
      {flow.notice}
    </AuthNotice>
  ) : null
}

export function TextButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cx(
        "rounded-sm text-body-regular text-text-secondary outline-none transition-colors duration-150 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:text-text-tertiary",
        className
      )}
      {...props}
    />
  )
}

export function ThemeButton({ dark, onToggleTheme }: VariantProps) {
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly
      leadingIcon={dark ? RiSunLine : RiMoonLine}
      aria-label={dark ? "Use light mode" : "Use dark mode"}
      onClick={onToggleTheme}
    />
  )
}

export function HomeLink({ children, className }: { children: React.ReactNode; className?: string }) {
  const leave = useLeave()
  return (
    <button
      type="button"
      aria-label="HangBong home"
      onClick={() => leave("the landing page")}
      className={cx("inline-flex rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring", className)}
    >
      {children}
    </button>
  )
}

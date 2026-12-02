"use client"

import * as React from "react"
import Link from "next/link"
import { Check } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { AuthShell } from "@/components/auth/auth-shell"
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button"
import { TelegramOAuthButton } from "@/components/auth/telegram-oauth-button"
import {
  cancelSignupOtpAction,
  resendSignupOtpAction,
  signUpAction,
  type SignupFormState,
} from "@/lib/auth/actions"
import { cn } from "@/lib/utils"

function getPasswordStrength(password: string): {
  level: "weak" | "fair" | "strong"
  label: string
  scale: number
} {
  if (password.length < 10) {
    return {
      level: "weak",
      label: "Too short",
      scale: password.length === 0 ? 0.08 : 0.33,
    }
  }
  const hasMix =
    /[a-zA-Z]/.test(password) &&
    (/[0-9]/.test(password) || /[^a-zA-Z0-9]/.test(password))
  if (password.length >= 12 && hasMix) {
    return { level: "strong", label: "Strong", scale: 1 }
  }
  return { level: "fair", label: "Fair", scale: 0.66 }
}

type SignupStep = "details" | "verify" | "password"

export function SignupForm({
  nextPath,
  googleEnabled = false,
  telegramEnabled = false,
  oauthError = null,
  initialStep = "details",
  initialPendingEmail = null,
}: {
  nextPath: string | null
  googleEnabled?: boolean
  telegramEnabled?: boolean
  oauthError?: string | null
  initialStep?: SignupStep
  initialPendingEmail?: string | null
}) {
  const resolvedInitialStep: SignupStep = initialPendingEmail
    ? initialStep === "password"
      ? "password"
      : "verify"
    : "details"
  const initialState: SignupFormState = initialPendingEmail
    ? { step: resolvedInitialStep, pendingEmail: initialPendingEmail }
    : { step: "details" }

  const [displayName, setDisplayName] = React.useState("")
  const [email, setEmail] = React.useState(initialPendingEmail ?? "")
  const [code, setCode] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [dismissedState, setDismissedState] =
    React.useState<SignupFormState | null>(null)
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0)
  const [resending, setResending] = React.useState(false)
  const [cancelling, setCancelling] = React.useState(false)
  const [resendNotice, setResendNotice] = React.useState<string | null>(null)
  const [resendError, setResendError] = React.useState<string | null>(null)

  const [state, formAction, pending] = React.useActionState(
    async (prevState: SignupFormState, formData: FormData) => {
      const nextState = await signUpAction(prevState, formData)
      if (nextState.step === "verify" && prevState.step !== "verify") {
        setCode("")
        setResendNotice(nextState.notice ?? null)
        setResendError(null)
      }
      if (
        nextState.step === "verify" &&
        typeof nextState.resendCooldownSeconds === "number"
      ) {
        setCooldownSeconds(nextState.resendCooldownSeconds)
      }
      if (nextState.step === "password" && prevState.step !== "password") {
        setPassword("")
        setConfirmPassword("")
        setShowPassword(false)
        setShowConfirmPassword(false)
        setCooldownSeconds(0)
        setResendNotice(null)
        setResendError(null)
      }
      if (nextState.step === "details") {
        setCooldownSeconds(0)
      }
      return nextState
    },
    initialState
  )

  const activeStep: SignupStep =
    dismissedState !== state ? (state.step ?? "details") : "details"
  const pendingEmail = state.pendingEmail ?? initialPendingEmail ?? email
  const showSocial =
    (googleEnabled || telegramEnabled) && activeStep === "details"
  const passwordStrength = getPasswordStrength(password)
  const loginHref = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login"

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownSeconds])

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
      return
    }
    setResendNotice(null)
    setResendError(null)
  }

  async function handleResend() {
    if (resending || cancelling || pending || cooldownSeconds > 0) return
    setResending(true)
    setResendNotice(null)
    setResendError(null)
    try {
      const result = await resendSignupOtpAction()
      if (result.ok) {
        setCooldownSeconds(result.resendCooldownSeconds)
        setResendNotice(result.message)
      } else {
        setResendError(result.message)
        if (result.expired) {
          setDismissedState(state)
          setCooldownSeconds(0)
          setCode("")
        }
      }
    } catch {
      setResendError("Could not resend verification code. Try again.")
    } finally {
      setResending(false)
    }
  }

  async function handleCancel() {
    if (cancelling || pending || resending) return
    setCancelling(true)
    try {
      await cancelSignupOtpAction()
    } catch {
      // Clear local signup flow state even if the cookie was already absent.
    } finally {
      setDismissedState(state)
      setCode("")
      setPassword("")
      setConfirmPassword("")
      setShowPassword(false)
      setShowConfirmPassword(false)
      setCooldownSeconds(0)
      setResendNotice(null)
      setResendError(null)
      setCancelling(false)
    }
  }

  const activeError =
    resendError ?? (dismissedState !== state ? state.error : undefined)
  const activeNotice =
    resendNotice ?? (dismissedState !== state ? state.notice : undefined)

  const mainLabel =
    activeStep === "verify"
      ? "Verify email"
      : activeStep === "password"
        ? "Create password"
        : "Create account"

  const heading =
    activeStep === "verify"
      ? "Verify your email"
      : activeStep === "password"
        ? "Create your password"
        : "Create your account"

  return (
    <AuthShell mainLabel={mainLabel} logoHref="/login">
      <h1 className="text-title-small-medium text-text-primary">{heading}</h1>
      <p className="mt-2 max-w-prose text-body-small-regular text-text-secondary">
        {activeStep === "verify" ? (
          <>
            Enter the 6-digit verification code sent to{" "}
            <span className="text-body-small-medium text-text-primary">
              {pendingEmail}
            </span>
            .
          </>
        ) : activeStep === "password" ? (
          <>
            Set a new password for{" "}
            <span className="text-body-small-medium text-text-primary">
              {pendingEmail}
            </span>{" "}
            to finish creating your account.
          </>
        ) : (
          "Set up your owner account to launch your Telegram store."
        )}
      </p>

      {oauthError && activeStep === "details" ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {oauthError}
        </p>
      ) : null}

      {activeStep === "verify" ? (
        <>
          <form
            className="mt-6 flex flex-col gap-4"
            action={formAction}
            onSubmit={handleSubmit}
          >
            <input type="hidden" name="step" value="verify" />
            {nextPath ? (
              <input type="hidden" name="next" value={nextPath} />
            ) : null}

            <div className="starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
              <Input
                label="Verification code"
                name="code"
                type="text"
                iconStart="hash"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(event) => {
                  const digitsOnly = event.target.value
                    .replace(/\D/g, "")
                    .slice(0, 6)
                  setCode(digitsOnly)
                }}
                inputClassName="tabular-nums tracking-widest"
                autoFocus
                required
                reserveFeedbackSpace
                error={Boolean(state.fieldErrors?.code)}
                errorMessage={state.fieldErrors?.code}
              />
            </div>

            <Button
              mode="primary"
              size="large"
              type="submit"
              iconStart="check"
              loading={{ isLoading: pending }}
              className="w-full"
            >
              {pending ? "Verifying code" : "Verify code"}
            </Button>
          </form>

          <div className="mt-3 flex flex-col gap-2">
            <Button
              mode="secondary"
              size="large"
              type="button"
              iconStart="refresh"
              onClick={handleResend}
              disabled={cooldownSeconds > 0 || pending || cancelling}
              loading={{ isLoading: resending }}
              className="w-full tabular-nums"
            >
              {resending
                ? "Sending code"
                : cooldownSeconds > 0
                  ? `Resend code in ${cooldownSeconds}s`
                  : "Resend code"}
            </Button>

            <Button
              mode="ghost"
              size="regular"
              type="button"
              iconStart="arrow-left"
              onClick={handleCancel}
              disabled={pending || resending}
              loading={{ isLoading: cancelling }}
              className="w-full"
            >
              Use a different email
            </Button>
          </div>
        </>
      ) : activeStep === "password" ? (
        <>
          <form
            className="mt-6 flex flex-col gap-4"
            action={formAction}
            onSubmit={handleSubmit}
          >
            <input type="hidden" name="step" value="password" />
            {nextPath ? (
              <input type="hidden" name="next" value={nextPath} />
            ) : null}

            <div className="flex flex-col gap-2 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
              <Input
                label="New password"
                name="password"
                type={showPassword ? "text" : "password"}
                iconStart="lock"
                autoComplete="new-password"
                placeholder="At least 10 characters"
                hint="Use letters and numbers for stronger protection."
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                iconEnd={showPassword ? "eye-slash" : "eye"}
                endIconLabel={showPassword ? "Hide password" : "Show password"}
                onEndIconClick={() => setShowPassword((prev) => !prev)}
                autoFocus
                required
                reserveFeedbackSpace
                error={Boolean(state.fieldErrors?.password)}
                errorMessage={state.fieldErrors?.password}
              />

              <div
                aria-hidden={password.length === 0 || undefined}
                className={cn(
                  "flex items-center gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  password.length === 0 && "opacity-0"
                )}
              >
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-fill-quinary">
                  <div
                    style={{
                      transform: `scaleX(${passwordStrength.scale})`,
                    }}
                    className={cn(
                      "h-full w-full origin-left rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
                      passwordStrength.level === "strong"
                        ? "bg-green-base"
                        : passwordStrength.level === "fair"
                          ? "bg-amber-base"
                          : "bg-red-base"
                    )}
                  />
                </div>
                <span
                  className={cn(
                    "min-w-14 text-right text-body-mini-medium",
                    passwordStrength.level === "strong"
                      ? "text-green-emphasis"
                      : passwordStrength.level === "fair"
                        ? "text-amber-emphasis"
                        : "text-text-tertiary"
                  )}
                >
                  {password.length > 0 ? passwordStrength.label : ""}
                </span>
              </div>
            </div>

            <Input
              label="Confirm password"
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              iconStart="lock"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              iconEnd={showConfirmPassword ? "eye-slash" : "eye"}
              endIconLabel={
                showConfirmPassword ? "Hide password" : "Show password"
              }
              onEndIconClick={() => setShowConfirmPassword((prev) => !prev)}
              required
              reserveFeedbackSpace
              error={Boolean(state.fieldErrors?.confirmPassword)}
              errorMessage={state.fieldErrors?.confirmPassword}
            />

            <Button
              mode="primary"
              size="large"
              type="submit"
              iconStart="check"
              loading={{ isLoading: pending }}
              className="w-full"
            >
              {pending ? "Creating account" : "Create account"}
            </Button>
          </form>

          <div className="mt-3">
            <Button
              mode="ghost"
              size="regular"
              type="button"
              iconStart="arrow-left"
              onClick={handleCancel}
              disabled={pending}
              loading={{ isLoading: cancelling }}
              className="w-full"
            >
              Start over
            </Button>
          </div>
        </>
      ) : (
        <form
          className="mt-6 flex flex-col gap-4"
          action={formAction}
          onSubmit={handleSubmit}
        >
          <input type="hidden" name="step" value="details" />
          {nextPath ? (
            <input type="hidden" name="next" value={nextPath} />
          ) : null}

          <Input
            label="Full name"
            name="displayName"
            type="text"
            iconStart="user"
            autoComplete="name"
            placeholder="Sok Dara"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoFocus
            required
            reserveFeedbackSpace
            error={Boolean(state.fieldErrors?.displayName)}
            errorMessage={state.fieldErrors?.displayName}
          />

          <Input
            label="Work email"
            name="email"
            type="email"
            iconStart="mail"
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            reserveFeedbackSpace
            error={Boolean(
              state.fieldErrors?.email ||
                (!state.fieldErrors?.displayName && activeError)
            )}
            errorMessage={
              state.fieldErrors?.email ??
              (!state.fieldErrors?.displayName ? activeError : undefined)
            }
          />

          <Button
            mode="primary"
            size="large"
            type="submit"
            iconStart="arrow-right"
            loading={{ isLoading: pending }}
            className="w-full"
          >
            {pending ? "Sending code" : "Send verification code"}
          </Button>
        </form>
      )}

      {showSocial ? (
        <>
          <div className="my-5 flex items-center gap-3">
            <Separator decorative className="flex-1" />
            <span className="text-body-mini-regular text-text-tertiary">
              or continue with
            </span>
            <Separator decorative className="flex-1" />
          </div>
          <div className="flex flex-col gap-2.5">
            {googleEnabled ? (
              <GoogleOAuthButton nextPath={nextPath ?? "/onboarding"} />
            ) : null}
            {telegramEnabled ? (
              <TelegramOAuthButton nextPath={nextPath ?? "/onboarding"} />
            ) : null}
          </div>
        </>
      ) : null}

      <p
        className={cn(
          "text-body-small-regular text-text-secondary",
          showSocial ? "mt-5" : "mt-6"
        )}
      >
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline motion-reduce:transition-none"
        >
          Sign in
        </Link>
      </p>

      {activeNotice && activeStep !== "details" ? (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2 text-body-small-regular text-green-emphasis"
        >
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{activeNotice}</span>
        </div>
      ) : null}

      {activeError &&
      (activeStep !== "details" || Boolean(state.fieldErrors?.displayName)) ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {activeError}
        </p>
      ) : null}
    </AuthShell>
  )
}

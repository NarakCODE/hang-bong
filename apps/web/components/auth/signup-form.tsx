"use client"

import * as React from "react"
import Link from "next/link"
import { REGEXP_ONLY_DIGITS } from "input-otp"
import { Button } from "@workspace/ui/components/ui/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { Separator } from "@workspace/ui/components/ui/separator"
import { AuthShell } from "@/components/auth/auth-shell"
import { FacebookOAuthButton } from "@/components/auth/facebook-oauth-button"
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button"
import { getPasswordStrength } from "@/components/auth/password-strength"
import { TelegramOAuthButton } from "@/components/auth/telegram-oauth-button"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import {
  cancelSignupOtpAction,
  resendSignupOtpAction,
  signUpAction,
  type SignupFormState,
} from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";

type SignupStep = "details" | "verify" | "password"

export function SignupForm({
  nextPath,
  googleEnabled = false,
  telegramEnabled = false,
  facebookEnabled = false,
  oauthError = null,
  initialStep = "details",
  initialPendingEmail = null,
}: {
  nextPath: string | null
  googleEnabled?: boolean
  telegramEnabled?: boolean
  facebookEnabled?: boolean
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
  const verifyFormRef = React.useRef<HTMLFormElement | null>(null)
  const [resendNotice, setResendNotice] = React.useState<string | null>(null)
  const [resendError, setResendError] = React.useState<string | null>(null)
  const turnstileEnabled = Boolean(resolveTurnstileSiteKey())
  const [turnstileToken, setTurnstileToken] = React.useState("")
  const [turnstileResetSignal, setTurnstileResetSignal] = React.useState(0)
  const [turnstileError, setTurnstileError] = React.useState<string | null>(
    null
  )

  const handleTurnstileTokenChange = React.useCallback((nextToken: string) => {
    setTurnstileToken(nextToken)
    if (nextToken) {
      setTurnstileError(null)
    }
  }, [])

  const resetTurnstile = React.useCallback(() => {
    setTurnstileToken("")
    setTurnstileError(null)
    setTurnstileResetSignal((prev) => prev + 1)
  }, [])

  const [state, formAction, pending] = React.useActionState(
    async (prevState: SignupFormState, formData: FormData) => {
      const nextState = await signUpAction(prevState, formData)
      if (nextState.step === "verify" && prevState.step !== "verify") {
        setCode("")
        setResendNotice(nextState.notice ?? null)
        setResendError(null)
        resetTurnstile()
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
        resetTurnstile()
      }
      if (nextState.step === "details") {
        setCooldownSeconds(0)
        if (nextState.error || nextState.fieldErrors || prevState.step !== "details") {
          resetTurnstile()
        }
      }
      return nextState
    },
    initialState
  )

  const activeStep: SignupStep =
    dismissedState !== state ? (state.step ?? "details") : "details"
  const pendingEmail = state.pendingEmail ?? initialPendingEmail ?? email
  const showSocial =
    (googleEnabled || telegramEnabled || facebookEnabled) &&
    activeStep === "details"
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
    if (activeStep === "details" && turnstileEnabled && !turnstileToken) {
      event.preventDefault()
      setTurnstileError(TURNSTILE_MISSING_MESSAGE)
      return
    }
    setTurnstileError(null)
    setResendNotice(null)
    setResendError(null)
  }

  async function handleResend() {
    if (resending || cancelling || pending || cooldownSeconds > 0) return
    if (turnstileEnabled && !turnstileToken) {
      setTurnstileError(TURNSTILE_MISSING_MESSAGE)
      return
    }
    setResending(true)
    setTurnstileError(null)
    setResendNotice(null)
    setResendError(null)
    try {
      const result = await resendSignupOtpAction({
        ...(turnstileToken ? { turnstileToken } : {}),
      })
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
      resetTurnstile()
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
      <div className="flex flex-col items-center gap-1.5 text-center">
        <h1 className="text-title-small-medium text-text-primary">{heading}</h1>
        <p className="max-w-prose text-body-small-regular text-text-secondary">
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
      </div>

      {oauthError && activeStep === "details" ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {oauthError}
        </p>
      ) : null}

      {activeNotice && activeStep !== "details" ? (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2 text-body-small-regular text-green-emphasis"
        >
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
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

      {activeStep === "verify" ? (
        <>
          <form
            ref={verifyFormRef}
            className="mt-6 flex flex-col gap-4"
            action={formAction}
            onSubmit={handleSubmit}
          >
            <input type="hidden" name="step" value="verify" />
            {nextPath ? (
              <input type="hidden" name="next" value={nextPath} />
            ) : null}

            <div className="flex items-center justify-center starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
              <Field
                data-invalid={Boolean(state.fieldErrors?.code) || undefined}
                className="items-center"
              >
                <FieldLabel htmlFor="signup-otp-code">
                  Verification code
                </FieldLabel>
                <InputOTP
                  id="signup-otp-code"
                  name="code"
                  maxLength={6}
                  pattern={REGEXP_ONLY_DIGITS}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={setCode}
                  onComplete={() => {
                    if (!pending && !cancelling && !resending) {
                      verifyFormRef.current?.requestSubmit()
                    }
                  }}
                  autoFocus
                  required
                  aria-invalid={Boolean(state.fieldErrors?.code) || undefined}
                >
                  <InputOTPGroup>
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                    <InputOTPSlot index={4} />
                    <InputOTPSlot index={5} />
                  </InputOTPGroup>
                </InputOTP>
                <FieldError className="text-center">
                  {state.fieldErrors?.code}
                </FieldError>
              </Field>
            </div>

              <Button
                mode="primary"
                size="large"
                type="submit"
                loading={{ isLoading: pending }}
                className="mt-1 w-full"
              >
                Verify code
              </Button>
          </form>

          <div className="mt-4 flex flex-col gap-3">
            <TurnstileWidget
              key="signup-verify"
              action="signup_resend"
              onTokenChange={handleTurnstileTokenChange}
              resetSignal={turnstileResetSignal}
              errorMessage={turnstileError}
            />

            <Button
              mode="secondary"
              size="large"
              type="button"
              onClick={handleResend}
              disabled={cooldownSeconds > 0 || pending || cancelling}
              loading={{ isLoading: resending }}
              className="w-full tabular-nums"
            >
              {cooldownSeconds > 0
                ? `Resend code in ${cooldownSeconds}s`
                : "Resend code"}
            </Button>

            <Button
              mode="ghost"
              size="large"
              type="button"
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
                size="large"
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
                error={Boolean(state.fieldErrors?.password)}
                errorMessage={state.fieldErrors?.password}
              />

              {password.length > 0 ? (
                <div className="flex items-center gap-3 pt-0.5 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-fill-quinary">
                    <div
                      style={{
                        transform: `scaleX(${passwordStrength.scale})`,
                      }}
                      className={cn(
                        "size-full origin-left rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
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
                    {passwordStrength.label}
                  </span>
                </div>
              ) : null}
            </div>

            <Input
              label="Confirm password"
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              size="large"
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
              error={Boolean(state.fieldErrors?.confirmPassword)}
              errorMessage={state.fieldErrors?.confirmPassword}
            />

            <Button
              mode="primary"
              size="large"
              type="submit"
              loading={{ isLoading: pending }}
              className="mt-1 w-full"
            >
              Create account
            </Button>
          </form>

          <div className="mt-3">
            <Button
              mode="ghost"
              size="large"
              type="button"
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
            size="large"
            iconStart="user"
            autoComplete="name"
            placeholder="Sok Dara"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoFocus
            required
            error={Boolean(state.fieldErrors?.displayName)}
            errorMessage={state.fieldErrors?.displayName}
          />

          <Input
            label="Work email"
            name="email"
            type="email"
            size="large"
            iconStart="mail"
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            error={Boolean(
              state.fieldErrors?.email ||
                (!state.fieldErrors?.displayName && activeError)
            )}
            errorMessage={
              state.fieldErrors?.email ??
              (!state.fieldErrors?.displayName ? activeError : undefined)
            }
          />

          <TurnstileWidget
            key="signup-details"
            action="signup"
            onTokenChange={handleTurnstileTokenChange}
            resetSignal={turnstileResetSignal}
            errorMessage={turnstileError}
          />

          <Button
            mode="primary"
            size="large"
            type="submit"
            loading={{ isLoading: pending }}
            className="w-full"
          >
            Send verification code
          </Button>
        </form>
      )}

      {showSocial ? (
        <>
          <div className="my-6 flex items-center gap-3">
            <Separator decorative className="flex-1" />
            <span className="text-body-mini-regular text-text-tertiary">
              or continue with
            </span>
            <Separator decorative className="flex-1" />
          </div>
          <div className="flex flex-col gap-3">
            {googleEnabled ? (
              <GoogleOAuthButton nextPath={nextPath ?? "/onboarding"} />
            ) : null}
            {telegramEnabled ? (
              <TelegramOAuthButton nextPath={nextPath ?? "/onboarding"} />
            ) : null}
            {facebookEnabled ? (
              <FacebookOAuthButton nextPath={nextPath ?? "/onboarding"} />
            ) : null}
          </div>
        </>
      ) : null}

      <p className="mt-6 text-center text-body-small-regular text-text-secondary">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline motion-reduce:transition-none"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

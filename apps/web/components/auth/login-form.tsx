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
import { TelegramOAuthButton } from "@/components/auth/telegram-oauth-button"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { signInAction, type LoginFormState } from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";

export function LoginForm({
  nextPath,
  expired,
  resetSuccess = false,
  googleEnabled = false,
  telegramEnabled = false,
  facebookEnabled = false,
  oauthError = null,
  initialChallengeToken = null,
}: {
  nextPath: string | null
  expired: boolean
  resetSuccess?: boolean
  googleEnabled?: boolean
  telegramEnabled?: boolean
  facebookEnabled?: boolean
  oauthError?: string | null
  initialChallengeToken?: string | null
}) {
  const initialState: LoginFormState = initialChallengeToken
    ? { mfaRequired: true, challengeToken: initialChallengeToken }
    : {}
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

  const [state, formAction, pending] = React.useActionState(
    async (prevState: LoginFormState, formData: FormData) => {
      const nextState = await signInAction(prevState, formData)
      if (nextState.error && !nextState.mfaRequired) {
        setTurnstileToken("")
        setTurnstileResetSignal((prev) => prev + 1)
      }
      return nextState
    },
    initialState
  )
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [mfaCode, setMfaCode] = React.useState("")
  const [localMfaError, setLocalMfaError] = React.useState<string | null>(null)
  const [dismissedServerError, setDismissedServerError] = React.useState(false)
  const [showPassword, setShowPassword] = React.useState(false)
  const formRef = React.useRef<HTMLFormElement | null>(null)
  const mfaInputRef = React.useRef<HTMLInputElement | null>(null)
  const prevMfaRequiredRef = React.useRef(Boolean(initialState.mfaRequired))
  const prevStateRef = React.useRef(state)

  React.useEffect(() => {
    if (prevStateRef.current !== state) {
      prevStateRef.current = state
      setDismissedServerError(false)
      if (state.mfaRequired && state.error) {
        mfaInputRef.current?.focus()
      }
    }
  }, [state])

  React.useEffect(() => {
    const enteringMfa = Boolean(state.mfaRequired) && !prevMfaRequiredRef.current
    prevMfaRequiredRef.current = Boolean(state.mfaRequired)
    if (state.mfaRequired) {
      if (enteringMfa) {
        setLocalMfaError(null)
        setDismissedServerError(false)
        mfaInputRef.current?.focus()
      }
      document.title = "Verification code | HangBong"
    }
  }, [state.mfaRequired])

  const activeMfaError = state.mfaRequired
    ? localMfaError ?? (dismissedServerError ? null : state.error ?? null)
    : null
  const showSocial =
    (googleEnabled || telegramEnabled || facebookEnabled) && !state.mfaRequired

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
      return
    }
    if (state.mfaRequired) {
      const normalizedCode = mfaCode.trim()
      if (!/^\d{6}$/.test(normalizedCode)) {
        event.preventDefault()
        setLocalMfaError("Enter the 6-digit verification code.")
        mfaInputRef.current?.focus()
        return
      }
      setLocalMfaError(null)
      setDismissedServerError(false)
      return
    }
    if (turnstileEnabled && !turnstileToken) {
      event.preventDefault()
      setTurnstileError(TURNSTILE_MISSING_MESSAGE)
      return
    }
    setTurnstileError(null)
  }

  return (
    <AuthShell
      mainLabel={state.mfaRequired ? "Two-factor verification" : "Sign in"}
    >
      <h1 className="text-center text-title-small-medium text-text-primary">
        {state.mfaRequired
          ? "Verification code"
          : "Sign in to your workspace"}
      </h1>
      <p
        id={state.mfaRequired ? "login-mfa-hint" : undefined}
        className="mx-auto mt-2 max-w-prose text-center text-body-small-regular text-text-secondary"
      >
        {state.mfaRequired
          ? "Enter the 6-digit code from your authenticator app."
          : "Enter your work email and password to access your stores."}
      </p>

      {expired ? (
        <p className="mt-4 rounded-md border border-border-gray bg-bg-primary px-3 py-2 text-body-small-regular text-text-secondary">
          Your session ended. Sign in again.
        </p>
      ) : null}

      {resetSuccess && !state.mfaRequired ? (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2 text-body-small-regular text-green-emphasis"
        >
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Your password was updated. Sign in with your new password.
          </span>
        </div>
      ) : null}

      {oauthError && !state.mfaRequired ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {oauthError}
        </p>
      ) : null}

      <div role="status" className="sr-only">
        {pending && state.mfaRequired ? "Verifying code…" : ""}
      </div>

      <form
        ref={formRef}
        className="mt-6 flex flex-col gap-4"
        action={formAction}
        noValidate={Boolean(state.mfaRequired)}
        onSubmit={handleSubmit}
      >
        {nextPath ? (
          <input type="hidden" name="next" value={nextPath} />
        ) : null}

        {state.mfaRequired ? (
          <div className="flex items-center justify-center starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
            <input
              type="hidden"
              name="challengeToken"
              value={state.challengeToken ?? ""}
            />
            <Field
              data-invalid={Boolean(activeMfaError) || undefined}
              className="items-center"
            >
              <FieldLabel htmlFor="login-mfa-code">Verification code</FieldLabel>
              <InputOTP
                ref={mfaInputRef}
                id="login-mfa-code"
                name="code"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(next) => {
                  setMfaCode(next)
                  if (localMfaError) setLocalMfaError(null)
                  if (state.error) setDismissedServerError(true)
                }}
                aria-required="true"
                aria-invalid={Boolean(activeMfaError) || undefined}
                aria-describedby={
                  activeMfaError
                    ? "login-mfa-code-error login-mfa-hint"
                    : "login-mfa-hint"
                }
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
              <FieldError id="login-mfa-code-error" className="text-center">
                {activeMfaError}
              </FieldError>
            </Field>
          </div>
        ) : (
          <>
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
            />
            <Input
              label="Password"
              endLabel={
                <Link
                  href="/forgot-password"
                  className="text-body-mini-regular text-text-secondary underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  Forgot password?
                </Link>
              }
              name="password"
              type={showPassword ? "text" : "password"}
              size="large"
              iconStart="lock"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              iconEnd={showPassword ? "eye-slash" : "eye"}
              endIconLabel={showPassword ? "Hide password" : "Show password"}
              onEndIconClick={() => setShowPassword((prev) => !prev)}
              required
              error={Boolean(state.error)}
              errorMessage={state.error}
            />
          </>
        )}

        {!state.mfaRequired ? (
          <TurnstileWidget
            action="login"
            onTokenChange={handleTurnstileTokenChange}
            resetSignal={turnstileResetSignal}
            errorMessage={turnstileError}
          />
        ) : null}

        <Button
          mode="primary"
          size="large"
          type="submit"
          loading={{ isLoading: pending }}
          className="w-full"
        >
          {state.mfaRequired ? "Verify" : "Sign in"}
        </Button>
      </form>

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
            {googleEnabled ? <GoogleOAuthButton nextPath={nextPath} /> : null}
            {telegramEnabled ? (
              <TelegramOAuthButton nextPath={nextPath} />
            ) : null}
            {facebookEnabled ? (
              <FacebookOAuthButton nextPath={nextPath} />
            ) : null}
          </div>
        </>
      ) : null}

      <p
        className={cn(
          "text-center text-body-small-regular text-text-secondary",
          showSocial ? "mt-5" : "mt-6"
        )}
      >
        New to HangBong?{" "}
        <Link
          href={
            nextPath ? `/signup?next=${encodeURIComponent(nextPath)}` : "/signup"
          }
          className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline motion-reduce:transition-none"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  )
}

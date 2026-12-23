"use client"

import * as React from "react"
import { RiMailLine } from "@remixicon/react"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { AuthModeSwitcher } from "@/components/auth/auth-mode-switcher"
import { AuthNotice } from "@/components/auth/auth-notice"
import { AuthShell } from "@/components/auth/auth-shell"
import { OAuthButtons } from "@/components/auth/oauth-buttons"
import { PasswordField } from "@/components/auth/password-field"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { ActionForm } from "@/components/ui/action-form"
import { TextNextLink } from "@/components/ui/links"
import { signInAction, type LoginFormState } from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import type { InviteContext } from "@/lib/models/invitation"

export function LoginForm({
  nextPath,
  invite = null,
  expired,
  resetSuccess = false,
  googleEnabled = false,
  telegramEnabled = false,
  facebookEnabled = false,
  oauthError = null,
  initialChallengeToken = null,
}: {
  nextPath: string | null
  invite?: InviteContext | null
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
  const [email, setEmail] = React.useState(invite?.email ?? "")
  const [password, setPassword] = React.useState("")
  const [clientErrors, setClientErrors] = React.useState<{
    email?: string
    password?: string
  }>({})
  const [mfaCode, setMfaCode] = React.useState("")
  const [localMfaError, setLocalMfaError] = React.useState<string | null>(null)
  const [dismissedServerError, setDismissedServerError] = React.useState(false)
  const formRef = React.useRef<HTMLFormElement | null>(null)
  const mfaBoxesRef = React.useRef<HTMLDivElement | null>(null)
  const prevMfaRequiredRef = React.useRef(Boolean(initialState.mfaRequired))
  const prevStateRef = React.useRef(state)

  React.useEffect(() => {
    if (prevStateRef.current !== state) {
      prevStateRef.current = state
      setDismissedServerError(false)
      if (state.mfaRequired && state.error) {
        mfaBoxesRef.current?.querySelector("input")?.focus()
      }
    }
  }, [state])

  React.useEffect(() => {
    const enteringMfa =
      Boolean(state.mfaRequired) && !prevMfaRequiredRef.current
    prevMfaRequiredRef.current = Boolean(state.mfaRequired)
    if (state.mfaRequired) {
      if (enteringMfa) {
        setLocalMfaError(null)
        setDismissedServerError(false)
        mfaBoxesRef.current?.querySelector("input")?.focus()
      }
      document.title = "Verification code | HangBong"
    }
  }, [state.mfaRequired])

  const activeMfaError = state.mfaRequired
    ? (localMfaError ?? (dismissedServerError ? null : (state.error ?? null)))
    : null

  const passwordError = clientErrors.password ?? state.error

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
        mfaBoxesRef.current?.querySelector("input")?.focus()
        return
      }
      setLocalMfaError(null)
      setDismissedServerError(false)
      return
    }
    const nextErrors = {
      email: email.trim() ? undefined : "Enter your work email.",
      password: password ? undefined : "Enter your password.",
    }
    setClientErrors(nextErrors)
    if (nextErrors.email || nextErrors.password) {
      event.preventDefault()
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
      <h1 className="text-center text-title-1-medium text-text-primary">
        {state.mfaRequired ? "Verification code" : "Sign in to HangBong"}
      </h1>
      <p
        id={state.mfaRequired ? "login-mfa-hint" : undefined}
        className="mx-auto mt-1.5 max-w-prose text-center text-body-regular wrap-anywhere text-text-secondary"
      >
        {state.mfaRequired
          ? "Enter the 6-digit code from your authenticator app."
          : invite
            ? `Sign in with ${invite.email} to join ${invite.storeName}.`
            : "Access your stores, orders, and Telegram inbox."}
      </p>

      {!state.mfaRequired ? (
        <AuthModeSwitcher mode="signin" nextPath={nextPath} className="mt-6" />
      ) : null}

      {expired ? (
        <AuthNotice className="mt-4">
          Your session ended. Sign in again.
        </AuthNotice>
      ) : null}

      {resetSuccess && !state.mfaRequired ? (
        <AuthNotice tone="success" className="mt-4">
          Your password was updated. Sign in with your new password.
        </AuthNotice>
      ) : null}

      {oauthError && !state.mfaRequired ? (
        <AuthNotice tone="error" className="mt-4">
          {oauthError}
        </AuthNotice>
      ) : null}

      <div role="status" className="sr-only">
        {pending && state.mfaRequired ? "Verifying code…" : ""}
      </div>

      <ActionForm
        ref={formRef}
        className={
          state.mfaRequired
            ? "mt-6 flex flex-col gap-4"
            : "mt-5 flex flex-col gap-4"
        }
        action={formAction}
        noValidate={Boolean(state.mfaRequired)}
        onSubmit={handleSubmit}
      >
        {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

        {state.mfaRequired ? (
          <div className="flex items-center justify-center transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0">
            <input
              type="hidden"
              name="challengeToken"
              value={state.challengeToken ?? ""}
            />
            <AuthCodeField
              value={mfaCode}
              onChange={(next) => {
                setMfaCode(next)
                if (localMfaError) setLocalMfaError(null)
                if (state.error) setDismissedServerError(true)
              }}
              errorMessage={activeMfaError}
              describedBy="login-mfa-hint"
              boxesRef={mfaBoxesRef}
              autoFocus={Boolean(initialChallengeToken)}
            />
          </div>
        ) : (
          <>
            <Input
              label="Work email"
              name="email"
              type="email"
              leadingIcon={RiMailLine}
              validationBehavior="aria"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(next) => {
                setEmail(next)
                setClientErrors((prev) => ({ ...prev, email: undefined }))
              }}
              isRequired
              isInvalid={Boolean(clientErrors.email)}
              errorMessage={clientErrors.email}
            />
            <div className="relative">
              <PasswordField
                label="Password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(next) => {
                  setPassword(next)
                  setClientErrors((prev) => ({ ...prev, password: undefined }))
                }}
                isRequired
                isInvalid={Boolean(passwordError)}
                errorMessage={passwordError}
              />
              {/* After the input in the tab order, beside the label on screen. */}
              <TextNextLink
                href="/forgot-password"
                variant="secondary"
                className="absolute top-0 right-0 text-body-regular"
              >
                Forgot password?
              </TextNextLink>
            </div>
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

        <LoadingButton type="submit" isLoading={pending} className="w-full">
          {state.mfaRequired ? "Verify" : "Sign in"}
        </LoadingButton>
      </ActionForm>

      {state.mfaRequired ? null : (
        <OAuthButtons
          nextPath={nextPath}
          google={googleEnabled}
          telegram={telegramEnabled}
          facebook={facebookEnabled}
        />
      )}
    </AuthShell>
  )
}

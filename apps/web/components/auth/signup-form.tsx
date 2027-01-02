"use client"

import * as React from "react"
import { RiMailLine, RiUserLine } from "@remixicon/react"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { AuthNotice } from "@/components/auth/auth-notice"
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell"
import { AuthSwitchLine } from "@/components/auth/auth-switch-line"
import { OAuthButtons } from "@/components/auth/oauth-buttons"
import { PasswordField } from "@/components/auth/password-field"
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { TextNextLink } from "@/components/ui/links"
import { ActionForm } from "@/components/ui/action-form"
import { StepSwap } from "@/components/ui/step-swap"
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
import type { InviteContext } from "@/lib/models/invitation"

type SignupStep = "details" | "verify" | "password"

type ClientErrors = Partial<
  Record<
    "displayName" | "email" | "code" | "password" | "confirmPassword",
    string
  >
>

export function SignupForm({
  nextPath,
  invite = null,
  googleEnabled = false,
  telegramEnabled = false,
  facebookEnabled = false,
  oauthError = null,
  initialStep = "details",
  initialPendingEmail = null,
}: {
  nextPath: string | null
  invite?: InviteContext | null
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
  const [email, setEmail] = React.useState(
    initialPendingEmail ?? invite?.email ?? ""
  )
  const [clientErrors, setClientErrors] = React.useState<ClientErrors>({})
  const [code, setCode] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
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
        setCooldownSeconds(0)
        setResendNotice(null)
        setResendError(null)
        resetTurnstile()
      }
      if (nextState.step === "details") {
        setCooldownSeconds(0)
        if (
          nextState.error ||
          nextState.fieldErrors ||
          prevState.step !== "details"
        ) {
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
    const nextErrors: ClientErrors = {}
    if (activeStep === "details") {
      if (!email.trim()) nextErrors.email = "Enter your work email."
    } else if (activeStep === "verify") {
      if (!/^\d{6}$/.test(code)) {
        nextErrors.code = "Enter the 6-digit verification code."
      }
    } else {
      if (!displayName.trim()) nextErrors.displayName = "Enter your full name."
      if (!password) nextErrors.password = "Enter a password."
      if (!confirmPassword) {
        nextErrors.confirmPassword = "Re-enter your password."
      }
    }
    setClientErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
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

  const emailTaken = dismissedState !== state && Boolean(state.emailTaken)
  const signInHref = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login"

  const mainLabel =
    activeStep === "verify"
      ? "Verify email"
      : activeStep === "password"
        ? "Finish your account"
        : "Create account"

  const heading =
    activeStep === "verify"
      ? "Verify your email"
      : activeStep === "password"
        ? "Finish your account"
        : "Create your account"

  return (
    <AuthShell
      mainLabel={mainLabel}
      headline={
        invite
          ? "There is a place for you behind the counter."
          : "Your shop could be open tonight."
      }
    >
      <StepSwap
        activeKey={activeStep}
        direction={activeStep === "details" ? -1 : 1}
        variant="step"
      >
        <AuthHeading title={heading}>
          {activeStep === "verify" ? (
            <>
              Enter the 6-digit verification code sent to{" "}
              <span className="font-medium text-text-primary">
                {pendingEmail}
              </span>
              .
            </>
          ) : activeStep === "password" ? (
            <>
              Add your name and a password for{" "}
              <span className="font-medium text-text-primary">
                {pendingEmail}
              </span>
              .
            </>
          ) : invite ? (
            <span className="wrap-anywhere">
              Create an account with {invite.email} to join {invite.storeName}.
            </span>
          ) : (
            "Set up your owner account to launch your Telegram store."
          )}
        </AuthHeading>

        {oauthError && activeStep === "details" ? (
          <AuthNotice tone="error" className="mt-4">
            {oauthError}
          </AuthNotice>
        ) : null}

        {activeNotice && activeStep !== "details" ? (
          <AuthNotice tone="success" className="mt-4">
            {activeNotice}
          </AuthNotice>
        ) : null}

        {activeError && activeStep !== "details" ? (
          <AuthNotice tone="error" className="mt-4">
            {activeError}
          </AuthNotice>
        ) : null}

        {activeStep === "verify" ? (
          <>
            <ActionForm
              ref={verifyFormRef}
              className="mt-6 flex flex-col gap-4"
              action={formAction}
              onSubmit={handleSubmit}
            >
              <input type="hidden" name="step" value="verify" />
              {nextPath ? (
                <input type="hidden" name="next" value={nextPath} />
              ) : null}

              <AuthCodeField
                align="center"
                value={code}
                onChange={(next) => {
                  setCode(next)
                  setClientErrors({})
                }}
                onComplete={() => {
                  if (!pending && !cancelling && !resending) {
                    verifyFormRef.current?.requestSubmit()
                  }
                }}
                errorMessage={clientErrors.code ?? state.fieldErrors?.code}
                autoFocus
              />

              <LoadingButton
                type="submit"
                isLoading={pending}
                className="mt-1 w-full"
              >
                Verify code
              </LoadingButton>
            </ActionForm>

            <div className="mt-4 flex flex-col gap-3">
              <TurnstileWidget
                key="signup-verify"
                action="signup_resend"
                onTokenChange={handleTurnstileTokenChange}
                resetSignal={turnstileResetSignal}
                errorMessage={turnstileError}
              />

              <LoadingButton
                variant="secondary"
                type="button"
                onClick={handleResend}
                disabled={cooldownSeconds > 0 || pending || cancelling}
                isLoading={resending}
                className="w-full tabular-nums"
              >
                {cooldownSeconds > 0
                  ? `Resend code in ${cooldownSeconds}s`
                  : "Resend code"}
              </LoadingButton>

              <LoadingButton
                variant="ghost"
                type="button"
                onClick={handleCancel}
                disabled={pending || resending}
                isLoading={cancelling}
                className="w-full"
              >
                Use a different email
              </LoadingButton>
            </div>
          </>
        ) : activeStep === "password" ? (
          <>
            <ActionForm
              className="mt-6 flex flex-col gap-4"
              action={formAction}
              onSubmit={handleSubmit}
            >
              <input type="hidden" name="step" value="password" />
              {nextPath ? (
                <input type="hidden" name="next" value={nextPath} />
              ) : null}

              <Input
                label="Full name"
                name="displayName"
                type="text"
                leadingIcon={RiUserLine}
                validationBehavior="aria"
                autoComplete="name"
                placeholder="Sok Dara"
                maxLength={80}
                value={displayName}
                onChange={(next) => {
                  setDisplayName(next)
                  setClientErrors({})
                }}
                autoFocus
                isRequired
                isInvalid={Boolean(
                  clientErrors.displayName ?? state.fieldErrors?.displayName
                )}
                errorMessage={
                  clientErrors.displayName ?? state.fieldErrors?.displayName
                }
              />

              <div className="flex flex-col gap-2">
                <PasswordField
                  label="Password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="At least 10 characters"
                  hint="Use letters and numbers for stronger protection."
                  value={password}
                  onChange={(next) => {
                    setPassword(next)
                    setClientErrors({})
                  }}
                  isRequired
                  isInvalid={Boolean(
                    clientErrors.password ?? state.fieldErrors?.password
                  )}
                  errorMessage={
                    clientErrors.password ?? state.fieldErrors?.password
                  }
                />

                <PasswordStrengthMeter password={password} />
              </div>

              <PasswordField
                label="Confirm password"
                name="confirmPassword"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(next) => {
                  setConfirmPassword(next)
                  setClientErrors({})
                }}
                isRequired
                isInvalid={Boolean(
                  clientErrors.confirmPassword ??
                  state.fieldErrors?.confirmPassword
                )}
                errorMessage={
                  clientErrors.confirmPassword ??
                  state.fieldErrors?.confirmPassword
                }
              />

              <LoadingButton
                type="submit"
                isLoading={pending}
                className="mt-1 w-full"
              >
                Create account
              </LoadingButton>
            </ActionForm>

            <div className="mt-3">
              <LoadingButton
                variant="ghost"
                type="button"
                onClick={handleCancel}
                disabled={pending}
                isLoading={cancelling}
                className="w-full"
              >
                Start over
              </LoadingButton>
            </div>
          </>
        ) : (
          <ActionForm
            className="mt-6 flex flex-col gap-4"
            action={formAction}
            onSubmit={handleSubmit}
          >
            <input type="hidden" name="step" value="details" />
            {nextPath ? (
              <input type="hidden" name="next" value={nextPath} />
            ) : null}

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
                setClientErrors({})
              }}
              isRequired
              isInvalid={Boolean(
                clientErrors.email || state.fieldErrors?.email || activeError
              )}
              errorMessage={
                clientErrors.email ?? state.fieldErrors?.email ?? activeError
              }
            />

            {emailTaken ? (
              <AuthNotice>
                Is it yours?{" "}
                <TextNextLink href={signInHref}>Sign in instead</TextNextLink>
              </AuthNotice>
            ) : null}

            <TurnstileWidget
              key="signup-details"
              action="signup"
              onTokenChange={handleTurnstileTokenChange}
              resetSignal={turnstileResetSignal}
              errorMessage={turnstileError}
            />

            <LoadingButton type="submit" isLoading={pending} className="w-full">
              Continue with email
            </LoadingButton>
          </ActionForm>
        )}

        {activeStep === "details" ? (
          <>
            <OAuthButtons
              nextPath={nextPath ?? "/onboarding"}
              google={googleEnabled}
              telegram={telegramEnabled}
              facebook={facebookEnabled}
            />
            <AuthSwitchLine mode="signup" nextPath={nextPath} />
          </>
        ) : null}
      </StepSwap>
    </AuthShell>
  )
}

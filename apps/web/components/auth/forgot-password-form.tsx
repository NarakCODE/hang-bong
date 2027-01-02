"use client"

import * as React from "react"
import { RiMailLine } from "@remixicon/react"
import { forgotPasswordBodySchema } from "@hangbong/contracts"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { AuthNotice } from "@/components/auth/auth-notice"
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell"
import { PasswordField } from "@/components/auth/password-field"
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { ActionForm } from "@/components/ui/action-form"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import { StepSwap } from "@/components/ui/step-swap"
import {
  cancelPasswordResetOtpAction,
  forgotPasswordAction,
  resendPasswordResetOtpAction,
  type ForgotPasswordFormState,
} from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"

type ForgotPasswordStep = "request" | "verify" | "password" | "success"

export function ForgotPasswordForm({
  initialStep = "request",
  initialPendingEmail = null,
}: {
  initialStep?: "request" | "verify" | "password"
  initialPendingEmail?: string | null
}) {
  const resolvedInitialStep: ForgotPasswordStep = initialPendingEmail
    ? initialStep === "password"
      ? "password"
      : "verify"
    : "request"
  const initialState: ForgotPasswordFormState = initialPendingEmail
    ? { step: resolvedInitialStep, pendingEmail: initialPendingEmail }
    : { step: "request" }

  const [email, setEmail] = React.useState(initialPendingEmail ?? "")
  const [code, setCode] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [dismissedState, setDismissedState] =
    React.useState<ForgotPasswordFormState | null>(null)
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

  const [clientErrors, setClientErrors] = React.useState<{
    email?: string
    code?: string
    password?: string
    confirmPassword?: string
  }>({})
  const [dirtyFields, setDirtyFields] = React.useState<{
    email: boolean
    code: boolean
    password: boolean
    confirmPassword: boolean
  }>({
    email: false,
    code: false,
    password: false,
    confirmPassword: false,
  })

  const [state, formAction, pending] = React.useActionState(
    async (prevState: ForgotPasswordFormState, formData: FormData) => {
      const nextState = await forgotPasswordAction(prevState, formData)
      if (nextState.step === "verify" && prevState.step !== "verify") {
        setCode("")
        setResendNotice(null)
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
      if (nextState.step === "request" || nextState.step === "success") {
        setCooldownSeconds(0)
        setResendNotice(null)
        setResendError(null)
        resetTurnstile()
      } else if (nextState.error || nextState.fieldErrors) {
        resetTurnstile()
      }
      setClientErrors({})
      setDirtyFields({
        email: false,
        code: false,
        password: false,
        confirmPassword: false,
      })
      return nextState
    },
    initialState
  )

  const activeStep: ForgotPasswordStep =
    dismissedState !== state ? (state.step ?? "request") : "request"
  const pendingEmail = state.pendingEmail ?? initialPendingEmail ?? email

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownSeconds])

  const activeError =
    resendError ?? (dismissedState !== state ? state.error : undefined)
  const activeNotice =
    resendNotice ??
    (dismissedState !== state && activeStep === "password"
      ? state.notice
      : undefined)

  const resolvedEmailError =
    clientErrors.email ??
    (dirtyFields.email || dismissedState === state
      ? undefined
      : state.fieldErrors?.email)
  const resolvedCodeError =
    clientErrors.code ??
    (dirtyFields.code || dismissedState === state
      ? undefined
      : state.fieldErrors?.code)
  const resolvedPasswordError =
    clientErrors.password ??
    (dirtyFields.password || dismissedState === state
      ? undefined
      : state.fieldErrors?.password)
  const resolvedConfirmError =
    clientErrors.confirmPassword ??
    (dirtyFields.confirmPassword || dismissedState === state
      ? undefined
      : state.fieldErrors?.confirmPassword)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
      return
    }
    setResendNotice(null)
    setResendError(null)

    if (activeStep === "request") {
      setDirtyFields((prev) => ({ ...prev, email: false }))
      const parsed = forgotPasswordBodySchema.safeParse({ email: email.trim() })
      if (!parsed.success) {
        event.preventDefault()
        setClientErrors({ email: "Enter a valid work email address." })
        return
      }
      if (turnstileEnabled && !turnstileToken) {
        event.preventDefault()
        setTurnstileError(TURNSTILE_MISSING_MESSAGE)
        return
      }
      setTurnstileError(null)
      setClientErrors({})
      return
    }

    if (activeStep === "verify") {
      setDirtyFields((prev) => ({ ...prev, code: false }))
      if (!/^\d{6}$/.test(code.trim())) {
        event.preventDefault()
        setClientErrors({ code: "Enter the 6-digit verification code." })
        return
      }
      setClientErrors({})
      return
    }

    if (activeStep === "password") {
      setDirtyFields((prev) => ({
        ...prev,
        password: false,
        confirmPassword: false,
      }))
      const nextErrors: { password?: string; confirmPassword?: string } = {}
      if (password.length < 10) {
        nextErrors.password = "Password must be at least 10 characters."
      } else if (password.length > 200) {
        nextErrors.password = "Password must be 200 characters or fewer."
      }
      if (password !== confirmPassword) {
        nextErrors.confirmPassword = "Passwords do not match."
      }
      if (nextErrors.password || nextErrors.confirmPassword) {
        event.preventDefault()
        setClientErrors(nextErrors)
        return
      }
      if (turnstileEnabled && !turnstileToken) {
        event.preventDefault()
        setTurnstileError(TURNSTILE_MISSING_MESSAGE)
        return
      }
      setTurnstileError(null)
      setClientErrors({})
    }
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
      const result = await resendPasswordResetOtpAction({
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
      await cancelPasswordResetOtpAction()
    } catch {
      // Clear local reset flow state even if the cookie was already absent.
    } finally {
      setDismissedState(state)
      setCode("")
      setPassword("")
      setConfirmPassword("")
      setCooldownSeconds(0)
      setResendNotice(null)
      setResendError(null)
      setClientErrors({})
      setDirtyFields({
        email: false,
        code: false,
        password: false,
        confirmPassword: false,
      })
      setCancelling(false)
    }
  }

  const mainLabel =
    activeStep === "verify"
      ? "Verify reset code"
      : activeStep === "password"
        ? "Create new password"
        : activeStep === "success"
          ? "Password updated"
          : "Forgot password"

  const heading =
    activeStep === "verify"
      ? "Check your email"
      : activeStep === "password"
        ? "Create a new password"
        : activeStep === "success"
          ? "Password updated"
          : "Reset your password"

  const showRequestFieldError =
    activeStep === "request" && Boolean(state.fieldErrors?.email)
  const showBannerError =
    Boolean(activeError) &&
    !showRequestFieldError &&
    !(activeStep === "verify" && Boolean(state.fieldErrors?.code)) &&
    !(
      activeStep === "password" &&
      Boolean(state.fieldErrors?.password || state.fieldErrors?.confirmPassword)
    )

  return (
    <AuthShell
      mainLabel={mainLabel}
      logoHref="/login"
      headline="Lost the key? We'll cut you a new one."
    >
      <StepSwap
        activeKey={activeStep}
        direction={activeStep === "request" ? -1 : 1}
        variant="step"
      >
        <AuthHeading title={heading}>
          {activeStep === "success" ? null : activeStep === "verify" ? (
            <>
              If an account exists for{" "}
              <span className="font-medium text-text-primary">
                {pendingEmail}
              </span>
              , enter the 6-digit verification code sent to your inbox.
            </>
          ) : activeStep === "password" ? (
            <>
              Choose a new password for{" "}
              <span className="font-medium text-text-primary">
                {pendingEmail}
              </span>
              .
            </>
          ) : (
            "Enter your work email and we will send a 6-digit verification code if an account exists."
          )}
        </AuthHeading>

        {activeStep === "success" ? (
          <>
            <AuthNotice tone="success" className="mt-4">
              Your password has been updated and active sessions were signed out.
              Sign in with your new password.
            </AuthNotice>

            <div className="mt-6">
              <ButtonNextLink href="/login?reset=1" className="w-full">
                Sign in
              </ButtonNextLink>
            </div>
          </>
        ) : (
          <>
            {activeStep === "verify" ? (
              <>
                <ActionForm
                  ref={verifyFormRef}
                  className="mt-6 flex flex-col gap-4"
                  action={formAction}
                  onSubmit={handleSubmit}
                  noValidate
                >
                  <input type="hidden" name="step" value="verify" />

                  <AuthCodeField
                    align="center"
                    value={code}
                    onChange={(next) => {
                      setCode(next)
                      setClientErrors((prev) => ({ ...prev, code: undefined }))
                      setDirtyFields((prev) => ({ ...prev, code: true }))
                    }}
                    onComplete={() => {
                      if (!pending && !cancelling && !resending) {
                        verifyFormRef.current?.requestSubmit()
                      }
                    }}
                    errorMessage={resolvedCodeError}
                    autoFocus
                  />

                  <LoadingButton
                    type="submit"
                    isLoading={pending}
                    className="w-full"
                  >
                    Verify code
                  </LoadingButton>
                </ActionForm>

                <div className="mt-4 flex flex-col gap-3">
                  <TurnstileWidget
                    key="forgot-verify"
                    action="forgot_password_resend"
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
                  noValidate
                >
                  <input type="hidden" name="step" value="password" />

                  <div className="flex flex-col gap-2">
                    <PasswordField
                      label="New password"
                      name="password"
                      autoComplete="new-password"
                      placeholder="At least 10 characters"
                      hint="Use letters and numbers for stronger protection."
                      minLength={10}
                      maxLength={200}
                      value={password}
                      onChange={(next) => {
                        setPassword(next)
                        setClientErrors((prev) => ({
                          ...prev,
                          password: undefined,
                        }))
                        setDirtyFields((prev) => ({ ...prev, password: true }))
                      }}
                      autoFocus
                      isRequired
                      isInvalid={Boolean(resolvedPasswordError)}
                      errorMessage={resolvedPasswordError}
                    />

                    <PasswordStrengthMeter password={password} />
                  </div>

                  <PasswordField
                    label="Confirm new password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    minLength={10}
                    maxLength={200}
                    value={confirmPassword}
                    onChange={(next) => {
                      setConfirmPassword(next)
                      setClientErrors((prev) => ({
                        ...prev,
                        confirmPassword: undefined,
                      }))
                      setDirtyFields((prev) => ({
                        ...prev,
                        confirmPassword: true,
                      }))
                    }}
                    isRequired
                    isInvalid={Boolean(resolvedConfirmError)}
                    errorMessage={resolvedConfirmError}
                  />

                  <TurnstileWidget
                    key="forgot-password"
                    action="reset_password"
                    onTokenChange={handleTurnstileTokenChange}
                    resetSignal={turnstileResetSignal}
                    errorMessage={turnstileError}
                  />

                  <LoadingButton
                    type="submit"
                    isLoading={pending}
                    className="w-full"
                  >
                    Update password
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
                noValidate
              >
                <input type="hidden" name="step" value="request" />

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
                    setDirtyFields((prev) => ({ ...prev, email: true }))
                  }}
                  autoFocus
                  isRequired
                  isInvalid={Boolean(resolvedEmailError)}
                  errorMessage={resolvedEmailError}
                />

                <TurnstileWidget
                  key="forgot-request"
                  action="forgot_password"
                  onTokenChange={handleTurnstileTokenChange}
                  resetSignal={turnstileResetSignal}
                  errorMessage={turnstileError}
                />

                <LoadingButton
                  type="submit"
                  isLoading={pending}
                  className="w-full"
                >
                  Send verification code
                </LoadingButton>
              </ActionForm>
            )}

            <p className="mt-6 text-center text-body-regular text-text-secondary">
              Remembered your password?{" "}
              <TextNextLink href="/login">Back to sign in</TextNextLink>
            </p>

            {activeNotice && activeStep !== "request" ? (
              <AuthNotice tone="success" className="mt-4">
                {activeNotice}
              </AuthNotice>
            ) : null}

            {showBannerError ? (
              <AuthNotice tone="error" className="mt-4">
                {activeError}
              </AuthNotice>
            ) : null}
          </>
        )}
      </StepSwap>
    </AuthShell>
  )
}

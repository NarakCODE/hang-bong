"use client"

import * as React from "react"
import Link from "next/link"
import { REGEXP_ONLY_DIGITS } from "input-otp"
import { forgotPasswordBodySchema } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { AuthShell } from "@/components/auth/auth-shell"
import { getPasswordStrength } from "@/components/auth/password-strength"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, Tick02Icon } from "@hugeicons/core-free-icons";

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
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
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
        setShowPassword(false)
        setShowConfirmPassword(false)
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
  const passwordStrength = getPasswordStrength(password)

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
      setShowPassword(false)
      setShowConfirmPassword(false)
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
      Boolean(
        state.fieldErrors?.password || state.fieldErrors?.confirmPassword
      )
    )

  return (
    <AuthShell mainLabel={mainLabel} logoHref="/login">
      <h1 className="text-center text-title-small-medium text-text-primary">{heading}</h1>

      {activeStep === "success" ? (
        <>
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2.5 text-body-small-regular text-green-emphasis"
          >
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Your password has been updated and active sessions were signed
              out. Sign in with your new password.
            </span>
          </div>

          <div className="mt-6">
            <Button
              mode="primary"
              size="large"
              href="/login?reset=1"
              className="w-full"
            >
              Sign in
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mx-auto mt-2 max-w-prose text-center text-body-small-regular text-text-secondary">
            {activeStep === "verify" ? (
              <>
                If an account exists for{" "}
                <span className="text-body-small-medium text-text-primary">
                  {pendingEmail}
                </span>
                , enter the 6-digit verification code sent to your inbox.
              </>
            ) : activeStep === "password" ? (
              <>
                Choose a new password for{" "}
                <span className="text-body-small-medium text-text-primary">
                  {pendingEmail}
                </span>
                .
              </>
            ) : (
              "Enter your work email and we will send a 6-digit verification code if an account exists."
            )}
          </p>

          {activeStep === "verify" ? (
            <>
              <form
                ref={verifyFormRef}
                className="mt-6 flex flex-col gap-4"
                action={formAction}
                onSubmit={handleSubmit}
                noValidate
              >
                <input type="hidden" name="step" value="verify" />

                <div className="flex items-center justify-center starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
                  <Field
                    data-invalid={Boolean(resolvedCodeError) || undefined}
                    className="items-center"
                  >
                    <FieldLabel htmlFor="reset-otp-code">
                      Verification code
                    </FieldLabel>
                    <InputOTP
                      id="reset-otp-code"
                      name="code"
                      maxLength={6}
                      pattern={REGEXP_ONLY_DIGITS}
                      inputMode="numeric"
                      autoComplete="one-time-code"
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
                      autoFocus
                      required
                      aria-invalid={Boolean(resolvedCodeError) || undefined}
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
                      {resolvedCodeError}
                    </FieldError>
                  </Field>
                </div>

                <Button
                  mode="primary"
                  size="large"
                  type="submit"
                  loading={{ isLoading: pending }}
                  className="w-full"
                >
                  Verify code
                </Button>
              </form>

              <div className="mt-4 flex flex-col gap-3">
                <TurnstileWidget
                  key="forgot-verify"
                  action="forgot_password_resend"
                  onTokenChange={handleTurnstileTokenChange}
                  resetSignal={turnstileResetSignal}
                  errorMessage={turnstileError}
                />

                <Button
                  mode="secondary"
                  secondarySurface="page"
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
                noValidate
              >
                <input type="hidden" name="step" value="password" />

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
                    minLength={10}
                    maxLength={200}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      setClientErrors((prev) => ({
                        ...prev,
                        password: undefined,
                      }))
                      setDirtyFields((prev) => ({ ...prev, password: true }))
                    }}
                    iconEnd={showPassword ? "eye-slash" : "eye"}
                    endIconLabel={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onEndIconClick={() => setShowPassword((prev) => !prev)}
                    autoFocus
                    required
                    error={Boolean(resolvedPasswordError)}
                    errorMessage={resolvedPasswordError}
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
                      {password.length > 0 ? passwordStrength.label : ""}
                    </span>
                  </div>
                </div>

                <Input
                  label="Confirm new password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  size="large"
                  iconStart="lock"
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  minLength={10}
                  maxLength={200}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value)
                    setClientErrors((prev) => ({
                      ...prev,
                      confirmPassword: undefined,
                    }))
                    setDirtyFields((prev) => ({
                      ...prev,
                      confirmPassword: true,
                    }))
                  }}
                  iconEnd={showConfirmPassword ? "eye-slash" : "eye"}
                  endIconLabel={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                  onEndIconClick={() =>
                    setShowConfirmPassword((prev) => !prev)
                  }
                  required
                  error={Boolean(resolvedConfirmError)}
                  errorMessage={resolvedConfirmError}
                />

                <TurnstileWidget
                  key="forgot-password"
                  action="reset_password"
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
                  Update password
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
              noValidate
            >
              <input type="hidden" name="step" value="request" />

              <Input
                label="Work email"
                name="email"
                type="email"
                size="large"
                iconStart="mail"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setClientErrors((prev) => ({ ...prev, email: undefined }))
                  setDirtyFields((prev) => ({ ...prev, email: true }))
                }}
                autoFocus
                required
                error={Boolean(resolvedEmailError)}
                errorMessage={resolvedEmailError}
              />

              <TurnstileWidget
                key="forgot-request"
                action="forgot_password"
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

          <p className="mt-6 text-center text-body-small-regular text-text-secondary">
            Remembered your password?{" "}
            <Link
              href="/login"
              className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              Back to sign in
            </Link>
          </p>

          {activeNotice && activeStep !== "request" ? (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2 text-body-small-regular text-green-emphasis"
            >
              <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{activeNotice}</span>
            </div>
          ) : null}

          {showBannerError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
            >
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          ) : null}
        </>
      )}
    </AuthShell>
  )
}

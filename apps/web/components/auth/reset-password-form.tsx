"use client"

import * as React from "react"
import Link from "next/link"
import { resetPasswordBodySchema } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { AuthShell } from "@/components/auth/auth-shell"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import {
  resetPasswordAction,
  type ResetPasswordFormState,
} from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, Tick02Icon } from "@hugeicons/core-free-icons";

const INITIAL_STATE: ResetPasswordFormState = {}

export function ResetPasswordForm({ token }: { token: string | null }) {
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
    async (prevState: ResetPasswordFormState, formData: FormData) => {
      const nextState = await resetPasswordAction(prevState, formData)
      if (!nextState.succeeded) {
        setTurnstileToken("")
        setTurnstileResetSignal((prev) => prev + 1)
      }
      return nextState
    },
    INITIAL_STATE
  )
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [clientErrors, setClientErrors] = React.useState<{
    password?: string
    confirmPassword?: string
  }>({})
  const [dirtyFields, setDirtyFields] = React.useState<{
    password: boolean
    confirmPassword: boolean
  }>({
    password: false,
    confirmPassword: false,
  })

  if (!token) {
    return (
      <AuthShell mainLabel="Reset password" logoHref="/login">
        <h1 className="text-center text-title-small-medium text-text-primary">
          Reset link invalid or expired
        </h1>

        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-red-border bg-red-muted-fill px-3 py-2.5 text-body-small-regular text-red-emphasis"
        >
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            This password reset link is missing or invalid. Request a new link
            to continue.
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <Button
            mode="primary"
            size="large"
            href="/forgot-password"
            className="w-full"
          >
            Request a new reset code
          </Button>
          <p className="text-center text-body-small-regular text-text-secondary">
            <Link
              href="/login"
              className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              Back to sign in
            </Link>
          </p>
        </div>
      </AuthShell>
    )
  }

  if (state.succeeded) {
    return (
      <AuthShell mainLabel="Reset password" logoHref="/login">
        <h1 className="text-center text-title-small-medium text-text-primary">
          Password updated
        </h1>

        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2.5 text-body-small-regular text-green-emphasis"
        >
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Your password has been updated. Sign in with your new password.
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
      </AuthShell>
    )
  }

  const resolvedPasswordError =
    clientErrors.password ??
    (dirtyFields.password ? undefined : state.fieldErrors?.password)
  const resolvedConfirmError =
    clientErrors.confirmPassword ??
    (dirtyFields.confirmPassword
      ? undefined
      : state.fieldErrors?.confirmPassword)

  const showBannerError =
    Boolean(state.error) &&
    !state.fieldErrors?.password &&
    !state.fieldErrors?.confirmPassword

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
      return
    }
    setDirtyFields({ password: false, confirmPassword: false })
    const nextErrors: { password?: string; confirmPassword?: string } = {}
    const parsed = resetPasswordBodySchema.safeParse({
      token: token ?? "",
      password,
    })
    if (!parsed.success) {
      const passwordIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === "password"
      )
      if (passwordIssue) {
        nextErrors.password =
          password.length < 10
            ? "Password must be at least 10 characters."
            : "Password must be 200 characters or fewer."
      }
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

  return (
    <AuthShell mainLabel="Reset password" logoHref="/login">
      <h1 className="text-center text-title-small-medium text-text-primary">
        Create a new password
      </h1>
      <p className="mx-auto mt-2 max-w-prose text-center text-body-small-regular text-text-secondary">
        Enter a new password for your HangBong account.
      </p>

      <form
        className="mt-6 flex flex-col gap-4"
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
      >
        <input type="hidden" name="token" value={token} />

        <Input
          label="New password"
          name="password"
          type={showPassword ? "text" : "password"}
          iconStart="lock"
          autoComplete="new-password"
          placeholder="At least 10 characters"
          hint="At least 10 characters."
          minLength={10}
          maxLength={200}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            setClientErrors((prev) => ({ ...prev, password: undefined }))
            setDirtyFields((prev) => ({ ...prev, password: true }))
          }}
          iconEnd={showPassword ? "eye-slash" : "eye"}
          endIconLabel={showPassword ? "Hide password" : "Show password"}
          onEndIconClick={() => setShowPassword((prev) => !prev)}
          autoFocus
          required
          reserveFeedbackSpace
          error={Boolean(resolvedPasswordError)}
          errorMessage={resolvedPasswordError}
        />

        <Input
          label="Confirm new password"
          name="confirmPassword"
          type={showConfirmPassword ? "text" : "password"}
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
            setDirtyFields((prev) => ({ ...prev, confirmPassword: true }))
          }}
          iconEnd={showConfirmPassword ? "eye-slash" : "eye"}
          endIconLabel={
            showConfirmPassword ? "Hide password" : "Show password"
          }
          onEndIconClick={() => setShowConfirmPassword((prev) => !prev)}
          required
          reserveFeedbackSpace
          error={Boolean(resolvedConfirmError)}
          errorMessage={resolvedConfirmError}
        />

        <TurnstileWidget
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

        {showBannerError ? (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-md border border-red-border bg-red-muted-fill px-3 py-2.5 text-body-small-regular text-red-emphasis"
          >
            <div className="flex items-start gap-2">
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{state.error}</span>
            </div>
            {state.tokenInvalid ? (
              <Link
                href="/forgot-password"
                className="w-fit text-body-mini-medium text-red-emphasis underline underline-offset-4 transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                Request a new reset code
              </Link>
            ) : null}
          </div>
        ) : null}
      </form>

      <p className="mt-6 text-center text-body-small-regular text-text-secondary">
        <Link
          href="/login"
          className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        >
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  )
}

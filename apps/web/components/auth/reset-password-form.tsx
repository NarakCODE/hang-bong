"use client"

import * as React from "react"
import { resetPasswordBodySchema } from "@hangbong/contracts"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { AuthNotice } from "@/components/auth/auth-notice"
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell"
import { PasswordField } from "@/components/auth/password-field"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { ActionForm } from "@/components/ui/action-form"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import { StepSwap } from "@/components/ui/step-swap"
import {
  resetPasswordAction,
  type ResetPasswordFormState,
} from "@/lib/auth/actions"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"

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

  const viewKey = !token ? "invalid" : state.succeeded ? "success" : "form"

  return (
    <AuthShell
      mainLabel="Reset password"
      logoHref="/login"
      headline="Lost the key? We'll cut you a new one."
    >
      <StepSwap
        activeKey={viewKey}
        direction={viewKey === "success" ? 1 : 0}
        variant={viewKey === "success" ? "step" : "view"}
      >
        {viewKey === "invalid" ? (
          <>
            <AuthHeading title="Reset link invalid or expired" />

            <AuthNotice tone="error" className="mt-4">
              This password reset link is missing or invalid. Request a new link
              to continue.
            </AuthNotice>

            <div className="mt-6 flex flex-col gap-3">
              <ButtonNextLink href="/forgot-password" className="w-full">
                Request a new reset code
              </ButtonNextLink>
              <p className="text-center text-body-regular text-text-secondary">
                <TextNextLink href="/login">Back to sign in</TextNextLink>
              </p>
            </div>
          </>
        ) : viewKey === "success" ? (
          <>
            <AuthHeading title="Password updated" />

            <AuthNotice tone="success" className="mt-4">
              Your password has been updated. Sign in with your new password.
            </AuthNotice>

            <div className="mt-6">
              <ButtonNextLink href="/login?reset=1" className="w-full">
                Sign in
              </ButtonNextLink>
            </div>
          </>
        ) : (
          <>
            <AuthHeading title="Create a new password">
              Enter a new password for your HangBong account.
            </AuthHeading>

            <ActionForm
              className="mt-6 flex flex-col gap-4"
              action={formAction}
              onSubmit={handleSubmit}
              noValidate
            >
              <input type="hidden" name="token" value={token ?? ""} />

              <PasswordField
                label="New password"
                name="password"
                autoComplete="new-password"
                placeholder="At least 10 characters"
                hint="At least 10 characters."
                minLength={10}
                maxLength={200}
                value={password}
                onChange={(next) => {
                  setPassword(next)
                  setClientErrors((prev) => ({ ...prev, password: undefined }))
                  setDirtyFields((prev) => ({ ...prev, password: true }))
                }}
                autoFocus
                isRequired
                isInvalid={Boolean(resolvedPasswordError)}
                errorMessage={resolvedPasswordError}
              />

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

              {showBannerError ? (
                <AuthNotice tone="error">
                  <span>{state.error}</span>
                  {state.tokenInvalid ? (
                    <TextNextLink href="/forgot-password" className="mt-1">
                      Request a new reset code
                    </TextNextLink>
                  ) : null}
                </AuthNotice>
              ) : null}
            </ActionForm>

            <p className="mt-6 text-center text-body-regular text-text-secondary">
              <TextNextLink href="/login">Back to sign in</TextNextLink>
            </p>
          </>
        )}
      </StepSwap>
    </AuthShell>
  )
}

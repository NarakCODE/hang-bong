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
import { signInAction, type LoginFormState } from "@/lib/auth/actions"
import { cn } from "@/lib/utils"

export function LoginForm({
  nextPath,
  expired,
  resetSuccess = false,
  googleEnabled = false,
  telegramEnabled = false,
  oauthError = null,
  initialChallengeToken = null,
}: {
  nextPath: string | null
  expired: boolean
  resetSuccess?: boolean
  googleEnabled?: boolean
  telegramEnabled?: boolean
  oauthError?: string | null
  initialChallengeToken?: string | null
}) {
  const initialState: LoginFormState = initialChallengeToken
    ? { mfaRequired: true, challengeToken: initialChallengeToken }
    : {}
  const [state, formAction, pending] = React.useActionState(
    signInAction,
    initialState
  )
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)

  const showSocial = (googleEnabled || telegramEnabled) && !state.mfaRequired

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
    }
  }

  return (
    <AuthShell mainLabel="Sign in">
      <h1 className="text-title-small-medium text-text-primary">
        {state.mfaRequired
          ? "Verification code"
          : "Sign in to your workspace"}
      </h1>
      <p className="mt-2 max-w-prose text-body-small-regular text-text-secondary">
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
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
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

      <form
        className="mt-6 flex flex-col gap-4"
        action={formAction}
        onSubmit={handleSubmit}
      >
        {nextPath ? (
          <input type="hidden" name="next" value={nextPath} />
        ) : null}

        {state.mfaRequired ? (
          <div className="starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
            <input
              type="hidden"
              name="challengeToken"
              value={state.challengeToken ?? ""}
            />
            <Input
              label="Code"
              name="code"
              iconStart="hash"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              required
              reserveFeedbackSpace
              error={Boolean(state.error)}
              errorMessage={state.error}
            />
          </div>
        ) : (
          <>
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
              iconStart="lock"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              iconEnd={showPassword ? "eye-slash" : "eye"}
              endIconLabel={showPassword ? "Hide password" : "Show password"}
              onEndIconClick={() => setShowPassword((prev) => !prev)}
              required
              reserveFeedbackSpace
              error={Boolean(state.error)}
              errorMessage={state.error}
            />
          </>
        )}

        <Button
          mode="primary"
          size="large"
          type="submit"
          iconStart="arrow-right"
          loading={{ isLoading: pending }}
          className="w-full"
        >
          {pending
            ? "Signing in"
            : state.mfaRequired
              ? "Verify"
              : "Continue"}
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
          </div>
        </>
      ) : null}

      <p
        className={cn(
          "text-body-small-regular text-text-secondary",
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

"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button"
import {
  DemoBookingDialog,
  LoginTestimonialsPane,
  SpecialistAvatarStack,
} from "@/components/auth/login-social-proof"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { signInAction, type LoginFormState } from "@/lib/auth/actions"
import { cn } from "@/lib/utils"

export function LoginForm({
  nextPath,
  expired,
  googleEnabled = false,
  oauthError = null,
  initialChallengeToken = null,
}: {
  nextPath: string | null
  expired: boolean
  googleEnabled?: boolean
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
  const [email, setEmail] = React.useState("owner@roastco.shop")
  const [password, setPassword] = React.useState("HangBong-Owner-1")
  const [showPassword, setShowPassword] = React.useState(false)
  const [demoOpen, setDemoOpen] = React.useState(false)

  const showGoogle = googleEnabled && !state.mfaRequired

  return (
    <div className="dark min-h-screen bg-bg-base text-text-primary lg:grid lg:grid-cols-2">
      {/* Left Pane: Action & Conversion */}
      <main
        aria-label="Sign in"
        className="flex min-h-screen flex-col justify-between border-border-gray px-6 pt-8 pb-8 sm:px-12 lg:border-r lg:px-16 lg:py-12"
      >
        <div className="mx-auto flex w-full max-w-md items-center">
          <HangBongLogo className="h-5 w-auto text-text-primary" />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="foundation-row-enter">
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
            >
              {nextPath ? (
                <input type="hidden" name="next" value={nextPath} />
              ) : null}

              {state.mfaRequired ? (
                <>
                  <input
                    type="hidden"
                    name="challengeToken"
                    value={state.challengeToken ?? ""}
                  />
                  <Input
                    label="Code"
                    name="code"
                    size="large"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    required
                    error={Boolean(state.error)}
                    errorMessage={state.error}
                  />
                </>
              ) : (
                <>
                  <Input
                    label="Work email"
                    name="email"
                    type="email"
                    size="large"
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                  <Input
                    label="Password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    size="large"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    iconEnd={showPassword ? "eye-off" : "eye"}
                    endIconLabel={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onEndIconClick={() => setShowPassword((prev) => !prev)}
                    required
                    error={Boolean(state.error)}
                    errorMessage={state.error}
                  />
                </>
              )}

              <Button
                mode="primary"
                size="large"
                type="submit"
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

            {showGoogle ? (
              <>
                <div className="my-5 flex items-center gap-3">
                  <Separator decorative className="flex-1" />
                  <span className="text-body-mini-regular text-text-tertiary">
                    or continue with
                  </span>
                  <Separator decorative className="flex-1" />
                </div>
                <GoogleOAuthButton nextPath={nextPath} />
              </>
            ) : null}

            <p
              className={cn(
                "text-body-small-regular text-text-secondary",
                showGoogle ? "mt-5" : "mt-6"
              )}
            >
              New to HangBong?{" "}
              <Link
                href="/onboarding"
                className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline motion-reduce:transition-none"
              >
                Set up a new store
              </Link>
            </p>
          </div>
        </div>

        {/* Bottom-left low-friction "Want a demo?" card */}
        <div className="mx-auto w-full max-w-md">
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-border-gray bg-bg-primary p-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <SpecialistAvatarStack ringClass="ring-bg-primary" size={28} />
              <div className="min-w-0">
                <p className="text-body-small-medium text-text-primary">
                  Want a demo?
                </p>
                <p className="text-body-mini-regular text-text-secondary">
                  Walk through multi-store controls with an engineer.
                </p>
              </div>
            </div>
            <Button
              mode="secondary"
              size="small"
              iconEnd={<ArrowRight className="size-3.5" aria-hidden="true" />}
              onClick={() => setDemoOpen(true)}
              className="shrink-0"
            >
              Schedule
            </Button>
          </div>
        </div>
      </main>

      {/* Right Pane: Social Proof & Micro-Dot Texture */}
      <LoginTestimonialsPane />

      <DemoBookingDialog
        open={demoOpen}
        onOpenChange={setDemoOpen}
        initialEmail={email}
      />
    </div>
  )
}

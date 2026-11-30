"use client"

import * as React from "react"
import Link from "next/link"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { AuthShell } from "@/components/auth/auth-shell"
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button"
import { signUpAction, type SignupFormState } from "@/lib/auth/actions"
import { cn } from "@/lib/utils"

function getPasswordStrength(password: string): {
  level: "weak" | "fair" | "strong"
  label: string
  scale: number
} {
  if (password.length < 10) {
    return {
      level: "weak",
      label: "Too short",
      scale: password.length === 0 ? 0.08 : 0.33,
    }
  }
  const hasMix =
    /[a-zA-Z]/.test(password) &&
    (/[0-9]/.test(password) || /[^a-zA-Z0-9]/.test(password))
  if (password.length >= 12 && hasMix) {
    return { level: "strong", label: "Strong", scale: 1 }
  }
  return { level: "fair", label: "Fair", scale: 0.66 }
}

const INITIAL_STATE: SignupFormState = {}

export function SignupForm({
  nextPath,
  googleEnabled = false,
  oauthError = null,
}: {
  nextPath: string | null
  googleEnabled?: boolean
  oauthError?: string | null
}) {
  const [state, formAction, pending] = React.useActionState(
    signUpAction,
    INITIAL_STATE
  )
  const [displayName, setDisplayName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)

  const passwordStrength = getPasswordStrength(password)
  const loginHref = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login"

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
    }
  }

  return (
    <AuthShell mainLabel="Create account" logoHref="/login">
      <h1 className="text-title-small-medium text-text-primary">
        Create your account
      </h1>
      <p className="mt-2 max-w-prose text-body-small-regular text-text-secondary">
        Set up your owner account to launch your Telegram store.
      </p>

      {oauthError ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {oauthError}
        </p>
      ) : null}

      {state.error ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {state.error}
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

        <Input
          label="Full name"
          name="displayName"
          type="text"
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
          iconStart="mail"
          autoComplete="email"
          placeholder="name@company.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          error={Boolean(state.fieldErrors?.email)}
          errorMessage={state.fieldErrors?.email}
        />

        <div className="flex flex-col gap-2">
          <Input
            label="Password"
            name="password"
            type={showPassword ? "text" : "password"}
            iconStart="lock"
            autoComplete="new-password"
            placeholder="At least 10 characters"
            hint="Use letters and numbers for stronger protection."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            iconEnd={showPassword ? "eye-slash" : "eye"}
            endIconLabel={showPassword ? "Hide password" : "Show password"}
            onEndIconClick={() => setShowPassword((prev) => !prev)}
            required
            error={Boolean(state.fieldErrors?.password)}
            errorMessage={state.fieldErrors?.password}
          />

          {password.length > 0 ? (
            <div className="flex items-center gap-3 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-fill-quinary">
                <div
                  style={{
                    transform: `scaleX(${passwordStrength.scale})`,
                  }}
                  className={cn(
                    "h-full w-full origin-left rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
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
                  "text-body-mini-medium",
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

        <Button
          mode="primary"
          size="large"
          type="submit"
          loading={{ isLoading: pending }}
          className="w-full"
        >
          {pending ? "Creating account" : "Create account"}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="my-5 flex items-center gap-3">
            <Separator decorative className="flex-1" />
            <span className="text-body-mini-regular text-text-tertiary">
              or continue with
            </span>
            <Separator decorative className="flex-1" />
          </div>
          <GoogleOAuthButton nextPath={nextPath ?? "/onboarding"} />
        </>
      ) : null}

      <p
        className={cn(
          "text-body-small-regular text-text-secondary",
          googleEnabled ? "mt-5" : "mt-6"
        )}
      >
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

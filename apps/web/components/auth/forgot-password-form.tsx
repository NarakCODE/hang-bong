"use client"

import * as React from "react"
import Link from "next/link"
import { AlertCircle, Check } from "lucide-react"

import { forgotPasswordBodySchema } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { AuthShell } from "@/components/auth/auth-shell"
import {
  forgotPasswordAction,
  type ForgotPasswordFormState,
} from "@/lib/auth/actions"

const INITIAL_STATE: ForgotPasswordFormState = {}

function ForgotPasswordFlow({
  email,
  onEmailChange,
  onTryAnother,
}: {
  email: string
  onEmailChange: (value: string) => void
  onTryAnother: () => void
}) {
  const [state, formAction, pending] = React.useActionState(
    forgotPasswordAction,
    INITIAL_STATE
  )
  const [clientEmailError, setClientEmailError] = React.useState<
    string | undefined
  >(undefined)
  const [emailDirty, setEmailDirty] = React.useState(false)

  const resolvedEmailError =
    clientEmailError ?? (emailDirty ? undefined : state.fieldErrors?.email)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault()
      return
    }
    setEmailDirty(false)
    const parsed = forgotPasswordBodySchema.safeParse({ email: email.trim() })
    if (!parsed.success) {
      event.preventDefault()
      setClientEmailError("Enter a valid work email address.")
      return
    }
    setClientEmailError(undefined)
  }

  if (state.submitted) {
    return (
      <>
        <h1 className="text-title-small-medium text-text-primary">
          Check your email
        </h1>
        <p className="mt-2 max-w-prose text-body-small-regular text-text-secondary">
          Password reset instructions have been processed for{" "}
          <span className="text-text-primary">{state.email}</span>.
        </p>

        <div
          role="status"
          className="mt-6 flex items-start gap-2.5 rounded-md border border-green-border bg-green-muted-fill px-3 py-2.5 text-body-small-regular text-green-emphasis"
        >
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {state.message ??
              "If an account with that email exists, we sent a password reset link."}
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <Button
            mode="primary"
            size="large"
            href="/login"
            className="w-full"
          >
            Back to sign in
          </Button>
          <Button
            mode="secondary"
            secondarySurface="page"
            size="large"
            type="button"
            onClick={onTryAnother}
            className="w-full"
          >
            Try another email
          </Button>
        </div>
      </>
    )
  }

  return (
    <>
      <h1 className="text-title-small-medium text-text-primary">
        Reset your password
      </h1>
      <p className="mt-2 max-w-prose text-body-small-regular text-text-secondary">
        Enter your work email and we will send a password reset link if an
        account exists.
      </p>

      <form
        className="mt-6 flex flex-col gap-4"
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
      >
        <Input
          label="Work email"
          name="email"
          type="email"
          iconStart="mail"
          autoComplete="email"
          placeholder="name@company.com"
          value={email}
          onChange={(event) => {
            onEmailChange(event.target.value)
            setClientEmailError(undefined)
            setEmailDirty(true)
          }}
          autoFocus
          required
          reserveFeedbackSpace
          error={Boolean(resolvedEmailError)}
          errorMessage={resolvedEmailError}
        />

        <Button
          mode="primary"
          size="large"
          type="submit"
          iconStart="arrow-right"
          loading={{ isLoading: pending }}
          className="w-full"
        >
          {pending ? "Sending link" : "Send reset link"}
        </Button>

        {state.error && !state.fieldErrors?.email ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
          >
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>{state.error}</span>
          </div>
        ) : null}
      </form>

      <p className="mt-6 text-body-small-regular text-text-secondary">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="text-text-primary underline-offset-4 transition-colors duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        >
          Back to sign in
        </Link>
      </p>
    </>
  )
}

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState("")
  const [attemptKey, setAttemptKey] = React.useState(0)

  return (
    <AuthShell mainLabel="Forgot password" logoHref="/login">
      <ForgotPasswordFlow
        key={attemptKey}
        email={email}
        onEmailChange={setEmail}
        onTryAnother={() => {
          setEmail("")
          setAttemptKey((prev) => prev + 1)
        }}
      />
    </AuthShell>
  )
}

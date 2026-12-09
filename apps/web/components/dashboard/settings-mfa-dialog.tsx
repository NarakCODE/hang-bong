"use client"

import * as React from "react"
import { REGEXP_ONLY_DIGITS } from "input-otp"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { toast } from "@workspace/ui/components/ui/toast"
import { useConfirmMfa, useSetupMfa } from "@/hooks/use-mfa"

export function SettingsMfaDialog({
  open,
  hasPassword,
  onOpenChange,
  onEnabled,
}: {
  open: boolean
  hasPassword: boolean
  onOpenChange: (open: boolean) => void
  onEnabled: () => void
}) {
  const setupMfa = useSetupMfa()
  const confirmMfa = useConfirmMfa()
  const requestRef = React.useRef(0)
  const [password, setPassword] = React.useState("")
  const [code, setCode] = React.useState("")
  const [secret, setSecret] = React.useState<string | null>(null)
  const [passwordError, setPasswordError] = React.useState<string | null>(null)
  const [codeError, setCodeError] = React.useState<string | null>(null)
  const [setupError, setSetupError] = React.useState<string | null>(null)
  const pending = setupMfa.pending || confirmMfa.pending

  React.useEffect(() => {
    if (!open || !secret) return
    document.getElementById("profile-mfa-code")?.focus()
  }, [open, secret])

  const reset = React.useCallback(() => {
    requestRef.current += 1
    setPassword("")
    setCode("")
    setSecret(null)
    setPasswordError(null)
    setCodeError(null)
    setSetupError(null)
  }, [])

  const close = () => {
    if (pending) return
    reset()
    onOpenChange(false)
  }

  const startSetup = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (pending) return
    const nextPassword = password.trim()
    if (hasPassword && !nextPassword) {
      setPasswordError("Enter your password.")
      document.getElementById("profile-mfa-password")?.focus()
      return
    }
    setPasswordError(null)
    setSetupError(null)
    const requestId = ++requestRef.current
    const result = await setupMfa.mutate(
      hasPassword ? { password: nextPassword } : {}
    )
    if (requestId !== requestRef.current) return
    if (!result.ok) {
      if (result.message === "Request was replaced.") return
      if (hasPassword) {
        setPasswordError(result.message)
        document.getElementById("profile-mfa-password")?.focus()
      } else {
        setSetupError(result.message)
      }
      return
    }
    setSecret(result.data.secret)
    setCode("")
    setCodeError(null)
  }

  const confirmSetup = async (event: React.FormEvent) => {
    event.preventDefault()
    if (pending || !secret) return
    const nextCode = code.trim()
    if (!/^\d{6}$/.test(nextCode)) {
      setCodeError("Enter the 6-digit code from your authenticator app.")
      document.getElementById("profile-mfa-code")?.focus()
      return
    }
    setCodeError(null)
    const requestId = ++requestRef.current
    const result = await confirmMfa.mutate({ code: nextCode })
    if (requestId !== requestRef.current) return
    if (!result.ok) {
      if (result.message === "Request was replaced.") return
      setCodeError(result.message)
      document.getElementById("profile-mfa-code")?.focus()
      return
    }
    onEnabled()
    reset()
    onOpenChange(false)
    toast.success({ heading: "Two-factor authentication is on" })
  }

  const copySecret = () => {
    if (!secret) return
    void navigator.clipboard.writeText(secret).then(
      () => {
        toast.success({ heading: "Authenticator key copied" })
      },
      () => {
        toast.error({ heading: "Could not copy the authenticator key" })
      }
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close()
          return
        }
        onOpenChange(true)
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const targetId = hasPassword
            ? "profile-mfa-password"
            : "profile-mfa-continue"
          document.getElementById(targetId)?.focus()
        }}
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <DialogHeader divider>
          <div className="flex items-start justify-between gap-3">
            <DialogTitle>Turn on two-factor authentication</DialogTitle>
            <DialogCloseButton disabled={pending} />
          </div>
          <DialogDescription>
            {secret
              ? "Add this key to your authenticator app, then enter the 6-digit code."
              : hasPassword
                ? "Confirm your password to create an authenticator key."
                : "Create an authenticator key for this account."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {secret ? (
            <form
              id="profile-mfa-confirm"
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(event) => void confirmSetup(event)}
            >
              <div className="flex flex-col gap-2">
                <p
                  id="profile-mfa-secret-label"
                  className="text-body-small-medium text-text-primary"
                >
                  Authenticator key
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <p className="min-w-0 flex-1 font-mono text-body-small-regular break-all text-text-primary">
                    {secret}
                  </p>
                  <Button
                    type="button"
                    mode="secondary"
                    onClick={copySecret}
                  >
                    Copy key
                  </Button>
                </div>
              </div>
              <Field data-invalid={Boolean(codeError) || undefined}>
                <FieldLabel htmlFor="profile-mfa-code">
                  Verification code
                </FieldLabel>
                <InputOTP
                  id="profile-mfa-code"
                  name="code"
                  maxLength={6}
                  pattern={REGEXP_ONLY_DIGITS}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  value={code}
                  onChange={(next) => {
                    setCode(next)
                    if (codeError) setCodeError(null)
                  }}
                  aria-invalid={Boolean(codeError) || undefined}
                  aria-describedby={
                    codeError ? "profile-mfa-code-error" : undefined
                  }
                  autoFocus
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
                <FieldError id="profile-mfa-code-error">{codeError}</FieldError>
              </Field>
            </form>
          ) : (
            <form
              id="profile-mfa-setup"
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(event) => void startSetup(event)}
            >
              {hasPassword ? (
                <Input
                  id="profile-mfa-password"
                  name="current-password"
                  type="password"
                  label="Password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (passwordError) setPasswordError(null)
                  }}
                  error={Boolean(passwordError)}
                  errorMessage={passwordError ?? undefined}
                  autoFocus
                />
              ) : null}
              {setupError ? (
                <p role="alert" className="text-body-small-regular text-red-emphasis">
                  {setupError}
                </p>
              ) : null}
            </form>
          )}
        </DialogBody>
        <DialogFooter divider>
          <Button type="button" mode="ghost" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button
            id="profile-mfa-continue"
            type="submit"
            mode="primary"
            form={secret ? "profile-mfa-confirm" : "profile-mfa-setup"}
            loading={{ isLoading: pending }}
          >
            {secret ? "Turn on" : "Continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

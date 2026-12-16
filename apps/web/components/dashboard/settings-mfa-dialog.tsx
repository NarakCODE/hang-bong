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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { toast } from "@workspace/ui/components/ui/toast"
import { useConfirmMfa, useSetupMfa } from "@/hooks/use-mfa"

function formatSecretForDisplay(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ")
}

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
  const [showPassword, setShowPassword] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [secret, setSecret] = React.useState<string | null>(null)
  const [copiedSecret, setCopiedSecret] = React.useState(false)
  const [statusAnnouncement, setStatusAnnouncement] = React.useState("")
  const [passwordError, setPasswordError] = React.useState<string | null>(null)
  const [codeError, setCodeError] = React.useState<string | null>(null)
  const [setupError, setSetupError] = React.useState<string | null>(null)
  const passwordInputRef = React.useRef<HTMLInputElement | null>(null)
  const continueButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const copyButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const codeInputRef = React.useRef<HTMLInputElement | null>(null)
  const pending = setupMfa.pending || confirmMfa.pending

  React.useEffect(() => {
    if (!open || !secret) return
    copyButtonRef.current?.focus()
  }, [open, secret])

  const reset = React.useCallback(() => {
    requestRef.current += 1
    setPassword("")
    setShowPassword(false)
    setCode("")
    setSecret(null)
    setCopiedSecret(false)
    setStatusAnnouncement("")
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
      passwordInputRef.current?.focus()
      return
    }
    setPasswordError(null)
    setSetupError(null)
    setStatusAnnouncement("Creating authenticator key…")
    const requestId = ++requestRef.current
    const result = await setupMfa.mutate(
      hasPassword ? { password: nextPassword } : {}
    )
    if (requestId !== requestRef.current) return
    if (!result.ok) {
      setStatusAnnouncement("")
      if (result.message === "Request was replaced.") return
      if (hasPassword) {
        setPasswordError(result.message)
        passwordInputRef.current?.focus()
      } else {
        setSetupError(result.message)
        continueButtonRef.current?.focus()
      }
      return
    }
    setSecret(result.data.secret)
    setCopiedSecret(false)
    setCode("")
    setCodeError(null)
    setStatusAnnouncement(
      "Authenticator key created. Copy the key to your authenticator app, then enter the 6-digit code."
    )
  }

  const confirmSetup = async (event: React.FormEvent) => {
    event.preventDefault()
    if (pending || !secret) return
    const nextCode = code.trim()
    if (!/^\d{6}$/.test(nextCode)) {
      setCodeError("Enter the 6-digit code from your authenticator app.")
      codeInputRef.current?.focus()
      return
    }
    setCodeError(null)
    setStatusAnnouncement("Verifying code…")
    const requestId = ++requestRef.current
    const result = await confirmMfa.mutate({ code: nextCode })
    if (requestId !== requestRef.current) return
    if (!result.ok) {
      setStatusAnnouncement("")
      if (result.message === "Request was replaced.") return
      setCodeError(result.message)
      codeInputRef.current?.focus()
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
        setCopiedSecret(true)
        setStatusAnnouncement("Authenticator key copied.")
        toast.success({ heading: "Authenticator key copied" })
      },
      () => {
        setStatusAnnouncement("Could not copy the authenticator key.")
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
          if (hasPassword) {
            passwordInputRef.current?.focus()
          } else {
            continueButtonRef.current?.focus()
          }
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
            <DialogCloseButton aria-disabled={pending || undefined} />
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
          <div role="status" className="sr-only">
            {statusAnnouncement}
          </div>
          {secret ? (
            <form
              id="profile-mfa-confirm"
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(event) => void confirmSetup(event)}
            >
              <div
                role="group"
                aria-labelledby="profile-mfa-secret-label"
                className="flex flex-col gap-2"
              >
                <p
                  id="profile-mfa-secret-label"
                  className="text-body-small-medium text-text-primary"
                >
                  Authenticator key
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code
                    id="profile-mfa-secret-value"
                    aria-labelledby="profile-mfa-secret-label"
                    className="min-w-0 flex-1 select-all font-mono text-body-small-regular break-all text-text-primary"
                  >
                    {formatSecretForDisplay(secret)}
                  </code>
                  <Button
                    ref={copyButtonRef}
                    type="button"
                    mode="secondary"
                    onClick={copySecret}
                  >
                    {copiedSecret ? "Key copied" : "Copy key"}
                  </Button>
                </div>
              </div>
              <Field data-invalid={Boolean(codeError) || undefined}>
                <FieldLabel htmlFor="profile-mfa-code">
                  Verification code
                </FieldLabel>
                <FieldDescription id="profile-mfa-code-hint">
                  Enter the 6-digit code from your authenticator app.
                </FieldDescription>
                <InputOTP
                  ref={codeInputRef}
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
                  aria-required="true"
                  aria-invalid={Boolean(codeError) || undefined}
                  aria-describedby={
                    codeError
                      ? "profile-mfa-code-error profile-mfa-code-hint"
                      : "profile-mfa-code-hint"
                  }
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
                  ref={passwordInputRef}
                  id="profile-mfa-password"
                  name="current-password"
                  type={showPassword ? "text" : "password"}
                  label="Password"
                  autoComplete="current-password"
                  spellCheck={false}
                  required
                  reserveFeedbackSpace
                  iconEnd={showPassword ? "eye-slash" : "eye"}
                  endIconLabel={
                    showPassword ? "Hide password" : "Show password"
                  }
                  onEndIconClick={() => setShowPassword((prev) => !prev)}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (passwordError) setPasswordError(null)
                  }}
                  error={Boolean(passwordError)}
                  errorMessage={passwordError ?? undefined}
                />
              ) : null}
              <div
                role="alert"
                aria-atomic="true"
                className={
                  setupError
                    ? "text-body-small-regular text-red-emphasis"
                    : "sr-only"
                }
              >
                {setupError ?? ""}
              </div>
            </form>
          )}
        </DialogBody>
        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            aria-disabled={pending || undefined}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            ref={continueButtonRef}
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

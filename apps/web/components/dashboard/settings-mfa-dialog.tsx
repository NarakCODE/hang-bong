"use client"

import * as React from "react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { PasswordField } from "@/components/auth/password-field"
import { toast } from "@/lib/toast"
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
  const codeBoxesRef = React.useRef<HTMLDivElement | null>(null)
  const pending = setupMfa.pending || confirmMfa.pending

  React.useEffect(() => {
    if (!open || !secret) return
    copyButtonRef.current?.focus()
  }, [open, secret])

  const reset = React.useCallback(() => {
    requestRef.current += 1
    setPassword("")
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
      codeBoxesRef.current?.querySelector("input")?.focus()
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
      codeBoxesRef.current?.querySelector("input")?.focus()
      return
    }
    onEnabled()
    reset()
    onOpenChange(false)
    toast.success("Two-factor authentication is on")
  }

  const copySecret = () => {
    if (!secret) return
    void navigator.clipboard.writeText(secret).then(
      () => {
        setCopiedSecret(true)
        setStatusAnnouncement("Authenticator key copied.")
        toast.success("Authenticator key copied")
      },
      () => {
        setStatusAnnouncement("Could not copy the authenticator key.")
        toast.error("Could not copy the authenticator key")
      }
    )
  }

  return (
    <Modal
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close()
          return
        }
        onOpenChange(true)
      }}
    >
      <ModalHeader
        title="Turn on two-factor authentication"
        description={
          secret
            ? "Add this key to your authenticator app, then enter the 6-digit code."
            : hasPassword
              ? "Confirm your password to create an authenticator key."
              : "Create an authenticator key for this account."
        }
      />
      <ModalBody className="flex flex-col gap-4">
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
                className="text-body-medium text-text-primary"
              >
                Authenticator key
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  id="profile-mfa-secret-value"
                  aria-labelledby="profile-mfa-secret-label"
                  className="min-w-0 flex-1 font-mono text-body-regular break-all text-text-primary select-all"
                >
                  {formatSecretForDisplay(secret)}
                </code>
                <Button
                  variant="secondary"
                  size="small"
                  ref={copyButtonRef}
                  type="button"
                  onClick={copySecret}
                >
                  {copiedSecret ? "Key copied" : "Copy key"}
                </Button>
              </div>
            </div>
            <AuthCodeField
              value={code}
              boxesRef={codeBoxesRef}
              errorMessage={codeError}
              onChange={(next) => {
                setCode(next)
                if (codeError) setCodeError(null)
              }}
            />
          </form>
        ) : (
          <form
            id="profile-mfa-setup"
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => void startSetup(event)}
          >
            {hasPassword ? (
              <PasswordField
                ref={passwordInputRef}
                id="profile-mfa-password"
                name="current-password"
                label="Password"
                autoComplete="current-password"
                spellCheck="false"
                isRequired
                value={password}
                errorMessage={passwordError ?? undefined}
                onChange={(value) => {
                  setPassword(value)
                  if (passwordError) setPasswordError(null)
                }}
                isInvalid={Boolean(passwordError)}
                autoFocus
              />
            ) : null}
            <div
              role="alert"
              aria-atomic="true"
              className={
                setupError
                  ? "text-body-regular text-text-error-primary"
                  : "sr-only"
              }
            >
              {setupError ?? ""}
            </div>
          </form>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          aria-disabled={pending || undefined}
          onClick={close}
        >
          Cancel
        </Button>
        <LoadingButton
          size="small"
          isLoading={pending}
          ref={continueButtonRef}
          id="profile-mfa-continue"
          type="submit"
          form={secret ? "profile-mfa-confirm" : "profile-mfa-setup"}
        >
          {secret ? "Turn on" : "Continue"}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}

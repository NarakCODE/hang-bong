"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { AuthNotice } from "@/components/auth/auth-notice"
import { PasswordField } from "@/components/auth/password-field"
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter"
import { TextNextLink } from "@/components/ui/links"
import {
  changePasswordAction,
  setupInitialPasswordAction,
} from "@/lib/auth/actions"
import { toast } from "@/lib/toast"

type FieldErrors = {
  currentPassword?: string
  newPassword?: string
  confirmPassword?: string
}

type PasswordDialogProps = {
  open: boolean
  hasPassword: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

export function SettingsPasswordDialog(props: PasswordDialogProps) {
  const [pending, setPending] = React.useState(false)
  return (
    <Modal
      isOpen={props.open}
      onOpenChange={(next) => {
        if (!pending) props.onOpenChange(next)
      }}
    >
      {props.open ? (
        <PasswordForm {...props} pending={pending} setPending={setPending} />
      ) : null}
    </Modal>
  )
}

function PasswordForm({
  hasPassword,
  onOpenChange,
  onSaved,
  pending,
  setPending,
}: PasswordDialogProps & {
  pending: boolean
  setPending: (pending: boolean) => void
}) {
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [formError, setFormError] = React.useState<string | null>(null)

  const clearError = (field: keyof FieldErrors) => {
    setErrors((prev) => ({ ...prev, [field]: undefined }))
    setFormError(null)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (pending) return
    const next: FieldErrors = {}
    if (hasPassword && !currentPassword) {
      next.currentPassword = "Enter your current password."
    }
    if (newPassword.length < 10) {
      next.newPassword = "Password must be at least 10 characters."
    }
    if (confirmPassword !== newPassword) {
      next.confirmPassword = "Passwords do not match."
    }
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length > 0) return

    setPending(true)
    try {
      const result: {
        ok: boolean
        field?: keyof FieldErrors
        message?: string
      } = hasPassword
        ? await changePasswordAction({ currentPassword, newPassword })
        : await setupInitialPasswordAction({ password: newPassword })
      if (!result.ok) {
        const message = result.message ?? "Could not save password"
        if (result.field) setErrors({ [result.field]: message })
        else setFormError(message)
        return
      }
      onSaved()
      onOpenChange(false)
      toast.success(hasPassword ? "Password changed" : "Password created")
    } catch {
      setFormError("Could not save password. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <ModalHeader
        title={hasPassword ? "Reset password" : "Create password"}
        description={
          hasPassword
            ? "You stay signed in here and are signed out everywhere else."
            : "You can then sign in with your email and this password."
        }
      />
      <ModalBody>
        <form
          id="profile-password"
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          {formError ? <AuthNotice tone="error">{formError}</AuthNotice> : null}
          {hasPassword ? (
            <div className="flex flex-col items-start gap-2">
              <PasswordField
                label="Current password"
                name="current-password"
                autoComplete="current-password"
                className="w-full"
                maxLength={200}
                value={currentPassword}
                onChange={(value) => {
                  setCurrentPassword(value)
                  clearError("currentPassword")
                }}
                autoFocus
                isRequired
                isInvalid={Boolean(errors.currentPassword)}
                errorMessage={errors.currentPassword}
              />
              <TextNextLink href="/forgot-password">
                Forgot your current password?
              </TextNextLink>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <PasswordField
              label="New password"
              name="new-password"
              autoComplete="new-password"
              placeholder="At least 10 characters"
              maxLength={200}
              value={newPassword}
              onChange={(value) => {
                setNewPassword(value)
                clearError("newPassword")
              }}
              autoFocus={!hasPassword}
              isRequired
              isInvalid={Boolean(errors.newPassword)}
              errorMessage={errors.newPassword}
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>
          <PasswordField
            label="Confirm new password"
            name="confirm-password"
            autoComplete="new-password"
            maxLength={200}
            value={confirmPassword}
            onChange={(value) => {
              setConfirmPassword(value)
              clearError("confirmPassword")
            }}
            isRequired
            isInvalid={Boolean(errors.confirmPassword)}
            errorMessage={errors.confirmPassword}
          />
        </form>
      </ModalBody>
      <ModalFooter>
        <Button
          variant="secondary"
          type="button"
          disabled={pending}
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        <LoadingButton
          type="submit"
          form="profile-password"
          isLoading={pending}
        >
          {hasPassword ? "Change password" : "Create password"}
        </LoadingButton>
      </ModalFooter>
    </>
  )
}

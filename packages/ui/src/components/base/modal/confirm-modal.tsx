"use client"

import type { ComponentType, ReactNode } from "react"
import { RiErrorWarningLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  type ModalSize,
} from "@workspace/ui/components/base/modal/modal"

export interface ConfirmModalProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Runs on confirm. Does not close the modal: the caller does. */
  onConfirm: () => void
  confirmLabel?: string
  cancelLabel?: string
  /** `danger` is for actions that cannot be undone. */
  variant?: "default" | "danger"
  /** Shows a spinner on the confirm button and blocks closing. */
  isLoading?: boolean
  isConfirmDisabled?: boolean
  icon?: ComponentType<{ className?: string }> | false
  size?: ModalSize
  /** Id of a form that the confirm button submits instead of `onConfirm`. */
  form?: string
  children?: ReactNode
}

/**
 * HangBong addition: BoardUI's AlertDialog closes itself when its promise
 * settles. This one leaves the pending and closing state to the caller.
 */
export function ConfirmModal({
  isOpen,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  isLoading = false,
  isConfirmDisabled = false,
  icon,
  size = "sm",
  form,
  children,
}: ConfirmModalProps) {
  const isDanger = variant === "danger"
  const resolvedIcon = icon ?? (isDanger ? RiErrorWarningLine : undefined)

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!isLoading) onOpenChange(next)
      }}
      role="alertdialog"
      size={size}
      isDismissable={!isLoading && !isDanger}
      isKeyboardDismissDisabled={isLoading}
    >
      <ModalHeader
        title={title}
        description={description}
        icon={resolvedIcon || undefined}
        tone={isDanger ? "danger" : "default"}
        showCloseButton={false}
      />
      {children ? <ModalBody>{children}</ModalBody> : null}
      <ModalFooter>
        <Button
          variant="secondary"
          autoFocus
          disabled={isLoading}
          onClick={() => onOpenChange(false)}
        >
          {cancelLabel}
        </Button>
        <LoadingButton
          variant={isDanger ? "danger" : "primary"}
          type={form ? "submit" : "button"}
          form={form}
          isLoading={isLoading}
          disabled={isConfirmDisabled}
          onClick={form ? undefined : onConfirm}
        >
          {confirmLabel}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}

"use client"

import type { MouseEvent } from "react"

import {
  Button,
  type ButtonProps,
} from "@workspace/ui/components/base/buttons/button"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { cx } from "@workspace/ui/utils/cx"

export interface LoadingButtonProps extends ButtonProps {
  /** Shows a spinner in the icon slot (or over the label when there is no icon) and ignores presses. Width does not change. */
  isLoading?: boolean
}

function makeLoadingIcon(spinnerSize: "xs" | "sm") {
  return function LoadingIcon({ className }: { className?: string }) {
    return (
      <span
        aria-hidden
        className={cx("inline-flex shrink-0 items-center justify-center", className)}
      >
        <Spinner aria-hidden size={spinnerSize} className="text-current" />
      </span>
    )
  }
}

const LoadingIconSm = makeLoadingIcon("sm")
const LoadingIconXs = makeLoadingIcon("xs")

/**
 * HangBong addition: BoardUI's Button has no pending state. Stays focusable
 * while loading (`aria-disabled`), so keyboard users keep their place.
 */
export function LoadingButton({
  isLoading = false,
  iconOnly = false,
  size = "medium",
  leadingIcon,
  trailingIcon,
  onClick,
  children,
  ...props
}: LoadingButtonProps) {
  const spinnerSize = size === "xs" ? "xs" : "sm"
  const LoadingIcon = size === "xs" ? LoadingIconXs : LoadingIconSm

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (isLoading) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  if (iconOnly) {
    return (
      <Button
        {...props}
        size={size}
        iconOnly
        aria-label={props["aria-label"] ?? ""}
        leadingIcon={isLoading ? LoadingIcon : leadingIcon}
        aria-busy={isLoading || undefined}
        aria-disabled={isLoading || undefined}
        onClick={handleClick}
      />
    )
  }

  const swapLeading = isLoading && Boolean(leadingIcon)
  const swapTrailing = isLoading && !leadingIcon && Boolean(trailingIcon)
  const overlayLabel = isLoading && !leadingIcon && !trailingIcon

  return (
    <Button
      {...props}
      size={size}
      leadingIcon={swapLeading ? LoadingIcon : leadingIcon}
      trailingIcon={swapTrailing ? LoadingIcon : trailingIcon}
      aria-busy={isLoading || undefined}
      aria-disabled={isLoading || undefined}
      onClick={handleClick}
    >
      {overlayLabel ? (
        <span className="relative inline-flex items-center justify-center">
          <span className="opacity-0">{children}</span>
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner aria-hidden size={spinnerSize} className="text-current" />
          </span>
        </span>
      ) : (
        children
      )}
    </Button>
  )
}

"use client"

import type { MouseEvent } from "react"

import {
  Button,
  type ButtonProps,
} from "@workspace/ui/components/base/buttons/button"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { cx } from "@workspace/ui/utils/cx"

export interface LoadingButtonProps extends ButtonProps {
  /** Shows a spinner over the label and ignores presses. Width does not change. */
  isLoading?: boolean
}

function LoadingIcon() {
  return <Spinner aria-hidden size="sm" className="text-current" />
}

/**
 * HangBong addition: BoardUI's Button has no pending state. Stays focusable
 * while loading (`aria-disabled`), so keyboard users keep their place.
 */
export function LoadingButton({
  isLoading = false,
  iconOnly = false,
  leadingIcon,
  onClick,
  children,
  ...props
}: LoadingButtonProps) {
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
        iconOnly
        aria-label={props["aria-label"] ?? ""}
        leadingIcon={isLoading ? LoadingIcon : leadingIcon}
        aria-busy={isLoading || undefined}
        aria-disabled={isLoading || undefined}
        onClick={handleClick}
      />
    )
  }

  return (
    <Button
      {...props}
      leadingIcon={leadingIcon}
      aria-busy={isLoading || undefined}
      aria-disabled={isLoading || undefined}
      onClick={handleClick}
    >
      <span className="relative inline-flex items-center justify-center">
        <span className={cx(isLoading && "opacity-0")}>{children}</span>
        {isLoading ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner aria-hidden size="sm" className="text-current" />
          </span>
        ) : null}
      </span>
    </Button>
  )
}

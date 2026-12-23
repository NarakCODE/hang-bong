"use client"

import * as React from "react"
import { RiEyeLine, RiEyeOffLine, RiLockLine } from "@remixicon/react"

import {
  Input,
  type InputProps,
} from "@workspace/ui/components/base/input/input"

/** Password input with a show/hide toggle. */
export function PasswordField({
  showLabel = "Show password",
  hideLabel = "Hide password",
  ...props
}: Omit<InputProps, "type" | "leadingIcon" | "trailingAddon"> & {
  showLabel?: string
  hideLabel?: string
}) {
  const [visible, setVisible] = React.useState(false)
  const Icon = visible ? RiEyeOffLine : RiEyeLine

  return (
    <Input
      validationBehavior="aria"
      {...props}
      type={visible ? "text" : "password"}
      leadingIcon={RiLockLine}
      trailingAddon={
        <button
          type="button"
          aria-label={visible ? hideLabel : showLabel}
          onClick={() => setVisible((prev) => !prev)}
          className="shrink-0 rounded-sm text-foreground-icon-secondary outline-none hover:text-foreground-icon-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          <Icon className="size-5" aria-hidden />
        </button>
      }
    />
  )
}

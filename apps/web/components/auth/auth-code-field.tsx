"use client"

import * as React from "react"

import { hintTextClassName } from "@workspace/ui/components/base/input/hint-text"
import { InputOtp } from "@workspace/ui/components/base/input-otp/input-otp"
import { cx } from "@workspace/ui/utils/cx"

const CODE_LENGTH = 6

/** Labelled one-time code. Submits as `code` through a hidden input. */
export function AuthCodeField({
  label = "Verification code",
  align = "center",
  value,
  onChange,
  onComplete,
  errorMessage,
  autoFocus = false,
  boxesRef: externalBoxesRef,
  describedBy,
}: {
  label?: string
  align?: "start" | "center"
  value: string
  onChange: (value: string) => void
  /** Runs after the full code has rendered, so a form can submit right away. */
  onComplete?: () => void
  errorMessage?: string | null
  autoFocus?: boolean
  /** The digit group, for moving focus back to the first digit. */
  boxesRef?: React.RefObject<HTMLDivElement | null>
  describedBy?: string
}) {
  const ownBoxesRef = React.useRef<HTMLDivElement | null>(null)
  const boxesRef = externalBoxesRef ?? ownBoxesRef
  const onCompleteRef = React.useRef(onComplete)
  const wasCompleteRef = React.useRef(value.length === CODE_LENGTH)
  const labelId = React.useId()
  const errorId = React.useId()

  React.useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  React.useEffect(() => {
    const isComplete = value.length === CODE_LENGTH
    if (isComplete && !wasCompleteRef.current) onCompleteRef.current?.()
    wasCompleteRef.current = isComplete
  }, [value])

  React.useEffect(() => {
    if (autoFocus) boxesRef.current?.querySelector("input")?.focus()
  }, [autoFocus, boxesRef])

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={
        [errorMessage ? errorId : null, describedBy]
          .filter(Boolean)
          .join(" ") || undefined
      }
      className={cx(
        "flex flex-col gap-2",
        align === "center" && "items-center"
      )}
    >
      <span id={labelId} className="text-body-medium text-text-primary">
        {label}
      </span>
      <input type="hidden" name="code" value={value} />
      <InputOtp
        ref={boxesRef}
        length={CODE_LENGTH}
        value={value}
        onChange={onChange}
        isInvalid={Boolean(errorMessage)}
        aria-label={label}
      />
      {errorMessage ? (
        <p
          id={errorId}
          role="alert"
          className={hintTextClassName(
            true,
            align === "center" ? "text-center" : undefined
          )}
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  )
}

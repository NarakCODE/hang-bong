"use client"

import * as React from "react"
import { OTPInput, OTPInputContext, REGEXP_ONLY_DIGITS } from "input-otp"
import { cn } from "@workspace/ui/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { MinusSignIcon } from "@hugeicons/core-free-icons";

function isDigitsOnlyPattern(pattern: string | RegExp | undefined): boolean {
  if (!pattern) return false
  const source = typeof pattern === "string" ? pattern : pattern.source
  return source === REGEXP_ONLY_DIGITS || source === "^[0-9]+$"
}

function InputOTP({
  className,
  containerClassName,
  pasteTransformer,
  pattern,
  inputMode,
  ...props
}: React.ComponentProps<typeof OTPInput> & {
  containerClassName?: string
}) {
  const resolvedPasteTransformer = React.useMemo(() => {
    if (pasteTransformer) return pasteTransformer
    if (isDigitsOnlyPattern(pattern) || inputMode === "numeric") {
      return (pasted: string) => pasted.replace(/\D+/g, "")
    }
    return (pasted: string) => pasted.trim()
  }, [pasteTransformer, pattern, inputMode])

  return (
    <OTPInput
      data-slot="input-otp"
      pattern={pattern}
      inputMode={inputMode}
      pasteTransformer={resolvedPasteTransformer}
      containerClassName={cn(
        "group/otp flex items-center has-disabled:opacity-50",
        containerClassName
      )}
      spellCheck={false}
      className={cn("disabled:cursor-not-allowed", className)}
      {...props}
    />
  )
}

function InputOTPGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-otp-group"
      aria-hidden="true"
      className={cn(
        "group/otp-group flex max-w-full items-center rounded-md",
        className
      )}
      {...props}
    />
  )
}

function InputOTPSlot({
  index,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  index: number
}) {
  const inputOTPContext = React.useContext(OTPInputContext)
  const { char, hasFakeCaret, isActive } = inputOTPContext?.slots[index] ?? {}

  return (
    <div
      data-slot="input-otp-slot"
      data-active={isActive}
      className={cn(
        "relative flex size-10 items-center justify-center border-y border-r border-border-gray bg-bg-primary text-body-regular-medium text-text-primary tabular-nums shadow-low transition-[border-color,box-shadow,background-color] duration-150 ease-out outline-none first:rounded-l-md first:border-l last:rounded-r-md aria-invalid:border-fill-red data-[active=true]:z-10 data-[active=true]:border-ring data-[active=true]:ring-2 data-[active=true]:ring-ring data-[active=true]:forced-colors:outline-2 data-[active=true]:forced-colors:outline-[Highlight] data-[active=true]:aria-invalid:border-fill-red data-[active=true]:aria-invalid:ring-fill-red group-has-[input[aria-invalid=true]]/otp:border-fill-red data-[active=true]:group-has-[input[aria-invalid=true]]/otp:border-fill-red data-[active=true]:group-has-[input[aria-invalid=true]]/otp:ring-fill-red group-has-[input[aria-invalid=true]]/otp-group:border-fill-red data-[active=true]:group-has-[input[aria-invalid=true]]/otp-group:border-fill-red data-[active=true]:group-has-[input[aria-invalid=true]]/otp-group:ring-fill-red group-data-[invalid=true]/field:border-fill-red data-[active=true]:group-data-[invalid=true]/field:border-fill-red data-[active=true]:group-data-[invalid=true]/field:ring-fill-red sm:size-11 dark:bg-bg-secondary motion-reduce:transition-none",
        className
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-4 w-px animate-caret-blink bg-text-primary motion-reduce:animate-none" />
        </div>
      )}
    </div>
  )
}

function InputOTPSeparator({ ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-otp-separator"
      aria-hidden="true"
      className="flex items-center [&_svg:not([class*='size-'])]:size-4"
      {...props}
    >
      <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="text-text-tertiary" />
    </div>
  )
}

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator }

"use client"

import type { ReactNode } from "react"

import { HintText } from "@workspace/ui/components/base/input/hint-text"
import {
  InputBase,
  TextField,
  type InputBaseProps,
  type TextFieldProps,
} from "@workspace/ui/components/base/input/input"
import { Label } from "@workspace/ui/components/base/input/label"

export interface NumberInputProps
  extends Omit<TextFieldProps, "children" | "type">,
    Pick<
      InputBaseProps,
      "min" | "max" | "step" | "placeholder" | "ref" | "trailingAddon"
    > {
  label?: ReactNode
  hint?: ReactNode
  errorMessage?: ReactNode
}

/**
 * HangBong addition: Input for a number kept as text while it is typed.
 * BoardUI's Input does not pass `min`, `max` and `step` on, and its
 * NumberField needs a number at all times.
 */
export function NumberInput({
  label,
  hint,
  errorMessage,
  min,
  max,
  step,
  placeholder,
  ref,
  trailingAddon,
  ...props
}: NumberInputProps) {
  return (
    <TextField {...props} type="number">
      {({ isRequired, isInvalid }) => (
        <>
          {label ? (
            <Label isRequired={isRequired} isInvalid={isInvalid}>
              {label}
            </Label>
          ) : null}
          <InputBase
            ref={ref}
            min={min}
            max={max}
            step={step}
            placeholder={placeholder}
            trailingAddon={trailingAddon}
          />
          {isInvalid && errorMessage ? (
            <HintText isInvalid>{errorMessage}</HintText>
          ) : hint ? (
            <HintText isInvalid={isInvalid}>{hint}</HintText>
          ) : null}
        </>
      )}
    </TextField>
  )
}

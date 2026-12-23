"use client"

import { useId, type ReactNode } from "react"

import { Label } from "@workspace/ui/components/base/input/label"
import { cx } from "@workspace/ui/utils/cx"

export interface LabeledFieldProps {
  label: ReactNode
  /**
   * The id of the field, when it is one control such as a textarea: pressing
   * the label then moves to it. Leave it out for groups (radios, segments).
   */
  htmlFor?: string
  /** A small button or counter at the end of the label's line. */
  action?: ReactNode
  className?: string
  /** Gets the label's id, for the control's `aria-labelledby`. */
  children: (labelId: string) => ReactNode
}

/**
 * HangBong addition: BoardUI's label over a control that has no `label` prop
 * (RadioGroup, SegmentedControl), or a label with an action beside it. The gap
 * is the same 4px as Input and Select, so fields in one row start level. Use
 * the control's own `label` wherever it has one.
 */
export function LabeledField({
  label,
  htmlFor,
  action,
  className,
  children,
}: LabeledFieldProps) {
  const labelId = useId()
  const text = (
    <Label
      id={labelId}
      htmlFor={htmlFor}
      elementType={htmlFor ? "label" : "span"}
    >
      {label}
    </Label>
  )

  return (
    <div className={cx("flex min-w-0 flex-col gap-1", className)}>
      {action ? (
        // The label stays 4px above its control, however tall the action is.
        <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
          {text}
          {action}
        </div>
      ) : (
        text
      )}
      {children(labelId)}
    </div>
  )
}

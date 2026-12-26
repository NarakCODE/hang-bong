"use client"

import type { ReactElement, ReactNode } from "react"
import { Focusable } from "react-aria-components"

import {
  Tooltip,
  TooltipTrigger,
  type TooltipProps,
} from "@workspace/ui/components/base/tooltip/tooltip"

export interface HintProps extends Pick<TooltipProps, "placement" | "size"> {
  label: ReactNode
  /** One focusable element, such as a BoardUI button. */
  children: ReactElement
}

/**
 * HangBong addition. A Tooltip on a BoardUI button: those are plain buttons,
 * which React Aria's TooltipTrigger only sees through Focusable.
 */
export function Hint({ label, placement = "top", size, children }: HintProps) {
  return (
    <TooltipTrigger delay={300} closeDelay={300}>
      <Focusable>
        {children as ReactElement<Record<string, unknown>, string>}
      </Focusable>
      <Tooltip
        placement={placement}
        size={size}
        className="data-[placement=bottom]:origin-top data-[placement=left]:origin-right data-[placement=right]:origin-left data-[placement=top]:origin-bottom"
      >
        {label}
      </Tooltip>
    </TooltipTrigger>
  )
}

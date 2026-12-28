"use client"

import { cloneElement, isValidElement, type ReactNode } from "react"
import type { CalendarDate } from "@internationalized/date"
import { I18nProvider } from "react-aria-components"

import { DatePicker } from "@workspace/ui/components/base/date-picker/date-picker"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import {
  TemplateCopyProvider,
  translateTemplateCopy,
} from "@workspace/ui/components/foundations/template-copy/template-copy"

const KHMER_COPY: Record<string, string> = {
  Date: "កាលបរិច្ឆេទ",
  "Select date": "ជ្រើសកាលបរិច្ឆេទ",
  Cancel: "បោះបង់",
  Apply: "យល់ព្រម",
}
const translate = (text: string) => KHMER_COPY[text] ?? text

/** Translating copies children into plain lists, which React wants keys for. */
function withStaticChildren<T>(node: T): T {
  if (!isValidElement<{ children?: ReactNode }>(node)) return node
  const { children } = node.props
  if (Array.isArray(children)) {
    return cloneElement(
      node,
      undefined,
      ...children.map((child: ReactNode) => withStaticChildren(child))
    ) as T
  }
  return isValidElement(children)
    ? (cloneElement(node, undefined, withStaticChildren(children)) as T)
    : node
}
const render = <T,>(node: T): T =>
  withStaticChildren(translateTemplateCopy(node, translate))

export interface DateFieldProps {
  label: string
  value: CalendarDate | null
  onChange: (value: CalendarDate | null) => void
  minValue?: CalendarDate
  maxValue?: CalendarDate
  isKm?: boolean
  className?: string
}

/**
 * HangBong addition: BoardUI's DatePicker as a form field. It has the label
 * and the 36px height of Input, follows the app's language and not the
 * browser's, and starts weeks on Monday.
 */
export function DateField({
  label,
  isKm = false,
  className,
  ...props
}: DateFieldProps) {
  const field = (
    <LabeledField label={label} className={className}>
      {(labelId) => (
        <div role="group" aria-labelledby={labelId}>
          <DatePicker {...props} aria-label={label} className="h-9 w-full" />
        </div>
      )}
    </LabeledField>
  )
  return (
    <I18nProvider locale={isKm ? "km-KH-u-fw-mon" : "en-GB"}>
      {isKm ? (
        <TemplateCopyProvider translate={translate} render={render}>
          {field}
        </TemplateCopyProvider>
      ) : (
        field
      )}
    </I18nProvider>
  )
}

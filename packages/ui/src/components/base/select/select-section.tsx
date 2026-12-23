"use client"

import type { ReactNode } from "react"
import {
  Header as AriaHeader,
  ListBoxSection as AriaListBoxSection,
} from "react-aria-components"

/** HangBong addition. A titled group of SelectItems inside a Select. */
export function SelectSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <AriaListBoxSection className="flex flex-col gap-1 not-first:mt-1.5">
      <AriaHeader className="px-2 pt-1 pb-0.5 text-body-2-medium text-text-tertiary">
        {title}
      </AriaHeader>
      {children}
    </AriaListBoxSection>
  )
}

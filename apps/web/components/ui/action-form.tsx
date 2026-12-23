"use client"

import type { ComponentProps } from "react"

/**
 * Form for server actions with controlled BoardUI fields. React resets a form
 * after its action runs, and React Aria fields answer that reset by calling
 * `onChange` with their first value, which would wipe what the person typed.
 */
export function ActionForm(props: ComponentProps<"form">) {
  return <form {...props} onResetCapture={(event) => event.preventDefault()} />
}

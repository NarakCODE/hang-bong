import type { ReactNode } from "react"
import { RiAlertFill } from "@remixicon/react"

import {
  toast as boardToast,
  type ToastId,
  type ToastOptions as BoardToastOptions,
} from "@workspace/ui/components/base/toast/toast"

export type ToastOptions = Omit<
  BoardToastOptions,
  "status" | "actions" | "duration"
> & {
  /** One button under the message. Pressing it also closes the toast. */
  action?: { label: ReactNode; onClick: () => void }
  /** Milliseconds. `0` keeps the toast until it is closed. */
  duration?: number
}

function toOptions({
  action,
  duration,
  ...options
}: ToastOptions = {}): BoardToastOptions {
  return {
    ...options,
    ...(duration === undefined
      ? {}
      : { duration: duration === 0 ? Infinity : duration }),
    ...(action ? { actions: [{ ...action, variant: "secondary" }] } : {}),
  }
}

/**
 * HangBong's toasts on BoardUI's store. BoardUI has no warning status, so
 * `toast.warning` shows a neutral toast with a warning icon.
 */
export const toast = Object.assign(
  (title: ReactNode, options?: ToastOptions): ToastId =>
    boardToast(title, toOptions(options)),
  {
    success: (title: ReactNode, options?: ToastOptions) =>
      boardToast.success(title, toOptions(options)),
    error: (title: ReactNode, options?: ToastOptions) =>
      boardToast.error(title, toOptions(options)),
    info: (title: ReactNode, options?: ToastOptions) =>
      boardToast.info(title, toOptions(options)),
    warning: (title: ReactNode, options?: ToastOptions) =>
      boardToast(title, { icon: RiAlertFill, ...toOptions(options) }),
    dismiss: (id?: ToastId) => boardToast.dismiss(id),
  }
)

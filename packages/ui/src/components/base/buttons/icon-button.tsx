import type { ButtonHTMLAttributes, ComponentType, ReactNode, Ref } from "react"

import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { cx, sortCx } from "@workspace/ui/utils/cx"

type IconComponent = ComponentType<{
  className?: string
  "aria-hidden"?: boolean | "true" | "false"
}>

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
> {
  /** Icon-only buttons have no text, so they need a name. */
  "aria-label": string
  icon?: IconComponent
  /** Custom content in place of `icon`, such as two crossfading icons. */
  children?: ReactNode
  size?: "xs" | "small" | "medium"
  tone?: "default" | "danger"
  /** Shows a spinner and blocks presses while the action runs. */
  isLoading?: boolean
  ref?: Ref<HTMLButtonElement>
}

const styles = sortCx({
  base: "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-2lg text-foreground-icon-secondary outline-none transition-colors duration-150 ease hover:bg-background-tertiary-default hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:pointer-events-none disabled:text-foreground-disabled aria-expanded:bg-background-tertiary-default",
  size: {
    xs: "size-7 [&_svg]:size-4",
    small: "size-8 [&_svg]:size-4.5",
    medium: "size-9 [&_svg]:size-5",
  },
  tone: {
    default: "",
    danger:
      "text-text-error-primary hover:bg-status-rose-background hover:text-text-error-primary",
  },
})

/**
 * HangBong addition. A quiet icon-only button for toolbars, rows and headers,
 * where BoardUI's own templates write one by hand: BoardUI's `ghost` Button
 * has a blue fill, which reads as selected when icons sit side by side.
 */
export function IconButton({
  icon: Icon,
  children,
  size = "small",
  tone = "default",
  isLoading = false,
  disabled,
  type = "button",
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cx(
        styles.base,
        styles.size[size],
        styles.tone[tone],
        className
      )}
      {...props}
    >
      {isLoading ? (
        <Spinner size="sm" />
      ) : (
        (children ?? (Icon ? <Icon aria-hidden /> : null))
      )}
    </button>
  )
}

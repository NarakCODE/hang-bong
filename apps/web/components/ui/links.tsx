import type { ComponentProps } from "react"
import Link from "next/link"

import {
  buttonStyles,
  type ButtonProps,
} from "@workspace/ui/components/base/buttons/button"
import { linkButtonStyles } from "@workspace/ui/components/base/buttons/link-button"
import { cx } from "@workspace/ui/utils/cx"

type LinkProps = ComponentProps<typeof Link>

type ButtonNextLinkProps = LinkProps &
  Pick<
    ButtonProps,
    "variant" | "size" | "iconOnly" | "leadingIcon" | "trailingIcon"
  > & {
    /** A link has no disabled state of its own: this blocks presses and focus. */
    disabled?: boolean
  }

/** BoardUI Button styling on a Next.js link, for in-app navigation. */
export function ButtonNextLink({
  variant = "primary",
  size = "medium",
  iconOnly = false,
  leadingIcon: Leading,
  trailingIcon: Trailing,
  disabled = false,
  className,
  children,
  ...props
}: ButtonNextLinkProps) {
  return (
    <Link
      {...props}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : props.tabIndex}
      className={cx(
        buttonStyles.base,
        buttonStyles.size[size],
        buttonStyles.variant[variant],
        iconOnly && buttonStyles.iconOnlySize[size],
        disabled && "pointer-events-none",
        className
      )}
    >
      {Leading ? (
        <Leading className={buttonStyles.icon[size]} aria-hidden />
      ) : null}
      {iconOnly ? null : (
        <span className={buttonStyles.label[size]}>{children}</span>
      )}
      {Trailing && !iconOnly ? (
        <Trailing className={buttonStyles.icon[size]} aria-hidden />
      ) : null}
    </Link>
  )
}

/** BoardUI LinkButton styling on a Next.js link. */
export function TextNextLink({
  variant = "primary",
  className,
  ...props
}: LinkProps & { variant?: "primary" | "secondary" }) {
  return (
    <Link
      {...props}
      className={cx(
        linkButtonStyles.base,
        linkButtonStyles.size.medium,
        linkButtonStyles.variant[variant],
        className
      )}
    />
  )
}

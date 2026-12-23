import type { ComponentProps } from "react"
import Link from "next/link"

import {
  buttonStyles,
  type ButtonProps,
} from "@workspace/ui/components/base/buttons/button"
import { linkButtonStyles } from "@workspace/ui/components/base/buttons/link-button"
import { cx } from "@workspace/ui/utils/cx"

type LinkProps = ComponentProps<typeof Link>

/** BoardUI Button styling on a Next.js link, for in-app navigation. */
export function ButtonNextLink({
  variant = "primary",
  size = "medium",
  className,
  children,
  ...props
}: LinkProps & Pick<ButtonProps, "variant" | "size">) {
  return (
    <Link
      {...props}
      className={cx(
        buttonStyles.base,
        buttonStyles.size[size],
        buttonStyles.variant[variant],
        className
      )}
    >
      <span className={buttonStyles.label[size]}>{children}</span>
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

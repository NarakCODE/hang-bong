import type * as React from "react"

export interface NextLinkProps
  extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string
  prefetch?: boolean
}

export default function Link({
  href,
  prefetch: _prefetch,
  children,
  ...rest
}: NextLinkProps) {
  void _prefetch
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  )
}

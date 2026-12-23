import type { ReactNode } from "react"

import { cx, sortCx } from "@workspace/ui/utils/cx"

export type EmptyStateFigure =
  | "drop-files"
  | "no-files"
  | "no-prompts"
  | "no-results"
  | "no-usage"

export type EmptyStateSize = "page" | "section" | "inline"

export interface EmptyStateProps {
  title: ReactNode
  description?: ReactNode
  /** Illustration above the title, from `apps/web/public/empty`. */
  figure?: EmptyStateFigure
  /** `page` fills a page, `section` a card, `inline` a list or a menu. */
  size?: EmptyStateSize
  /** Buttons under the text. */
  actions?: ReactNode
  className?: string
}

const styles = sortCx({
  base: "flex w-full flex-col items-center justify-center text-center",
  size: {
    page: "min-h-100 gap-4 px-4 py-8",
    section: "min-h-40 gap-3 px-4 py-8",
    inline: "gap-2 px-4 py-4",
  },
  figure: {
    page: "h-24 w-auto",
    section: "h-18 w-auto",
    inline: "h-12 w-auto",
  },
})

/** HangBong addition: BoardUI has no empty state. */
export function EmptyState({
  title,
  description,
  figure,
  size = "section",
  actions,
  className,
}: EmptyStateProps) {
  return (
    <div className={cx(styles.base, styles.size[size], className)}>
      {figure ? (
        // eslint-disable-next-line @next/next/no-img-element -- static SVG
        <img
          src={`/empty/${figure}-figure.svg`}
          alt=""
          className={styles.figure[size]}
        />
      ) : null}
      <div className="flex max-w-sm flex-col gap-1">
        <p className="text-body-medium text-text-primary">{title}</p>
        {description ? (
          <p className="text-body-regular text-pretty text-text-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

import { RiArrowDownSLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SectionHeading } from "@/components/marketing/marketing-parts"
import type { Locale } from "@/lib/hangbong-types"

export function FaqSection({ locale = "en" }: { locale?: Locale }) {
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].faq

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-24 py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="faq-heading"
          line1={copy.headingLine1}
          line2={copy.headingLine2}
          isKm={isKm}
        />

        <div className="mx-auto mt-10 max-w-2xl border-t border-separator-border">
          {copy.items.map((item, index) => (
            <details
              key={item.id}
              open={index === 0}
              className="group border-b border-separator-border"
            >
              <summary
                className={cx(
                  "flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-headline-medium text-text-primary transition-colors duration-150 ease-out hover:text-accent-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus-ring motion-reduce:transition-none [&::-webkit-details-marker]:hidden",
                  isKm && "leading-relaxed"
                )}
              >
                <span className="min-w-0 wrap-anywhere">{item.question}</span>
                <RiArrowDownSLine
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>

              <div className="pb-4 text-body-regular leading-relaxed text-text-secondary">
                <p>
                  {item.answer}
                  {item.codeHint ? (
                    <>
                      {" "}
                      <code className="rounded-sm bg-background-secondary-default px-1.5 py-0.5 font-mono text-body-2-regular text-text-primary">
                        {item.codeHint}
                      </code>
                    </>
                  ) : null}
                </p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

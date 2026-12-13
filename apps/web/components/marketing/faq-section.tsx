import { ChevronDown } from "lucide-react"

import { LANDING_COPY } from "@/components/marketing/landing-copy"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export function FaqSection({ locale = "en" }: { locale?: Locale }) {
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].faq

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="faq-heading"
            className={cn(
              "text-3xl font-medium tracking-tight text-balance sm:text-5xl",
              isKm && "leading-relaxed"
            )}
          >
            <span className="block text-text-primary">
              {copy.headingLine1}
            </span>
            <span className="block text-text-secondary">
              {copy.headingLine2}
            </span>
          </h2>
        </div>

        <div className="mx-auto mt-10 max-w-2xl border-t border-border-gray">
          {copy.items.map((item, index) => (
            <details
              key={item.id}
              open={index === 0}
              className="group border-b border-border-gray"
            >
              <summary
                className={cn(
                  "flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-body-regular-medium text-text-primary transition-colors duration-150 ease-out hover:text-blue-emphasis focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none [&::-webkit-details-marker]:hidden",
                  isKm && "leading-relaxed"
                )}
              >
                <span className="min-w-0 wrap-anywhere">{item.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>

              <div className="pb-4 text-body-small-regular leading-relaxed text-text-secondary">
                <p>
                  {item.answer}
                  {item.codeHint ? (
                    <>
                      {" "}
                      <code className="rounded-sm bg-bg-secondary px-1.5 py-0.5 font-mono text-body-mini-regular text-text-primary">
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

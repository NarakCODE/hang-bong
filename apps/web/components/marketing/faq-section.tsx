"use client"

import * as React from "react"
import { ChevronDown } from "lucide-react"

import { LANDING_FAQS } from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

export function FaqSection() {
  const [openIds, setOpenIds] = React.useState<Record<string, boolean>>({
    commission: true,
  })

  function toggleItem(id: string) {
    setOpenIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-20 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="faq-heading"
            className="text-3xl font-medium tracking-tight text-balance sm:text-5xl"
          >
            <span className="block text-text-primary">Questions,</span>
            <span className="block text-text-secondary">answered.</span>
          </h2>
        </div>

        <div className="mx-auto mt-10 max-w-2xl border-t border-border-gray">
          {LANDING_FAQS.map((item) => {
            const isOpen = Boolean(openIds[item.id])
            const panelId = `faq-panel-${item.id}`

            return (
              <div key={item.id} className="border-b border-border-gray">
                <h3 className="m-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-body-regular-medium text-text-primary transition-colors duration-150 ease-out hover:text-blue-emphasis focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                        isOpen && "rotate-180"
                      )}
                    />
                  </button>
                </h3>

                {isOpen ? (
                  <div
                    id={panelId}
                    className="pb-4 text-body-small-regular leading-relaxed text-text-secondary"
                  >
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
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

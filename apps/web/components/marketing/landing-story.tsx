"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import type { LandingCopy, StoryId } from "@/components/marketing/landing-copy"
import { CourierLogo, Photo } from "@/components/marketing/landing-parts"

type StoryCopy = LandingCopy["story"]

/** The part of each photo that must stay in view. */
const POSITION: Record<StoryId, string> = {
  city: "70% 50%",
  khqr: "50% 60%",
  packing: "50% 80%",
  parcels: "50% 50%",
}

/** Desktop: the photo stays while the text scrolls. Phone: photo, then text. */
export function LandingStory({
  copy,
  isKm,
}: {
  copy: StoryCopy
  isKm: boolean
}) {
  const [active, setActive] = React.useState(0)
  const refs = React.useRef<(HTMLElement | null)[]>([])

  React.useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(refs.current.indexOf(entry.target as HTMLElement))
          }
        }
      },
      { rootMargin: "-50% 0px -50% 0px" }
    )
    for (const element of refs.current) if (element) watch.observe(element)
    return () => watch.disconnect()
  }, [])

  return (
    <section
      id="story"
      aria-label={copy.label}
      className="relative md:grid md:grid-cols-[1.25fr_1fr]"
    >
      <div className="sticky top-0 hidden h-dvh overflow-hidden md:block">
        {copy.chapters.map((chapter, index) => (
          <Photo
            key={chapter.id}
            id={chapter.id}
            sizes="(min-width: 768px) 56vw, 1px"
            position={POSITION[chapter.id]}
            className={cx(
              "absolute inset-0 size-full transition-opacity duration-300 ease-out",
              index === active ? "opacity-100" : "opacity-0"
            )}
          />
        ))}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-t from-neutral-950/80 to-transparent to-40%"
        />
        <div key={active} className="page-enter absolute bottom-10 left-8 w-80">
          <StoryPiece id={copy.chapters[active]!.id} copy={copy} />
        </div>
      </div>
      <div>
        {copy.chapters.map((chapter, index) => (
          <article
            key={chapter.id}
            ref={(element) => {
              refs.current[index] = element
            }}
            className="flex flex-col justify-center md:min-h-[90vh] md:px-12 lg:px-20"
          >
            <div className="relative md:hidden">
              <Photo
                id={chapter.id}
                sizes="(min-width: 768px) 1px, 100vw"
                position={POSITION[chapter.id]}
                className="aspect-4/5 w-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-linear-to-t from-neutral-950 to-transparent to-50%"
              />
              <div className="absolute inset-x-5 bottom-0">
                <StoryPiece id={chapter.id} copy={copy} />
              </div>
            </div>
            <div className="px-5 pt-7 pb-16 md:p-0">
              <p className="text-title-3-medium text-[#ffc46b] tabular-nums">
                {chapter.time}
              </p>
              <h2
                className={cx(
                  "mt-3 font-medium",
                  isKm
                    ? "text-[clamp(1.6rem,2.6vw,2.25rem)] leading-normal"
                    : "text-[clamp(1.9rem,3.4vw,3rem)] leading-[1.1] tracking-[-0.03em]"
                )}
              >
                {chapter.title}
              </h2>
              <p
                className={cx(
                  "mt-4 max-w-md text-headline-regular text-white/75",
                  isKm && "leading-relaxed"
                )}
              >
                {chapter.body}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

/** A small working piece of the product, shown over its chapter's photo. */
function StoryPiece({ id, copy }: { id: StoryId; copy: StoryCopy }) {
  return (
    <div className="rounded-3xl bg-neutral-900 p-4 text-white shadow-xl ring-1 ring-white/10">
      {id === "city" ? (
        <>
          <div className="flex items-center gap-3">
            <Photo id="logo" sizes="40px" className="size-10 rounded-full" />
            <div>
              <p className="text-body-semibold">Sala Goods</p>
              <p className="text-body-regular text-white/65">
                {copy.openedInTelegram}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(["watch", "headphones", "camera"] as const).map((photo) => (
              <Photo
                key={photo}
                id={photo}
                sizes="110px"
                className="aspect-square w-full rounded-xl"
              />
            ))}
          </div>
        </>
      ) : id === "khqr" ? (
        <>
          <div className="flex items-center justify-between">
            <p className="text-body-semibold">{copy.order}</p>
            <Chip variant="bold" color="lime">
              {copy.paid}
            </Chip>
          </div>
          <p className="mt-3 text-title-1-semibold tabular-nums">$45.00</p>
          <p className="text-body-regular text-white/65 tabular-nums">
            {copy.paidWith}
          </p>
        </>
      ) : id === "packing" ? (
        <PackingList rows={copy.packing} />
      ) : (
        <div className="flex items-center gap-3">
          <CourierLogo id="jnt_express" className="size-10" />
          <div>
            <p className="text-body-semibold">{copy.onItsWay}</p>
            <p className="text-body-regular text-white/65">
              {copy.trackingSent}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function PackingList({ rows }: { rows: StoryCopy["packing"] }) {
  const [done, setDone] = React.useState<readonly string[]>([rows[0]!.order])
  return (
    <ul className="-my-1">
      {rows.map(({ order, item }) => {
        const checked = done.includes(order)
        return (
          <li key={order}>
            <button
              type="button"
              aria-pressed={checked}
              onClick={() =>
                setDone((current) =>
                  checked
                    ? current.filter((entry) => entry !== order)
                    : [...current, order]
                )
              }
              className="flex w-full items-center gap-3 rounded-lg py-2 text-start text-body-regular outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <span
                className={cx(
                  "flex size-5 shrink-0 items-center justify-center rounded-md ring-1 transition-colors duration-150",
                  checked ? "bg-accent-600 ring-accent-600" : "ring-white/35"
                )}
              >
                {checked ? (
                  <RiCheckLine aria-hidden="true" className="size-4" />
                ) : null}
              </span>
              <span className="w-12 tabular-nums">{order}</span>
              <span className="text-white/70">{item}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

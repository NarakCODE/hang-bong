"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import type { LandingCopy, StoryId } from "@/components/marketing/landing-copy"
import {
  CourierLogo,
  motionVars,
  Photo,
} from "@/components/marketing/landing-parts"

type StoryCopy = LandingCopy["story"]

interface StoryStage {
  active: number
  prev: number | null
  direction: 1 | -1
  seq: number
}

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
  const [stage, setStage] = React.useState<StoryStage>({
    active: 0,
    prev: null,
    direction: 1,
    seq: 0,
  })
  const refs = React.useRef<(HTMLElement | null)[]>([])

  React.useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const next = refs.current.indexOf(entry.target as HTMLElement)
            if (next < 0) continue
            setStage((current) => {
              if (next === current.active) return current
              return {
                active: next,
                prev: current.active,
                direction: next > current.active ? 1 : -1,
                seq: current.seq + 1,
              }
            })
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
              "absolute inset-0 size-full transition-opacity duration-[280ms] ease-[var(--ease-out)] motion-reduce:duration-150",
              index === stage.active ? "opacity-100" : "opacity-0"
            )}
          />
        ))}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-t from-neutral-950/80 to-transparent to-40%"
        />
        <div className="absolute bottom-10 left-8 w-80">
          {stage.prev !== null ? (
            <div
              key={`exit-${stage.prev}-${stage.seq}`}
              aria-hidden="true"
              inert
              style={motionVars({
                "--exit-y": `${stage.direction * -8}px`,
                "--exit-dur": "180ms",
              })}
              onAnimationEnd={(event) => {
                if (event.target !== event.currentTarget) return
                const exitedSeq = stage.seq
                setStage((current) =>
                  current.seq === exitedSeq
                    ? { ...current, prev: null }
                    : current
                )
              }}
              className="landing-exit pointer-events-none absolute inset-x-0 bottom-0"
            >
              <StoryPiece id={copy.chapters[stage.prev]!.id} copy={copy} />
            </div>
          ) : null}
          <div
            key={
              stage.seq > 0 ? `enter-${stage.active}-${stage.seq}` : "initial"
            }
            style={
              stage.seq > 0
                ? motionVars({
                    "--enter-y": `${stage.direction * 10}px`,
                    "--enter-dur": "280ms",
                  })
                : undefined
            }
            className={stage.seq > 0 ? "landing-enter" : undefined}
          >
            <StoryPiece id={copy.chapters[stage.active]!.id} copy={copy} />
          </div>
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
  const [interacted, setInteracted] = React.useState(false)
  return (
    <ul className="-my-1">
      {rows.map(({ order, item }) => {
        const checked = done.includes(order)
        return (
          <li key={order}>
            <button
              type="button"
              aria-pressed={checked}
              onClick={() => {
                setInteracted(true)
                setDone((current) =>
                  checked
                    ? current.filter((entry) => entry !== order)
                    : [...current, order]
                )
              }}
              className="flex w-full items-center gap-3 rounded-lg py-2 text-start text-body-regular outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <span
                className={cx(
                  "flex size-5 shrink-0 items-center justify-center rounded-md ring-1 transition-colors duration-150 ease-[var(--ease-out)]",
                  checked ? "bg-accent-600 ring-accent-600" : "ring-white/35"
                )}
              >
                {checked ? (
                  <RiCheckLine
                    aria-hidden="true"
                    style={
                      interacted
                        ? motionVars({
                            "--bubble-dur": "150ms",
                            "--bubble-y": "0px",
                            "--bubble-scale": "0.75",
                          })
                        : undefined
                    }
                    className={cx(
                      "size-4 origin-center",
                      interacted && "landing-chat-bubble"
                    )}
                  />
                ) : null}
              </span>
              <span
                className={cx(
                  "w-12 tabular-nums transition-opacity duration-150 ease-[var(--ease-out)]",
                  checked && "opacity-65"
                )}
              >
                {order}
              </span>
              <span
                className={cx(
                  "transition-opacity duration-150 ease-[var(--ease-out)]",
                  checked ? "text-white/50" : "text-white/75"
                )}
              >
                {item}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

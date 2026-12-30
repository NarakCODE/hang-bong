"use client"

import * as React from "react"
import {
  RiMicLine,
  RiPauseFill,
  RiPlayFill,
  RiRefreshLine,
} from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import type { Locale } from "@/lib/hangbong-types"

const AUDIO_PLAY_EVENT = "hb-inbox-audio-play"
const PLAYBACK_RATES = [1, 1.5, 2] as const
const WAVEFORM_BAR_COUNT = 24

function buildWaveformHeights(seed: string): number[] {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < WAVEFORM_BAR_COUNT; i += 1) {
    hash ^= i + 17
    hash = Math.imul(hash, 16777619)
    const normalized = ((hash >>> 0) % 100) / 100
    // Shape with gentle rise in the middle and heights between 28% and 100%.
    const envelope = 0.72 + 0.28 * Math.sin((i / (WAVEFORM_BAR_COUNT - 1)) * Math.PI)
    const height = Math.round((28 + normalized * 72) * envelope)
    bars.push(Math.max(24, Math.min(100, height)))
  }
  return bars
}

function formatAudioSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00"
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

export interface AudioMessagePlayerProps {
  id: string
  src: string
  locale: Locale
  onSolid?: boolean
  className?: string
}

export function AudioMessagePlayer({
  id,
  src,
  locale,
  onSolid = false,
  className,
}: AudioMessagePlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  const [isPlaying, setIsPlaying] = React.useState(false)
  const [duration, setDuration] = React.useState<number>(0)
  const [currentTime, setCurrentTime] = React.useState<number>(0)
  const [rateIndex, setRateIndex] = React.useState<number>(0)
  const [hasError, setHasError] = React.useState(false)
  const [reloadNonce, setReloadNonce] = React.useState(0)

  const bars = React.useMemo(() => buildWaveformHeights(id), [id])
  const playbackRate = PLAYBACK_RATES[rateIndex] ?? 1
  const progress =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0

  React.useEffect(() => {
    const handleOtherPlay = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail
      if (detail !== id && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause()
      }
    }
    window.addEventListener(AUDIO_PLAY_EVENT, handleOtherPlay)
    return () => window.removeEventListener(AUDIO_PLAY_EVENT, handleOtherPlay)
  }, [id])

  const handleTogglePlay = async () => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: id }))
      el.playbackRate = playbackRate
      try {
        await el.play()
        setIsPlaying(true)
        setHasError(false)
      } catch {
        setIsPlaying(false)
      }
    } else {
      el.pause()
      setIsPlaying(false)
    }
  }

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current
    const next = Number(event.target.value)
    if (!el || !Number.isFinite(next)) return
    el.currentTime = next
    setCurrentTime(next)
  }

  const handleCycleRate = () => {
    const nextIndex = (rateIndex + 1) % PLAYBACK_RATES.length
    const nextRate = PLAYBACK_RATES[nextIndex] ?? 1
    setRateIndex(nextIndex)
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate
    }
  }

  const handleRetry = () => {
    setHasError(false)
    setCurrentTime(0)
    setDuration(0)
    setIsPlaying(false)
    setReloadNonce((n) => n + 1)
  }

  const effectiveSrc =
    reloadNonce > 0
      ? `${src}${src.includes("?") ? "&" : "?"}r=${reloadNonce}`
      : src

  if (hasError) {
    return (
      <div
        className={cx(
          "flex w-56 max-w-full items-center gap-2 px-1 py-0.5 sm:w-60",
          className
        )}
      >
        <RiMicLine
          className={cx(
            "size-4 shrink-0",
            onSolid ? "text-white opacity-80" : "text-text-tertiary"
          )}
          aria-hidden="true"
        />
        <span
          className={cx(
            "min-w-0 flex-1 truncate text-body-2-regular",
            locale === "km" && "leading-relaxed",
            onSolid ? "text-white opacity-90" : "text-text-secondary"
          )}
        >
          {locale === "km"
            ? "សារសំឡេងមិនអាចចាក់បាន"
            : "Voice message unavailable"}
        </span>
        <button
          type="button"
          onClick={handleRetry}
          aria-label={locale === "km" ? "សាកល្បងម្ដងទៀត" : "Retry audio"}
          className={cx(
            "inline-flex size-7 shrink-0 select-none items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            onSolid
              ? "bg-white/15 text-white hover:bg-white/25 focus-visible:outline-white/80"
              : "bg-background-secondary-default text-text-secondary hover:bg-background-secondary-hover focus-visible:outline-accent-500"
          )}
        >
          <RiRefreshLine className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    )
  }

  const playLabel = isPlaying
    ? locale === "km"
      ? "ផ្អាកសារសំឡេង"
      : "Pause voice message"
    : locale === "km"
      ? "ចាក់សារសំឡេង"
      : "Play voice message"

  const timeDisplay =
    duration > 0
      ? isPlaying || currentTime > 0
        ? `${formatAudioSeconds(currentTime)} / ${formatAudioSeconds(duration)}`
        : formatAudioSeconds(duration)
      : formatAudioSeconds(currentTime)

  return (
    <div
      className={cx(
        "flex w-56 max-w-full items-center gap-2.5 px-1 py-0.5 sm:w-64",
        className
      )}
    >
      <audio
        ref={audioRef}
        src={effectiveSrc}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDuration(d)
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDuration(d)
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime)
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false)
          setCurrentTime(0)
        }}
        onError={() => {
          setIsPlaying(false)
          setHasError(true)
        }}
      />

      <button
        type="button"
        onClick={() => void handleTogglePlay()}
        aria-label={playLabel}
        className={cx(
          "inline-flex size-9 shrink-0 select-none items-center justify-center rounded-full transition-[transform,background-color] duration-150 ease-[var(--ease-out)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none",
          onSolid
            ? "bg-white/20 text-white focus-visible:outline-white/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/30"
            : "bg-button-primary text-white focus-visible:outline-accent-500 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-button-primary-hover"
        )}
      >
        {isPlaying ? (
          <RiPauseFill className="size-4" aria-hidden="true" />
        ) : (
          <RiPlayFill className="size-4 translate-x-px" aria-hidden="true" />
        )}
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="relative flex h-6 w-full items-center gap-0.5">
          {bars.map((heightPct, idx) => {
            const barPos = (idx + 0.5) / bars.length
            const filled = progress > 0 && barPos <= progress
            return (
              <span
                key={idx}
                aria-hidden="true"
                style={{ height: `${heightPct}%` }}
                className={cx(
                  "flex-1 rounded-full transition-colors",
                  onSolid
                    ? filled
                      ? "bg-white"
                      : "bg-white/35"
                    : filled
                      ? "bg-button-primary"
                      : "bg-background-secondary-hover"
                )}
              />
            )
          })}
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : 1}
            step={0.1}
            value={duration > 0 ? Math.min(currentTime, duration) : 0}
            onChange={handleSeek}
            disabled={duration <= 0}
            aria-label={
              locale === "km"
                ? "រំកិលទីតាំងសារសំឡេង"
                : "Seek voice message"
            }
            className="absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            className={cx(
              "inline-flex items-center gap-1 text-caption-1-regular tabular-nums",
              onSolid ? "text-white opacity-80" : "text-text-tertiary"
            )}
          >
            <RiMicLine className="size-3 shrink-0" aria-hidden="true" />
            <span>{timeDisplay}</span>
          </span>

          <button
            type="button"
            onClick={handleCycleRate}
            aria-label={
              locale === "km"
                ? `ល្បឿនចាក់ ${playbackRate}x`
                : `Playback speed ${playbackRate}x`
            }
            className={cx(
              "select-none rounded-full px-1.5 py-0.5 text-caption-2-medium tabular-nums transition-[transform,background-color] duration-150 ease-[var(--ease-out)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 motion-reduce:transition-none",
              onSolid
                ? "bg-white/15 text-white focus-visible:outline-white/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/25"
                : "bg-background-secondary-default text-text-secondary focus-visible:outline-accent-500 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-secondary-hover"
            )}
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </div>
  )
}

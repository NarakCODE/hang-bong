import { HangBongLogo } from "@/components/brand/hangbong-logo"

import {
  FullForm,
  HomeLink,
  Notice,
  ScreenHint,
  screenTitle,
  ThemeButton,
  useAuthFlow,
  type Screen,
} from "./flow"
import type { VariantProps } from "../harness/harness"

function line(screen: Screen) {
  if (screen === "signin") return "See what sold while you were closed."
  if (screen.startsWith("signup")) return "Your shop could be open tonight."
  return "Lost the key? We'll cut you a new one."
}

/** One photograph fills the screen. The form is a panel in front of it. */
export function EveningAuth(props: VariantProps) {
  const flow = useAuthFlow()
  return (
    <div className="relative flex min-h-dvh flex-col bg-neutral-950 lg:flex-row lg:justify-end lg:p-4">
      <div className="absolute inset-x-0 top-0 h-[44svh] overflow-hidden lg:inset-0 lg:h-auto">
        <img
          src="img/shophouse.jpg"
          alt=""
          className="size-full object-cover object-[50%_72%]"
        />
        <div aria-hidden className="absolute inset-0 bg-linear-to-t from-neutral-950/85 via-neutral-950/25 to-neutral-950/45" />
      </div>

      <div className="relative flex h-[34svh] min-h-52 flex-col justify-between px-5 pt-5 pb-6 text-white lg:h-auto lg:min-h-0 lg:flex-1 lg:p-8 lg:pb-20">
        <HomeLink className="self-start">
          <HangBongLogo className="text-white dark:text-white" />
        </HomeLink>
        <p
          key={line(flow.screen)}
          className="hb-in max-w-2xl text-[clamp(1.75rem,5vw,4.25rem)] leading-[1.05] font-medium tracking-[-0.03em] text-balance"
        >
          {line(flow.screen)}
        </p>
      </div>

      <main
        aria-label={screenTitle(flow.screen)}
        className="relative flex flex-1 flex-col rounded-t-3xl bg-background-full px-5 pt-4 pb-24 text-text-primary sm:px-10 lg:w-[460px] lg:flex-none lg:rounded-3xl lg:pb-6"
      >
        <div className="flex justify-end">
          <ThemeButton {...props} />
        </div>
        <div key={flow.screen} className="hb-in mx-auto w-full max-w-sm pt-2 pb-4 lg:pt-[13svh] lg:pb-8">
          <h1 className="text-title-1-semibold tracking-tight">{screenTitle(flow.screen)}</h1>
          <p className="mt-1.5 text-headline-regular text-text-secondary">
            <ScreenHint flow={flow} />
          </p>
          <Notice flow={flow} className="mt-4" />
          <div className="mt-6">
            <FullForm flow={flow} />
          </div>
        </div>
      </main>
    </div>
  )
}

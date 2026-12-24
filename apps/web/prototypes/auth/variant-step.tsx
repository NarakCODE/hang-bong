import * as React from "react"
import { RiArrowLeftLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Divider } from "@workspace/ui/components/base/divider/divider"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

import {
  EmailInput,
  HomeLink,
  isCode,
  isEmail,
  isEntry,
  isNewPassword,
  LaterScreen,
  NameInput,
  Notice,
  PasswordInput,
  ScreenHint,
  screenTitle,
  Social,
  SwitchLine,
  TextButton,
  ThemeButton,
  useAuthFlow,
} from "./flow"
import type { VariantProps } from "../harness/harness"

/** Nothing but the next question. Telegram and Google come first. */
export function StepAuth(props: VariantProps) {
  const flow = useAuthFlow()
  const { screen, values } = flow
  /** Sign-in and sign-up each split their fields over two steps. */
  const [second, setSecond] = React.useState(false)
  const [back, setBack] = React.useState(false)
  const entry = isEntry(screen)
  const step = !entry ? 0 : second ? 2 : 1

  // A new screen starts at its first question.
  const [lastScreen, setLastScreen] = React.useState(screen)
  if (lastScreen !== screen) {
    setLastScreen(screen)
    setSecond(false)
    setBack(false)
  }

  function toSecond(event: React.FormEvent) {
    event.preventDefault()
    if (!isEmail(values.email)) {
      flow.setErrors({
        email: values.email.trim() ? "Enter a valid work email address." : "Enter your work email.",
      })
      return
    }
    setBack(false)
    setSecond(true)
  }

  function goBack() {
    if (second) {
      flow.setErrors({})
      setBack(true)
      setSecond(false)
    } else if (screen.startsWith("signup")) flow.go("signup")
    else flow.go("signin")
  }

  const progress = screen.startsWith("signup")
    ? isNewPassword(screen) ? 4 : isCode(screen) ? 3 : second ? 2 : 1
    : 0
  const showBack = second || !entry

  const title =
    step === 1
      ? screen === "signin" ? "Welcome back" : "Open your shop"
      : step === 2
        ? screen === "signin" ? "Your password" : "What's your name?"
        : screenTitle(screen)

  return (
    <div className="flex min-h-dvh flex-col bg-background-full text-text-primary">
      <header className="grid h-18 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
        <div>
          {showBack ? (
            <Button variant="ghost" iconOnly leadingIcon={RiArrowLeftLine} aria-label="Back" onClick={goBack} />
          ) : null}
        </div>
        <HomeLink>
          <HangBongLogo />
        </HomeLink>
        <div className="flex justify-end">
          <ThemeButton {...props} />
        </div>
      </header>

      <main aria-label={title} className="mx-auto flex w-full max-w-[360px] flex-1 flex-col px-5 pt-[max(1.5rem,13svh)] pb-28 sm:px-0">
        <div className="h-7">
          {progress ? (
            <div role="progressbar" aria-label="Sign-up progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={progress} className="flex gap-1.5">
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className="h-1 flex-1 overflow-hidden rounded-full bg-background-tertiary-default">
                  <span
                    className="block size-full origin-left rounded-full bg-accent-600 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                    style={{ transform: `scaleX(${n <= progress ? 1 : 0})` }}
                  />
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div
          key={`${screen}-${step}`}
          className="hb-step"
          style={{ "--dir": back ? -1 : 1 } as React.CSSProperties}
        >
          <h1 className="text-display-4-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-headline-regular text-text-secondary">
            {step === 2 ? (
              <>
                <span className="wrap-anywhere text-text-primary">{values.email}</span>{" "}
                <TextButton className="text-headline-regular text-accent-600 hover:text-accent-700" onClick={goBack}>
                  Change
                </TextButton>
              </>
            ) : (
              <ScreenHint flow={flow} />
            )}
          </p>
          <Notice flow={flow} className="mt-4" />

          <div className="mt-7">
            {step === 1 ? (
              <>
                <div className="flex flex-col gap-2.5">
                  <Social full />
                </div>
                <Divider className="my-5" contentClassName="text-body-regular">or use email</Divider>
                <form noValidate onSubmit={toSecond} className="flex flex-col gap-4">
                  <EmailInput flow={flow} autoFocus={back} />
                  <Button type="submit" className="w-full">Continue</Button>
                </form>
              </>
            ) : null}
            {step === 2 ? (
              <form noValidate onSubmit={flow.submit} className="flex flex-col gap-4">
                {screen === "signin" ? <PasswordInput flow={flow} autoFocus /> : <NameInput flow={flow} autoFocus />}
                <LoadingButton type="submit" isLoading={flow.pending} className="w-full">
                  {screen === "signin" ? "Sign in" : "Send verification code"}
                </LoadingButton>
              </form>
            ) : null}
            {screen === "forgot" ? (
              <form noValidate onSubmit={flow.submit} className="flex flex-col gap-4">
                <EmailInput flow={flow} autoFocus />
                <LoadingButton type="submit" isLoading={flow.pending} className="w-full">
                  Send verification code
                </LoadingButton>
              </form>
            ) : null}
            {step === 0 && screen !== "forgot" ? <LaterScreen flow={flow} /> : null}
          </div>
          {step === 1 ? <SwitchLine flow={flow} className="mt-7 text-center" /> : null}
        </div>
      </main>
    </div>
  )
}

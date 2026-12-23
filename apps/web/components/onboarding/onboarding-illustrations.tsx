"use client"

import type { Icon } from "wobli"
import cartAdd from "wobli/icons/cart-add"
import chatbotReplies from "wobli/icons/chatbot-replies"
import loginSuccess from "wobli/icons/login-success"
import pickInterests from "wobli/icons/pick-interests"
import setupComplete from "wobli/icons/setup-complete"

import { WobliSticker } from "@/components/brand/wobli-sticker"

export type OnboardingIllustrationKind =
  "password" | "store" | "business_type" | "bot" | "ready"

const ONBOARDING_WOBLI_ICONS: Record<
  OnboardingIllustrationKind,
  { icon: Icon; label: string; loop: boolean }
> = {
  password: {
    icon: loginSuccess,
    label: "Create account password",
    loop: true,
  },
  store: { icon: cartAdd, label: "Store setup", loop: true },
  business_type: {
    icon: pickInterests,
    label: "Choose what your store sells",
    loop: true,
  },
  bot: { icon: chatbotReplies, label: "Connect Telegram bot", loop: true },
  ready: { icon: setupComplete, label: "Setup complete", loop: false },
}

export interface OnboardingIllustrationProps {
  kind: OnboardingIllustrationKind
  className?: string
}

export function OnboardingIllustration({
  kind,
  className,
}: OnboardingIllustrationProps) {
  const { icon, label, loop } = ONBOARDING_WOBLI_ICONS[kind]
  return (
    <WobliSticker
      icon={icon}
      label={label}
      loop={loop}
      replayOnHover
      className={className}
    />
  )
}

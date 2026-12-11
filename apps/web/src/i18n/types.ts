import type commonEn from "../../messages/en/common.json"
import type { AppLocale } from "./config"

export type HangBongMessages = typeof commonEn

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale
    Messages: HangBongMessages
  }
}

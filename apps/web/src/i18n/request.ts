import { cookies } from "next/headers"
import { getRequestConfig } from "next-intl/server"

import { LOCALE_COOKIE_NAME, resolveSupportedLocale } from "./config"
import { loadLocaleMessages } from "./load-messages"

export default getRequestConfig(async () => {
  const cookieStore = await cookies()
  const locale = resolveSupportedLocale(
    cookieStore.get(LOCALE_COOKIE_NAME)?.value
  )
  const messages = loadLocaleMessages(locale)

  return {
    locale,
    messages,
    timeZone: "Asia/Phnom_Penh",
  }
})

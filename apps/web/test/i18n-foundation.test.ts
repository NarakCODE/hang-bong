import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { NextIntlClientProvider, useTranslations } from "next-intl"

import {
  applyLocaleToDocument,
  DEFAULT_LOCALE,
  resolveSupportedLocale,
} from "@/src/i18n/config"
import {
  loadLocaleMessages,
  mergeFlatFeatureMessages,
} from "@/src/i18n/load-messages"

function CommonLabelProbe() {
  const t = useTranslations()
  return React.createElement("span", null, `${t("common_save")}:${t("common_cancel")}`)
}

test("i18n config resolves supported locales and preserves root theme classes", () => {
  assert.equal(resolveSupportedLocale(undefined), DEFAULT_LOCALE)
  assert.equal(resolveSupportedLocale("fr"), "en")
  assert.equal(resolveSupportedLocale(" KM "), "km")

  const htmlClasses = new Set<string>(["antialiased", "dark", "glass"])
  const bodyClasses = new Set<string>()
  const mockRoot = {
    lang: "en",
    classList: htmlClasses,
  } as unknown as HTMLElement
  const mockBody = {
    classList: {
      toggle: (token: string, force?: boolean) => {
        if (force) bodyClasses.add(token)
        else bodyClasses.delete(token)
        return Boolean(force)
      },
    },
  } as unknown as HTMLElement

  applyLocaleToDocument("km", mockRoot, mockBody)
  assert.equal(mockRoot.lang, "km")
  assert.equal(bodyClasses.has("leading-relaxed"), true)
  assert.equal(htmlClasses.has("dark"), true)
  assert.equal(htmlClasses.has("glass"), true)

  applyLocaleToDocument("en", mockRoot, mockBody)
  assert.equal(mockRoot.lang, "en")
  assert.equal(bodyClasses.has("leading-relaxed"), false)
  assert.equal(htmlClasses.has("dark"), true)
})

test("flat feature loader merges locales cleanly and rejects duplicate or nested keys", () => {
  const en = loadLocaleMessages("en")
  const km = loadLocaleMessages("km")

  assert.equal(en.common_save, "Save")
  assert.equal(km.common_save, "រក្សាទុក")

  assert.throws(
    () =>
      mergeFlatFeatureMessages(
        [
          { fileName: "en/a.json", messages: { common_save: "Save" } },
          { fileName: "en/b.json", messages: { common_save: "Store" } },
        ],
        { strict: true }
      ),
    /Duplicate message key/
  )

  assert.throws(
    () =>
      mergeFlatFeatureMessages(
        [{ fileName: "en/bad.json", messages: { "bad.key": "No dots" } }],
        { strict: true }
      ),
    /must not contain dots/
  )

  const html = renderToStaticMarkup(
    React.createElement(NextIntlClientProvider, {
      locale: "km",
      messages: km,
      timeZone: "Asia/Phnom_Penh",
      children: React.createElement(CommonLabelProbe),
    })
  )
  assert.match(html, /រក្សាទុក:បោះបង់/)
})

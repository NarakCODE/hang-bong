import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { DEFAULT_LOCALE, type AppLocale } from "./config"

export type FlatMessageMap = Record<string, string>

export interface FeatureMessageModule {
  fileName: string
  messages: unknown
}

export function mergeFlatFeatureMessages(
  modules: readonly FeatureMessageModule[],
  options?: { strict?: boolean }
): FlatMessageMap {
  const strict = options?.strict ?? process.env.NODE_ENV !== "production"
  const merged: FlatMessageMap = {}

  for (const mod of modules) {
    if (
      typeof mod.messages !== "object" ||
      mod.messages === null ||
      Array.isArray(mod.messages)
    ) {
      if (strict) {
        throw new Error(
          `Message file "${mod.fileName}" must export a flat JSON object.`
        )
      }
      continue
    }

    for (const [key, value] of Object.entries(mod.messages)) {
      if (strict && key.includes(".")) {
        throw new Error(
          `Message key "${key}" in "${mod.fileName}" must not contain dots.`
        )
      }
      if (strict && typeof value !== "string") {
        throw new Error(
          `Message key "${key}" in "${mod.fileName}" must be a flat string value.`
        )
      }
      if (Object.prototype.hasOwnProperty.call(merged, key)) {
        if (strict) {
          throw new Error(
            `Duplicate message key "${key}" found in "${mod.fileName}".`
          )
        }
      }
      if (typeof value === "string") {
        merged[key] = value
      }
    }
  }

  return merged
}

export function resolveMessagesDir(): string {
  const candidates = [
    path.join(process.cwd(), "messages"),
    path.join(process.cwd(), "apps", "web", "messages"),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../messages"),
  ]
  for (const candidate of candidates) {
    if (
      fs.existsSync(/*turbopackIgnore: true*/ candidate) &&
      fs.statSync(/*turbopackIgnore: true*/ candidate).isDirectory()
    ) {
      return candidate
    }
  }
  return candidates[0]!
}

function readLocaleFeatureModules(
  messagesRoot: string,
  locale: string
): FeatureMessageModule[] {
  const localeDir = path.join(messagesRoot, locale)
  if (!fs.existsSync(localeDir) || !fs.statSync(localeDir).isDirectory()) {
    return []
  }

  const fileNames = fs
    .readdirSync(localeDir)
    .filter((name) => name.endsWith(".json"))
    .sort()

  return fileNames.map((fileName) => {
    const raw = fs.readFileSync(path.join(localeDir, fileName), "utf8")
    return {
      fileName: `${locale}/${fileName}`,
      messages: JSON.parse(raw) as unknown,
    }
  })
}

export function loadLocaleMessages(
  locale: AppLocale,
  messagesRoot: string = resolveMessagesDir()
): FlatMessageMap {
  const defaultModules = readLocaleFeatureModules(messagesRoot, DEFAULT_LOCALE)
  const fallbackMessages = mergeFlatFeatureMessages(defaultModules)

  if (locale === DEFAULT_LOCALE) {
    return fallbackMessages
  }

  const localeModules = readLocaleFeatureModules(messagesRoot, locale)
  const localeMessages = mergeFlatFeatureMessages(localeModules)
  return {
    ...fallbackMessages,
    ...localeMessages,
  }
}

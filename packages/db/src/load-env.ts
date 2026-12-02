import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

function parseEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith("#")) return null
  const normalized = trimmed.startsWith("export ")
    ? trimmed.slice("export ".length).trimStart()
    : trimmed
  const separator = normalized.indexOf("=")
  if (separator <= 0) return null

  const key = normalized.slice(0, separator).trim()
  if (!key) return null

  let value = normalized.slice(separator + 1).trim()
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1)
  }

  return [key, value]
}

function applyEnvFile(
  filePath: string,
  targetEnv: Record<string, string | undefined>
): void {
  const text = readFileSync(filePath, "utf8")
  for (const line of text.split(/\r?\n/)) {
    const entry = parseEnvLine(line)
    if (!entry) continue
    const [key, value] = entry
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value
    }
  }
}

/** Walks up from `startDir` to locate the monorepo root containing `pnpm-workspace.yaml` or `turbo.json`. */
export function findMonorepoRoot(startDir = process.cwd()): string | null {
  let current = path.resolve(startDir)
  for (let depth = 0; depth < 6; depth += 1) {
    if (
      existsSync(path.join(current, "pnpm-workspace.yaml")) ||
      existsSync(path.join(current, "turbo.json"))
    ) {
      return current
    }
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return null
}

/**
 * Loads monorepo root `.env*` defaults into `targetEnv` without overwriting variables
 * already provided by the host environment.
 */
export function loadRootEnv(options?: {
  cwd?: string
  targetEnv?: Record<string, string | undefined>
}): void {
  const cwd = options?.cwd ?? process.cwd()
  const targetEnv = options?.targetEnv ?? process.env
  const rootDir =
    findMonorepoRoot(cwd) ??
    findMonorepoRoot(path.dirname(fileURLToPath(import.meta.url)))
  if (!rootDir) return

  const envName = targetEnv.NODE_ENV || "development"
  const candidates = [
    `.env.${envName}.local`,
    ...(envName === "test" ? [] : [".env.local"]),
    `.env.${envName}`,
    ".env",
  ]

  for (const filename of candidates) {
    const filePath = path.join(rootDir, filename)
    if (existsSync(filePath)) {
      applyEnvFile(filePath, targetEnv)
    }
  }
}

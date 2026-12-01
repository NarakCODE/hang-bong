import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

import { loadRootEnv } from "@/lib/load-root-env"

test("loadRootEnv loads monorepo root .env files with precedence without overriding existing vars", () => {
  const rootDir = mkdtempSync(path.join(tmpdir(), "hb-env-test-"))
  const webDir = path.join(rootDir, "apps", "web")
  mkdirSync(webDir, { recursive: true })
  writeFileSync(path.join(rootDir, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n")
  writeFileSync(
    path.join(rootDir, ".env"),
    [
      "# comment",
      "API_PUBLIC_URL=https://from-root-env.example.com",
      'QUOTED_VALUE="hello world"',
      "EXISTING_KEY=from-root-env",
    ].join("\r\n")
  )
  writeFileSync(
    path.join(rootDir, ".env.local"),
    "LOCAL_ONLY=from-root-local\nAPI_PUBLIC_URL=https://from-root-local.example.com\n"
  )

  const targetEnv: Record<string, string | undefined> = {
    NODE_ENV: "development",
    EXISTING_KEY: "already-set-in-app",
  }

  try {
    loadRootEnv({ cwd: webDir, targetEnv })
    assert.equal(
      targetEnv.API_PUBLIC_URL,
      "https://from-root-local.example.com"
    )
    assert.equal(targetEnv.LOCAL_ONLY, "from-root-local")
    assert.equal(targetEnv.QUOTED_VALUE, "hello world")
    assert.equal(targetEnv.EXISTING_KEY, "already-set-in-app")
  } finally {
    rmSync(rootDir, { recursive: true, force: true })
  }
})

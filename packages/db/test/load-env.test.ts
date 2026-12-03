import assert from "node:assert/strict"
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import { findMonorepoRoot, loadRootEnv } from "../src/load-env.js"

function withTempMonorepo(
  fn: (ctx: { rootDir: string; pkgDir: string }) => void
): void {
  const rootDir = mkdtempSync(path.join(tmpdir(), "hb-db-env-test-"))
  const pkgDir = path.join(rootDir, "packages", "db")
  mkdirSync(pkgDir, { recursive: true })
  writeFileSync(path.join(rootDir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n")
  try {
    fn({ rootDir, pkgDir })
  } finally {
    rmSync(rootDir, { recursive: true, force: true })
  }
}

describe("findMonorepoRoot", () => {
  it("finds pnpm-workspace.yaml or turbo.json walking up to 6 levels", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "hb-db-root-test-"))
    try {
      const nestedDir = path.join(rootDir, "a", "b", "c", "d", "e")
      mkdirSync(nestedDir, { recursive: true })
      writeFileSync(path.join(rootDir, "turbo.json"), "{}\n")

      assert.equal(findMonorepoRoot(nestedDir), rootDir)

      const tooDeepDir = path.join(nestedDir, "f")
      mkdirSync(tooDeepDir, { recursive: true })
      assert.equal(findMonorepoRoot(tooDeepDir), null)
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})

describe("loadRootEnv", () => {
  it("loads .env* files in full precedence order without overwriting host env", () => {
    withTempMonorepo(({ rootDir, pkgDir }) => {
      writeFileSync(
        path.join(rootDir, ".env"),
        [
          "HOST_SET=from-env",
          "EMPTY_HOST=should-not-overwrite",
          "ENV_LOCAL_MODE=from-env",
          "LOCAL_OVERRIDE=from-env",
          "ENV_OVERRIDE=from-env",
          "BASE_ONLY=from-env",
        ].join("\n")
      )
      writeFileSync(
        path.join(rootDir, ".env.development"),
        [
          "HOST_SET=from-env-dev",
          "ENV_LOCAL_MODE=from-env-dev",
          "LOCAL_OVERRIDE=from-env-dev",
          "ENV_OVERRIDE=from-env-dev",
        ].join("\n")
      )
      writeFileSync(
        path.join(rootDir, ".env.local"),
        [
          "HOST_SET=from-local",
          "ENV_LOCAL_MODE=from-local",
          "LOCAL_OVERRIDE=from-local",
        ].join("\n")
      )
      writeFileSync(
        path.join(rootDir, ".env.development.local"),
        ["HOST_SET=from-dev-local", "ENV_LOCAL_MODE=from-dev-local"].join("\n")
      )

      const targetEnv: Record<string, string | undefined> = {
        NODE_ENV: "development",
        HOST_SET: "from-host",
        EMPTY_HOST: "",
      }

      loadRootEnv({ cwd: pkgDir, targetEnv })

      assert.equal(targetEnv.HOST_SET, "from-host")
      assert.equal(targetEnv.EMPTY_HOST, "")
      assert.equal(targetEnv.ENV_LOCAL_MODE, "from-dev-local")
      assert.equal(targetEnv.LOCAL_OVERRIDE, "from-local")
      assert.equal(targetEnv.ENV_OVERRIDE, "from-env-dev")
      assert.equal(targetEnv.BASE_ONLY, "from-env")
    })
  })

  it("skips .env.local when NODE_ENV=test", () => {
    withTempMonorepo(({ rootDir, pkgDir }) => {
      writeFileSync(
        path.join(rootDir, ".env"),
        "SHARED=from-env\nBASE_ONLY=from-env\n"
      )
      writeFileSync(
        path.join(rootDir, ".env.test"),
        "SHARED=from-env-test\nTEST_ONLY=from-env-test\n"
      )
      writeFileSync(
        path.join(rootDir, ".env.local"),
        "SHARED=from-local\nLOCAL_ONLY=from-local\n"
      )
      writeFileSync(
        path.join(rootDir, ".env.test.local"),
        "TEST_LOCAL_ONLY=from-test-local\n"
      )

      const targetEnv: Record<string, string | undefined> = {
        NODE_ENV: "test",
      }

      loadRootEnv({ cwd: pkgDir, targetEnv })

      assert.equal(targetEnv.TEST_LOCAL_ONLY, "from-test-local")
      assert.equal(targetEnv.SHARED, "from-env-test")
      assert.equal(targetEnv.TEST_ONLY, "from-env-test")
      assert.equal(targetEnv.BASE_ONLY, "from-env")
      assert.equal(targetEnv.LOCAL_ONLY, undefined)
    })
  })

  it("supports CRLF line endings, comments, export prefix, and single/double quotes", () => {
    withTempMonorepo(({ rootDir, pkgDir }) => {
      writeFileSync(
        path.join(rootDir, ".env"),
        [
          "# full-line comment",
          "   # indented comment",
          "",
          "export EXPORTED_PLAIN=alpha",
          'export   EXPORTED_DOUBLE="hello world"',
          "SINGLE_QUOTED='single value'",
          'DOUBLE_QUOTED="double value"',
          "UNMATCHED_QUOTE=\"keep-leading",
          "NO_EQUALS_LINE",
          "=missing-key",
        ].join("\r\n")
      )

      const targetEnv: Record<string, string | undefined> = {}
      loadRootEnv({ cwd: pkgDir, targetEnv })

      assert.equal(targetEnv.EXPORTED_PLAIN, "alpha")
      assert.equal(targetEnv.EXPORTED_DOUBLE, "hello world")
      assert.equal(targetEnv.SINGLE_QUOTED, "single value")
      assert.equal(targetEnv.DOUBLE_QUOTED, "double value")
      assert.equal(targetEnv.UNMATCHED_QUOTE, '"keep-leading')
      assert.equal(Object.hasOwn(targetEnv, "NO_EQUALS_LINE"), false)
      assert.equal(Object.hasOwn(targetEnv, ""), false)
    })
  })

  it("falls back to module monorepo root when cwd is outside the monorepo", () => {
    const outsideDir = mkdtempSync(path.join(tmpdir(), "hb-db-outside-"))
    try {
      assert.equal(findMonorepoRoot(outsideDir), null)
      const repoRoot = findMonorepoRoot(path.dirname(fileURLToPath(import.meta.url)))
      assert.notEqual(repoRoot, null)

      const targetEnv: Record<string, string | undefined> = {
        NODE_ENV: "test",
      }
      loadRootEnv({ cwd: outsideDir, targetEnv })

      const hasRootEnvFile =
        repoRoot !== null &&
        [".env.test.local", ".env.test", ".env"].some((filename) =>
          existsSync(path.join(repoRoot, filename))
        )
      if (hasRootEnvFile) {
        assert.ok(Object.keys(targetEnv).length > 1)
      }
    } finally {
      rmSync(outsideDir, { recursive: true, force: true })
    }
  })
})

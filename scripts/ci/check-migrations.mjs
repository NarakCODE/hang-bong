#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

const DRIZZLE_DIR = resolve(process.cwd(), "packages/db/drizzle")
const JOURNAL_PATH = resolve(DRIZZLE_DIR, "meta/_journal.json")

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--.*$/gm, " ")
}

function findDestructiveStatements(sql) {
  const clean = stripSqlComments(sql)
  const statements = clean
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)

  const findings = []
  for (const stmt of statements) {
    if (/\bDROP\s+TABLE\b/i.test(stmt)) {
      findings.push("DROP TABLE detected")
    }
    if (/\bDROP\s+COLUMN\b/i.test(stmt)) {
      findings.push("DROP COLUMN detected")
    }
    if (/\bTRUNCATE\b/i.test(stmt)) {
      findings.push("TRUNCATE detected")
    }
    if (
      /\bALTER\s+TABLE\b[\s\S]*?\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/i.test(stmt)
    ) {
      findings.push("ALTER COLUMN ... TYPE detected")
    }
    if (
      /\bADD\s+COLUMN\b/i.test(stmt) &&
      /\bNOT\s+NULL\b/i.test(stmt) &&
      !/\bDEFAULT\b/i.test(stmt)
    ) {
      findings.push("ADD COLUMN ... NOT NULL without DEFAULT detected")
    }
  }
  return findings
}

function getChangedSqlFiles(baseRef) {
  try {
    const out = execFileSync(
      "git",
      [
        "diff",
        "--name-only",
        "--diff-filter=AM",
        `${baseRef}...HEAD`,
        "--",
        "packages/db/drizzle",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    )
    return out
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.endsWith(".sql"))
      .map((line) => resolve(process.cwd(), line))
  } catch {
    return []
  }
}

function main() {
  const args = process.argv.slice(2)
  const checkSqlAll = args.includes("--check-sql-all")
  const explicitFiles = args
    .filter((arg) => !arg.startsWith("--"))
    .map((arg) => resolve(process.cwd(), arg))

  if (!existsSync(JOURNAL_PATH)) {
    console.error(`check-migrations: missing journal at ${JOURNAL_PATH}`)
    process.exit(1)
  }

  const journal = JSON.parse(readFileSync(JOURNAL_PATH, "utf8"))
  const entries = Array.isArray(journal.entries) ? journal.entries : []
  const sqlFiles = readdirSync(DRIZZLE_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()

  const errors = []
  const expectedTags = new Set()

  entries.forEach((entry, index) => {
    if (entry.idx !== index) {
      errors.push(
        `Journal idx mismatch at position ${index}: expected ${index}, got ${entry.idx} (${entry.tag})`
      )
    }
    const fileName = `${entry.tag}.sql`
    expectedTags.add(fileName)
    if (!existsSync(resolve(DRIZZLE_DIR, fileName))) {
      errors.push(`Journal entry "${entry.tag}" is missing SQL file ${fileName}`)
    }
  })

  for (const fileName of sqlFiles) {
    if (!expectedTags.has(fileName)) {
      errors.push(`Unregistered SQL migration file not in _journal.json: ${fileName}`)
    }
  }

  let filesToScan = []
  if (checkSqlAll) {
    filesToScan = sqlFiles.map((name) => resolve(DRIZZLE_DIR, name))
  } else if (explicitFiles.length > 0) {
    filesToScan = explicitFiles
  } else if (process.env.CHANGED_MIGRATIONS?.trim()) {
    filesToScan = process.env.CHANGED_MIGRATIONS.split(/[\s,]+/)
      .map((p) => p.trim())
      .filter((p) => p.endsWith(".sql"))
      .map((p) => resolve(process.cwd(), p))
  } else if (process.env.BASE_REF?.trim()) {
    filesToScan = getChangedSqlFiles(process.env.BASE_REF.trim())
  }

  const allowDestructive = process.env.ALLOW_DESTRUCTIVE_MIGRATION === "true"
  const destructiveHits = []

  for (const filePath of filesToScan) {
    if (!existsSync(filePath)) continue
    const content = readFileSync(filePath, "utf8")
    const findings = findDestructiveStatements(content)
    for (const reason of findings) {
      destructiveHits.push({ filePath, reason })
    }
  }

  if (destructiveHits.length > 0 && !allowDestructive) {
    for (const hit of destructiveHits) {
      errors.push(
        `${hit.filePath}: ${hit.reason} (use expand-and-contract or label PR "allow-destructive-migration")`
      )
    }
  }

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`check-migrations: ERROR: ${err}`)
    }
    process.exit(1)
  }

  console.log(
    `check-migrations: OK (${entries.length} journal entries, ${sqlFiles.length} SQL files, ${filesToScan.length} scanned for destructive DDL)`
  )
}

main()

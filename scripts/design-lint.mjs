#!/usr/bin/env node
/**
 * Standalone zero-dependency design-rule linter for HangBong.
 * Enforces machine-checkable rules from DESIGN.md across apps/web/**
 * (exempting upstream packages/ui/** primitives).
 *
 * Usage:
 *   pnpm lint:design
 *   node scripts/design-lint.mjs [paths...]
 *   node scripts/design-lint.mjs --strict [paths...]
 *   node scripts/design-lint.mjs --css [paths...]
 *   node scripts/design-lint.mjs --stdin [--filename=apps/web/test.tsx]
 */

import fs from "node:fs"
import path from "node:path"
import process from "node:process"

const ROOT_DIR = process.cwd()
const DEFAULT_TARGET = "apps/web"
const IGNORED_DIRS = new Set([
  "node_modules",
  ".next",
  ".turbo",
  "dist",
  "out",
  "build",
  "coverage",
  // Upstream Panelo registry source. It keeps its own type scale and motion.
  "panelo-ui",
])
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"])

const FLOATING_OVERLAY_TAGS = new Set([
  "SheetContent",
  "DialogContent",
  "PopoverContent",
  "DropdownMenuContent",
  "ContextMenuContent",
  "HoverCardContent",
  "TooltipContent",
  "DrawerContent",
  "Combobox.Content",
  "SelectContent",
  "Toast",
  "ToastContent",
])

/**
 * Replaces comments with spaces while preserving line breaks and string contents,
 * so regex matches report exact original line and column numbers.
 */
function stripCommentsPreserveLines(source) {
  const out = []
  let i = 0
  const len = source.length
  let state = "code" // code | single | double | template | lineComment | blockComment

  while (i < len) {
    const ch = source[i]
    const next = source[i + 1]

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "lineComment"
        out.push("  ")
        i += 2
        continue
      }
      if (ch === "/" && next === "*") {
        state = "blockComment"
        out.push("  ")
        i += 2
        continue
      }
      if (ch === "'") state = "single"
      else if (ch === '"') state = "double"
      else if (ch === "`") state = "template"
      out.push(ch)
      i += 1
    } else if (state === "lineComment") {
      if (ch === "\n") {
        state = "code"
        out.push("\n")
      } else {
        out.push(" ")
      }
      i += 1
    } else if (state === "blockComment") {
      if (ch === "*" && next === "/") {
        state = "code"
        out.push("  ")
        i += 2
      } else {
        out.push(ch === "\n" ? "\n" : " ")
        i += 1
      }
    } else if (state === "single" || state === "double" || state === "template") {
      out.push(ch)
      if (ch === "\\" && i + 1 < len) {
        out.push(next)
        i += 2
        continue
      }
      if (
        (state === "single" && ch === "'") ||
        (state === "double" && ch === '"') ||
        (state === "template" && ch === "`")
      ) {
        state = "code"
      }
      i += 1
    }
  }

  return out.join("")
}

/** Computes 1-based line and column for a character offset. */
function offsetToLineCol(source, offset) {
  let line = 1
  let lastNewline = -1
  for (let i = 0; i < offset; i += 1) {
    if (source[i] === "\n") {
      line += 1
      lastNewline = i
    }
  }
  return { line, col: offset - lastNewline }
}

/**
 * Extracts spans that represent UI style contexts:
 * - className="..." / className={...}
 * - style={{ ... }}
 * - cn(...) / cva(...)
 */
function extractStyleContexts(clean) {
  const contexts = []

  // Helper to find matching balanced delimiter starting at openIdx
  function findBalancedEnd(startIdx, openCh, closeCh) {
    let depth = 0
    let quote = null
    for (let i = startIdx; i < clean.length; i += 1) {
      const ch = clean[i]
      if (quote) {
        if (ch === "\\") {
          i += 1
          continue
        }
        if (ch === quote) quote = null
        continue
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch
        continue
      }
      if (ch === openCh) depth += 1
      else if (ch === closeCh) {
        depth -= 1
        if (depth === 0) return i
      }
    }
    return clean.length - 1
  }

  // Find enclosing JSX tag name before an attribute offset, if any
  function findEnclosingJsxTag(attrOffset) {
    // Walk backwards to the nearest unclosed '<TagName'
    let depth = 0
    let quote = null
    for (let i = attrOffset - 1; i >= 0; i -= 1) {
      const ch = clean[i]
      if (quote) {
        if (ch === quote && clean[i - 1] !== "\\") quote = null
        continue
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch
        continue
      }
      if (ch === "}" || ch === ")") depth += 1
      else if (ch === "{" || ch === "(") depth = Math.max(0, depth - 1)
      else if (ch === ">" && depth === 0) return null
      else if (ch === "<" && depth === 0) {
        const match = clean.slice(i + 1, attrOffset).match(/^([A-Za-z][A-Za-z0-9_.]*)/)
        return match ? match[1] : null
      }
    }
    return null
  }

  // 1. className= and style= attributes
  const attrRe = /\b(className|style)\s*=\s*/g
  let m
  while ((m = attrRe.exec(clean)) !== null) {
    const valStart = m.index + m[0].length
    const first = clean[valStart]
    const tag = findEnclosingJsxTag(m.index)
    if (first === '"' || first === "'") {
      let end = valStart + 1
      while (end < clean.length) {
        if (clean[end] === "\\") {
          end += 2
          continue
        }
        if (clean[end] === first) break
        end += 1
      }
      contexts.push({
        start: valStart,
        end,
        text: clean.slice(valStart, end + 1),
        tag,
      })
    } else if (first === "{") {
      const end = findBalancedEnd(valStart, "{", "}")
      contexts.push({
        start: valStart,
        end,
        text: clean.slice(valStart, end + 1),
        tag,
      })
    }
  }

  // 2. cn(...) and cva(...) calls not already covered
  const fnRe = /\b(?:cn|cva)\s*\(/g
  while ((m = fnRe.exec(clean)) !== null) {
    const openParen = m.index + m[0].length - 1
    const end = findBalancedEnd(openParen, "(", ")")
    const alreadyCovered = contexts.some(
      (ctx) => openParen >= ctx.start && end <= ctx.end
    )
    if (!alreadyCovered) {
      contexts.push({
        start: openParen,
        end,
        text: clean.slice(openParen, end + 1),
        tag: null,
      })
    }
  }

  return contexts
}

const STYLE_RULES = [
  {
    id: "design/no-raw-colors",
    regex:
      /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(|\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b|\btext-white\/\d+\b/g,
    message:
      "Use semantic color tokens from packages/ui/src/styles/globals.css instead of raw colors or translucent white.",
  },
  {
    id: "design/no-gradients",
    regex:
      /\b(?:bg-gradient-to-|bg-linear-|bg-radial-|linear-gradient\(|radial-gradient\()/g,
    message:
      "Gradients are banned by DESIGN.md. Use flat neutral surfaces or semantic tokens.",
  },
  {
    id: "design/no-slow-or-bouncy-motion",
    regex:
      /\b(?:animate-bounce|duration-(?:300|500|700|1000))\b|\bduration-\[(?:[3-9]\d{2,}|\d{4,})ms\]/g,
    message:
      "UI motion must stay strictly under 300ms with no bounce easing.",
  },
  {
    id: "design/allowed-font-weights",
    regex:
      /\b(?:font-(?:thin|extralight|light|semibold|bold|extrabold|black)|text-title-regular|text-(?:title-small|title-mini|body-regular|body-small)-semibold)\b/g,
    message:
      "Only regular (400) and medium (500) font weights are allowed.",
  },
  {
    id: "design/no-uppercase",
    regex: /\buppercase\b/g,
    message:
      "Use sentence case everywhere — no Tailwind uppercase utility.",
  },
  {
    id: "design/no-arbitrary-scale-values",
    regex:
      /\b(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|text|rounded)-\[\d+(?:\.\d+)?(?:px|rem)\]|color-mix\(/g,
    message:
      "Use Tailwind/NarakUI scale tokens instead of arbitrary px/rem values or inline color-mix().",
  },
  {
    id: "design/no-layout-property-transitions",
    regex:
      /\btransition-\[[^\]]*(?<![a-z-])(?:width|height|left|right|top|bottom|margin|padding)\b/g,
    message:
      "Avoid animating layout geometry properties (width, height, top/left/right/bottom, margin, padding); use transition-none or transform/opacity.",
  },
  {
    id: "design/no-active-scale",
    regex: /\bactive:scale-(?!100\b)[a-z0-9-[\].]+\b/g,
    message:
      "Do not shrink controls while held (active:scale-*); use active background, border, or opacity instead.",
  },
]

const CSS_RULES = [
  {
    id: "design/css-no-raw-colors",
    regex: /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/g,
    message:
      "Use semantic CSS variables from packages/ui/src/styles/globals.css instead of raw color literals.",
  },
  {
    id: "design/css-no-gradients",
    regex: /\b(?:linear|radial|conic|repeating-(?:linear|radial))-gradient\(/g,
    message: "Gradients are banned by DESIGN.md.",
  },
]

const SHADOW_RE = /\bshadow-(?!none\b)[a-z0-9-[\]]+\b/g
const CHECK_CIRCLE_RE = /\b(?:CheckCircle2(?:Icon)?|CircleCheck(?:Icon)?)\b/g
const EMOJI_RE = /\p{Extended_Pictographic}/gu

function findJsxOpeningTags(clean, tagName) {
  const tags = []
  const startRe = new RegExp(`<${tagName}(?=[\\s>/])`, "g")
  let m
  while ((m = startRe.exec(clean)) !== null) {
    let i = m.index + tagName.length + 1
    let braceDepth = 0
    let quote = null
    while (i < clean.length) {
      const ch = clean[i]
      if (quote) {
        if (ch === "\\" && i + 1 < clean.length) {
          i += 2
          continue
        }
        if (ch === quote) quote = null
        i += 1
        continue
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch
        i += 1
        continue
      }
      if (ch === "{") {
        braceDepth += 1
      } else if (ch === "}") {
        braceDepth = Math.max(0, braceDepth - 1)
      } else if (ch === ">" && braceDepth === 0) {
        tags.push({
          start: m.index,
          attrs: clean.slice(m.index + tagName.length + 1, i),
        })
        break
      }
      i += 1
    }
  }
  return tags
}

/** Extracts string literal tokens inside a style context slice so identifiers are ignored. */
function extractStringChunks(text, baseOffset) {
  const chunks = []
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"' || ch === "'" || ch === "`") {
      const start = i + 1
      i += 1
      while (i < text.length) {
        if (text[i] === "\\") {
          i += 2
          continue
        }
        if (text[i] === ch) break
        i += 1
      }
      chunks.push({
        text: text.slice(start, i),
        offset: baseOffset + start,
      })
    }
    i += 1
  }
  return chunks
}

function lintSource(filePath, rawSource, { strict = false } = {}) {
  const clean = stripCommentsPreserveLines(rawSource)
  const violations = []
  const seen = new Set()

  function report(ruleId, offset, found, message) {
    const { line, col } = offsetToLineCol(rawSource, offset)
    const key = `${ruleId}:${line}:${col}:${found}`
    if (seen.has(key)) return
    seen.add(key)
    violations.push({ filePath, line, col, ruleId, found, message })
  }

  // 1. Style-context rules
  const styleContexts = extractStyleContexts(clean)
  for (const ctx of styleContexts) {
    const chunks = extractStringChunks(ctx.text, ctx.start)
    for (const chunk of chunks) {
      for (const rule of STYLE_RULES) {
        rule.regex.lastIndex = 0
        let match
        while ((match = rule.regex.exec(chunk.text)) !== null) {
          report(rule.id, chunk.offset + match.index, match[0], rule.message)
        }
      }

      // Non-floating shadows (allowed on floating overlay tags and shadow-none)
      if (!ctx.tag || !FLOATING_OVERLAY_TAGS.has(ctx.tag)) {
        SHADOW_RE.lastIndex = 0
        let match
        while ((match = SHADOW_RE.exec(chunk.text)) !== null) {
          report(
            "design/no-non-floating-shadows",
            chunk.offset + match.index,
            match[0],
            "Shadows are allowed only on floating overlays (Dialog, Sheet, Popover, DropdownMenu, Toast). Use shadow-none on flat surfaces."
          )
        }
      }
    }
  }

  // 2. Banned green-check-in-a-circle icons
  CHECK_CIRCLE_RE.lastIndex = 0
  let match
  while ((match = CHECK_CIRCLE_RE.exec(clean)) !== null) {
    report(
      "design/no-check-circle-icons",
      match.index,
      match[0],
      "Green check-in-a-circle icons are banned by DESIGN.md. Use plain CheckIcon or text status labels."
    )
  }

  // 3. Emojis in UI copy (comments already stripped)
  EMOJI_RE.lastIndex = 0
  while ((match = EMOJI_RE.exec(clean)) !== null) {
    report(
      "design/no-ui-emojis",
      match.index,
      match[0],
      "Emojis in UI copy are banned by DESIGN.md."
    )
  }

  // 4. Async <Button loading={{ ... }}> must pass iconStart or iconEnd so labels stay visible
  const narakButtonImport =
    /import\s+\{[^}]*\bButton\b(?:\s+as\s+(\w+))?[^}]*\}\s+from\s+["']@workspace\/ui\/components\/ui\/button["']/.exec(
      clean
    )
  if (narakButtonImport) {
    const buttonName = narakButtonImport[1] ?? "Button"
    for (const tag of findJsxOpeningTags(clean, buttonName)) {
      if (/\{\.\.\./.test(tag.attrs)) continue
      if (/\bsize\s*=\s*(?:\{\s*)?(["'`])icon(?:-(?:xs|sm|lg))?\1(?:\s*\})?/.test(tag.attrs)) {
        continue
      }
      const loadingMatch = /\bloading\s*=/.exec(tag.attrs)
      if (loadingMatch && !/\b(?:iconStart|iconEnd)\s*=/.test(tag.attrs)) {
        report(
          "design/loading-button-requires-icon",
          tag.start,
          `<${buttonName} loading={...}>`,
          "Async <Button loading={{ ... }}> must pass iconStart or iconEnd so the spinner replaces the icon while keeping the label visible."
        )
      }
    }
  }

  // 5. Flat <Card> check: NarakUI <Card> defaults to shadow-medium, so non-floating <Card> must specify shadow-none
  const cardTagRe = /<Card\b([^>]*)>/g
  while ((match = cardTagRe.exec(clean)) !== null) {
    const attrs = match[1] ?? ""
    if (!/\bshadow-none\b/.test(attrs)) {
      report(
        "design/no-non-floating-shadows",
        match.index,
        "<Card>",
        "NarakUI <Card> defaults to shadow-medium. Add shadow-none border border-border-gray on non-floating cards."
      )
    }
  }

  // 6. Data tables must use table-fixed with explicit column widths
  for (const tagName of ["table", "Table"]) {
    for (const tag of findJsxOpeningTags(clean, tagName)) {
      if (/\{\.\.\./.test(tag.attrs)) continue
      if (!/\btable-fixed\b/.test(tag.attrs)) {
        report(
          "design/table-requires-fixed-layout",
          tag.start,
          `<${tagName}>`,
          "Data tables must use table-fixed with explicit column widths to prevent layout shift."
        )
      }
    }
  }

  // 5. Strict-only advisory check: fixed text-brand-cobalt on non-brand files (can fail dark-mode contrast)
  if (strict && !filePath.includes("brand/hangbong-logo")) {
    const cobaltTextRe = /\btext-brand-cobalt\b/g
    for (const ctx of styleContexts) {
      const chunks = extractStringChunks(ctx.text, ctx.start)
      for (const chunk of chunks) {
        cobaltTextRe.lastIndex = 0
        while ((match = cobaltTextRe.exec(chunk.text)) !== null) {
          report(
            "design/dark-mode-cobalt-contrast",
            chunk.offset + match.index,
            match[0],
            "Use adaptive text-blue-emphasis or text-blue-base instead of fixed text-brand-cobalt for WCAG contrast in dark mode."
          )
        }
      }
    }
  }

  violations.sort((a, b) => a.line - b.line || a.col - b.col)
  return violations
}

function lintCssSource(filePath, rawSource) {
  const clean = stripCommentsPreserveLines(rawSource).replace(
    /url\((["'])?data:[^)]*\1?\)/gi,
    (m) => m.replace(/[^\n]/g, " ")
  )
  const violations = []
  const seen = new Set()

  for (const rule of CSS_RULES) {
    rule.regex.lastIndex = 0
    let match
    while ((match = rule.regex.exec(clean)) !== null) {
      const { line, col } = offsetToLineCol(rawSource, match.index)
      const key = `${rule.id}:${line}:${col}:${match[0]}`
      if (seen.has(key)) continue
      seen.add(key)
      violations.push({
        filePath,
        line,
        col,
        ruleId: rule.id,
        found: match[0],
        message: rule.message,
      })
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.col - b.col)
}

function collectFiles(targetPaths, { includeCss = false } = {}) {
  const files = []
  const allowedExts = new Set(SOURCE_EXTENSIONS)
  if (includeCss) allowedExts.add(".css")

  function walk(absPath) {
    if (!fs.existsSync(absPath)) {
      console.error(`design-lint: path not found: ${absPath}`)
      process.exitCode = 1
      return
    }
    const stat = fs.statSync(absPath)
    if (stat.isFile()) {
      const rel = path.relative(ROOT_DIR, absPath)
      if (
        allowedExts.has(path.extname(absPath)) &&
        !rel.startsWith(`packages${path.sep}ui${path.sep}`)
      ) {
        files.push(absPath)
      }
      return
    }

    for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue
      const child = path.join(absPath, entry.name)
      const rel = path.relative(ROOT_DIR, child)
      if (rel === `packages${path.sep}ui` || rel.startsWith(`packages${path.sep}ui${path.sep}`)) {
        continue
      }
      if (
        includeCss &&
        entry.isFile() &&
        path.extname(entry.name) === ".css" &&
        rel.includes(`${path.sep}prototypes${path.sep}`)
      ) {
        continue
      }
      if (entry.isDirectory()) walk(child)
      else if (entry.isFile() && allowedExts.has(path.extname(entry.name))) {
        files.push(child)
      }
    }
  }

  for (const target of targetPaths) {
    walk(path.resolve(ROOT_DIR, target))
  }

  return files.sort()
}

function printReport(violations, fileCount) {
  if (violations.length === 0) {
    console.log(`design-lint: checked ${fileCount} ${fileCount === 1 ? "file" : "files"} — 0 violations`)
    return
  }

  const byFile = new Map()
  for (const v of violations) {
    const list = byFile.get(v.filePath) ?? []
    list.push(v)
    byFile.set(v.filePath, list)
  }

  for (const [file, items] of byFile.entries()) {
    const rel = path.isAbsolute(file) ? path.relative(ROOT_DIR, file) : file
    console.log(`\n${rel}`)
    for (const item of items) {
      console.log(
        `  ${item.line}:${item.col}  ${item.ruleId}  ${item.message} (found "${item.found}")`
      )
    }
  }

  console.log(
    `\ndesign-lint: checked ${fileCount} ${fileCount === 1 ? "file" : "files"} — ${violations.length} ${violations.length === 1 ? "violation" : "violations"}`
  )
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

async function main() {
  const args = process.argv.slice(2)
  let strict = false
  let includeCss = false
  let useStdin = false
  let stdinFilename = "<stdin>"
  const targets = []

  for (const arg of args) {
    if (arg === "--strict") {
      strict = true
    } else if (arg === "--css") {
      includeCss = true
    } else if (arg === "--stdin") {
      useStdin = true
    } else if (arg.startsWith("--filename=")) {
      stdinFilename = arg.slice("--filename=".length) || "<stdin>"
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node scripts/design-lint.mjs [--strict] [--css] [--stdin [--filename=<path>]] [paths...]"
      )
      process.exit(0)
    } else {
      targets.push(arg)
    }
  }

  if (useStdin) {
    const content = await readStdin()
    const violations =
      path.extname(stdinFilename) === ".css"
        ? lintCssSource(stdinFilename, content)
        : lintSource(stdinFilename, content, { strict })
    printReport(violations, 1)
    process.exit(violations.length > 0 ? 1 : 0)
  }

  const files = collectFiles(targets.length > 0 ? targets : [DEFAULT_TARGET], {
    includeCss,
  })
  if (process.exitCode === 1) {
    process.exit(1)
  }

  const allViolations = []
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8")
    allViolations.push(
      ...(path.extname(file) === ".css"
        ? lintCssSource(file, source)
        : lintSource(file, source, { strict }))
    )
  }

  printReport(allViolations, files.length)
  process.exit(allViolations.length > 0 ? 1 : 0)
}

await main()

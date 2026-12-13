import fs from "node:fs"
import * as nodeModule from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import ts from "typescript"

type ResolveContext = {
  parentURL?: string
  conditions?: string[]
  importAttributes?: Record<string, string>
}

type ResolveResult = {
  url: string
  shortCircuit?: boolean
  format?: string
}

type LoadContext = {
  format?: string
  importAttributes?: Record<string, string>
}

type LoadResult = {
  format: string
  source: string | ArrayBuffer | Uint8Array
  shortCircuit?: boolean
}

type ModuleHooks = {
  resolve?: (
    specifier: string,
    context: ResolveContext,
    nextResolve: (specifier: string, context: ResolveContext) => ResolveResult
  ) => ResolveResult
  load?: (
    url: string,
    context: LoadContext,
    nextLoad: (url: string, context: LoadContext) => LoadResult
  ) => LoadResult
}

const registerHooks = (
  nodeModule as unknown as {
    registerHooks?: (hooks: ModuleHooks) => void
  }
).registerHooks

if (typeof registerHooks !== "function") {
  throw new Error("Node module.registerHooks is required to run web tests")
}

const testDir = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(testDir, "..")
const uiRoot = path.resolve(webRoot, "../../packages/ui/src")

const STUB_MAP = new Map<string, string>([
  ["next/headers", path.resolve(testDir, "stubs/next-headers.ts")],
  ["next/image", path.resolve(testDir, "stubs/next-image.tsx")],
  ["next/navigation", path.resolve(testDir, "stubs/next-navigation.ts")],
  ["next/link", path.resolve(testDir, "stubs/next-link.tsx")],
])

function resolveFileCandidate(basePath: string): string | null {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
    path.join(basePath, "index.js"),
  ]
  if (basePath.endsWith(".js")) {
    const stem = basePath.slice(0, -3)
    candidates.unshift(`${stem}.ts`, `${stem}.tsx`)
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const stubPath = STUB_MAP.get(specifier)
    if (stubPath) {
      return {
        url: pathToFileURL(stubPath).href,
        shortCircuit: true,
      }
    }

    if (specifier.startsWith("@/")) {
      const target = resolveFileCandidate(
        path.resolve(webRoot, specifier.slice(2))
      )
      if (target) {
        return {
          url: pathToFileURL(target).href,
          shortCircuit: true,
        }
      }
    }

    if (specifier.startsWith("@workspace/ui/")) {
      const target = resolveFileCandidate(
        path.resolve(uiRoot, specifier.slice("@workspace/ui/".length))
      )
      if (target) {
        return {
          url: pathToFileURL(target).href,
          shortCircuit: true,
        }
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL))
      if (!parentDir.includes(`${path.sep}node_modules${path.sep}`)) {
        const target = resolveFileCandidate(path.resolve(parentDir, specifier))
        if (target) {
          return {
            url: pathToFileURL(target).href,
            shortCircuit: true,
          }
        }
      }
    }

    return nextResolve(specifier, context)
  },

  load(url, context, nextLoad) {
    if (!url.startsWith("file://")) {
      return nextLoad(url, context)
    }

    const filePath = fileURLToPath(url)

    if (filePath.endsWith(".json")) {
      const raw = fs.readFileSync(filePath, "utf8")
      if (context.importAttributes?.type === "json") {
        return {
          format: "json",
          source: raw,
          shortCircuit: true,
        }
      }
      return {
        format: "module",
        source: `export default ${raw};`,
        shortCircuit: true,
      }
    }

    if (
      (filePath.endsWith(".ts") || filePath.endsWith(".tsx")) &&
      !filePath.includes(`${path.sep}node_modules${path.sep}`)
    ) {
      const raw = fs.readFileSync(filePath, "utf8")
      const transpiled = ts.transpileModule(raw, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
          allowImportingTsExtensions: true,
          resolveJsonModule: true,
        },
      })
      return {
        format: "module",
        source: transpiled.outputText,
        shortCircuit: true,
      }
    }

    return nextLoad(url, context)
  },
})

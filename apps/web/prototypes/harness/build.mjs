// node harness/build.mjs <landing | auth> <out dir>: bundles a prototype into index.html + app.js + app.css.
import { createRequire } from "node:module"
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
const harness = path.dirname(fileURLToPath(import.meta.url))
const here = path.join(harness, "..", process.argv[2])
const root = path.resolve(harness, "../../../..")
const pnpm = (p) => createRequire(path.join(root, "node_modules/.pnpm", p, "node_modules/"))
const esbuild = pnpm("esbuild@0.28.2")("esbuild")
const web = createRequire(path.join(root, "apps/web/package.json"))
const tailwind = web("@tailwindcss/postcss")
const postcss = createRequire(web.resolve("@tailwindcss/postcss"))("postcss")
const out = path.resolve(process.argv[3])
mkdirSync(out, { recursive: true })
const css = path.join(here, "style.css")
await Promise.all([
  esbuild.build({
    entryPoints: [path.join(here, "main.tsx")],
    bundle: true, minify: true, format: "iife", jsx: "automatic", target: "es2022",
    outfile: path.join(out, "app.js"),
    tsconfig: path.join(root, "apps/web/tsconfig.json"),
    define: { "process.env.NODE_ENV": '"production"' },
  }),
  postcss([(tailwind.default ?? tailwind)({ base: here, optimize: true })])
    .process(readFileSync(css, "utf8"), { from: css })
    .then((r) => writeFileSync(path.join(out, "app.css"), r.css + readFileSync(path.join(harness, "picker.css"), "utf8"))),
])
cpSync(path.join(here, "public"), out, { recursive: true })
cpSync(path.join(here, "index.html"), path.join(out, "index.html"))

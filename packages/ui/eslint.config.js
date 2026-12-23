import parser from "@typescript-eslint/parser"
import { defineConfig } from "eslint/config"
import outtrue from "outtrue"
import { config } from "@workspace/eslint-config/react-internal"

export default defineConfig(
  ...config,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { "design-system": outtrue },
    rules: outtrue.configs.recommended.rules,
    settings: {
      "design-system": {
        alias: { "@workspace/ui/": "src/" },
        primitives: "src/components/ui",
      },
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      // Upstream @narakui primitives define arbitrary scale values, numeric pixel size props, and internal slot/important overrides (e.g. ScrollArea [&>div]:block!).
      "design-system/closed-variants": "off",
      "design-system/layout-only-classname": "off",
      "design-system/no-important": "off",
      "design-system/no-raw-values": "off",
      "design-system/no-reach-in-selectors": "off",
    },
  },
  {
    files: ["src/components/base/**/*.{ts,tsx}"],
    rules: {
      // BoardUI source, kept as close to upstream as possible. It replaces the src/components/ui primitives area by area, so names overlap until the migration ends.
      "design-system/closed-variants": "off",
      "design-system/layout-only-classname": "off",
      "design-system/no-duplicate-primitives": "off",
      "design-system/no-raw-values": "off",
      "design-system/no-rebuilt-primitives": "off",
      "design-system/wrapped-libraries": "off",
    },
  }
)

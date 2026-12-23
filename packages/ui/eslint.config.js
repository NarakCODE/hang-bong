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
        primitives: "src/components/base",
      },
    },
  },
  {
    files: ["src/components/base/**/*.{ts,tsx}"],
    rules: {
      // BoardUI source, kept as close to upstream as possible.
      "design-system/closed-variants": "off",
      "design-system/layout-only-classname": "off",
      "design-system/no-duplicate-primitives": "off",
      "design-system/no-raw-values": "off",
      "design-system/no-rebuilt-primitives": "off",
      "design-system/one-way-imports": "off",
      "design-system/wrapped-libraries": "off",
    },
  }
)

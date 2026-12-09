import parser from "@typescript-eslint/parser"
import { defineConfig } from "eslint/config"
import outtrue from "outtrue"
import { nextJsConfig } from "@workspace/eslint-config/next-js"

export default defineConfig(
  ...nextJsConfig,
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
        alias: {
          "@/": "",
          "@workspace/ui/": "../../packages/ui/src/",
        },
        primitives: "@workspace/ui/components/ui",
      },
    },
  },
)

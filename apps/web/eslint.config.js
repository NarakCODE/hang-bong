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
    rules: {
      ...outtrue.configs.recommended.rules,
      // DESIGN.md + scripts/design-lint.mjs require shadow-none/border classes on <Card> and utility composition via cn().
      "design-system/layout-only-classname": "off",
      // Storefront Mini App and compact inline controls intentionally use native <button>/<input> elements.
      "design-system/no-rebuilt-primitives": "off",
    },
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
  {
    files: [
      "app/(merchant)/dashboard/inbox/_client.tsx",
      "components/dashboard/dashboard-header.tsx",
      "components/inbox/message-thread.tsx",
    ],
    rules: {
      "design-system/no-important": "off",
      "design-system/no-reach-in-selectors": "off",
    },
  },
)

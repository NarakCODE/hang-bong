import { globalIgnores } from "eslint/config"
import pluginNext from "@next/eslint-plugin-next"
import pluginReactHooks from "eslint-plugin-react-hooks"
import globals from "globals"

import { config as baseConfig } from "./base.js"
import { designRulesPlugin } from "./design-rules.js"

/**
 * A custom ESLint configuration for libraries that use Next.js.
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const nextJsConfig = [
  ...baseConfig,
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,tsx}"],
    plugins: {
      "@next/next": pluginNext,
      "design-rules": designRulesPlugin,
    },
    rules: {
      ...pluginNext.configs.recommended.rules,
      ...pluginNext.configs["core-web-vitals"].rules,
      "design-rules/no-raw-colors": "warn",
      "design-rules/no-gradients": "warn",
      "design-rules/no-slow-or-bouncy-motion": "warn",
      "design-rules/allowed-font-weights": "warn",
      "design-rules/no-uppercase": "warn",
      "design-rules/no-arbitrary-scale-values": "warn",
      "design-rules/no-semibold-type-utilities": "warn",
      "design-rules/no-non-floating-shadows": "warn",
      "design-rules/no-check-circle-icons": "warn",
      "design-rules/no-ui-emojis": "warn",
      "design-rules/loading-button-requires-icon": "warn",
      "design-rules/no-layout-property-transitions": "warn",
      "design-rules/table-requires-fixed-layout": "warn",
    },
  },
  pluginReactHooks.configs.flat.recommended,
]

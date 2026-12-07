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
    },
    rules: {
      ...pluginNext.configs.recommended.rules,
      ...pluginNext.configs["core-web-vitals"].rules,
    },
  },
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,tsx}"],
    ignores: ["components/panelo-ui/**"],
    plugins: {
      "design-rules": designRulesPlugin,
    },
    rules: {
      "design-rules/no-raw-colors": "error",
      "design-rules/no-gradients": "error",
      "design-rules/no-slow-or-bouncy-motion": "error",
      "design-rules/allowed-font-weights": "error",
      "design-rules/no-uppercase": "error",
      "design-rules/no-arbitrary-scale-values": "error",
      "design-rules/no-semibold-type-utilities": "error",
      "design-rules/no-non-floating-shadows": "error",
      "design-rules/no-check-circle-icons": "error",
      "design-rules/no-ui-emojis": "error",
      "design-rules/loading-button-requires-icon": "error",
      "design-rules/no-layout-property-transitions": "error",
      "design-rules/table-requires-fixed-layout": "error",
      "design-rules/no-active-scale": "error",
      "design-rules/tabs-no-overflow-y-scrollbar": "error",
      "design-rules/aside-requires-scroll-area": "warn",
      "design-rules/no-abbreviated-channel-badge": "error",
    },
  },
  pluginReactHooks.configs.flat.recommended,
]

import { config } from "@workspace/eslint-config/react-internal"
import { designRulesPlugin } from "@workspace/eslint-config/design-rules"

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...config,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      "design-rules": designRulesPlugin,
    },
    rules: {
      "design-rules/no-slow-or-bouncy-motion": "error",
      "design-rules/allowed-font-weights": "error",
      "design-rules/no-semibold-type-utilities": "error",
      "design-rules/no-uppercase": "error",
      "design-rules/no-active-scale": "error",
      "design-rules/no-ui-emojis": "error",
      "design-rules/tabs-no-overflow-y-scrollbar": "error",
    },
  },
]

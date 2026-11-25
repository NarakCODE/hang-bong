import { createRequire } from "node:module"
import babelParser from "@babel/eslint-parser"
import js from "@eslint/js"
import eslintConfigPrettier from "eslint-config-prettier"
import onlyWarn from "eslint-plugin-only-warn"
import turboPlugin from "eslint-plugin-turbo"

import { designRulesPlugin } from "./design-rules.js"

const require = createRequire(import.meta.url)

/**
 * A shared ESLint configuration for the repository.
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const config = [
  js.configs.recommended,
  eslintConfigPrettier,
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,tsx}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: [require.resolve("@babel/preset-typescript")],
          parserOpts: {
            plugins: ["jsx", "typescript"],
          },
        },
      },
    },
    plugins: {
      turbo: turboPlugin,
      "design-rules": designRulesPlugin,
    },
    rules: {
      "turbo/no-undeclared-env-vars": "warn",
      "design-rules/no-raw-colors": "warn",
      "design-rules/no-gradients": "warn",
      "design-rules/no-slow-or-bouncy-motion": "warn",
      "design-rules/allowed-font-weights": "warn",
      "design-rules/no-uppercase": "warn",
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // TypeScript and JSX usage are checked by tsc; core JS rules false-positive on types and JSX tags.
      "no-unused-vars": "off",
      "no-undef": "off",
    },
  },
  {
    plugins: {
      onlyWarn,
    },
  },
  {
    ignores: ["dist/**"],
  },
]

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
      // Screens compose utilities through cx(), and pass layout classes to components.
      "design-system/layout-only-classname": "off",
      // Storefront Mini App and compact inline controls intentionally use native <button>/<input> elements.
      "design-system/no-rebuilt-primitives": "off",
      "no-restricted-syntax": [
        "warn",
        {
          selector:
            'JSXElement[openingElement.name.name="ModalFooter"] JSXElement[openingElement.name.name=/^(Button|LoadingButton)$/] > JSXOpeningElement > JSXAttribute[name.name="size"][value.value="small"]',
          message:
            'ModalFooter buttons use default size="medium" (36px), not size="small". See DESIGN.md.',
        },
        {
          selector:
            'JSXElement[openingElement.name.name="ModalFooter"] JSXElement[openingElement.name.name=/^(Button|LoadingButton)$/] > JSXOpeningElement:not(:has(JSXAttribute[name.name="iconOnly"])) > JSXAttribute[name.name="leadingIcon"]',
          message:
            "ModalFooter action buttons stay text-only without leadingIcon (iconOnly triggers exempt). See DESIGN.md.",
        },
        {
          selector:
            'JSXElement[openingElement.name.name=/^(SearchField|DataTableSearch)$/] > JSXOpeningElement > JSXAttribute[name.name="shape"][value.value="pill"]',
          message:
            'Search bars use shape="rounded" (default), not shape="pill". See DESIGN.md.',
        },
        {
          selector:
            'JSXElement[openingElement.name.name="Popover"] > JSXOpeningElement > JSXAttribute[name.name="className"][value.value=/\\b(rounded|border|shadow|bg|p|px|py)-/]',
          message:
            "Avoid overriding Popover border, shadow, radius, background, or padding; pass width only. See DESIGN.md.",
        },
        {
          selector:
            'JSXElement[openingElement.name.name="TableRow"] > JSXOpeningElement:not(:has(JSXAttribute[name.name="onAction"])) > JSXAttribute[name.name="className"][value.value=/\\bcursor-pointer\\b/]',
          message:
            "Clickable TableRow (cursor-pointer) must wire onAction. See DESIGN.md.",
        },
        {
          selector:
            'JSXElement[openingElement.name.name="ModalBody"] JSXElement[openingElement.name.name="Select"] > JSXOpeningElement:not(:has(JSXAttribute[name.name="triggerClassName"][value.value="w-full"]))',
          message:
            'Select inside ModalBody must set triggerClassName="w-full". See DESIGN.md.',
        },
        {
          selector:
            'JSXElement[openingElement.name.name="ModalBody"] JSXElement[openingElement.name.name="Select"] > JSXOpeningElement:not(:has(JSXAttribute[name.name="popoverClassName"][value.value="w-(--trigger-width)"]))',
          message:
            'Select inside ModalBody must set popoverClassName="w-(--trigger-width)". See DESIGN.md.',
        },
        {
          selector:
            'JSXElement[openingElement.name.name="ModalBody"] JSXElement[openingElement.name.name="SelectItem"] > JSXOpeningElement:not(:has(JSXAttribute[name.name="textValue"]))',
          message:
            "SelectItem inside ModalBody must set textValue. See DESIGN.md.",
        },
        {
          selector:
            'JSXElement[openingElement.name.name="DataTableCard"] > JSXOpeningElement > JSXAttribute[name.name="label"]',
          message:
            'Omit the DataTableCard "Total results" count block so search aligns to the start. See DESIGN.md.',
        },
      ],
    },
    settings: {
      "design-system": {
        alias: {
          "@/": "",
          "@workspace/ui/": "../../packages/ui/src/",
        },
        primitives: "@workspace/ui/components/base",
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
  }
)

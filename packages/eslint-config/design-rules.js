/**
 * Custom ESLint rules enforcing verifiable checks from DESIGN.md.
 */

const UI_CALL_NAMES = new Set(["cn", "cva"])

function isInsideUiStyleContext(node) {
  let current = node.parent
  while (current) {
    if (
      current.type === "JSXAttribute" &&
      current.name &&
      current.name.type === "JSXIdentifier" &&
      (current.name.name === "className" || current.name.name === "style")
    ) {
      return true
    }

    if (
      current.type === "CallExpression" &&
      current.callee &&
      current.callee.type === "Identifier" &&
      UI_CALL_NAMES.has(current.callee.name)
    ) {
      return true
    }

    current = current.parent
  }
  return false
}

function createPatternRule({ description, regex, message }) {
  return {
    meta: {
      type: "problem",
      docs: { description },
      schema: [],
    },
    create(context) {
      function checkValue(node, value) {
        if (typeof value !== "string" || !value) return
        if (!isInsideUiStyleContext(node)) return
        const match = value.match(regex)
        if (match) {
          context.report({
            node,
            message: `${message} (found "${match[0]}")`,
          })
        }
      }

      return {
        Literal(node) {
          if (typeof node.value === "string") {
            checkValue(node, node.value)
          }
        },
        TemplateElement(node) {
          checkValue(node, node.value?.raw ?? "")
        },
      }
    },
  }
}

export const designRulesPlugin = {
  rules: {
    "no-raw-colors": createPatternRule({
      description:
        "Disallow raw hex/RGB/HSL literals, raw Tailwind color palettes, and translucent white text in UI code.",
      regex:
        /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(|\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b|\btext-white\/\d+\b/,
      message:
        "Use semantic color tokens from packages/ui/src/styles/globals.css instead of raw colors or translucent white (DESIGN.md).",
    }),
    "no-gradients": createPatternRule({
      description: "Disallow gradients in UI components.",
      regex:
        /\b(?:bg-gradient-to-|bg-linear-|bg-radial-|linear-gradient\(|radial-gradient\()/,
      message:
        "Gradients are banned by DESIGN.md. Use flat neutral surfaces or semantic tokens.",
    }),
    "no-slow-or-bouncy-motion": createPatternRule({
      description: "Disallow animations >= 300ms and bounce easing.",
      regex:
        /\b(?:animate-bounce|duration-(?:300|500|700|1000))\b|\bduration-\[(?:[3-9]\d{2,}|\d{4,})ms\]/,
      message:
        "UI motion must stay under 300ms with no bounce easing (DESIGN.md).",
    }),
    "allowed-font-weights": createPatternRule({
      description:
        "Restrict UI typography to regular (font-normal) and medium (font-medium) weights.",
      regex:
        /\bfont-(?:thin|extralight|light|semibold|bold|extrabold|black)\b/,
      message:
        "Only regular (font-normal) and medium (font-medium) font weights are allowed (DESIGN.md).",
    }),
    "no-uppercase": createPatternRule({
      description: "Enforce sentence case by disallowing Tailwind uppercase.",
      regex: /\buppercase\b/,
      message:
        "Use sentence case everywhere — no all-caps or uppercase eyebrow labels (DESIGN.md).",
    }),
    "no-arbitrary-scale-values": createPatternRule({
      description:
        "Disallow arbitrary px/rem Tailwind utilities and inline color-mix() in app code.",
      regex:
        /\b(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|text|rounded)-\[\d+(?:\.\d+)?(?:px|rem)\]|color-mix\(/,
      message:
        "Use Tailwind scale tokens instead of arbitrary px/rem values or inline color-mix() (DESIGN.md).",
    }),
  },
}

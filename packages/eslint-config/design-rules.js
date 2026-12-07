/**
 * Custom ESLint rules enforcing verifiable checks from DESIGN.md.
 * Kept in sync with scripts/design-lint.mjs (`pnpm lint:design`).
 */

const UI_CALL_NAMES = new Set(["cn", "cva"])
const FLOATING_OVERLAY_TAGS = new Set([
  "SheetContent",
  "DialogContent",
  "PopoverContent",
  "DropdownMenuContent",
  "ContextMenuContent",
  "HoverCardContent",
  "TooltipContent",
  "DrawerContent",
  "Combobox.Content",
  "SelectContent",
  "Toast",
  "ToastContent",
])
const BANNED_CHECK_CIRCLE_NAMES = new Set([
  "CheckCircle2",
  "CheckCircle2Icon",
  "CircleCheck",
  "CircleCheckIcon",
])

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

function getJsxElementName(nameNode) {
  if (!nameNode) return null
  if (nameNode.type === "JSXIdentifier") return nameNode.name
  if (nameNode.type === "JSXMemberExpression") {
    const obj = getJsxElementName(nameNode.object)
    const prop = getJsxElementName(nameNode.property)
    return obj && prop ? `${obj}.${prop}` : null
  }
  return null
}

function getEnclosingJsxElementName(node) {
  let current = node.parent
  while (current) {
    if (current.type === "JSXOpeningElement") {
      return getJsxElementName(current.name)
    }
    current = current.parent
  }
  return null
}

function hasTableFixedClass(attrValue) {
  if (!attrValue) return false
  if (attrValue.type === "Literal") {
    return typeof attrValue.value === "string" && /\btable-fixed\b/.test(attrValue.value)
  }
  if (attrValue.type !== "JSXExpressionContainer") return false

  function walk(expr) {
    if (!expr || typeof expr !== "object") return false
    if (expr.type === "Literal") {
      return typeof expr.value === "string" && /\btable-fixed\b/.test(expr.value)
    }
    if (expr.type === "TemplateLiteral") {
      return (
        expr.quasis.some((q) => /\btable-fixed\b/.test(q.value?.raw ?? "")) ||
        expr.expressions.some(walk)
      )
    }
    if (expr.type === "ConditionalExpression") {
      return walk(expr.consequent) || walk(expr.alternate)
    }
    if (expr.type === "LogicalExpression") {
      return walk(expr.left) || walk(expr.right)
    }
    if (expr.type === "BinaryExpression") {
      return walk(expr.left) || walk(expr.right)
    }
    if (expr.type === "ArrayExpression") {
      return expr.elements.some(walk)
    }
    if (expr.type === "CallExpression") {
      return expr.arguments.some(walk)
    }
    return false
  }

  return walk(attrValue.expression)
}

function createPatternRule({ description, regex, message, skipIf }) {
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
        if (skipIf && skipIf(node)) return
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

function collectAttrStrings(attrValue) {
  if (!attrValue) return []
  if (attrValue.type === "Literal" && typeof attrValue.value === "string") {
    return [attrValue.value]
  }
  if (attrValue.type !== "JSXExpressionContainer") return []
  const out = []
  function walk(expr) {
    if (!expr || typeof expr !== "object") return
    if (expr.type === "Literal" && typeof expr.value === "string") {
      out.push(expr.value)
    } else if (expr.type === "TemplateLiteral") {
      for (const q of expr.quasis ?? []) {
        if (q.value?.raw) out.push(q.value.raw)
      }
      for (const sub of expr.expressions ?? []) walk(sub)
    } else if (expr.type === "ConditionalExpression") {
      walk(expr.consequent)
      walk(expr.alternate)
    } else if (expr.type === "LogicalExpression" || expr.type === "BinaryExpression") {
      walk(expr.left)
      walk(expr.right)
    } else if (expr.type === "ArrayExpression") {
      for (const el of expr.elements ?? []) walk(el)
    } else if (expr.type === "CallExpression") {
      for (const arg of expr.arguments ?? []) walk(arg)
    }
  }
  walk(attrValue.expression)
  return out
}

function isInsideAsideElement(node) {
  let current = node.parent
  while (current) {
    if (
      current.type === "JSXElement" &&
      getJsxElementName(current.openingElement?.name) === "aside"
    ) {
      return true
    }
    current = current.parent
  }
  return false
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
    "no-semibold-type-utilities": createPatternRule({
      description:
        "Disallow NarakUI weight-600 typography utilities in app code.",
      regex:
        /\b(?:text-title-regular|text-(?:title-small|title-mini|body-regular|body-small)-semibold)\b/,
      message:
        "Only regular (400) and medium (500) typography utilities are allowed in app code (DESIGN.md).",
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
    "no-non-floating-shadows": createPatternRule({
      description:
        "Disallow drop shadows on non-floating elements in app code.",
      regex: /\bshadow-(?!none\b)[a-z0-9-[\]]+\b/,
      message:
        "Use shadows only on floating overlays (Dialog, Sheet, Popover, DropdownMenu, Toast) and shadow-none on flat surfaces (DESIGN.md).",
      skipIf(node) {
        const tag = getEnclosingJsxElementName(node)
        return Boolean(tag && FLOATING_OVERLAY_TAGS.has(tag))
      },
    }),
    "no-check-circle-icons": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Disallow green-check-in-a-circle icons (CheckCircle2/CircleCheck) in app UI.",
        },
        schema: [],
      },
      create(context) {
        function checkName(node, name) {
          if (BANNED_CHECK_CIRCLE_NAMES.has(name)) {
            context.report({
              node,
              message: `Check-in-a-circle icons are banned by DESIGN.md. Use plain CheckIcon or text status labels (found "${name}").`,
            })
          }
        }
        return {
          ImportSpecifier(node) {
            if (node.imported?.type === "Identifier") {
              checkName(node, node.imported.name)
            }
          },
          JSXIdentifier(node) {
            checkName(node, node.name)
          },
        }
      },
    },
    "no-ui-emojis": {
      meta: {
        type: "problem",
        docs: {
          description: "Disallow emojis in UI copy.",
        },
        schema: [],
      },
      create(context) {
        const emojiRe = /\p{Extended_Pictographic}/u
        function checkText(node, value) {
          if (typeof value !== "string" || !value) return
          const match = value.match(emojiRe)
          if (match) {
            context.report({
              node,
              message: `Emojis in UI copy are banned by DESIGN.md (found "${match[0]}").`,
            })
          }
        }
        return {
          JSXText(node) {
            checkText(node, node.value)
          },
          Literal(node) {
            if (typeof node.value === "string") checkText(node, node.value)
          },
          TemplateElement(node) {
            checkText(node, node.value?.raw ?? "")
          },
        }
      },
    },
    "loading-button-requires-icon": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Require async <Button loading={{ ... }}> controls to include iconStart or iconEnd so labels stay visible.",
        },
        schema: [],
      },
      create(context) {
        let narakButtonName = null
        return {
          ImportDeclaration(node) {
            if (
              node.importKind === "type" ||
              node.source?.value !== "@workspace/ui/components/ui/button"
            ) {
              return
            }
            for (const spec of node.specifiers ?? []) {
              if (
                spec.type === "ImportSpecifier" &&
                spec.importKind !== "type" &&
                spec.imported?.type === "Identifier" &&
                spec.imported.name === "Button"
              ) {
                narakButtonName = spec.local?.name ?? "Button"
              }
            }
          },
          JSXOpeningElement(node) {
            if (!narakButtonName || getJsxElementName(node.name) !== narakButtonName) return
            let hasSpread = false
            let loadingAttr = null
            let hasIconSlot = false
            let isIconSize = false

            for (const attr of node.attributes ?? []) {
              if (attr.type === "JSXSpreadAttribute") {
                hasSpread = true
                break
              }
              if (attr.type === "JSXAttribute" && attr.name?.type === "JSXIdentifier") {
                if (attr.name.name === "loading") loadingAttr = attr
                else if (
                  attr.name.name === "iconStart" ||
                  attr.name.name === "iconEnd"
                ) {
                  hasIconSlot = true
                } else if (attr.name.name === "size") {
                  const rawValue = attr.value
                  const sizeVal =
                    rawValue?.type === "Literal" && typeof rawValue.value === "string"
                      ? rawValue.value
                      : rawValue?.type === "JSXExpressionContainer"
                        ? rawValue.expression?.type === "Literal" &&
                          typeof rawValue.expression.value === "string"
                          ? rawValue.expression.value
                          : rawValue.expression?.type === "TemplateLiteral" &&
                              rawValue.expression.expressions.length === 0
                            ? (rawValue.expression.quasis[0]?.value?.cooked ?? null)
                            : null
                        : null
                  if (typeof sizeVal === "string" && /^icon(?:-(?:xs|sm|lg))?$/.test(sizeVal)) {
                    isIconSize = true
                  }
                }
              }
            }

            if (!hasSpread && loadingAttr && !hasIconSlot && !isIconSize) {
              context.report({
                node: loadingAttr,
                message:
                  "Async <Button loading={{ ... }}> must pass iconStart or iconEnd so the spinner replaces the icon while keeping the label visible (DESIGN.md).",
              })
            }
          },
        }
      },
    },
    "no-layout-property-transitions": createPatternRule({
      description:
        "Disallow animating layout geometry properties (width, height, top/left/right/bottom, margin, padding).",
      regex:
        /\btransition-\[[^\]]*(?<![a-z-])(?:width|height|left|right|top|bottom|margin|padding)\b/,
      message:
        "Avoid animating layout geometry properties (width, height, top/left/right/bottom, margin, padding); use transition-none or transform/opacity (DESIGN.md).",
    }),
    "no-active-scale": createPatternRule({
      description:
        "Disallow active:scale-* hold-shrink transforms on interactive controls.",
      regex: /\bactive:scale-(?!100\b)[a-z0-9-[\].]+\b/,
      message:
        "Do not shrink controls while held (active:scale-*); use active background, border, or opacity instead (DESIGN.md).",
    }),
    "table-requires-fixed-layout": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Require data tables (<table> / <Table>) to use table-fixed with explicit column widths.",
        },
        schema: [],
      },
      create(context) {
        return {
          JSXOpeningElement(node) {
            const tag = getJsxElementName(node.name)
            if (tag !== "table" && tag !== "Table") return

            let classAttr = null
            for (const attr of node.attributes ?? []) {
              if (attr.type === "JSXSpreadAttribute") return
              if (
                attr.type === "JSXAttribute" &&
                attr.name?.type === "JSXIdentifier" &&
                attr.name.name === "className"
              ) {
                classAttr = attr.value
              }
            }

            if (!hasTableFixedClass(classAttr)) {
              context.report({
                node,
                message:
                  "Data tables must use table-fixed with explicit column widths to prevent layout shift (DESIGN.md).",
              })
            }
          },
        }
      },
    },
    "tabs-no-overflow-y-scrollbar": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Prevent vertical Y scrollbars on horizontal Tabs and SegmentedTabs lists/triggers.",
        },
        schema: [],
      },
      create(context) {
        const TAB_TAGS = new Set([
          "Tabs.List",
          "TabsList",
          "Tabs.Trigger",
          "TabsTrigger",
          "SegmentedTabs.List",
          "SegmentedTabsList",
          "SegmentedTabs.Trigger",
          "SegmentedTabsTrigger",
        ])

        function collectStrings(attrValue) {
          if (!attrValue) return []
          if (attrValue.type === "Literal" && typeof attrValue.value === "string") {
            return [attrValue.value]
          }
          if (attrValue.type !== "JSXExpressionContainer") return []
          const out = []
          function walk(expr) {
            if (!expr || typeof expr !== "object") return
            if (expr.type === "Literal" && typeof expr.value === "string") {
              out.push(expr.value)
            } else if (expr.type === "TemplateLiteral") {
              for (const q of expr.quasis ?? []) {
                if (q.value?.raw) out.push(q.value.raw)
              }
              for (const sub of expr.expressions ?? []) walk(sub)
            } else if (expr.type === "ConditionalExpression") {
              walk(expr.consequent)
              walk(expr.alternate)
            } else if (expr.type === "LogicalExpression" || expr.type === "BinaryExpression") {
              walk(expr.left)
              walk(expr.right)
            } else if (expr.type === "ArrayExpression") {
              for (const el of expr.elements ?? []) walk(el)
            } else if (expr.type === "CallExpression") {
              for (const arg of expr.arguments ?? []) walk(arg)
            }
          }
          walk(attrValue.expression)
          return out
        }

        return {
          JSXOpeningElement(node) {
            const tag = getJsxElementName(node.name)
            if (!tag || !TAB_TAGS.has(tag)) return
            for (const attr of node.attributes ?? []) {
              if (
                attr.type !== "JSXAttribute" ||
                attr.name?.type !== "JSXIdentifier" ||
                attr.name.name !== "className"
              ) {
                continue
              }
              const joined = collectStrings(attr.value).join(" ")
              if (/\bbefore:-bottom-px\b/.test(joined)) {
                context.report({
                  node: attr,
                  message:
                    "Use before:bottom-0 instead of before:-bottom-px on tab triggers so horizontal overflow does not spawn a Y scrollbar (DESIGN.md).",
                })
              }
              if (
                /\boverflow-x-auto\b/.test(joined) &&
                !/\boverflow-y-hidden\b|\boverflow-hidden\b/.test(joined)
              ) {
                context.report({
                  node: attr,
                  message:
                    "Horizontal overflow-x-auto on Tabs lists must pair overflow-y-hidden to prevent a Y scrollbar (DESIGN.md).",
                })
              }
            }
          },
        }
      },
    },
    "aside-requires-scroll-area": {
      meta: {
        type: "suggestion",
        docs: {
          description:
            "Use @workspace/ui/components/ui/scroll-area (<ScrollArea>) instead of raw overflow-y-auto inside <aside> panels.",
        },
        schema: [],
      },
      create(context) {
        const filename = (context.filename ?? "").replace(/\\/g, "/")
        if (filename.includes("/app/prototypes/")) return {}
        return {
          JSXOpeningElement(node) {
            if (!isInsideAsideElement(node)) return
            for (const attr of node.attributes ?? []) {
              if (
                attr.type !== "JSXAttribute" ||
                attr.name?.type !== "JSXIdentifier" ||
                attr.name.name !== "className"
              ) {
                continue
              }
              const joined = collectAttrStrings(attr.value).join(" ")
              if (/(?:^|[:\s])overflow-y-auto\b/.test(joined)) {
                context.report({
                  node: attr,
                  message:
                    "Use <ScrollArea> from @workspace/ui/components/ui/scroll-area instead of browser overflow-y-auto inside <aside> panels (DESIGN.md).",
                })
              }
            }
          },
        }
      },
    },
    "no-abbreviated-channel-badge": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Disallow FB, TG, and IG text abbreviations inside channel <Badge> labels; use Iconify ChannelBadge instead.",
        },
        schema: [],
      },
      create(context) {
        const filename = (context.filename ?? "").replace(/\\/g, "/")
        if (filename.includes("/app/prototypes/")) return {}
        return {
          JSXOpeningElement(node) {
            if (getJsxElementName(node.name) !== "Badge") return
            for (const attr of node.attributes ?? []) {
              if (
                attr.type !== "JSXAttribute" ||
                attr.name?.type !== "JSXIdentifier" ||
                attr.name.name !== "title"
              ) {
                continue
              }
              const values = collectAttrStrings(attr.value)
              const hit = values.find((v) => /^(?:FB|TG|IG)$/.test(v.trim()))
              if (hit) {
                context.report({
                  node: attr,
                  message: `Use <ChannelBadge> with verified Iconify SVGs instead of abbreviated text "${hit.trim()}" (DESIGN.md).`,
                })
              }
            }
          },
        }
      },
    },
  },
}

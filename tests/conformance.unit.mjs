/**
 * Conformance suite for ui/ components.
 * Named .unit.mjs so the browser test runner ignores it.
 *
 * Walks every ui/<slug>/ and checks static rules from README.md's component
 * conventions and AGENTS.md's additions to them.
 * Every failure names the offending file, the rule, and what to do.
 */

import assert from "node:assert/strict"
import { readdirSync, readFileSync, existsSync } from "node:fs"
import { dirname, join, posix } from "node:path"
import { fileURLToPath } from "node:url"
import {
  readManifest,
  hashFile,
  deriveRequires,
  listLibFiles,
  STYLESHEETS,
} from "../scripts/manifest.mjs"
import {
  blankJsComments,
  buildInventory,
  exportNames,
  readInventory,
  diffInventory,
  inventoryEntries,
  INVENTORY_FILE,
  REMOVAL_HELP,
  ADDITION_HELP,
} from "../scripts/inventory.mjs"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const uiDir = join(repoRoot, "ui")
const testsDir = join(repoRoot, "tests")
const sitePagesDir = join(repoRoot, "site", "pages")
const registryPath = join(repoRoot, "site", "registry.js")
const kitRegistryPath = join(repoRoot, "registry.json")
const pkgPath = join(repoRoot, "package.json")

let passed = 0
let failed = 0
const tests = []

function test(name, fn) {
  tests.push([name, fn])
}

// ── Allowlists ──────────────────────────────────────────────────────

// Native controls a component page may name, keyed "<file> <tag>".
const NATIVE_CONTROL_ALLOWLIST = {
  "combobox.jsx select": "API prose names the hidden native select",
  "view-transitions.jsx button": "the card is the shared element that morphs; .pg-vt-card styles it",
}

// Components whose CSS block class intentionally differs from the dir slug.
// Each uses a subpart naming scheme (slug-part) or re-exports another component.
const BLOCK_CLASS_ALLOWLIST = {
  "alert-dialog": "re-exports dialog; compound class 'dialog alert-dialog' — all styling from dialog.css",
  breadcrumb: "no wrapper element; uses .breadcrumb-list / .breadcrumb-item subparts directly",
  button: "block class is .btn (upstream convention)",
  "button-group": "block class is .btn-group (matches button's .btn prefix)",
  collapsible: "no visible root; .collapsible-content is the styled part",
  combobox: "composite; .combobox-input-group is the visible root, not a bare .combobox",
  "context-menu": "re-exports dropdown-menu; compound class rides on .dropdown-menu",
  "data-table": "composite; toolbar/pagination/filter are all .data-table-* subparts",
  "date-picker": "CSS-only component; uses .date-picker-trigger / .date-picker-popover subparts",
  density: "no CSS file — sets data-density attribute only",
  format: "multiple formatter components; uses .format-relative / .format-bytes etc.",
  "form-fields": "composite wrappers; uses .form-field-row / .form-field-option subparts",
  resizable: "composite; .resizable-group / .resizable-panel / .resizable-handle subparts",
  select: "composite; .select-trigger / .select-content subparts (no bare .select root)",
  typography: "CSS-only component (no JSX); defines typographic utility classes",
}

// Components that are CSS-only or purely presentational — no interactive
// behavior requiring browser tests. Each must have a reason.
const STATIC_COMPONENTS = {
  alert: "presentational wrapper — renders a styled div with role=alert",
  "aspect-ratio": "CSS aspect-ratio wrapper, no interactivity",
  attachment: "presentational file-attachment card with remove button (delegated click only)",
  avatar: "image + fallback; loading state is native <img> behavior",
  breadcrumb: "presentational nav list with links — no managed state",
  bubble: "chat-bubble presentational wrapper",
  button: "native <button> wrapper — behavior is the browser's",
  "button-group": "layout wrapper grouping buttons — no own state",
  card: "presentational container with slots",
  "date-picker": "CSS-only (no JSX); popover wiring is in the demo page",
  empty: "presentational empty-state placeholder",
  field: "presentational form-field layout wrapper",
  input: "native <input> wrapper — no managed state",
  "input-group": "layout wrapper for input + addons — no own behavior",
  kbd: "presentational keyboard-shortcut badge",
  label: "native <label> wrapper",
  marker: "presentational dot/ring indicator",
  message: "presentational chat-message wrapper",
  "native-select": "native <select> wrapper — behavior is the browser's",
  separator: "presentational <hr> / divider",
  skeleton: "CSS-only loading placeholder — no interactivity",
  spinner: "CSS-only spinning indicator — no interactivity",
  table: "presentational <table> wrapper — no own state",
  typography: "CSS-only typographic classes (no JSX)",
}

// Indeterminate-loop animations: must use fixed literals, NOT motion tokens.
// Keyed by slug; value is the list of allowed {selector, duration} pairs.
const INDETERMINATE_LOOPS = {
  spinner: [{ selector: ".spinner", duration: "1s" }],
  skeleton: [{ selector: ".skeleton", duration: "2s" }],
  "status-dot": [
    { selector: '.status-dot[data-status="pending"]', duration: "2s" },
    { selector: ".status-dot--ring", duration: "2s" },
  ],
  badge: [{ selector: ".badge--glow", duration: "2s" }],
  // The sweep is the indeterminate loop; the glow is a "live" halo. Both are
  // infinite, so both must stay off --motion-scale. --glow-duration retimes
  // the halo only — the sweep's 1.5s is not a consumer knob.
  progress: [
    { selector: '.progress[data-state="indeterminate"] .progress-indicator', duration: "1.5s" },
    { selector: ".progress--glow", duration: "2s" },
  ],
  attachment: [{ selector: ".attachment--uploading::before", duration: "2s" }],
  "input-otp": [{ selector: ".input-otp-slot--caret::after", duration: "1s" }],
  toast: [{ selector: ".toast-loading-spinner", duration: "1s" }],
}

// Border declarations allowed a literal 1px instead of var(--border-width).
// Keyed "slug/file.css prop: value"; the value is the reason it is geometry,
// not an outline that theme.border.width should reach.
const BORDER_WIDTH_ALLOWLIST = {}

// Box-shadows allowed a literal ring spread instead of var(--ring-width).
// Keyed "slug/file.css: value"; the value is the reason it is not a focus ring
// that theme.ring should reach.
const RING_WIDTH_ALLOWLIST = {}

// Font sizes allowed a literal length instead of a var(--text-*) step.
// Keyed "slug/file.css prop: value"; the value is the reason the size must not
// follow theme.text.scale.
const FONT_SIZE_ALLOWLIST = {}

// Font weights allowed a literal number instead of var(--weight-*).
// Keyed "slug/file.css prop: value"; the value is the reason the weight must
// not follow theme.weight.
const FONT_WEIGHT_ALLOWLIST = {
  "typography/typography.css font-weight: 800":
    "the h1 display weight sits above the three theme.weight steps, as typeset's h1 does",
}

// Disabled-state rules allowed a literal opacity 0.5 instead of
// var(--disabled-opacity). Keyed "slug/file.css selector"; the value is the
// reason the fade must not follow theme.disabled.opacity.
const DISABLED_OPACITY_ALLOWLIST = {}

// Rules allowed a literal z-index of 10 or more instead of var(--layer-*).
// Keyed "slug/file.css selector"; the value is the reason the stacking must
// not follow theme.layers.
const Z_INDEX_ALLOWLIST = {
  "tooltip/tooltip.css .tooltip": "top layer; z-index has no effect (measured 2026-12-03)",
  "hover-card/hover-card.css .hover-card": "top layer; z-index has no effect (measured 2026-12-03)",
}

// Rules allowed to read the radius ramp (--radius, --radius-sm|md|lg|xl)
// instead of a var(--radius-<kind>). Keyed "slug/file.css selector"; the value
// is the reason the corner must not follow a kind in theme.radius.
const RADIUS_SIZE_ALLOWLIST = {
  "attachment/attachment.css .attachment--xs": "the xs size sits one rung under the panel corner of the default size",
  "attachment/attachment.css .attachment-media": "a thumbnail inset in the attachment, one rung inside its corner",
  "attachment/attachment.css .attachment--xs .attachment-media": "the xs thumbnail, one rung inside the xs corner",
  "bubble/bubble.css .bubble-group > .bubble:not(:first-child) > .bubble-content": "the tucked corner where grouped messages meet stays small whatever the bubble's corner",
  "bubble/bubble.css .bubble-group > .bubble:not(:last-child) > .bubble-content": "the tucked corner where grouped messages meet stays small whatever the bubble's corner",
  "bubble/bubble.css .bubble-group > .bubble--end:not(:first-child) > .bubble-content": "the tucked corner where grouped messages meet stays small whatever the bubble's corner",
  "bubble/bubble.css .bubble-group > .bubble--end:not(:last-child) > .bubble-content": "the tucked corner where grouped messages meet stays small whatever the bubble's corner",
  "carousel/carousel.css .carousel:focus-visible": "shapes the focus outline of a borderless region; there is no component corner to theme",
  "chart/chart.css .chart-surface:focus-visible": "shapes the focus outline of a borderless region; there is no component corner to theme",
  "tabs/tabs.css .tabs-content:focus-visible": "shapes the focus outline of a borderless region; there is no component corner to theme",
  "item/item.css .item": "a content row; components.item.tokens themes it, and item-group's panel corner wraps it",
  "item/item.css .item-media--icon": "the media box inside an item row, matching the row's corner",
  "item/item.css .item-media--image": "the media box inside an item row, matching the row's corner",
  "table/table.css @container vanillin-table (max-width: 40rem) .table--stack .table-row": "a table row stacked as a card in a narrow table, matching the item row's corner",
}

// Heights allowed a literal length of 1.5rem (24px) or more instead of a
// var(--control-height-*) step. Keyed "slug/file.css selector"; the value is the
// reason the height must not follow theme.control.scale.
const CONTROL_HEIGHT_ALLOWLIST = {
  "attachment/attachment.css .attachment-media": "a file thumbnail; media, not a control",
  "attachment/attachment.css .attachment--sm .attachment-media": "a file thumbnail; media, not a control",
  "attachment/attachment.css .attachment--vertical .attachment-media": "the preview band across a vertical attachment",
  "avatar/avatar.css .avatar": "a picture, sized as media",
  "breadcrumb/breadcrumb.css .breadcrumb-ellipsis": "an aria-hidden placeholder in a line of links, with no row of controls to match",
  "command/command.css .command-input": "the palette's search row, a band above the list off the control steps",
  "drawer/drawer.css .drawer--left .drawer-handle, .drawer--right .drawer-handle": "the length of a side drawer's grab bar",
  "empty/empty.css .empty-media svg": "an empty state's illustration",
  "empty/empty.css .empty-media--icon": "the icon tile of an empty state",
  "empty/empty.css .empty-media--icon svg": "the icon inside an empty state's tile",
  "input-group/input-group.css .input-group-textarea": "the minimum of a multi-line field, a few lines of text",
  "item/item.css .item-media--icon": "the media box of an item row",
  "item/item.css .item-media--image": "the media box of an item row",
  "sidebar/sidebar.css .sidebar-group-label": "a group's title row, text rather than a control",
  "sidebar/sidebar.css .sidebar-menu-button--lg": "an avatar beside two lines of text; its content sets the height",
  'slider/slider.css .slider[data-orientation="vertical"]': "the track length of a vertical slider",
  "stat-tile/stat-tile.css .stat-tile-icon": "the icon box of a stat tile; media, not a control",
  "table/table.css .table-head": "a table header row",
  "tabs/tabs.css .tabs-list": "the 24px touch floor of its triggers plus its 3px padding and their 1px inset; the step sets it above that",
  "textarea/textarea.css .textarea": "the minimum of a multi-line field, a few lines of text",
}

// Exported components that render only a context provider — no DOM node of
// their own, so there is nothing to spread rest props onto. Select and
// Combobox are NOT here: they forward leftover props to their trigger/input.
// Keyed "slug/ComponentName".
const PROVIDER_COMPONENTS = {
  "chart/ChartStyle": "emits a <style> from config — no DOM node to spread props onto",
  "context-menu/ContextMenu": "renders DropdownMenu + context; the trigger is a child part",
  "dialog/Dialog": "context provider; DialogContent renders the <dialog>",
  "dialog/DialogPortal": "portal wrapper, renders children elsewhere",
  "dropdown-menu/DropdownMenu": "context provider; trigger/content are child parts",
  "dropdown-menu/DropdownMenuSub": "nested-menu context provider",
  "form/FormField": "context provider around Controller — FormControl targets the control",
  "hover-card/HoverCard": "context provider; trigger/content are child parts",
  "menubar/MenubarMenu": "per-menu context provider inside Menubar",
  "message-scroller/MessageScrollerProvider": "context provider by name and contract",
  "page-header/PageHeaderProvider": "context provider; PageHeader and PageHeaderActions render the DOM",
  "popover/Popover": "context provider; trigger/content are child parts",
  "tooltip/Tooltip": "context provider; trigger/content are child parts",
  "tooltip/TooltipProvider": "shared-timer context provider by name and contract",
}

// ── Helpers ─────────────────────────────────────────────────────────

function listUiSlugs() {
  return readdirSync(uiDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

function listRegularFiles(dir, prefix = "") {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      results.push(...listRegularFiles(join(dir, entry.name), rel))
    } else if (entry.isFile() && entry.name !== ".van.json") {
      results.push(rel)
    }
  }
  return results.sort()
}

// Comments are blanked, not removed, so reported line numbers stay true.
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ""))
}

function stripJsComments(js) {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ""))
    .replace(/\/\/.*/g, "")
}

// Remove var(--…) calls so tokens inside them don't false-positive as
// hard-coded values (e.g. "ease" inside "var(--motion-ease)").
function stripVarCalls(s) {
  return s.replace(/var\([^)]*\)/g, "")
}

// Find every declaration of the given properties, wherever it sits on a line
// (one-line rules like `.x { animation: … }` must not evade the motion
// checks). Returns {prop, value, line}; value spans to the next ; or }.
function findDeclarations(content, props) {
  const re = new RegExp(`(?:^|[{;])\\s*(${props.join("|")})\\s*:\\s*([^;}]*)`, "g")
  const out = []
  let m
  while ((m = re.exec(content)) !== null) {
    const propOffset = m.index + m[0].indexOf(m[1])
    out.push({
      prop: m[1],
      value: m[2].replace(/\s+/g, " ").trim(),
      line: content.slice(0, propOffset).split("\n").length,
    })
  }
  return out
}

// ── Rule 1: Tokens only — no hex, no raw rgb/hsl, no --shadow-xs ───

test("tokens-only: no hex colours in CSS property values", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripComments(raw)
      const lines = content.split("\n")
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        // Skip lines that are selectors (contain { but not : before it) or
        // @-rules, data URIs, or id selectors in selectors context.
        // Only check property values: lines with a colon.
        if (!line.includes(":")) continue
        // Split at first colon to get the value portion.
        const valuePart = line.slice(line.indexOf(":") + 1)
        // Skip data URIs.
        if (valuePart.includes("data:")) continue
        // Match hex colour patterns in value context.
        const hexMatch = valuePart.match(/#[0-9a-fA-F]{3,8}\b/)
        if (hexMatch) {
          errors.push(
            `${slug}/${file}:${i + 1} — hex colour "${hexMatch[0]}" in value. ` +
              `Use a token var(--…) from globals.css instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (hex):\n  " + errors.join("\n  "))
})

test("tokens-only: no hex colours in JSX inline styles", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".jsx"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripJsComments(raw)
      // Match style={{ ... }} or style={...} with hex values.
      // Simpler: just look for hex in string literals and style props.
      const lines = content.split("\n")
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        // Skip SVG paths/viewBox/data attributes and imports.
        if (/\bviewBox\b|\bd=["']|import\s/.test(line)) continue
        // Look for hex in style-related contexts.
        const hexInStyle = line.match(/style\s*=\s*\{[^}]*#[0-9a-fA-F]{3,8}\b/)
        if (hexInStyle) {
          const hex = line.match(/#[0-9a-fA-F]{3,8}\b/)
          errors.push(
            `${slug}/${file}:${i + 1} — hex colour "${hex[0]}" in inline style. ` +
              `Use a token var(--…) instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (hex in JSX):\n  " + errors.join("\n  "))
})

test("tokens-only: no raw rgb()/hsl()/rgba()/hsla() in CSS", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripComments(raw)
      const lines = content.split("\n")
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        // color-mix(in oklab, …) is allowed; raw rgb/hsl is not.
        const match = line.match(/\b(rgba?|hsla?)\s*\(/)
        if (match) {
          errors.push(
            `${slug}/${file}:${i + 1} — raw ${match[1]}() colour. ` +
              `Use a token var(--…) or color-mix(in oklab, …) instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (rgb/hsl):\n  " + errors.join("\n  "))
})

test("tokens-only: no --shadow-xs anywhere in ui/", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css") || f.endsWith(".jsx"))) {
      const content = readFileSync(join(dir, file), "utf8")
      const lines = content.split("\n")
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes("--shadow-xs")) {
          errors.push(
            `${slug}/${file}:${i + 1} — banned token --shadow-xs. ` +
              `Use --shadow-sm instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (--shadow-xs):\n  " + errors.join("\n  "))
})

test("tokens-only: component borders are var(--border-width), never a literal 1px", () => {
  const props = ["border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-width)?"]
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const css = stripComments(readFileSync(join(dir, file), "utf8"))
      for (const { prop, value, line } of findDeclarations(css, props)) {
        if (!/(^|[\s,(])1px([\s,)]|$)/.test(value)) continue
        if (`${slug}/${file} ${prop}: ${value}` in BORDER_WIDTH_ALLOWLIST) continue
        errors.push(
          `${slug}/${file}:${line} — ${prop}: ${value}. Use var(--border-width), ` +
            `or add it to BORDER_WIDTH_ALLOWLIST with the reason its 1px is geometry.`,
        )
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (border width):\n  " + errors.join("\n  "))
})

test("tokens-only: focus rings are var(--ring-width), never a literal 0 0 0 3px", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const css = stripComments(readFileSync(join(dir, file), "utf8"))
      for (const { value, line } of findDeclarations(css, ["box-shadow"])) {
        if (!/(^|[\s,(])0 0 0 3px([\s,)]|$)/.test(value)) continue
        if (`${slug}/${file}: ${value}` in RING_WIDTH_ALLOWLIST) continue
        errors.push(
          `${slug}/${file}:${line} — box-shadow: ${value}. Draw the ring as ` +
            `0 0 0 var(--ring-offset) var(--background), 0 0 0 calc(var(--ring-offset) + var(--ring-width)) <colour>, ` +
            `or add it to RING_WIDTH_ALLOWLIST with the reason it is not a focus ring.`,
        )
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (ring width):\n  " + errors.join("\n  "))
})

// font-size and font declarations whose value, outside var() calls, holds a
// rem or px length.
function literalFontSizes(css) {
  return findDeclarations(stripComments(css), ["font-size", "font"]).filter(({ value }) =>
    /(^|[\s,(/])(\d+(\.\d+)?|\.\d+)(rem|px)([\s,)/]|$)/.test(stripVarCalls(value)),
  )
}

test("tokens-only: component font sizes are var(--text-*) steps, never a literal rem or px", () => {
  const sizes = (css) => literalFontSizes(css).map(({ prop, value }) => `${prop}: ${value}`)
  for (const ok of [
    ".a { font-size: var(--text-md); }",
    ".a { font-size: 0.875em }",
    ".a { font-size: 100% }",
    ".a { font-size: calc(var(--typeset-size) * 1.25) }",
    ".a { font-size: var(--x, 14px) }",
    ".a { font: inherit }",
    ".a { font-family: var(--font-mono); font-weight: 600; font-variant-numeric: tabular-nums }",
    ".a { /* font-size: 0.875rem; */ color: red }",
    ".a { line-height: 1.25rem }",
  ]) {
    assert.deepEqual(sizes(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, found] of [
    [".a { font-size: 0.875rem; }", "font-size: 0.875rem"],
    [".a{font-size:.75rem}", "font-size: .75rem"],
    [".a { color: red; font-size: 1rem }", "font-size: 1rem"],
    [".a { font-size: 14px }", "font-size: 14px"],
    [".a { font-size: calc(0.875rem + 1px) }", "font-size: calc(0.875rem + 1px)"],
    [".a { font: 600 0.875rem/1.25 var(--font-sans) }", "font: 600 0.875rem/1.25 var(--font-sans)"],
  ]) {
    assert.deepEqual(sizes(bad), [found], `the rule misses ${bad}`)
  }

  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { prop, value, line } of literalFontSizes(readFileSync(join(dir, file), "utf8"))) {
        if (`${slug}/${file} ${prop}: ${value}` in FONT_SIZE_ALLOWLIST) continue
        errors.push(
          `${slug}/${file}:${line} — ${prop}: ${value}. Use a var(--text-*) step from styles/globals.css, ` +
            `or add it to FONT_SIZE_ALLOWLIST with the reason it must not follow theme.text.scale.`,
        )
      }
    }
  }
  assert.equal(errors.length, 0, "tokens-only (font size):\n  " + errors.join("\n  "))
})

// font-weight declarations that read no var() and hold a number or an absolute
// keyword, and font shorthands whose weight is a number or bold.
function literalFontWeights(css) {
  return findDeclarations(stripComments(css), ["font-weight", "font"]).filter(({ prop, value }) => {
    const v = stripVarCalls(value).replace(/"[^"]*"|'[^']*'/g, "")
    if (prop === "font-weight") {
      return !value.includes("var(") && /(^|[\s,(])(\d+(\.\d+)?|\.\d+|normal|bold)([\s,)]|$)/.test(v)
    }
    return /(^|\s)(\d+(\.\d+)?|\.\d+|bold)(\s|$)/.test(v.replace(/\/\s*\S+/g, " "))
  })
}

test("tokens-only: component font weights are var(--weight-*), never a literal number", () => {
  const weights = (css) => literalFontWeights(css).map(({ prop, value }) => `${prop}: ${value}`)
  for (const ok of [
    ".a { font-weight: var(--weight-medium); }",
    ".a { font-weight: var(--x, 500) }",
    ".a { font-weight: calc(var(--weight-medium) * 1.1) }",
    ".a { font-weight: min(var(--weight-semibold), 700) }",
    ".a { font-weight: clamp(100, var(--weight-normal), 900) }",
    ".a { font-weight: inherit }",
    ".a { font-weight: bolder }",
    ".a { font: inherit }",
    ".a { font: var(--text-md)/1.25 var(--font-sans) }",
    ".a { font: 0.875rem / 1.5 var(--font-sans) }",
    '.a { font: 12px/1 "Bold 600 Sans" }',
    ".a { font-size: 600px; line-height: 1.5; font-variant-numeric: tabular-nums }",
    ".a { /* font-weight: 500; */ color: red }",
  ]) {
    assert.deepEqual(weights(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, found] of [
    [".a { font-weight: 500; }", "font-weight: 500"],
    [".a{font-weight:600}", "font-weight: 600"],
    [".a { color: red; font-weight: 450.5 }", "font-weight: 450.5"],
    [".a { font-weight: normal }", "font-weight: normal"],
    [".a { font-weight: bold }", "font-weight: bold"],
    [".a { font-weight: calc(500 + 100) }", "font-weight: calc(500 + 100)"],
    [".a { font: 600 0.875rem/1.25 var(--font-sans) }", "font: 600 0.875rem/1.25 var(--font-sans)"],
    [".a { font: italic 500 var(--text-md) var(--font-sans) }", "font: italic 500 var(--text-md) var(--font-sans)"],
    [".a { font: bold 1rem sans-serif }", "font: bold 1rem sans-serif"],
  ]) {
    assert.deepEqual(weights(bad), [found], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { prop, value, line } of literalFontWeights(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${prop}: ${value}`
        if (key in FONT_WEIGHT_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${prop}: ${value}. Use var(--weight-normal|medium|semibold) from styles/globals.css, ` +
            `or add it to FONT_WEIGHT_ALLOWLIST with the reason it must not follow theme.weight.`,
        )
      }
    }
  }
  for (const key of Object.keys(FONT_WEIGHT_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`FONT_WEIGHT_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "tokens-only (font weight):\n  " + errors.join("\n  "))
})

// Every declaration of `prop` with the preludes of the blocks around it,
// outermost first, so a rule inside @media keeps its own selector.
function declarationsInRules(css, prop) {
  const content = stripComments(css)
  const out = []
  const preludes = []
  let start = 0
  for (let i = 0; i < content.length; i++) {
    if (content[i] === "{") {
      preludes.push(content.slice(start, i).replace(/\s+/g, " ").trim())
      start = i + 1
    } else if (content[i] === "}") {
      const re = new RegExp(`(^|;)(\\s*)${prop}\\s*:\\s*([^;]*)`, "g")
      const body = content.slice(start, i)
      let m
      while ((m = re.exec(body)) !== null) {
        const at = start + m.index + m[1].length + m[2].length
        out.push({
          selector: preludes.join(" "),
          value: m[3].replace(/\s+/g, " ").trim(),
          line: content.slice(0, at).split("\n").length,
        })
      }
      preludes.pop()
      start = i + 1
    }
  }
  return out
}

function withoutNot(selector) {
  let out = ""
  for (let i = 0; i < selector.length; i++) {
    if (!selector.startsWith(":not(", i)) {
      out += selector[i]
      continue
    }
    let depth = 0
    for (i += 4; i < selector.length; i++) {
      if (selector[i] === "(") depth++
      else if (selector[i] === ")" && --depth === 0) break
    }
  }
  return out
}

// opacity 0.5 declared in a rule whose selector, outside :not(), holds
// :disabled, [data-disabled] or [aria-disabled].
function literalDisabledOpacities(css) {
  return declarationsInRules(css, "opacity").filter(({ selector, value }) => {
    if (!/:disabled(?![\w-])|\[(data|aria)-disabled(?=[\]~|^$*=\s])/.test(withoutNot(selector))) return false
    if (!/^(\d+(\.\d+)?|\.\d+)%?$/.test(value)) return false
    return (value.endsWith("%") ? parseFloat(value) / 100 : Number(value)) === 0.5
  })
}

test("tokens-only: a disabled control fades by var(--disabled-opacity), never a literal 0.5", () => {
  const found = (css) => literalDisabledOpacities(css).map(({ selector, value }) => `${selector} { opacity: ${value} }`)
  for (const ok of [
    ".a:disabled { opacity: var(--disabled-opacity); }",
    ".a:disabled { opacity: 0.7 }",
    ".a { opacity: 0.5 }",
    ".a > svg { opacity: .5 }",
    "@keyframes k { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }",
    ".a:not(:disabled):hover { opacity: 0.5 }",
    '.a:not([aria-disabled="true"]) { opacity: 0.5 }',
    ".a[data-disabled-reason] { opacity: 0.5 }",
    ".a:disabled { pointer-events: none } .b { opacity: 0.5 }",
    ".a { /* .b:disabled { opacity: 0.5 } */ color: red }",
  ]) {
    assert.deepEqual(found(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, hit] of [
    [".a:disabled { opacity: 0.5; }", ".a:disabled { opacity: 0.5 }"],
    [".a:disabled{pointer-events:none;opacity:.5}", ".a:disabled { opacity: .5 }"],
    [".a[data-disabled] { opacity: 50% }", ".a[data-disabled] { opacity: 50% }"],
    ['.a[aria-disabled="true"] { opacity: 0.50 }', '.a[aria-disabled="true"] { opacity: 0.50 }'],
    ['.a[data-disabled="true"] .b { opacity: 0.5 }', '.a[data-disabled="true"] .b { opacity: 0.5 }'],
    [".a:hover,\n.a:disabled { opacity: 0.5 }", ".a:hover, .a:disabled { opacity: 0.5 }"],
    [".a:not(.b):disabled { opacity: 0.5 }", ".a:not(.b):disabled { opacity: 0.5 }"],
    ["@media (hover: hover) { .a:disabled { opacity: 0.5 } }", "@media (hover: hover) .a:disabled { opacity: 0.5 }"],
  ]) {
    assert.deepEqual(found(bad), [hit], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { selector, value, line } of literalDisabledOpacities(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${selector}`
        if (key in DISABLED_OPACITY_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${selector} { opacity: ${value} }. Use var(--disabled-opacity) from styles/globals.css, ` +
            `or add it to DISABLED_OPACITY_ALLOWLIST with the reason it must not follow theme.disabled.opacity.`,
        )
      }
    }
  }
  for (const key of Object.keys(DISABLED_OPACITY_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`DISABLED_OPACITY_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "tokens-only (disabled opacity):\n  " + errors.join("\n  "))
})

// A z-index of 10 or more written as a bare integer.
function literalPageZIndexes(css) {
  return declarationsInRules(css, "z-index").filter(({ value }) => /^[+-]?\d+$/.test(value) && Number(value) >= 10)
}

test("tokens-only: a page-level z-index is var(--layer-*), never a literal of 10 or more", () => {
  const found = (css) => literalPageZIndexes(css).map(({ selector, value }) => `${selector} { z-index: ${value} }`)
  for (const ok of [
    ".a { z-index: var(--layer-sidebar) }",
    ".a { z-index: calc(var(--layer-navigation) + 1) }",
    ".a { z-index: 9 }",
    ".a { z-index: 1 } .b { z-index: 0 } .c { z-index: -1 }",
    ".a { z-index: var(--toast-z, 1) }",
    ".a { z-index: auto }",
    ".a { /* .b { z-index: 50 } */ color: red }",
  ]) {
    assert.deepEqual(found(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, hit] of [
    [".a { z-index: 10; }", ".a { z-index: 10 }"],
    [".a{position:fixed;z-index:9999}", ".a { z-index: 9999 }"],
    ["@media (min-width: 48rem) { .a > .b { z-index: 50 } }", "@media (min-width: 48rem) .a > .b { z-index: 50 }"],
  ]) {
    assert.deepEqual(found(bad), [hit], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { selector, value, line } of literalPageZIndexes(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${selector}`
        if (key in Z_INDEX_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${selector} { z-index: ${value} }. Use a var(--layer-*) from styles/globals.css, ` +
            `or add it to Z_INDEX_ALLOWLIST with the reason it must not follow theme.layers.`,
        )
      }
    }
  }
  for (const key of Object.keys(Z_INDEX_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`Z_INDEX_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "tokens-only (z-index):\n  " + errors.join("\n  "))
})

// Declarations, custom properties included, that read the ramp itself.
function rampRadii(css) {
  return declarationsInRules(css, "[-\\w]+").filter(({ value }) => /var\(\s*--radius(-(sm|md|lg|xl))?\s*[,)]/.test(value))
}

test("tokens-only: a component corner is var(--radius-<kind>), never a rung of the radius ramp", () => {
  const found = (css) => rampRadii(css).map(({ selector, value }) => `${selector} { ${value} }`)
  for (const ok of [
    ".a { border-radius: var(--radius-control) }",
    ".a { border-start-start-radius: var(--radius-item) }",
    ".a { border-radius: calc(var(--radius-control) + 2px) }",
    ".a { border-radius: 9999px } .b { border-radius: 50% } .c { border-radius: 0 }",
    ".a { border-radius: inherit }",
    ".a { --cell-radius: var(--radius-control) }",
    ".a { /* .b { border-radius: var(--radius-md) } */ color: red }",
  ]) {
    assert.deepEqual(found(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, hit] of [
    [".a { border-radius: var(--radius-md); }", ".a { var(--radius-md) }"],
    [".a{border-end-end-radius:var(--radius)}", ".a { var(--radius) }"],
    [".a { border-radius: var(--radius-lg) var(--radius-lg) 0 0 }", ".a { var(--radius-lg) var(--radius-lg) 0 0 }"],
    [".a { --cell-radius: var(--radius-sm) }", ".a { var(--radius-sm) }"],
    [".a { --cell: var(--radius-md) }", ".a { var(--radius-md) }"],
    [".a { border-radius: calc(var(--radius-xl) + 0.5rem) }", ".a { calc(var(--radius-xl) + 0.5rem) }"],
    ["@container t (max-width: 40rem) { .a .b { border-radius: var(--radius-md) } }", "@container t (max-width: 40rem) .a .b { var(--radius-md) }"],
  ]) {
    assert.deepEqual(found(bad), [hit], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { selector, value, line } of rampRadii(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${selector}`
        if (key in RADIUS_SIZE_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${selector} { ${value} }. Use the var(--radius-<kind>) from styles/globals.css ` +
            `for this kind of component, or add it to RADIUS_SIZE_ALLOWLIST with the reason it must not follow a kind.`,
        )
      }
    }
  }
  for (const key of Object.keys(RADIUS_SIZE_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`RADIUS_SIZE_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "tokens-only (radius):\n  " + errors.join("\n  "))
})

// A control step behind the WCAG 2.5.8 touch floor, max(24px, var(--control-height-*)).
const TOUCH_FLOOR = /max\(\s*24px\s*,\s*var\(--control-height-[a-z0-9]+\)\s*\)/g

// Height declarations whose value, outside var() calls and touch floors, holds
// a length of at least the smallest control step, 1.5rem (24px). Shorter ones
// are icons and indicators.
function literalControlHeights(css) {
  return ["height", "block-size", "min-height", "min-block-size"]
    .flatMap((prop) => declarationsInRules(css, prop).map((d) => ({ prop, ...d })))
    .filter(({ value }) =>
      [...stripVarCalls(value.replace(TOUCH_FLOOR, "")).matchAll(/(?<![\w.-])(\d+(?:\.\d+)?|\.\d+)(rem|px)\b/g)].some(
        ([, n, unit]) => Number(n) * (unit === "rem" ? 16 : 1) >= 24,
      ),
    )
}

test("tokens-only: a control height is var(--control-height-*), never a literal rem or px", () => {
  const found = (css) => literalControlHeights(css).map(({ selector, prop, value }) => `${selector} ${prop}: ${value}`)
  for (const ok of [
    ".a { height: var(--control-height-md) }",
    ".a { block-size: calc(var(--control-height-sm) - 2px) }",
    ".a { height: 1rem; block-size: 1.25rem; min-height: 23px }",
    ".a { height: 100% } .b { height: calc(100% - 1px) }",
    ".a { height: var(--cell, 2.25rem) }",
    ".a { max-height: 20rem; max-block-size: 18rem }",
    ".a { line-height: 2rem; min-width: 2.25rem; inline-size: 2.5rem }",
    ".a { transition-property: width, height }",
    ".a { /* height: 2.25rem; */ color: red }",
    ".a { height: max(24px, var(--control-height-2xs)) }",
  ]) {
    assert.deepEqual(found(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, hit] of [
    [".a { height: 2.25rem; }", ".a height: 2.25rem"],
    [".a{block-size:1.5rem}", ".a block-size: 1.5rem"],
    [".a { min-block-size: 2.25rem }", ".a min-block-size: 2.25rem"],
    [".a { min-height: 36px }", ".a min-height: 36px"],
    [".a { height: calc(2rem + 2px) }", ".a height: calc(2rem + 2px)"],
    [".a { height: .75rem; height: 3rem }", ".a height: 3rem"],
    [".a { height: max(24px, var(--control-height-xs), 2rem) }", ".a height: max(24px, var(--control-height-xs), 2rem)"],
    ["@container t (max-width: 40rem) { .a .b { height: 2rem } }", "@container t (max-width: 40rem) .a .b height: 2rem"],
  ]) {
    assert.deepEqual(found(bad), [hit], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { selector, prop, value, line } of literalControlHeights(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${selector}`
        if (key in CONTROL_HEIGHT_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${selector} { ${prop}: ${value} }. Use a var(--control-height-*) step from styles/globals.css, ` +
            `or add it to CONTROL_HEIGHT_ALLOWLIST with the reason it must not follow theme.control.scale.`,
        )
      }
    }
  }
  for (const key of Object.keys(CONTROL_HEIGHT_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`CONTROL_HEIGHT_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "tokens-only (control height):\n  " + errors.join("\n  "))
})

// Sizes that read --control-height-2xs or -xs bare. Below scale 1 those steps
// fall under 24px, so a target reads them through the touch floor. Keyed
// "slug/file.css selector"; the value is why the part is no target.
const SMALL_STEP_ALLOWLIST = {
  "badge/badge.css .badge--chip": "a chip's body; its remove button is the target, and keeps a 24px circle clear of others",
}

function bareSmallSteps(css) {
  return ["height", "block-size", "min-height", "min-block-size", "width", "inline-size", "min-width", "min-inline-size"]
    .flatMap((prop) => declarationsInRules(css, prop).map((d) => ({ prop, ...d })))
    .filter(({ value }) => /var\(--control-height-(2xs|xs)\)/.test(value.replace(TOUCH_FLOOR, "")))
}

test("touch floor: a size on the 2xs or xs control step goes through max(24px, …)", () => {
  const found = (css) => bareSmallSteps(css).map(({ selector, prop, value }) => `${selector} ${prop}: ${value}`)
  for (const ok of [
    ".a { height: max(24px, var(--control-height-2xs)) }",
    ".a { inline-size: max( 24px , var(--control-height-xs) ) }",
    ".a { height: var(--control-height-sm) }",
    ".a { line-height: var(--control-height-xs) }",
  ]) {
    assert.deepEqual(found(ok), [], `the rule flags ${ok}`)
  }
  for (const [bad, hit] of [
    [".a { height: var(--control-height-2xs) }", ".a height: var(--control-height-2xs)"],
    [".a{inline-size:var(--control-height-xs)}", ".a inline-size: var(--control-height-xs)"],
    [".a { width: calc(var(--control-height-xs) + 2px) }", ".a width: calc(var(--control-height-xs) + 2px)"],
    [".a { block-size: max(20px, var(--control-height-2xs)) }", ".a block-size: max(20px, var(--control-height-2xs))"],
  ]) {
    assert.deepEqual(found(bad), [hit], `the rule misses ${bad}`)
  }

  const errors = []
  const seen = new Set()
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      for (const { selector, prop, value, line } of bareSmallSteps(readFileSync(join(dir, file), "utf8"))) {
        const key = `${slug}/${file} ${selector}`
        if (key in SMALL_STEP_ALLOWLIST) {
          seen.add(key)
          continue
        }
        errors.push(
          `${slug}/${file}:${line} — ${selector} { ${prop}: ${value} }. Write max(24px, ${value.trim()}) so the target keeps 24px below scale 1, ` +
            `or add it to SMALL_STEP_ALLOWLIST with the reason the part is no target.`,
        )
      }
    }
  }
  for (const key of Object.keys(SMALL_STEP_ALLOWLIST)) {
    if (!seen.has(key)) errors.push(`SMALL_STEP_ALLOWLIST entry "${key}" matches no declaration; remove it`)
  }
  assert.equal(errors.length, 0, "touch floor:\n  " + errors.join("\n  "))
})

// ── Rule 2: Motion — no hard-coded durations/easings ────────────────

test("motion: transitions use var(--motion-*), not hard-coded values", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripComments(raw)
      const decls = findDeclarations(content, [
        "transition",
        "transition-duration",
        "transition-timing-function",
      ])
      for (const { value, line } of decls) {
        if (value === "none") continue
        // Strip var() calls so tokens don't false-positive.
        const bare = stripVarCalls(value)
        // Check for hard-coded time values (not 0s/0ms).
        const timeRe = /\b(\d*\.?\d+)(ms|s)\b/g
        let m
        while ((m = timeRe.exec(bare)) !== null) {
          const val = m[1] + m[2]
          if (val === "0s" || val === "0ms") continue
          errors.push(
            `${slug}/${file}:${line} — hard-coded transition duration "${val}". ` +
              `Use var(--motion-fast) or var(--motion-medium) instead.`
          )
        }
        // Check for hard-coded easings.
        const easingRe = /\b(ease-in-out|ease-in|ease-out|ease|linear|cubic-bezier\s*\([^)]+\))\b/g
        while ((m = easingRe.exec(bare)) !== null) {
          errors.push(
            `${slug}/${file}:${line} — hard-coded transition easing "${m[1]}". ` +
              `Use var(--motion-ease) instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "motion (transitions):\n  " + errors.join("\n  "))
})

test("motion: animations use var(--motion-*), except indeterminate loops", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    const isIndeterminate = slug in INDETERMINATE_LOOPS
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripComments(raw)
      const decls = findDeclarations(content, [
        "animation",
        "animation-duration",
        "animation-timing-function",
      ])
      for (const { value: fullValue, line } of decls) {
        if (fullValue === "none") continue

        const hasInfinite = /\binfinite\b/.test(fullValue)

        if (hasInfinite) {
          // Indeterminate loop: must have a FIXED literal, must NOT use a
          // motion token (it must not track --motion-scale) — the inverse of
          // the rule for finite animations.
          if (!isIndeterminate) {
            errors.push(
              `${slug}/${file}:${line} — infinite animation in a slug not in INDETERMINATE_LOOPS. ` +
                `Indeterminate loops use a fixed literal duration (never a motion token); ` +
                `add {selector, duration} to INDETERMINATE_LOOPS with a reason.`
            )
          } else if (fullValue.includes("var(--motion")) {
            errors.push(
              `${slug}/${file}:${line} — indeterminate loop uses a motion token. ` +
                `Indeterminate animations must use a fixed literal (they must not track --motion-scale).`
            )
          }
          continue
        }

        // Non-indeterminate animation: must use var(--motion-*).
        const bare = stripVarCalls(fullValue)
        const timeRe = /\b(\d*\.?\d+)(ms|s)\b/g
        let m
        while ((m = timeRe.exec(bare)) !== null) {
          const val = m[1] + m[2]
          if (val === "0s" || val === "0ms") continue
          errors.push(
            `${slug}/${file}:${line} — hard-coded animation duration "${val}". ` +
              `Use var(--motion-fast) or var(--motion-medium) instead.`
          )
        }
        const easingRe = /\b(ease-in-out|ease-in|ease-out|ease|linear|cubic-bezier\s*\([^)]+\))\b/g
        while ((m = easingRe.exec(bare)) !== null) {
          errors.push(
            `${slug}/${file}:${line} — hard-coded animation easing "${m[1]}". ` +
              `Use var(--motion-ease) instead.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "motion (animations):\n  " + errors.join("\n  "))
})

test("motion: indeterminate loops do NOT use motion tokens", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      const raw = readFileSync(join(dir, file), "utf8")
      const content = stripComments(raw)
      for (const { value, line } of findDeclarations(content, ["animation"])) {
        if (/\binfinite\b/.test(value) && value.includes("var(--motion")) {
          errors.push(
            `${slug}/${file}:${line} — indeterminate loop references a motion token. ` +
              `Use a fixed literal instead; indeterminate animations must not track --motion-scale.`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "motion (indeterminate loops):\n  " + errors.join("\n  "))
})

// ── Rule 3: Naming — block class matches dir slug ───────────────────

test("naming: CSS defines a block class matching the dir slug", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    if (slug in BLOCK_CLASS_ALLOWLIST) continue
    const dir = join(uiDir, slug)
    const cssFile = join(dir, `${slug}.css`)
    if (!existsSync(cssFile)) {
      errors.push(
        `${slug}/ — no ${slug}.css file found. ` +
          `Create ${slug}.css with a .${slug} block class, or add to BLOCK_CLASS_ALLOWLIST with a reason.`
      )
      continue
    }
    const content = stripComments(readFileSync(cssFile, "utf8"))
    // Look for the block class: .slug followed by space, {, :, [, comma, or newline.
    const blockClassRe = new RegExp(`\\.${slug.replace(/-/g, "\\-")}(?=[\\s{:,\\[])`)
    if (!blockClassRe.test(content)) {
      // Check if it uses subpart naming (slug-part).
      const subpartRe = new RegExp(`\\.${slug.replace(/-/g, "\\-")}-`)
      if (subpartRe.test(content)) {
        errors.push(
          `${slug}/${slug}.css — no .${slug} block class (only subparts like .${slug}-*). ` +
            `Add a .${slug} block class or add to BLOCK_CLASS_ALLOWLIST if intentional.`
          )
      } else {
        errors.push(
          `${slug}/${slug}.css — no .${slug} block class found. ` +
            `Add .${slug} as the block class or add to BLOCK_CLASS_ALLOWLIST with a reason.`
        )
      }
    }
  }
  assert.equal(errors.length, 0, "naming (block class):\n  " + errors.join("\n  "))
})

// ── Rule 4: Demo page + registry ────────────────────────────────────

test("demo-page: component pages use kit controls, not native ones", () => {
  const errors = []
  for (const file of readdirSync(sitePagesDir).filter((name) => name.endsWith(".jsx"))) {
    const source = readFileSync(join(sitePagesDir, file), "utf8")
    for (const [, tag] of source.matchAll(/<(button|input|kbd|select|textarea)\b/g)) {
      if (NATIVE_CONTROL_ALLOWLIST[`${file} ${tag}`]) continue
      errors.push(
        `site/pages/${file} — <${tag}>. Use the ui/ component, in the demo and in its code sample, ` +
          `or add "${file} ${tag}" to NATIVE_CONTROL_ALLOWLIST with a reason.`
      )
    }
  }
  assert.equal(errors.length, 0, "demo-page (native controls):\n  " + errors.join("\n  "))
})

test("demo-page: every ui/ slug has site/pages/<slug>.jsx", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const page = join(sitePagesDir, `${slug}.jsx`)
    if (!existsSync(page)) {
      errors.push(
        `${slug} — missing site/pages/${slug}.jsx. ` +
          `Create a demo page so the component is documented on the docs site.`
      )
    }
  }
  assert.equal(errors.length, 0, "demo-page (missing):\n  " + errors.join("\n  "))
})

test("demo-page: every ui/ slug has a registry entry", () => {
  const errors = []
  const registrySrc = readFileSync(registryPath, "utf8")
  for (const slug of listUiSlugs()) {
    // Check for a key matching the slug in the registry.
    const keyRe = new RegExp(`["']?${slug.replace(/-/g, "\\-")}["']?\\s*:`)
    if (!keyRe.test(registrySrc)) {
      errors.push(
        `${slug} — no entry in site/registry.js. ` +
          `Add: "${slug}": { title: "…", page: lazy(() => import("./pages/${slug}.jsx")) }`
      )
    }
  }
  assert.equal(errors.length, 0, "demo-page (registry):\n  " + errors.join("\n  "))
})

test("demo-page: no two registry entries resolve to the same page module", () => {
  const registrySrc = readFileSync(registryPath, "utf8")
  // Extract all import("...") paths from the registry section. Keys may be
  // bare identifiers (introduction:) or quoted ("date-picker":).
  const importRe = /(?:["']([^"']+)["']|([\w$]+))\s*:\s*\{[^}]*?import\(["']([^"']+)["']\)/g
  const moduleMap = new Map() // module path -> array of slug keys
  let m
  while ((m = importRe.exec(registrySrc)) !== null) {
    const key = m[1] ?? m[2]
    const mod = m[3]
    if (!moduleMap.has(mod)) moduleMap.set(mod, [])
    moduleMap.get(mod).push(key)
  }
  // The regex matching nothing must be a failure, not a vacuous pass.
  assert.ok(
    moduleMap.size > 0,
    "demo-page (duplicate modules): extracted zero registry entries — the registry format changed and this check needs updating."
  )
  const errors = []
  for (const [mod, keys] of moduleMap) {
    if (keys.length > 1) {
      errors.push(
        `Registry entries [${keys.join(", ")}] share page module "${mod}". ` +
          `Each slug must have its own page module — see 0f48e2fe84de.`
      )
    }
  }
  assert.equal(errors.length, 0, "demo-page (duplicate modules):\n  " + errors.join("\n  "))
})

// ── Rule 5: Test presence ───────────────────────────────────────────

test("test-presence: interactive components have tests/<slug>.test.mjs", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    if (slug in STATIC_COMPONENTS) continue
    const testFile = join(testsDir, `${slug}.test.mjs`)
    if (!existsSync(testFile)) {
      errors.push(
        `${slug} — interactive component missing tests/${slug}.test.mjs. ` +
          `Add browser tests, or add to STATIC_COMPONENTS if purely presentational.`
      )
    }
  }
  assert.equal(errors.length, 0, "test-presence (missing):\n  " + errors.join("\n  "))
})

test("test-presence: every .test.mjs has export default", () => {
  const errors = []
  const testFiles = readdirSync(testsDir).filter((f) => f.endsWith(".test.mjs"))
  for (const file of testFiles) {
    const content = readFileSync(join(testsDir, file), "utf8")
    if (!content.includes("export default")) {
      errors.push(
        `tests/${file} — no default export. ` +
          `Browser test files must export default an async function. ` +
          `Rename to .unit.mjs if this is a pure-node test.`
      )
    }
  }
  assert.equal(errors.length, 0, "test-presence (export default):\n  " + errors.join("\n  "))
})

// ── Rule 5b: Engine skips name a launchable engine and a reason ─────

/** The keys of tests/run.mjs's `engines` object: the engines VANILLIN_BROWSER can launch. */
function runnerEngines(src) {
  const body = /^const engines = \{\n([\s\S]*?)^\}/m.exec(src)?.[1] ?? ""
  return [...body.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1])
}

// Only an inline object of string literals is readable here, so any other
// form of the option is a problem rather than a pass. The raw source is
// scanned: stripJsComments would also eat a line's tail after a "//" in a URL.
function engineSkipProblems(src, engines) {
  const problems = []
  for (const m of src.matchAll(/\bunsupported\b["'`]?\s*\]?\s*:|[{,]\s*unsupported\s*[,}]/g)) {
    const at = `${src.slice(0, m.index).split("\n").length}: `
    const option = m[0].startsWith("unsupported") && /^unsupported\s*:\s*\{([^{}]*)\}/.exec(src.slice(m.index))
    if (!option) {
      problems.push(`${at}write unsupported as { <engine>: "<missing feature>" } inline`)
      continue
    }
    const entry = /\s*(\w+)\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*(?:,|$)/y
    let entries = 0
    while (entry.lastIndex < option[1].length) {
      const start = entry.lastIndex
      const e = entry.exec(option[1])
      if (!e) {
        if (option[1].slice(start).trim()) problems.push(`${at}each reason must be a string literal`)
        break
      }
      entries++
      const [, key, reason] = e
      if (!engines.includes(key)) problems.push(`${at}${key} is not an engine tests/run.mjs launches (${engines.join(", ")})`)
      if (!reason.slice(1, -1).trim()) problems.push(`${at}${key}'s reason is empty; name the missing feature`)
    }
    if (!entries && !option[1].trim()) problems.push(`${at}unsupported lists no engine`)
  }
  return problems
}

test("engine-skip: every unsupported engine is one tests/run.mjs launches, with a reason", () => {
  const engines = runnerEngines(readFileSync(join(testsDir, "run.mjs"), "utf8"))
  // Precondition: a reshaped engines object would yield no names and fail every skip.
  assert.ok(engines.includes("chrome") && engines.includes("webkit"), `tests/run.mjs's engines read as ${JSON.stringify(engines)} — update runnerEngines`)
  const sample = (option) => `await test("t", async () => {}, ${option})`
  for (const ok of ['{ unsupported: { webkit: "no forced-color-adjust" } }', `{ unsupported: { webkit: 'a, b', firefox: "c" } }`]) {
    assert.deepEqual(engineSkipProblems(sample(ok), engines), [], `the rule flags ${ok}`)
  }
  for (const [bad, problem] of [
    ['{ unsupported: { webkit: "" } }', /webkit's reason is empty/],
    ['{ unsupported: { webkit: "  " } }', /webkit's reason is empty/],
    ['{ unsupported: { safari: "no forced-color-adjust" } }', /safari is not an engine/],
    ['{ unsupported: { webkit: reason } }', /must be a string literal/],
    ["{ unsupported: reasons }", /write unsupported as/],
    ["{ unsupported }", /write unsupported as/],
    ['{ "unsupported": { webkit: "" } }', /write unsupported as/],
    ['{ ["unsupported"]: { safari: "x" } }', /write unsupported as/],
    ["{ unsupported: {} }", /lists no engine/],
  ]) {
    assert.match(engineSkipProblems(sample(bad), engines).join("\n"), problem, `the rule misses ${bad}`)
  }

  const errors = []
  for (const file of readdirSync(testsDir).filter((f) => f.endsWith(".test.mjs"))) {
    for (const problem of engineSkipProblems(readFileSync(join(testsDir, file), "utf8"), engines)) errors.push(`tests/${file}:${problem}`)
  }
  assert.equal(errors.length, 0, "engine-skip:\n  " + errors.join("\n  "))
})

// ── Rule 6: Manifest freshness + import graph ───────────────────────

test("manifest: every ui/ dir has .van.json", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    if (!readManifest(join(uiDir, slug))) {
      errors.push(
        `${slug}/ — missing .van.json. ` +
          `Run: node scripts/manifest.mjs --write`
      )
    }
  }
  assert.equal(errors.length, 0, "manifest (missing):\n  " + errors.join("\n  "))
})

test("manifest: files map matches the tree exactly (no missing/extra, hashes current)", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    const manifest = readManifest(dir)
    if (!manifest) continue

    const actualFiles = listRegularFiles(dir)
    const manifestFiles = Object.keys(manifest.files).sort()

    // Missing from manifest.
    for (const f of actualFiles) {
      if (!manifest.files[f]) {
        errors.push(
          `${slug}/.van.json — file "${f}" exists on disk but missing from manifest. ` +
            `Run: node scripts/manifest.mjs --write`
        )
      }
    }
    // Extra in manifest.
    for (const f of manifestFiles) {
      if (!actualFiles.includes(f)) {
        errors.push(
          `${slug}/.van.json — manifest lists "${f}" but file is missing on disk. ` +
            `Run: node scripts/manifest.mjs --write`
        )
      }
    }
    // Hash mismatches.
    for (const f of actualFiles) {
      if (manifest.files[f]) {
        const actual = hashFile(join(dir, f))
        if (actual !== manifest.files[f]) {
          errors.push(
            `${slug}/.van.json — hash mismatch for "${f}" (file was modified since last manifest write). ` +
              `Run: node scripts/manifest.mjs --write`
          )
        }
      }
    }
  }
  assert.equal(errors.length, 0, "manifest (files):\n  " + errors.join("\n  "))
})

test("manifest: requires matches deriveRequires()", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    const manifest = readManifest(dir)
    if (!manifest) continue

    const actual = deriveRequires(dir)
    const recorded = [...(manifest.requires || [])].sort()

    if (JSON.stringify(actual) !== JSON.stringify(recorded)) {
      errors.push(
        `${slug}/.van.json — requires mismatch. ` +
          `Manifest: [${recorded.join(", ")}]; derived: [${actual.join(", ")}]. ` +
          `Run: node scripts/manifest.mjs --write`
      )
    }
  }
  assert.equal(errors.length, 0, "manifest (requires):\n  " + errors.join("\n  "))
})

// ── Rule 6b: Substrate sidecars (lib/, styles/) ─────────────────────

// lib/ and styles/ are the substrate a consumer receives alongside components.
// Without a recorded hash the CLI cannot tell a consumer's edit from an
// upstream change, so these rules keep both sidecars honest.

const SUBSTRATE = [
  ["lib", () => listLibFiles(join(repoRoot, "lib"))],
  ["styles", () => STYLESHEETS],
]

test("substrate: lib/ and styles/ each have .van.json", () => {
  const errors = []
  for (const [name] of SUBSTRATE) {
    if (!readManifest(join(repoRoot, name))) {
      errors.push(`${name}/ — missing .van.json. Run: npm run contracts`)
    }
  }
  assert.equal(errors.length, 0, "substrate (missing):\n  " + errors.join("\n  "))
})

test("substrate: recorded hashes match the files on disk", () => {
  const errors = []
  for (const [name, expected] of SUBSTRATE) {
    const manifest = readManifest(join(repoRoot, name))
    if (!manifest) continue
    for (const file of expected()) {
      const recorded = manifest.files?.[file]
      if (!recorded) {
        errors.push(`${name}/.van.json — no hash recorded for "${file}". Run: npm run contracts`)
        continue
      }
      const actual = hashFile(join(repoRoot, name, file))
      if (actual !== recorded) {
        errors.push(
          `${name}/.van.json — hash mismatch for "${file}" (edited since the last write). ` +
            `Run: npm run contracts`,
        )
      }
    }
    for (const file of Object.keys(manifest.files || {})) {
      if (!expected().includes(file)) {
        errors.push(`${name}/.van.json — records "${file}", which the kit does not ship. Run: npm run contracts`)
      }
    }
  }
  assert.equal(errors.length, 0, "substrate (hashes):\n  " + errors.join("\n  "))
})

test("substrate: lib/ coverage equals the registry lib union", () => {
  // `van add` looks up every lib file in the registry, so one missing there
  // reaches no consumer; one listed but missing from lib/ breaks `van add`.
  const union = Object.keys(JSON.parse(readFileSync(kitRegistryPath, "utf8")).lib).sort()
  const onDisk = listLibFiles(join(repoRoot, "lib"))
  const errors = []
  for (const file of onDisk) {
    if (!union.includes(file)) errors.push(`lib/${file} — on disk but no component references it. Delete it, or wire it up`)
  }
  for (const file of union) {
    if (!onDisk.includes(file)) errors.push(`lib/${file} — registry references it but it is not on disk`)
  }
  assert.equal(errors.length, 0, "substrate (lib union):\n  " + errors.join("\n  "))
})

test("substrate: every file in STYLESHEETS exists and van.css is excluded", () => {
  // styles/van.css is generated per consumer by `van build`. Tracking it would
  // make the CLI overwrite the consumer's own theme output.
  const errors = []
  for (const file of STYLESHEETS) {
    if (!existsSync(join(repoRoot, "styles", file))) {
      errors.push(`styles/${file} — listed in STYLESHEETS but not on disk`)
    }
  }
  if (STYLESHEETS.includes("van.css")) {
    errors.push("STYLESHEETS lists van.css — that file is generated per consumer and must not be shipped")
  }
  assert.equal(errors.length, 0, "substrate (stylesheets):\n  " + errors.join("\n  "))
})

test("manifest: kitVersion matches package.json version", () => {
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"))
  const expected = pkg.version
  const errors = []
  for (const slug of listUiSlugs()) {
    const manifest = readManifest(join(uiDir, slug))
    if (!manifest) continue
    if (manifest.kitVersion !== expected) {
      errors.push(
        `${slug}/.van.json — kitVersion "${manifest.kitVersion}" does not match package.json "${expected}". ` +
          `Run: node scripts/manifest.mjs --write`
      )
    }
  }
  assert.equal(errors.length, 0, "manifest (kitVersion):\n  " + errors.join("\n  "))
})

/** The first cycle in a Map of node to the nodes it needs, as "a -> b -> a", or null. */
function findCycle(graph) {
  const done = new Set()
  const visit = (node, path) => {
    if (path.includes(node)) return [...path.slice(path.indexOf(node)), node].join(" -> ")
    if (done.has(node)) return null
    for (const next of graph.get(node) ?? []) {
      const cycle = visit(next, [...path, node])
      if (cycle) return cycle
    }
    done.add(node)
    return null
  }
  for (const node of graph.keys()) {
    const cycle = visit(node, [])
    if (cycle) return cycle
  }
  return null
}

test("manifest: no cycles in the requires graph", () => {
  const slugs = listUiSlugs()
  const graph = new Map()
  for (const slug of slugs) {
    const manifest = readManifest(join(uiDir, slug))
    graph.set(slug, manifest ? manifest.requires || [] : [])
  }

  const cyclePath = findCycle(graph)
  assert.equal(
    cyclePath,
    null,
    `manifest: dependency cycle detected: ${cyclePath}. ` +
      `Break the cycle by removing one of the requires edges.`
  )
})

// Rollup warns of a broken execution order when it puts two files of a cycle in
// different chunks, in the site's build and in a consumer's.
test("imports: no file in ui/ or lib/ imports its way back to itself", () => {
  const graph = new Map()
  for (const rel of [...sourceFiles(repoRoot, "ui"), ...sourceFiles(repoRoot, "lib")]) {
    const src = stripJsComments(readFileSync(join(repoRoot, rel), "utf8"))
    const specifiers = [...src.matchAll(/\b(?:from|import)\s*["'](\.{1,2}\/[^"']+)["']/g)].map((m) => m[1])
    graph.set(rel, specifiers.filter((s) => !s.endsWith(".css")).map((s) => join(dirname(rel), s)))
  }
  // Precondition: an unread re-export or an unresolved path would leave no edge to follow.
  assert.ok(graph.get("ui/chart/chart.jsx").includes("ui/chart/gauge.jsx"), "chart.jsx re-exports gauge.jsx, and the walk missed it")
  const lost = [...graph].flatMap(([rel, needs]) => needs.filter((n) => !graph.has(n)).map((n) => `${rel}: ${n}`))
  assert.deepEqual(lost, [], "imports that name no file in ui/ or lib/")
  assert.equal(findCycle(new Map([["a", ["b"]], ["b", ["c"]], ["c", ["b"]]])), "b -> c -> b")

  const cycle = findCycle(graph)
  assert.equal(cycle, null, `import cycle: ${cycle}. Move what both sides share into a file that imports neither.`)
})

// ── Rule 7: Props-rest ──────────────────────────────────────────────

test("props-rest: exported function components destructure with ...rest", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    const dir = join(uiDir, slug)
    const files = readdirSync(dir).filter((f) => f.endsWith(".jsx"))
    for (const file of files) {
      const content = readFileSync(join(dir, file), "utf8")
      // Find: export function Name({ ... }) — check for rest element.
      const re = /export\s+function\s+(\w+)\s*\((\{[^)]*\})\)/g
      let m
      while ((m = re.exec(content)) !== null) {
        const name = m[1]
        const params = m[2]
        if (params.includes("...")) continue
        if (`${slug}/${name}` in PROVIDER_COMPONENTS) continue
        // Find the line number.
        const upTo = content.slice(0, m.index)
        const lineNum = upTo.split("\n").length
        errors.push(
          `${slug}/${file}:${lineNum}:${name} — destructures props without a ...rest element. ` +
            `ARIA/id props passed to <${name}> will be silently dropped. ` +
            `Spread a rest onto the root element (or forward it to the interactive part, ` +
            `like Select/Combobox), or add to PROVIDER_COMPONENTS if it renders no DOM node.`
        )
      }
    }
  }
  assert.equal(errors.length, 0, "props-rest:\n  " + errors.join("\n  "))
})

// A consumer's `ref` or handler arrives in the rest props. Written before the
// spread, the component's own is replaced by it: a popover that never opens, a
// field that stops saving. Compose the two after the spread, or destructure it.
const OVERRIDABLE = {
  "sidebar/Sidebar onOpenChange": "with `open`, the consumer takes over the mobile sheet's state",
  "topology-chart/Target onClick": "internal: only the chart renders it, and passes no onClick",
}

/** `Name attribute` for each ref or on* attribute a later `{...props}` can replace. */
function overriddenByRest(src) {
  const found = []
  for (const [, name, params, body] of src.matchAll(/^(?:export )?function (\w+)\((.*|\{\n[\s\S]*?\n\})\) \{\n([\s\S]*?)^\}/gm)) {
    for (const spread of body.matchAll(/\{\.\.\.(?:props|rest)\}/g)) {
      let depth = 0
      let at = spread.index - 1
      for (; at > 0; at--) {
        if (body[at] === "}") depth++
        else if (body[at] === "{") depth--
        else if (depth === 0 && body[at] === "<" && /[A-Za-z]/.test(body[at + 1])) break
      }
      depth = 0
      for (let i = at; i < spread.index; i++) {
        if (body[i] === "{") depth++
        else if (body[i] === "}") depth--
        const attribute = depth === 0 && /^\s(ref|on[A-Z]\w*)=/.exec(body.slice(i, spread.index))?.[1]
        if (attribute && !new RegExp(`\\b${attribute}\\b`).test(params)) found.push(`${name} ${attribute}`)
      }
    }
  }
  return found
}

/** `Name attribute` for each on* attribute after a spread that drops the handler the spread carried. */
function swallowedAfterRest(src) {
  const found = []
  for (const [, name, params, body] of src.matchAll(/^(?:export )?function (\w+)\((.*|\{\n[\s\S]*?\n\})\) \{\n([\s\S]*?)^\}/gm)) {
    for (const spread of body.matchAll(/\{\.\.\.(props|rest|rootProps)\}/g)) {
      const bag = spread[1]
      let depth = 0
      for (let i = spread.index + spread[0].length; i < body.length; i++) {
        if (body[i] === "{") depth++
        else if (body[i] === "}") depth--
        if (depth === 0 && body[i] === ">") break
        const attribute = depth === 0 && /^\s(on[A-Z]\w*)=\{/.exec(body.slice(i))
        if (!attribute) continue
        const kept = body.slice(i).startsWith(`${attribute[0]}composeHandlers(${bag}.${attribute[1]},`)
        const joined = body.slice(i).startsWith(`${attribute[0]}both(`) && body.slice(i, i + 120).includes(`${bag}.${attribute[1]}`)
        const taken = bag !== "rootProps" && new RegExp(`\\b${attribute[1]}\\b`).test(params)
        if (!kept && !joined && !taken) found.push(`${name} ${attribute[1]}`)
      }
    }
  }
  return found
}

test("props-rest: the scan sees an attribute the rest can replace, and not one after it or destructured", () => {
  const part = (params, attributes) => `export function Part(${params}) {\n  return (\n    <div\n      ${attributes}\n    />\n  )\n}\n`
  assert.deepEqual(overriddenByRest(part("{ className, ...props }", "ref={ref}\n      onBlur={() => { a < b }}\n      {...props}")), ["Part ref", "Part onBlur"])
  assert.deepEqual(overriddenByRest(part("{ className, ...props }", "{...props}\n      ref={refs}\n      onBlur={both}")), [])
  assert.deepEqual(overriddenByRest(part("{ onBlur, ...props }", "onBlur={(event) => onBlur?.(event)}\n      {...props}")), [])
  assert.deepEqual(swallowedAfterRest(part("{ className, ...props }", "{...props}\n      onBlur={() => { a > b }}\n      onClick={ours}")), ["Part onBlur", "Part onClick"])
  assert.deepEqual(swallowedAfterRest(part("{ onBlur, ...props }", "{...props}\n      onBlur={ours}\n      onClick={composeHandlers(props.onClick, ours)}")), [])
  assert.deepEqual(swallowedAfterRest(part("{ onClick, ...props }", "{...rootProps}\n      onClick={ours}")), ["Part onClick"])
})

test("props-rest: a consumer's ref or handler joins the component's own", () => {
  const errors = []
  for (const slug of listUiSlugs()) {
    for (const file of readdirSync(join(uiDir, slug)).filter((f) => f.endsWith(".jsx"))) {
      const src = readFileSync(join(uiDir, slug, file), "utf8")
      for (const hit of overriddenByRest(src))
        if (!(`${slug}/${hit}` in OVERRIDABLE)) errors.push(`${slug}/${file}: ${hit} sits before the rest spread`)
      for (const hit of swallowedAfterRest(src)) errors.push(`${slug}/${file}: ${hit} drops the consumer's handler`)
    }
  }
  assert.equal(errors.length, 0, "props-rest:\n  " + errors.join("\n  "))
})

// ── Rule 8: The covered surface (docs/COMPAT.md) ────────────────────

test("inventory: every class, data-* value and export the kit ships is in the snapshot, and none has left it", () => {
  const snapshot = readInventory(repoRoot)
  const fresh = buildInventory(repoRoot)
  // Precondition: an empty walk or an unreadable snapshot would diff as clean.
  assert.ok(inventoryEntries(fresh).size > 500, `the inventory walk found ${inventoryEntries(fresh).size} names — is ui/ where it should be?`)
  assert.ok(inventoryEntries(snapshot).size > 500, `${INVENTORY_FILE} holds ${inventoryEntries(snapshot).size} names`)
  const exported = Object.values(fresh).flatMap((entry) => entry.exports ?? [])
  assert.ok(exported.length > 500, `the inventory walk found ${exported.length} exports`)

  const { added, removed } = diffInventory(snapshot, fresh)
  const problems = []
  if (removed.length) problems.push(`renamed or removed — breaking:\n    ${removed.join("\n    ")}\n  ${REMOVAL_HELP}`)
  if (added.length) problems.push(`not in ${INVENTORY_FILE}:\n    ${added.join("\n    ")}\n  ${ADDITION_HELP}`)
  assert.equal(problems.length, 0, "inventory:\n  " + problems.join("\n  "))
})

// Controller reads use-form's `_`-prefixed internals, and lives in the same
// file, so the two always change together. Anything else reading them would
// pin a private mutation model that docs/COMPAT.md leaves free to change.
const USE_FORM = "lib/use-form.js"

/** The `_` keys of the control object createFormControl returns: the one object literal returned with `_` keys first. */
function controlInternals(src) {
  const body = /\breturn \{\s*(_\w+[\s\S]*?)\n {2}\}/.exec(src)?.[1] ?? ""
  return [...body.matchAll(/^\s*(_\w+)\s*[,:]/gm)].map((m) => m[1])
}

// A read by member access through any name but `this` (another class's own
// field, such as lib/schema.js's `this._values`), by computed key, or by
// destructure, so an alias of `control` is caught too.
function internalsReader(names) {
  const alt = `(?:${names.join("|")})(?![\\w$])`
  return new RegExp(`(?<!\\bthis\\s*)(?:\\?\\.|\\.)\\s*${alt}|\\[\\s*["'\`]${alt}["'\`]|[{,]\\s*${alt}\\s*[,}:=]`)
}

function sourceFiles(dir, rel = "") {
  const out = []
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (entry.name !== "dist" && entry.name !== "node_modules") out.push(...sourceFiles(dir, path))
    } else if (/\.(jsx?|mjs)$/.test(entry.name)) {
      out.push(path)
    }
  }
  return out
}

test("use-form internals: only lib/use-form.js reads control's _ members", () => {
  const own = stripJsComments(readFileSync(join(repoRoot, USE_FORM), "utf8"))
  const names = controlInternals(own)
  // Precondition: a moved or renamed control object would yield no names and
  // a pattern that passes everything.
  assert.ok(names.includes("_fields") && names.length >= 11, `${USE_FORM}'s control object yields ${JSON.stringify(names)} — update controlInternals`)
  const reader = internalsReader(names)
  for (const sample of ["control._fields", "control?._values", 'control["_formState"]', "const c = control; c._notifyState()", "const { _values, register } = control"]) {
    assert.match(sample, reader, `the rule misses ${sample}`)
  }
  for (const sample of ["this._values", "form._valuesCache", "control.register", "{ _ref: null }"]) {
    assert.doesNotMatch(sample, reader, `the rule flags ${sample}`)
  }

  const readers = []
  for (const top of ["ui", "lib", "site"]) {
    for (const rel of sourceFiles(repoRoot, top)) {
      if (rel === USE_FORM) continue
      const src = stripJsComments(readFileSync(join(repoRoot, rel), "utf8"))
      const m = reader.exec(src)
      if (m) readers.push(`${rel}:${src.slice(0, m.index).split("\n").length}: ${m[0]}`)
    }
  }
  assert.equal(
    readers.length,
    0,
    `use-form's _ internals are private (docs/COMPAT.md); read them only inside ${USE_FORM}, ` +
      `or add a public API there:\n  ${readers.join("\n  ")}`,
  )
})

// Exports docs/COMPAT.md leaves out of the promise, by the module that gives
// them, each with the files outside its family that may import it, and why. A
// ui/ module's family is its directory; a lib/ module's is itself.
const INTERNAL_EXPORTS = {
  "ui/chart/chart.jsx": {
    ActiveIndexContext: { "ui/tile-chart/tile-chart.jsx": "its tooltip follows the chart's active point" },
    LayoutContext: { "ui/tile-chart/tile-chart.jsx": "its tooltip and threshold bands read the chart's scales" },
    PointerContext: {},
    collect: {},
    surfaceA11y: {},
    useActiveIndex: {},
    useChart: {},
    useElementSize: { "site/pages/home/showcase-data.jsx": "sizes a sparkline to its cell" },
  },
  "ui/dialog/dialog.jsx": {
    isBackdropPress: { "ui/drawer/drawer.jsx": "a press on the backdrop starts no swipe" },
    useDialog: {
      "site/demo-video.jsx": "no DialogTrigger opens it, so it names the button focus returns to",
      "ui/confirm/confirm.jsx": "no DialogTrigger opens it, so it names the element focus returns to",
      "ui/drawer/drawer.jsx": "a swipe closes through the dialog's state, so the exit animation plays",
    },
  },
  "ui/dropdown-menu/dropdown-menu.jsx": {
    useDropdownMenu: {
      "ui/context-menu/context-menu.jsx": "its trigger opens the menu at the pointer",
      "ui/menubar/menubar.jsx": "its triggers share one open menu, and arrows cross from menu to menu",
    },
  },
  "ui/panel/panel.jsx": {
    PanelSlot: { "ui/glance-row/glance-row.jsx": "a panel in a view puts its tools and body in the row's" },
  },
  "lib/chart-math.js": { curvePath: {}, niceDomain: {} },
  "lib/chart-stats.js": { quantile: {} },
  "lib/chart-topology.js": { fitText: {}, textWidth: {} },
  "lib/format.js": { hasDurationFormat: {} },
  "lib/scroll-lock.js": { lockScroll: {}, unlockScroll: {} },
  "lib/use-color-scheme.js": {
    systemPrefersDark: { "site/color-scheme.js": "seeds the site's scheme when the visitor has stored none" },
  },
  "lib/use-form.js": { createFormControl: {}, setByPath: {}, unsetByPath: {} },
}

// Modules internal whole: every export, and no importer outside the family.
const INTERNAL_MODULES = ["ui/chart/seam.js", "ui/composer/composer-dom.js"]

/**
 * `module name` for each internal export `file` imports from outside its
 * family, by import, re-export or a dynamic import. An import that takes the
 * whole module reads as `*`, since any name can be read off it.
 */
function internalImports(src, file) {
  const code = blankJsComments(src)
  const found = []
  const read = (specifier, names) => {
    if (!/^(?:\.\.?|@)\//.test(specifier)) return
    const path = specifier.startsWith("@/") ? specifier.slice(2) : posix.join(posix.dirname(file), specifier)
    const module = [...INTERNAL_MODULES, ...Object.keys(INTERNAL_EXPORTS)].find((m) => m === path || m.startsWith(`${path}.`))
    if (!module || file === module || (module.startsWith("ui/") && posix.dirname(module) === posix.dirname(file))) return
    for (const name of names) {
      if (name === "*" || INTERNAL_MODULES.includes(module) || Object.hasOwn(INTERNAL_EXPORTS[module], name)) found.push(`${module} ${name}`)
    }
  }
  for (const [, taken, specifier] of code.matchAll(/\b(?:import|export)\s*(?:[\w$]+\s*,\s*)?(\{[^}]*\}|\*(?:\s*as\s+[\w$]+)?)\s*from\s*["']([^"']+)["']/g)) {
    read(specifier, taken.startsWith("*") ? ["*"] : taken.slice(1, -1).split(",").map((item) => item.trim().split(/\s+as\s+/)[0]).filter(Boolean))
  }
  for (const [, specifier] of code.matchAll(/\bimport\(\s*["'`]([^"'`]+)["'`]/g)) read(specifier, ["*"])
  return found
}

test("internal exports: only their family and the importers listed here take them", () => {
  for (const [src, file, hits] of [
    ['import { Dialog, useDialog } from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", ["ui/dialog/dialog.jsx useDialog"]],
    ['import {\n  useDialog as d,\n} from "../dialog/dialog"', "ui/popover/popover.jsx", ["ui/dialog/dialog.jsx useDialog"]],
    ['export { useDialog } from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", ["ui/dialog/dialog.jsx useDialog"]],
    ['import * as dialog from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", ["ui/dialog/dialog.jsx *"]],
    ['export * from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", ["ui/dialog/dialog.jsx *"]],
    ['const m = await import("@/ui/dialog/dialog.jsx")', "site/app.jsx", ["ui/dialog/dialog.jsx *"]],
    ['import { ChartContext } from "../chart/seam.js"', "ui/tile-chart/tile-chart.jsx", ["ui/chart/seam.js ChartContext"]],
    ['import { quantile } from "./chart-stats.js"', "lib/chart-math.js", ["lib/chart-stats.js quantile"]],
    ['import { Dialog } from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", []],
    ['// import { useDialog } from "../dialog/dialog.jsx"', "ui/popover/popover.jsx", []],
    ['import { useDialog } from "./other.jsx"', "ui/popover/popover.jsx", []],
    ['import { useChart } from "./seam.js"', "ui/chart/funnel.jsx", []],
  ]) {
    assert.deepEqual(internalImports(src, file), hits, `${file}: ${src}`)
  }

  const taken = []
  for (const top of ["ui", "lib", "site"]) {
    for (const file of sourceFiles(repoRoot, top)) {
      for (const hit of internalImports(readFileSync(join(repoRoot, file), "utf8"), file)) taken.push(`${file}: ${hit}`)
    }
  }
  const allowed = Object.entries(INTERNAL_EXPORTS).flatMap(([module, names]) =>
    Object.entries(names).flatMap(([name, importers]) => Object.keys(importers).map((file) => `${file}: ${module} ${name}`)),
  )
  const unseen = allowed.filter((line) => !taken.includes(line))
  assert.equal(unseen.length, 0, `listed importers that import nothing internal; drop them from INTERNAL_EXPORTS:\n  ${unseen.join("\n  ")}`)
  const outside = taken.filter((line) => !allowed.includes(line))
  assert.equal(
    outside.length,
    0,
    `internal exports (docs/COMPAT.md) taken outside their family; use a covered export, and import it by name:\n  ${outside.join("\n  ")}`,
  )
})

/** Whether `src` exports `name`, renamed or not, by a list: `export { name as other }`. */
function passesOn(src, name) {
  return new RegExp(`\\bexport\\s*\\{[^}]*(?<![\\w$])${name.replace("$", "\\$")}(?![\\w$])[^}]*\\}`).test(blankJsComments(src))
}

test("internal exports: each exists, docs/COMPAT.md names it, and no importer passes it on", () => {
  const compat = readFileSync(join(repoRoot, "docs", "COMPAT.md"), "utf8")
  const uncovered = /^## What is not covered\n([\s\S]*?)^## /m.exec(compat)?.[1] ?? ""
  const read = (module) => readFileSync(join(repoRoot, module), "utf8")
  for (const sample of ["export { useDialog }", "export { useDialog as useOverlay }", 'export {\n  Sheet,\n  useDialog,\n} from "../dialog/dialog.jsx"']) {
    assert.ok(passesOn(sample, "useDialog"), sample)
  }
  for (const sample of ["import { useDialog } from \"../dialog/dialog.jsx\"\nexport { Sheet }", "export { useDialogs }"]) {
    assert.ok(!passesOn(sample, "useDialog"), sample)
  }

  const problems = []
  for (const [module, names] of Object.entries(INTERNAL_EXPORTS)) {
    const exported = exportNames(read(module), module)
    for (const [name, importers] of Object.entries(names)) {
      if (!exported.has(name)) problems.push(`${module} does not export ${name}`)
      if (!uncovered.includes(`\`${name}\``)) problems.push(`docs/COMPAT.md does not name ${name}`)
      for (const file of Object.keys(importers)) if (passesOn(read(file), name)) problems.push(`${file} exports ${name}, internal to ${module}`)
    }
  }
  for (const module of INTERNAL_MODULES) {
    const exported = exportNames(read(module), module)
    assert.ok(exported.size, `${module} exports nothing`)
    if (!uncovered.includes(`\`${module}\``)) problems.push(`docs/COMPAT.md does not name ${module}`)
    const dir = posix.dirname(module)
    for (const file of sourceFiles(repoRoot, dir).filter((f) => f !== module)) {
      for (const name of exportNames(read(file), file))
        if (exported.has(name) && !Object.hasOwn(INTERNAL_EXPORTS[file] ?? {}, name)) problems.push(`${file} exports ${name}, internal to ${module}`)
    }
  }
  const held = Object.values(INTERNAL_EXPORTS).flatMap(Object.keys)
  const documented = [.../^- Internal exports.*$/m.exec(uncovered)[0].matchAll(/`(\w+)`/g)].map((m) => m[1])
  for (const name of documented) if (!held.includes(name)) problems.push(`docs/COMPAT.md calls ${name} internal and INTERNAL_EXPORTS does not hold it`)
  assert.equal(problems.length, 0, `internal exports:\n  ${problems.join("\n  ")}`)
})

// ── Run ─────────────────────────────────────────────────────────────

for (const [name, fn] of tests) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}`)
    console.error("  ", e.message)
  }
}

console.log(`\nconformance: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)

/**
 * vanillin config schema and validator.
 *
 * Validates van.config.json structure, rejects CSS injection vectors,
 * clamps numeric ranges, expands property shorthands, and enforces
 * derivation-vs-literal precedence.
 *
 * Pure module -- no filesystem I/O. Context-aware checks (known tokens,
 * known components) are passed in via the options object.
 */

// ---------------------------------------------------------------------------
// CSS injection guard
// ---------------------------------------------------------------------------

const UNSAFE_VALUE = /[;{}<@]|\/\*|\*\//
const UNSAFE_URL = /url\s*\(/i
const CSS_ESCAPE = /\\(?:([0-9a-f]{1,6})\s?|(.))/gis
const CLOSERS = { "(": ")", "[": "]" }

function unescapeCSS(v) {
  return v.replace(CSS_ESCAPE, (_, hex, char) => (hex ? String.fromCharCode(parseInt(hex, 16)) : char))
}

/** Why a value could break out of its CSS declaration, or null if it is fine. */
function cssValueError(value) {
  if (typeof value !== "string") return "must be a string"
  const v = value.replaceAll("\r\n", "\n")
  if (UNSAFE_VALUE.test(v) || UNSAFE_URL.test(unescapeCSS(v))) return "contains unsafe characters"
  if (v.trim() === "") return "must not be empty"
  const open = []
  let quote = null
  for (let i = 0; i < v.length; i++) {
    const c = v[i]
    if (c === "\\") {
      i++
      if (i === v.length) return "ends in a backslash"
    } else if (quote) {
      if (c === quote) quote = null
      else if (/[\n\r\f]/.test(c)) return "has a line break inside quotes"
    } else if (c === '"' || c === "'") {
      quote = c
    } else if (CLOSERS[c]) {
      open.push(c)
    } else if ((c === ")" || c === "]") && CLOSERS[open.pop()] !== c) {
      return `has an unbalanced "${c}"`
    }
  }
  if (quote) return "has an unclosed quote"
  if (open.length > 0) return `has an unbalanced "${open.pop()}"`
  return null
}

/** As cssValueError, for a key the generator skips when it is "". */
function optionalCSSValueError(v) {
  return v === "" ? null : cssValueError(v)
}

/** Reject values that could break out of a CSS declaration. */
export function isSafeCSSValue(v) {
  return cssValueError(v) === null
}

function isClassName(name) {
  return CLASS_NAME_RE.test(name)
}

function isCSSPropertyName(name) {
  return typeof name === "string" && /^[a-z][a-z0-9-]*$/.test(name)
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DENSITY_PRESETS = { compact: 0.875, comfortable: 1, spacious: 1.25 }
export const DENSITY_RANGE = [0.75, 1.5]
export const MOTION_SCALE_RANGE = [0, 3]
/** theme.shadow preset names -> the --shadow-strength each resolves to. */
export const SHADOW_PRESETS = { none: 0, subtle: 0.6, default: 1, strong: 1.8 }
export const SHADOW_STRENGTH_RANGE = [0, 3]
export const CLASS_NAME_PATTERN = "^[A-Za-z0-9_-]+$"
const CLASS_NAME_RE = new RegExp(CLASS_NAME_PATTERN)
/**
 * theme.border.width: one unsigned length with a unit, or a bare 0. A unitless
 * number or a percentage would fail --border-width's <length> registration and
 * silently fall back to 1px, so the validator refuses them instead.
 */
export const BORDER_WIDTH_PATTERN = "^(0|(\\d+(\\.\\d+)?|\\.\\d+)(px|rem|em|pt|ch|ex|vw|vh|vmin|vmax))$"
/**
 * theme.ring.width and .offset: an unsigned <number>px or <number>rem, the two
 * units the floor and the clamp can compare without a layout (rem at 16px).
 */
export const RING_LENGTH_PATTERN = "^(\\d+(\\.\\d+)?|\\.\\d+)(px|rem)$"
/** WCAG 2.4.13 Focus Appearance: an indicator at least 2 CSS px thick. */
export const RING_WIDTH_MIN_PX = 2
export const RING_OFFSET_MAX_PX = 4
export const TEXT_SCALE_PRESETS = { compact: 0.9375, comfortable: 1, large: 1.125 }
export const TEXT_SCALE_RANGE = [0.75, 1.5]
export const WEIGHT_RANGE = [100, 900]
export const DISABLED_OPACITY_RANGE = [0.3, 1]
export const LAYER_RANGE = [0, 2147483646]
export const LAYER_MIN = { sidebar: 0, toast: 0, navigation: 1 }
export const CONTROL_SCALE_PRESETS = { dense: 0.778, compact: 0.889, comfortable: 1 }
export const CONTROL_SCALE_RANGE = [0.75, 1.25]

const PILL = "calc(var(--radius) * 2.6)"
/**
 * theme.preset names -> the theme keys each sets, validated like a config's own
 * theme and merged under it. Modeled on shadcn/ui's documented styles
 * (apps/v4/registry/styles at 05e734641b76): default = vega, compact = nova,
 * rounded = maia, sharp = lyra, dense = mira, soft = luma. A key is set only
 * where the style differs from vega, whose look the kit's defaults already
 * carry; a corner uses upstream's ramp (2xl = --radius * 1.8, 3xl * 2.2,
 * 4xl * 2.6). Upstream's ring alpha (/30) and luma's borderless fields are left
 * out: translated, each measures under 3:1 against the page (WCAG 1.4.11).
 */
export const THEME_PRESETS = {
  default: {},
  compact: {
    control: { scale: "compact" },
    density: 0.75,
    radius: { control: "var(--radius-lg)", item: "var(--radius-md)", overlay: "var(--radius-lg)" },
    shadow: "subtle",
  },
  rounded: {
    radius: {
      control: PILL,
      item: "var(--radius-xl)",
      overlay: "calc(var(--radius) * 1.8)",
      dialog: PILL,
      surface: "calc(var(--radius) * 1.8)",
      indicator: "6px",
    },
    shadow: "subtle",
  },
  sharp: {
    control: { scale: "compact" },
    density: 0.75,
    text: { scale: 0.857 },
    radius: {
      base: "0px",
      control: "0px",
      item: "0px",
      overlay: "0px",
      dialog: "0px",
      surface: "0px",
      panel: "0px",
      badge: "0px",
      indicator: "0px",
    },
    ring: { width: "2px" },
    shadow: "subtle",
  },
  dense: {
    control: { scale: "dense" },
    density: 0.75,
    text: { scale: 0.857 },
    radius: { item: "var(--radius-md)", overlay: "var(--radius-lg)", surface: "var(--radius-lg)" },
    ring: { width: "2px" },
    shadow: "subtle",
  },
  soft: {
    radius: {
      control: PILL,
      item: "calc(var(--radius) * 1.8)",
      overlay: "calc(var(--radius) * 2.2)",
      dialog: PILL,
      surface: PILL,
      panel: "calc(var(--radius) * 1.8)",
      indicator: "5px",
    },
    shadow: "strong",
  },
}

export const THEME_KEYS = new Set(["preset", "brand", "radius", "density", "motion", "shadow", "border", "ring", "text", "weight", "disabled", "layers", "control", "font", "typeset", "light", "dark"])
/** Keys allowed in the object form of theme.brand. */
export const BRAND_KEYS = new Set(["primary", "secondary", "accent", "neutral"])
export const MOTION_KEYS = new Set(["scale", "ease"])
export const SHADOW_KEYS = new Set(["color", "strength"])
export const BORDER_KEYS = new Set(["width"])
export const RING_KEYS = new Set(["width", "offset"])
export const TEXT_KEYS = new Set(["scale"])
export const WEIGHT_KEYS = new Set(["normal", "medium", "semibold"])
export const DISABLED_KEYS = new Set(["opacity"])
export const LAYER_KEYS = new Set(["sidebar", "toast", "navigation"])
export const CONTROL_KEYS = new Set(["scale"])
/** Keys allowed in the object form of theme.radius: base is --radius, each other key a --radius-<kind>. */
export const RADIUS_KEYS = new Set(["base", "control", "item", "overlay", "dialog", "surface", "panel", "badge", "indicator"])
const RADIUS_TARGETS = {
  base: "the base radius every kind derives from (--radius)",
  control: "buttons, fields, toggles, segmented radio groups, triggers and tabs (--radius-control)",
  item: "menu and list rows, and the small buttons, chips and key caps inside another component (--radius-item)",
  overlay: "popovers, menus, tooltips, hover cards, listboxes and the command palette (--radius-overlay)",
  dialog: "dialogs and drawers (--radius-dialog)",
  surface: "cards and the inset sidebar (--radius-surface)",
  panel: "alerts, toasts, attachments, chat bubbles, item groups, chart tooltips and the floating sidebar (--radius-panel)",
  badge: "badges (--radius-badge)",
  indicator: "checkboxes (--radius-indicator)",
}
const LAYER_TARGETS = { sidebar: "sidebar", toast: "toaster", navigation: "navigation-menu panel" }
export const FONT_KEYS = new Set(["sans", "mono", "serif"])
export const TYPESET_KEYS = new Set(["size", "leading", "flow", "font", "presets"])
export const TYPESET_FONT_KEYS = new Set(["body", "heading", "mono"])
export const TYPESET_LEADING_RANGE = [1, 3]
export const COMPONENT_SECTION_KEYS = new Set(["tokens", "variants", "sizes"])

/**
 * Project-relative locations the CLI reads and writes. Persisted by `van init`
 * so later `add` calls are non-interactive; the kit's own checkout uses the
 * defaults and omits the key.
 */
export const PATH_KEYS = new Set(["ui", "lib", "styles", "css"])
export const PATH_DEFAULTS = { ui: "ui", lib: "lib", styles: "styles", css: "styles/van.css" }

/**
 * Frameworks `van init` recognises. Recorded for provenance and to explain the
 * chosen layout; the only behavioural bit is `rsc`, which decides whether
 * copied components get a "use client" directive.
 */
export const FRAMEWORKS = new Set(["next-app", "next-pages", "vite", "remix", "astro", "unknown"])

const TOP_LEVEL_KEYS = new Set(["$schema", "schemaVersion", "theme", "components", "paths", "framework", "rsc"])

/** The van.config.json format this kit reads and writes. Absent means 1. */
export const CONFIG_SCHEMA_VERSION = 1

/** How a refusal tells the consumer to get a newer kit, wherever they cloned it. */
export const KIT_UPDATE = "git pull in your vanillin clone, or check out a newer tag there"

/** Shorthand token names -> CSS property names. */
const PROPERTY_SHORTHANDS = {
  bg: "background-color",
  fg: "color",
  radius: "border-radius",
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Parse a simple oklch() colour string.
 * Accepts only the three-argument form: oklch(L C H).
 * Returns { l, c, h } or null.
 */
export function parseOklch(str) {
  if (typeof str !== "string") return null
  const m = str.trim().match(/^oklch\(\s*(\d+\.?\d*|\.\d+)\s+(\d+\.?\d*|\.\d+)\s+(\d+\.?\d*|\.\d+)\s*\)$/)
  if (!m) return null
  const [l, c, h] = [+m[1], +m[2], +m[3]]
  return [l, c, h].every(Number.isFinite) ? { l, c, h } : null
}

/**
 * Extract all @property declarations with syntax: "<color>" from a CSS string.
 * Returns a Set of token names (without the -- prefix).
 */
export function parseColorTokens(css) {
  const tokens = new Set()
  for (const m of css.matchAll(/@property\s+--([\w-]+)\s*\{[^}]*syntax:\s*"<color>"[^}]*\}/g)) {
    tokens.add(m[1])
  }
  return tokens
}

/** Expand a property shorthand (bg -> background-color), or pass through. */
export function expandProperty(name) {
  return PROPERTY_SHORTHANDS[name] || name
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

/** `over` laid on `base` leaf by leaf: a nested object merges, anything else replaces. */
function mergeLeaves(base, over) {
  const out = { ...base }
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlainObject(v) && isPlainObject(base[k]) ? mergeLeaves(base[k], v) : v
  }
  return out
}

/**
 * Why a value is unusable as a project-relative path, or null if it is fine.
 * Absolute paths, `..` segments and backslashes are all refused: the CLI
 * resolves writes against the project root and must not be steerable out of it.
 */
export function pathError(v) {
  if (typeof v !== "string") return "must be a string"
  if (v.trim() === "") return "must not be empty"
  if (v.includes("\\")) return "must use forward slashes"
  if (v.startsWith("/") || /^[A-Za-z]:/.test(v)) return "must be project-relative, not absolute"
  if (v.split("/").includes("..")) return 'must not contain ".."'
  return null
}

/**
 * Why an artifact's `schemaVersion` is unreadable, or null if this kit reads
 * it. Absent is 1: every artifact written before the field existed. Anything
 * but an integer from 1 to `known` is refused rather than guessed at, so a CLI
 * never acts on a format whose rules it does not have.
 */
export function schemaVersionError(value, known) {
  if (value === undefined) return null
  if (Number.isInteger(value) && value >= 1 && value <= known) return null
  return (
    `has schemaVersion ${JSON.stringify(value)}, a format this van does not know (it reads up to ${known}). ` +
    `It was written by a newer van; update the kit: ${KIT_UPDATE}`
  )
}

// ---------------------------------------------------------------------------
// Property-map validation (shared by tokens, variants, sizes)
// ---------------------------------------------------------------------------

function validatePropertyMap(map, path, errors) {
  const out = {}
  for (const [prop, val] of Object.entries(map)) {
    const expanded = expandProperty(prop)
    const err = cssValueError(val)
    if (!isCSSPropertyName(expanded)) {
      errors.push(`${path}: invalid CSS property "${prop}"`)
    } else if (err) {
      errors.push(`${path}.${prop} ${err}`)
    } else {
      out[expanded] = val
    }
  }
  return out
}

/** Validate one brand colour value; returns it, or undefined after pushing an error. */
function validateBrandColor(value, path, errors) {
  if (typeof value !== "string") {
    errors.push(`${path} must be a string`)
  } else if (!parseOklch(value)) {
    errors.push(`${path} must be a simple oklch() colour, e.g. "oklch(0.55 0.2 265)"`)
  } else if (!isSafeCSSValue(value)) {
    errors.push(`${path} contains unsafe characters`)
  } else {
    return value
  }
  return undefined
}

// ---------------------------------------------------------------------------
// Main validator
// ---------------------------------------------------------------------------

/**
 * Validate a parsed config object.
 *
 * Options:
 *   colorTokens  - Set<string> of known global colour-token names (from
 *                  globals.css @property declarations). When provided,
 *                  theme.light / theme.dark keys are validated against it.
 *   knownComponents - Set<string> of valid component slugs (from the ui/
 *                     directory). When provided, unknown slugs are errors.
 *
 * Returns { ok: boolean, errors: string[], config: object }.
 * The returned config is the normalised form (shorthands expanded, density
 * presets resolved to numbers, ranges clamped).
 */
export function validate(config, { colorTokens, knownComponents } = {}) {
  const errors = []
  const out = {}

  if (!isPlainObject(config)) {
    return { ok: false, errors: ["config must be a plain object"], config: {} }
  }

  // Unknown top-level keys
  for (const k of Object.keys(config)) {
    if (!TOP_LEVEL_KEYS.has(k)) {
      errors.push(`unknown top-level key "${k}"`)
    }
  }

  const versionError = schemaVersionError(config.schemaVersion, CONFIG_SCHEMA_VERSION)
  if (versionError) errors.push(`van.config.json ${versionError}`)

  // --- framework / rsc -----------------------------------------------------
  if (config.framework !== undefined) {
    if (!FRAMEWORKS.has(config.framework)) {
      errors.push(`framework: unknown value "${config.framework}", expected: ${[...FRAMEWORKS].join(", ")}`)
    } else {
      out.framework = config.framework
    }
  }
  if (config.rsc !== undefined) {
    if (typeof config.rsc !== "boolean") errors.push("rsc must be a boolean")
    else out.rsc = config.rsc
  }

  // --- paths ---------------------------------------------------------------
  // Every value becomes a filesystem path the CLI writes to, so escaping the
  // project root is rejected here rather than at each write site.
  if (config.paths !== undefined) {
    if (!isPlainObject(config.paths)) {
      errors.push("paths must be an object")
    } else {
      out.paths = {}
      for (const [k, v] of Object.entries(config.paths)) {
        if (!PATH_KEYS.has(k)) {
          errors.push(`paths: unknown key "${k}", expected: ${[...PATH_KEYS].join(", ")}`)
          continue
        }
        const err = pathError(v)
        if (err) errors.push(`paths.${k} ${err}`)
        else out.paths[k] = v.replace(/\/+$/, "")
      }
    }
  }

  // --- theme ---------------------------------------------------------------
  if (config.theme !== undefined) {
    if (!isPlainObject(config.theme)) {
      errors.push("theme must be an object")
    } else {
      const t = config.theme
      out.theme = {}

      for (const k of Object.keys(t)) {
        if (!THEME_KEYS.has(k)) errors.push(`unknown theme key "${k}"`)
      }

      // preset: a named look, resolved to ordinary theme keys that every key
      // this theme sets overrides leaf by leaf (merged after light / dark).
      let presetTheme
      if (t.preset !== undefined) {
        const names = Object.keys(THEME_PRESETS).join(", ")
        if (typeof t.preset !== "string") {
          errors.push(`theme.preset must be a string, one of: ${names}`)
        } else if (!Object.hasOwn(THEME_PRESETS, t.preset)) {
          errors.push(`theme.preset: unknown preset "${t.preset}", expected: ${names}`)
        } else {
          const resolved = validate({ theme: THEME_PRESETS[t.preset] }, { colorTokens })
          errors.push(...resolved.errors.map((e) => `theme.preset "${t.preset}": ${e}`))
          presetTheme = resolved.config.theme
        }
      }

      // brand: a single oklch string (sugar for { primary }) or an object
      // keyed by BRAND_KEYS. Every value runs the same oklch + safety path.
      if (t.brand !== undefined) {
        if (typeof t.brand === "string") {
          const v = validateBrandColor(t.brand, "theme.brand", errors)
          if (v !== undefined) out.theme.brand = v
        } else if (isPlainObject(t.brand)) {
          const keys = Object.keys(t.brand)
          if (keys.length === 0) {
            errors.push("theme.brand object must set at least one key")
          }
          const brand = {}
          for (const k of keys) {
            if (!BRAND_KEYS.has(k)) {
              errors.push(`theme.brand: unknown key "${k}", expected: ${[...BRAND_KEYS].join(", ")}`)
              continue
            }
            const v = validateBrandColor(t.brand[k], `theme.brand.${k}`, errors)
            if (v !== undefined) brand[k] = v
          }
          out.theme.brand = brand
        } else {
          errors.push("theme.brand must be a string or an object")
        }
      }

      // radius: a length string (sugar for { base }) or an object keyed by
      // RADIUS_KEYS, so one kind of component can be set apart from --radius.
      if (t.radius !== undefined) {
        if (typeof t.radius === "string") {
          const err = cssValueError(t.radius)
          if (err) {
            errors.push(`theme.radius ${err}`)
          } else if (t.radius.includes("%")) {
            errors.push("theme.radius must be a length; a percentage is not one")
          } else {
            out.theme.radius = { base: t.radius }
          }
        } else if (isPlainObject(t.radius)) {
          const keys = Object.keys(t.radius)
          if (keys.length === 0) {
            errors.push("theme.radius object must set at least one key")
          }
          const radius = {}
          for (const k of keys) {
            const err = cssValueError(t.radius[k])
            if (!RADIUS_KEYS.has(k)) {
              errors.push(`theme.radius: unknown key "${k}", expected: ${[...RADIUS_KEYS].join(", ")}`)
            } else if (err) {
              errors.push(`theme.radius.${k} ${err}`)
            } else if (t.radius[k].includes("%")) {
              errors.push(`theme.radius.${k} must be a length; a percentage is not one`)
            } else {
              radius[k] = t.radius[k]
            }
          }
          out.theme.radius = radius
        } else {
          errors.push("theme.radius must be a string or an object")
        }
      }

      // density
      if (t.density !== undefined) {
        if (typeof t.density === "string") {
          if (!Object.hasOwn(DENSITY_PRESETS, t.density)) {
            errors.push(
              `theme.density: unknown preset "${t.density}", expected: ${Object.keys(DENSITY_PRESETS).join(", ")}`,
            )
          } else {
            out.theme.density = DENSITY_PRESETS[t.density]
          }
        } else if (typeof t.density === "number") {
          out.theme.density = clamp(t.density, ...DENSITY_RANGE)
        } else {
          errors.push("theme.density must be a preset name or a number")
        }
      }

      // motion
      if (t.motion !== undefined) {
        if (!isPlainObject(t.motion)) {
          errors.push("theme.motion must be an object")
        } else {
          out.theme.motion = {}
          for (const k of Object.keys(t.motion)) {
            if (!MOTION_KEYS.has(k)) errors.push(`unknown motion key "${k}"`)
          }
          if (t.motion.scale !== undefined) {
            if (typeof t.motion.scale !== "number") {
              errors.push("theme.motion.scale must be a number")
            } else {
              out.theme.motion.scale = clamp(t.motion.scale, ...MOTION_SCALE_RANGE)
            }
          }
          if (t.motion.ease !== undefined) {
            const err = optionalCSSValueError(t.motion.ease)
            if (err) {
              errors.push(`theme.motion.ease ${err}`)
            } else {
              out.theme.motion.ease = t.motion.ease
            }
          }
        }
      }

      // shadow: a preset name (sugar for { strength }) or { color, strength }.
      if (t.shadow !== undefined) {
        if (typeof t.shadow === "string") {
          if (!Object.hasOwn(SHADOW_PRESETS, t.shadow)) {
            errors.push(
              `theme.shadow: unknown preset "${t.shadow}", expected: ${Object.keys(SHADOW_PRESETS).join(", ")}`,
            )
          } else {
            out.theme.shadow = { strength: SHADOW_PRESETS[t.shadow] }
          }
        } else if (isPlainObject(t.shadow)) {
          if (Object.keys(t.shadow).length === 0) {
            errors.push("theme.shadow object must set at least one key")
          }
          out.theme.shadow = {}
          for (const k of Object.keys(t.shadow)) {
            if (!SHADOW_KEYS.has(k)) {
              errors.push(`theme.shadow: unknown key "${k}", expected: ${[...SHADOW_KEYS].join(", ")}`)
            }
          }
          if (t.shadow.color !== undefined) {
            const v = validateBrandColor(t.shadow.color, "theme.shadow.color", errors)
            if (v !== undefined) out.theme.shadow.color = v
          }
          if (t.shadow.strength !== undefined) {
            if (typeof t.shadow.strength !== "number" || !Number.isFinite(t.shadow.strength)) {
              errors.push("theme.shadow.strength must be a number")
            } else {
              out.theme.shadow.strength = clamp(t.shadow.strength, ...SHADOW_STRENGTH_RANGE)
            }
          }
        } else {
          errors.push("theme.shadow must be a preset name or an object")
        }
      }

      // border: an object, so a later style key extends it without a reshape.
      if (t.border !== undefined) {
        if (!isPlainObject(t.border)) {
          errors.push("theme.border must be an object")
        } else {
          if (Object.keys(t.border).length === 0) {
            errors.push("theme.border object must set at least one key")
          }
          out.theme.border = {}
          for (const k of Object.keys(t.border)) {
            if (!BORDER_KEYS.has(k)) {
              errors.push(`theme.border: unknown key "${k}", expected: ${[...BORDER_KEYS].join(", ")}`)
            }
          }
          if (t.border.width !== undefined) {
            if (typeof t.border.width !== "string" || !new RegExp(BORDER_WIDTH_PATTERN).test(t.border.width)) {
              errors.push(`theme.border.width must be a CSS length with a unit (e.g. "1px", "0.125rem") or "0"`)
            } else {
              out.theme.border.width = t.border.width
            }
          }
        }
      }

      // ring: width and offset, both <number>px|rem.
      if (t.ring !== undefined) {
        if (!isPlainObject(t.ring)) {
          errors.push("theme.ring must be an object")
        } else {
          if (Object.keys(t.ring).length === 0) {
            errors.push("theme.ring object must set at least one key")
          }
          out.theme.ring = {}
          for (const k of Object.keys(t.ring)) {
            if (!RING_KEYS.has(k)) {
              errors.push(`theme.ring: unknown key "${k}", expected: ${[...RING_KEYS].join(", ")}`)
            }
          }
          for (const k of RING_KEYS) {
            const value = t.ring[k]
            if (value === undefined) continue
            const m = typeof value === "string" && value.match(new RegExp(RING_LENGTH_PATTERN))
            if (!m) {
              errors.push(`theme.ring.${k} must be a length in px or rem (e.g. "3px", "0.125rem")`)
              continue
            }
            const pxPerUnit = m[3] === "rem" ? 16 : 1
            const px = parseFloat(value) * pxPerUnit
            if (k === "width" && px < RING_WIDTH_MIN_PX) {
              errors.push(
                `theme.ring.width must be at least ${RING_WIDTH_MIN_PX}px (${RING_WIDTH_MIN_PX / 16}rem): ` +
                  `WCAG 2.4.13 Focus Appearance asks for a focus indicator at least 2 CSS pixels thick`,
              )
            } else if (k === "offset" && px > RING_OFFSET_MAX_PX) {
              out.theme.ring.offset = `${RING_OFFSET_MAX_PX / pxPerUnit}${m[3]}`
            } else {
              out.theme.ring[k] = value
            }
          }
        }
      }

      if (t.text !== undefined) {
        if (!isPlainObject(t.text)) {
          errors.push("theme.text must be an object")
        } else {
          if (Object.keys(t.text).length === 0) {
            errors.push("theme.text object must set at least one key")
          }
          out.theme.text = {}
          for (const k of Object.keys(t.text)) {
            if (!TEXT_KEYS.has(k)) {
              errors.push(`theme.text: unknown key "${k}", expected: ${[...TEXT_KEYS].join(", ")}`)
            }
          }
          const scale = t.text.scale
          if (typeof scale === "string") {
            if (!Object.hasOwn(TEXT_SCALE_PRESETS, scale)) {
              errors.push(
                `theme.text.scale: unknown preset "${scale}", expected: ${Object.keys(TEXT_SCALE_PRESETS).join(", ")}`,
              )
            } else {
              out.theme.text.scale = TEXT_SCALE_PRESETS[scale]
            }
          } else if (typeof scale === "number" && Number.isFinite(scale)) {
            out.theme.text.scale = clamp(scale, ...TEXT_SCALE_RANGE)
          } else if (scale !== undefined) {
            errors.push("theme.text.scale must be a preset name or a number")
          }
        }
      }

      if (t.weight !== undefined) {
        if (!isPlainObject(t.weight)) {
          errors.push("theme.weight must be an object")
        } else {
          if (Object.keys(t.weight).length === 0) {
            errors.push("theme.weight object must set at least one key")
          }
          out.theme.weight = {}
          for (const k of Object.keys(t.weight)) {
            if (!WEIGHT_KEYS.has(k)) {
              errors.push(`theme.weight: unknown key "${k}", expected: ${[...WEIGHT_KEYS].join(", ")}`)
            }
          }
          for (const k of WEIGHT_KEYS) {
            const value = t.weight[k]
            if (value === undefined) continue
            if (typeof value !== "number" || !Number.isFinite(value)) {
              errors.push(`theme.weight.${k} must be a number`)
            } else {
              out.theme.weight[k] = clamp(value, ...WEIGHT_RANGE)
            }
          }
        }
      }

      if (t.disabled !== undefined) {
        if (!isPlainObject(t.disabled)) {
          errors.push("theme.disabled must be an object")
        } else {
          if (Object.keys(t.disabled).length === 0) {
            errors.push("theme.disabled object must set at least one key")
          }
          out.theme.disabled = {}
          for (const k of Object.keys(t.disabled)) {
            if (!DISABLED_KEYS.has(k)) {
              errors.push(`theme.disabled: unknown key "${k}", expected: ${[...DISABLED_KEYS].join(", ")}`)
            }
          }
          const opacity = t.disabled.opacity
          if (typeof opacity === "number" && Number.isFinite(opacity)) {
            out.theme.disabled.opacity = clamp(opacity, ...DISABLED_OPACITY_RANGE)
          } else if (opacity !== undefined) {
            errors.push("theme.disabled.opacity must be a number")
          }
        }
      }

      if (t.layers !== undefined) {
        if (!isPlainObject(t.layers)) {
          errors.push("theme.layers must be an object")
        } else {
          if (Object.keys(t.layers).length === 0) {
            errors.push("theme.layers object must set at least one key")
          }
          out.theme.layers = {}
          for (const k of Object.keys(t.layers)) {
            if (!LAYER_KEYS.has(k)) {
              errors.push(`theme.layers: unknown key "${k}", expected: ${[...LAYER_KEYS].join(", ")}`)
            }
          }
          for (const k of LAYER_KEYS) {
            const value = t.layers[k]
            if (value === undefined) continue
            if (!Number.isInteger(value)) {
              errors.push(`theme.layers.${k} must be an integer`)
            } else {
              out.theme.layers[k] = clamp(value, LAYER_MIN[k], LAYER_RANGE[1])
            }
          }
        }
      }

      if (t.control !== undefined) {
        if (!isPlainObject(t.control)) {
          errors.push("theme.control must be an object")
        } else {
          if (Object.keys(t.control).length === 0) {
            errors.push("theme.control object must set at least one key")
          }
          out.theme.control = {}
          for (const k of Object.keys(t.control)) {
            if (!CONTROL_KEYS.has(k)) {
              errors.push(`theme.control: unknown key "${k}", expected: ${[...CONTROL_KEYS].join(", ")}`)
            }
          }
          const scale = t.control.scale
          if (typeof scale === "string") {
            if (!Object.hasOwn(CONTROL_SCALE_PRESETS, scale)) {
              errors.push(
                `theme.control.scale: unknown preset "${scale}", expected: ${Object.keys(CONTROL_SCALE_PRESETS).join(", ")}`,
              )
            } else {
              out.theme.control.scale = CONTROL_SCALE_PRESETS[scale]
            }
          } else if (typeof scale === "number" && Number.isFinite(scale)) {
            out.theme.control.scale = clamp(scale, ...CONTROL_SCALE_RANGE)
          } else if (scale !== undefined) {
            errors.push("theme.control.scale must be a preset name or a number")
          }
        }
      }

      // font
      if (t.font !== undefined) {
        if (!isPlainObject(t.font)) {
          errors.push("theme.font must be an object")
        } else {
          out.theme.font = {}
          for (const k of Object.keys(t.font)) {
            if (!FONT_KEYS.has(k)) errors.push(`unknown font key "${k}"`)
          }
          for (const k of FONT_KEYS) {
            if (t.font[k] !== undefined) {
              const err = optionalCSSValueError(t.font[k])
              if (err) {
                errors.push(`theme.font.${k} ${err}`)
              } else {
                out.theme.font[k] = t.font[k]
              }
            }
          }
        }
      }

      // typeset
      if (t.typeset !== undefined) {
        if (!isPlainObject(t.typeset)) {
          errors.push("theme.typeset must be an object")
        } else {
          out.theme.typeset = {}
          for (const k of Object.keys(t.typeset)) {
            if (!TYPESET_KEYS.has(k)) errors.push(`unknown typeset key "${k}"`)
          }
          if (t.typeset.size !== undefined) {
            const err = optionalCSSValueError(t.typeset.size)
            if (err) {
              errors.push(`theme.typeset.size ${err}`)
            } else {
              out.theme.typeset.size = t.typeset.size
            }
          }
          if (t.typeset.leading !== undefined) {
            if (typeof t.typeset.leading !== "number") {
              errors.push("theme.typeset.leading must be a number")
            } else {
              out.theme.typeset.leading = clamp(t.typeset.leading, ...TYPESET_LEADING_RANGE)
            }
          }
          if (t.typeset.flow !== undefined) {
            const err = optionalCSSValueError(t.typeset.flow)
            if (err) {
              errors.push(`theme.typeset.flow ${err}`)
            } else {
              out.theme.typeset.flow = t.typeset.flow
            }
          }
          if (t.typeset.font !== undefined) {
            if (!isPlainObject(t.typeset.font)) {
              errors.push("theme.typeset.font must be an object")
            } else {
              out.theme.typeset.font = {}
              for (const k of Object.keys(t.typeset.font)) {
                if (!TYPESET_FONT_KEYS.has(k)) errors.push(`unknown typeset font key "${k}"`)
              }
              for (const k of TYPESET_FONT_KEYS) {
                if (t.typeset.font[k] !== undefined) {
                  const err = optionalCSSValueError(t.typeset.font[k])
                  if (err) {
                    errors.push(`theme.typeset.font.${k} ${err}`)
                  } else {
                    out.theme.typeset.font[k] = t.typeset.font[k]
                  }
                }
              }
            }
          }
          if (t.typeset.presets !== undefined) {
            if (!isPlainObject(t.typeset.presets)) {
              errors.push("theme.typeset.presets must be an object")
            } else {
              out.theme.typeset.presets = {}
              for (const [name, preset] of Object.entries(t.typeset.presets)) {
                if (!isClassName(name)) {
                  errors.push(`theme.typeset.presets: invalid name "${name}", expected letters, digits, "-" or "_"`)
                  continue
                }
                if (!isPlainObject(preset)) {
                  errors.push(`theme.typeset.presets.${name} must be an object`)
                  continue
                }
                const p = {}
                for (const pk of Object.keys(preset)) {
                  if (!new Set(["size", "leading", "flow"]).has(pk)) {
                    errors.push(`theme.typeset.presets.${name}: unknown key "${pk}"`)
                  }
                }
                if (preset.size !== undefined) {
                  const err = optionalCSSValueError(preset.size)
                  if (err) {
                    errors.push(`theme.typeset.presets.${name}.size ${err}`)
                  } else p.size = preset.size
                }
                if (preset.leading !== undefined) {
                  if (typeof preset.leading !== "number") {
                    errors.push(`theme.typeset.presets.${name}.leading must be a number`)
                  } else p.leading = clamp(preset.leading, ...TYPESET_LEADING_RANGE)
                }
                if (preset.flow !== undefined) {
                  const err = optionalCSSValueError(preset.flow)
                  if (err) {
                    errors.push(`theme.typeset.presets.${name}.flow ${err}`)
                  } else p.flow = preset.flow
                }
                out.theme.typeset.presets[name] = p
              }
            }
          }
        }
      }

      // light / dark overrides
      for (const mode of ["light", "dark"]) {
        if (t[mode] !== undefined) {
          if (!isPlainObject(t[mode])) {
            errors.push(`theme.${mode} must be an object`)
          } else {
            out.theme[mode] = {}
            for (const [token, value] of Object.entries(t[mode])) {
              if (colorTokens && !colorTokens.has(token)) {
                errors.push(`theme.${mode}: unknown colour token "${token}"`)
              }
              const err = cssValueError(value)
              if (err) {
                errors.push(`theme.${mode}.${token} ${err}`)
              } else {
                out.theme[mode][token] = value
              }
            }
          }
        }
      }

      if (presetTheme) out.theme = mergeLeaves(presetTheme, out.theme)
    }
  }

  // --- components ----------------------------------------------------------
  if (config.components !== undefined) {
    if (!isPlainObject(config.components)) {
      errors.push("components must be an object")
    } else {
      out.components = {}
      for (const [slug, def] of Object.entries(config.components)) {
        if (knownComponents && !knownComponents.has(slug)) {
          errors.push(`components: unknown component "${slug}"`)
        }
        if (!isPlainObject(def)) {
          errors.push(`components.${slug} must be an object`)
          continue
        }
        out.components[slug] = {}
        for (const k of Object.keys(def)) {
          if (!COMPONENT_SECTION_KEYS.has(k)) {
            errors.push(`components.${slug}: unknown key "${k}"`)
          }
        }

        // tokens (base property overrides)
        if (def.tokens !== undefined) {
          if (!isPlainObject(def.tokens)) {
            errors.push(`components.${slug}.tokens must be an object`)
          } else {
            out.components[slug].tokens = validatePropertyMap(
              def.tokens,
              `components.${slug}.tokens`,
              errors,
            )
          }
        }

        // variants
        if (def.variants !== undefined) {
          if (!isPlainObject(def.variants)) {
            errors.push(`components.${slug}.variants must be an object`)
          } else {
            out.components[slug].variants = {}
            for (const [name, props] of Object.entries(def.variants)) {
              if (!isClassName(name)) {
                errors.push(`components.${slug}.variants: invalid name "${name}", expected letters, digits, "-" or "_"`)
                continue
              }
              if (!isPlainObject(props)) {
                errors.push(`components.${slug}.variants.${name} must be an object`)
                continue
              }
              out.components[slug].variants[name] = validatePropertyMap(
                props,
                `components.${slug}.variants.${name}`,
                errors,
              )
            }
          }
        }

        // sizes
        if (def.sizes !== undefined) {
          if (!isPlainObject(def.sizes)) {
            errors.push(`components.${slug}.sizes must be an object`)
          } else {
            out.components[slug].sizes = {}
            for (const [name, props] of Object.entries(def.sizes)) {
              if (!isClassName(name)) {
                errors.push(`components.${slug}.sizes: invalid name "${name}", expected letters, digits, "-" or "_"`)
                continue
              }
              if (!isPlainObject(props)) {
                errors.push(`components.${slug}.sizes.${name} must be an object`)
                continue
              }
              out.components[slug].sizes[name] = validatePropertyMap(
                props,
                `components.${slug}.sizes.${name}`,
                errors,
              )
            }
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, config: out }
}

// ---------------------------------------------------------------------------
// JSON Schema
// ---------------------------------------------------------------------------

/**
 * The editor-facing JSON Schema for van.config.json, built from the same
 * constants `validate` checks against. Here rather than in gen-schema.mjs
 * because `van init` writes it into the consumer's project, and this module
 * ships with the CLI while gen-schema.mjs does not.
 */
export function configJsonSchema() {
  const cssPropertyMap = {
    type: "object",
    additionalProperties: { type: "string" },
  }

  const componentDef = {
    type: "object",
    additionalProperties: false,
    properties: {},
  }
  for (const key of COMPONENT_SECTION_KEYS) {
    if (key === "tokens") {
      componentDef.properties[key] = { ...cssPropertyMap }
    } else {
      componentDef.properties[key] = {
        type: "object",
        propertyNames: { pattern: CLASS_NAME_PATTERN },
        additionalProperties: { ...cssPropertyMap },
      }
    }
  }

  const pathProps = {}
  for (const key of PATH_KEYS) {
    pathProps[key] = { type: "string", default: PATH_DEFAULTS[key] }
  }

  const brandKeyProps = {}
  for (const key of BRAND_KEYS) {
    brandKeyProps[key] = { type: "string" }
  }

  const motionProps = {}
  for (const key of MOTION_KEYS) {
    if (key === "scale") {
      motionProps[key] = {
        type: "number",
        minimum: MOTION_SCALE_RANGE[0],
        maximum: MOTION_SCALE_RANGE[1],
      }
    } else {
      motionProps[key] = { type: "string" }
    }
  }

  const fontProps = {}
  for (const key of FONT_KEYS) {
    fontProps[key] = { type: "string" }
  }

  const themeProps = {}
  for (const key of THEME_KEYS) {
    switch (key) {
      case "preset":
        themeProps.preset = {
          type: "string",
          enum: Object.keys(THEME_PRESETS),
          description:
            "A named look: sets control height, density, text scale, corner radii, focus ring width and shadow strength. Any theme key set beside it wins, leaf by leaf",
        }
        break
      case "brand":
        themeProps.brand = {
          oneOf: [
            { type: "string", description: "oklch colour (shorthand for { primary })" },
            {
              type: "object",
              additionalProperties: false,
              properties: brandKeyProps,
            },
          ],
        }
        break
      case "radius": {
        const radiusProps = {}
        for (const k of RADIUS_KEYS) {
          radiusProps[k] = { type: "string", description: `CSS length for ${RADIUS_TARGETS[k]}` }
        }
        themeProps.radius = {
          oneOf: [
            { type: "string", description: "CSS length (shorthand for { base })" },
            {
              type: "object",
              additionalProperties: false,
              minProperties: 1,
              properties: radiusProps,
            },
          ],
        }
        break
      }
      case "density":
        themeProps.density = {
          oneOf: [
            { type: "string", enum: Object.keys(DENSITY_PRESETS) },
            { type: "number", minimum: DENSITY_RANGE[0], maximum: DENSITY_RANGE[1] },
          ],
        }
        break
      case "motion":
        themeProps.motion = {
          type: "object",
          additionalProperties: false,
          properties: motionProps,
        }
        break
      case "shadow":
        themeProps.shadow = {
          oneOf: [
            { type: "string", enum: Object.keys(SHADOW_PRESETS) },
            {
              type: "object",
              additionalProperties: false,
              properties: {
                color: { type: "string", description: "oklch colour the shadows are tinted with" },
                strength: {
                  type: "number",
                  minimum: SHADOW_STRENGTH_RANGE[0],
                  maximum: SHADOW_STRENGTH_RANGE[1],
                  description: "Multiplies every shadow's opacity (1 = the kit's default)",
                },
              },
            },
          ],
        }
        break
      case "border":
        themeProps.border = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            width: {
              type: "string",
              pattern: BORDER_WIDTH_PATTERN,
              description: "Width of every component outline and separator (--border-width)",
            },
          },
        }
        break
      case "ring":
        themeProps.ring = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            width: {
              type: "string",
              pattern: RING_LENGTH_PATTERN,
              description: `Focus ring thickness (--ring-width), at least ${RING_WIDTH_MIN_PX}px (WCAG 2.4.13)`,
            },
            offset: {
              type: "string",
              pattern: RING_LENGTH_PATTERN,
              description: `Gap between a control and its focus ring (--ring-offset), clamped to ${RING_OFFSET_MAX_PX}px`,
            },
          },
        }
        break
      case "text":
        themeProps.text = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            scale: {
              oneOf: [
                { type: "string", enum: Object.keys(TEXT_SCALE_PRESETS) },
                { type: "number", minimum: TEXT_SCALE_RANGE[0], maximum: TEXT_SCALE_RANGE[1] },
              ],
              description: "Multiplies every component text size (--text-scale, 1 = the kit's default)",
            },
          },
        }
        break
      case "weight": {
        const weightProps = {}
        for (const k of WEIGHT_KEYS) {
          weightProps[k] = {
            type: "number",
            minimum: WEIGHT_RANGE[0],
            maximum: WEIGHT_RANGE[1],
            description: `The kit's ${k} font weight (--weight-${k})`,
          }
        }
        themeProps.weight = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: weightProps,
        }
        break
      }
      case "disabled":
        themeProps.disabled = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            opacity: {
              type: "number",
              minimum: DISABLED_OPACITY_RANGE[0],
              maximum: DISABLED_OPACITY_RANGE[1],
              description: "How opaque a disabled control is (--disabled-opacity, 0.5 = the kit's default)",
            },
          },
        }
        break
      case "layers": {
        const layerProps = {}
        for (const k of LAYER_KEYS) {
          layerProps[k] = {
            type: "integer",
            minimum: LAYER_MIN[k],
            maximum: LAYER_RANGE[1],
            description: `The z-index of the ${LAYER_TARGETS[k]} (--layer-${k})`,
          }
        }
        themeProps.layers = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: layerProps,
        }
        break
      }
      case "control":
        themeProps.control = {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            scale: {
              oneOf: [
                { type: "string", enum: Object.keys(CONTROL_SCALE_PRESETS) },
                { type: "number", minimum: CONTROL_SCALE_RANGE[0], maximum: CONTROL_SCALE_RANGE[1] },
              ],
              description: "Multiplies every control height (--control-scale, 1 = the kit's default)",
            },
          },
        }
        break
      case "font":
        themeProps.font = {
          type: "object",
          additionalProperties: false,
          properties: fontProps,
        }
        break
      case "typeset": {
        const typesetFontProps = {}
        for (const k of TYPESET_FONT_KEYS) {
          typesetFontProps[k] = { type: "string" }
        }
        const presetRhythm = {
          type: "object",
          additionalProperties: false,
          properties: {
            size: { type: "string" },
            leading: { type: "number", minimum: TYPESET_LEADING_RANGE[0], maximum: TYPESET_LEADING_RANGE[1] },
            flow: { type: "string" },
          },
        }
        themeProps.typeset = {
          type: "object",
          additionalProperties: false,
          properties: {
            size: { type: "string", description: "Base font-size (e.g. \"1rem\")" },
            leading: { type: "number", minimum: TYPESET_LEADING_RANGE[0], maximum: TYPESET_LEADING_RANGE[1], description: "Base line-height multiplier" },
            flow: { type: "string", description: "Block spacing (e.g. \"1.5rem\")" },
            font: { type: "object", additionalProperties: false, properties: typesetFontProps },
            presets: { type: "object", propertyNames: { pattern: CLASS_NAME_PATTERN }, additionalProperties: presetRhythm },
          },
        }
        break
      }
      case "light":
      case "dark":
        themeProps[key] = {
          type: "object",
          additionalProperties: { type: "string" },
        }
        break
    }
  }

  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    title: "vanillin Config",
    type: "object",
    additionalProperties: false,
    properties: {
      $schema: { type: "string" },
      schemaVersion: { type: "integer", minimum: 1, maximum: CONFIG_SCHEMA_VERSION },
      framework: { type: "string", enum: [...FRAMEWORKS] },
      rsc: { type: "boolean" },
      paths: {
        type: "object",
        additionalProperties: false,
        properties: pathProps,
      },
      theme: {
        type: "object",
        additionalProperties: false,
        properties: themeProps,
      },
      components: {
        type: "object",
        additionalProperties: componentDef,
      },
    },
  }
}

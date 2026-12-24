/**
 * Pure-node tests for config-schema.mjs.
 * Named .unit.mjs so the browser test runner ignores it.
 */

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import {
  validate,
  isSafeCSSValue,
  parseOklch,
  parseColorTokens,
  expandProperty,
  DENSITY_PRESETS,
  DENSITY_RANGE,
  MOTION_SCALE_RANGE,
  SHADOW_PRESETS,
  SHADOW_STRENGTH_RANGE,
  SHADOW_KEYS,
  BORDER_KEYS,
  RING_KEYS,
  TEXT_KEYS,
  TEXT_SCALE_PRESETS,
  TEXT_SCALE_RANGE,
  WEIGHT_KEYS,
  WEIGHT_RANGE,
  DISABLED_KEYS,
  DISABLED_OPACITY_RANGE,
  LAYER_KEYS,
  LAYER_MIN,
  LAYER_RANGE,
  CONTROL_KEYS,
  CONTROL_SCALE_PRESETS,
  CONTROL_SCALE_RANGE,
  THEME_PRESETS,
  RADIUS_KEYS,
  FRAMEWORKS,
  PATH_KEYS,
  PATH_DEFAULTS,
  BRAND_KEYS,
  THEME_KEYS,
  MOTION_KEYS,
  FONT_KEYS,
  COMPONENT_SECTION_KEYS,
  CLASS_NAME_PATTERN,
  CONFIG_SCHEMA_VERSION,
  configJsonSchema,
} from "../scripts/config-schema.mjs"
import { generate } from "../scripts/build-theme.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, "..")

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}`)
    console.error("  ", e.message)
  }
}

// Load known colour tokens from globals.css for context-aware tests
const globalsCss = readFileSync(resolve(ROOT, "styles/globals.css"), "utf-8")
const colorTokens = parseColorTokens(globalsCss)

// ---------------------------------------------------------------------------
// isSafeCSSValue
// ---------------------------------------------------------------------------

test("safe: plain value", () => {
  assert.ok(isSafeCSSValue("0.5rem"))
})

test("safe: oklch colour", () => {
  assert.ok(isSafeCSSValue("oklch(0.55 0.2 265)"))
})

test("safe: var() reference", () => {
  assert.ok(isSafeCSSValue("var(--primary)"))
})

test("safe: calc()", () => {
  assert.ok(isSafeCSSValue("calc(100% - 2rem)"))
})

test("safe: color-mix()", () => {
  assert.ok(isSafeCSSValue("color-mix(in oklab, var(--primary) 50%, transparent)"))
})

test("safe: light-dark()", () => {
  assert.ok(isSafeCSSValue("light-dark(oklch(0.55 0.2 265), oklch(0.85 0.17 265))"))
})

test("unsafe: semicolon", () => {
  assert.ok(!isSafeCSSValue("red; background: url(evil)"))
})

test("unsafe: opening brace", () => {
  assert.ok(!isSafeCSSValue("red } .x { color: red"))
})

test("unsafe: closing brace", () => {
  assert.ok(!isSafeCSSValue("red }"))
})

test("unsafe: angle bracket", () => {
  assert.ok(!isSafeCSSValue("<script>"))
})

test("unsafe: at-rule", () => {
  assert.ok(!isSafeCSSValue("@import 'evil.css'"))
})

test("unsafe: comment open", () => {
  assert.ok(!isSafeCSSValue("/* comment"))
})

test("unsafe: comment close", () => {
  assert.ok(!isSafeCSSValue("value */"))
})

test("unsafe: url()", () => {
  assert.ok(!isSafeCSSValue("url(https://evil.com/exfil)"))
})

test("unsafe: url() case-insensitive", () => {
  assert.ok(!isSafeCSSValue("URL(data:text/css,body{})"))
})

test("unsafe: non-string", () => {
  assert.ok(!isSafeCSSValue(42))
})

test("unsafe: null", () => {
  assert.ok(!isSafeCSSValue(null))
})

const OBJECT_MEMBERS = ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]

const REFUSED_VALUES = {
  "": "must not be empty",
  " ": "must not be empty",
  "\n": "must not be empty",
  "calc(1px": 'has an unbalanced "("',
  "x)": 'has an unbalanced ")"',
  "[a": 'has an unbalanced "["',
  "a]b": 'has an unbalanced "]"',
  "([)]": 'has an unbalanced ")"',
  "'Inter, sans-serif": "has an unclosed quote",
  '"Inter, sans-serif': "has an unclosed quote",
  '"Inter\\"': "has an unclosed quote",
  "ease\\": "ends in a backslash",
  "'Inter\nTight'": "has a line break inside quotes",
  'u\\72l(a")"b)': "contains unsafe characters",
  'u\\72\r\nl(a")"b)': "contains unsafe characters",
  'u\\rl(a")"b)': "contains unsafe characters",
}

test("unsafe: a value that would void the CSS after it, with an error naming why", () => {
  for (const [value, reason] of Object.entries(REFUSED_VALUES)) {
    assert.equal(isSafeCSSValue(value), false, JSON.stringify(value))
    assert.deepEqual(validate({ theme: { radius: value } }).errors, [`theme.radius ${reason}`], JSON.stringify(value))
  }
})

test("safe: paired quotes, nested brackets, escapes, and a line break between font names", () => {
  for (const value of [
    "'Inter', sans-serif",
    "cubic-bezier(0.2, 0, 0, 1)",
    '"Segoe UI", Roboto,\n    "Helvetica Neue"',
    "\"it's (\", serif",
    '"a\\"b"',
    '"a\\\\"',
    "'a\\\nb'",
    "'a\\\r\nb'",
    "\\31 0px",
    "[full-start] minmax(0, calc(1fr * (2 + 1))) [full-end]",
  ]) {
    assert.ok(isSafeCSSValue(value), JSON.stringify(value))
  }
})

// ---------------------------------------------------------------------------
// parseOklch
// ---------------------------------------------------------------------------

test("parseOklch: valid", () => {
  const c = parseOklch("oklch(0.55 0.2 265)")
  assert.deepEqual(c, { l: 0.55, c: 0.2, h: 265 })
})

test("parseOklch: with whitespace", () => {
  const c = parseOklch("  oklch( 0.55   0.2   265 )  ")
  assert.deepEqual(c, { l: 0.55, c: 0.2, h: 265 })
})

test("parseOklch: rejects hex", () => {
  assert.equal(parseOklch("#ff0000"), null)
})

test("parseOklch: rejects rgb", () => {
  assert.equal(parseOklch("rgb(255, 0, 0)"), null)
})

test("parseOklch: rejects alpha form", () => {
  assert.equal(parseOklch("oklch(0.55 0.2 265 / 0.5)"), null)
})

test("parseOklch: accepts a number with a bare leading or trailing dot", () => {
  assert.deepEqual(parseOklch("oklch(.5 1. 265)"), { l: 0.5, c: 1, h: 265 })
})

test("parseOklch: rejects a group that is not one number", () => {
  for (const str of ["oklch(0.5.5 0.2 265)", "oklch(. 0.2 265)", "oklch(0.5 0.2 2..65)", "oklch(0.5 .2. 265)"]) {
    assert.equal(parseOklch(str), null, str)
  }
})

test("parseOklch: rejects a number too long to be finite", () => {
  assert.equal(parseOklch(`oklch(1${"0".repeat(400)} 0.2 265)`), null)
})

test("parseOklch: rejects non-string", () => {
  assert.equal(parseOklch(42), null)
})

// ---------------------------------------------------------------------------
// parseColorTokens
// ---------------------------------------------------------------------------

test("parseColorTokens: finds colour tokens from globals.css", () => {
  assert.ok(colorTokens.has("primary"))
  assert.ok(colorTokens.has("destructive"))
  assert.ok(colorTokens.has("ring"))
  assert.ok(colorTokens.has("primary-hover"))
  assert.ok(colorTokens.has("sidebar-accent-foreground"))
})

test("parseColorTokens: excludes non-colour tokens", () => {
  assert.ok(!colorTokens.has("radius"))
  assert.ok(!colorTokens.has("motion-scale"))
  assert.ok(!colorTokens.has("density-scale"))
})

// ---------------------------------------------------------------------------
// expandProperty
// ---------------------------------------------------------------------------

test("expandProperty: bg -> background-color", () => {
  assert.equal(expandProperty("bg"), "background-color")
})

test("expandProperty: fg -> color", () => {
  assert.equal(expandProperty("fg"), "color")
})

test("expandProperty: radius -> border-radius", () => {
  assert.equal(expandProperty("radius"), "border-radius")
})

test("expandProperty: passthrough CSS property", () => {
  assert.equal(expandProperty("padding-inline"), "padding-inline")
})

// ---------------------------------------------------------------------------
// validate: structure
// ---------------------------------------------------------------------------

test("validate: empty config passes", () => {
  const r = validate({})
  assert.ok(r.ok)
  assert.equal(r.errors.length, 0)
})

test("validate: non-object fails", () => {
  const r = validate("not an object")
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("plain object"))
})

test("validate: array fails", () => {
  const r = validate([1, 2, 3])
  assert.ok(!r.ok)
})

test("validate: null fails", () => {
  const r = validate(null)
  assert.ok(!r.ok)
})

test("validate: unknown top-level key errors", () => {
  const r = validate({ bogus: true })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: unknown theme key errors", () => {
  const r = validate({ theme: { bogus: true } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: unknown motion key errors", () => {
  const r = validate({ theme: { motion: { bogus: 1 } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: unknown font key errors", () => {
  const r = validate({ theme: { font: { bogus: "x" } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: theme.font.serif keeps its stack", () => {
  const serif = 'Source Serif 4, ui-serif, Georgia, "Times New Roman", serif'
  const r = validate({ theme: { font: { serif } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.font, { serif })
})

test("validate: theme.font.serif rejects a non-string and each unsafe character", () => {
  const notString = validate({ theme: { font: { serif: 3 } } })
  assert.deepEqual(notString.errors, ["theme.font.serif must be a string"])
  assert.deepEqual(notString.config.theme.font, {})
  for (const serif of ["Georgia; color: red", "Georgia { x", "Georgia } x"]) {
    const r = validate({ theme: { font: { serif } } })
    assert.deepEqual(r.errors, ["theme.font.serif contains unsafe characters"], serif)
    assert.deepEqual(r.config.theme.font, {}, serif)
  }
})

test("validate: theme.typeset.font.heading accepts var(--font-serif)", () => {
  const r = validate({ theme: { typeset: { font: { heading: "var(--font-serif)" } } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal(r.config.theme.typeset.font.heading, "var(--font-serif)")
})

test("validate: unknown component key errors", () => {
  const r = validate({ components: { button: { bogus: {} } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: typeset preset, variant and size names that are not class-name safe error", () => {
  for (const name of ["a b{}", "x y", "a.b", "a:hover", "", "a,b"]) {
    const configs = {
      "theme.typeset.presets": { theme: { typeset: { presets: { [name]: { leading: 1.5 } } } } },
      "components.button.variants": { components: { button: { variants: { [name]: { bg: "red" } } } } },
      "components.button.sizes": { components: { button: { sizes: { [name]: { height: "2rem" } } } } },
    }
    for (const [path, config] of Object.entries(configs)) {
      const r = validate(config)
      assert.ok(!r.ok, `${path} ${JSON.stringify(name)}`)
      assert.ok(r.errors[0].startsWith(`${path}: invalid name ${JSON.stringify(name)}`), r.errors[0])
    }
  }
})

test("validate: typeset preset, variant and size names keep letters, digits, - and _", () => {
  for (const name of ["lead", "2xl", "primary-alt", "primary_alt", "Large"]) {
    const r = validate({
      theme: { typeset: { presets: { [name]: { leading: 1.5 } } } },
      components: { button: { variants: { [name]: { bg: "red" } }, sizes: { [name]: { height: "2rem" } } } },
    })
    assert.ok(r.ok, name)
    assert.deepEqual(Object.keys(r.config.theme.typeset.presets), [name])
    assert.deepEqual(Object.keys(r.config.components.button.variants), [name])
    assert.deepEqual(Object.keys(r.config.components.button.sizes), [name])
  }
})

test("validate: a brand color whose numbers do not parse errors", () => {
  const r = validate({ theme: { brand: "oklch(0.5.5 0.2 265)" } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].startsWith("theme.brand must be a simple oklch() colour"))
})

// ---------------------------------------------------------------------------
// validate: brand
// ---------------------------------------------------------------------------

test("validate: valid brand", () => {
  const r = validate({ theme: { brand: "oklch(0.55 0.2 265)" } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.brand, "oklch(0.55 0.2 265)")
})

test("validate: brand must be oklch", () => {
  const r = validate({ theme: { brand: "#ff0000" } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("oklch()")))
})

test("validate: brand injection", () => {
  const r = validate({ theme: { brand: "oklch(0.55 0.2 265); --evil: red" } })
  assert.ok(!r.ok)
})

test("validate: brand object with all keys", () => {
  const r = validate({
    theme: {
      brand: {
        primary: "oklch(0.55 0.2 265)",
        secondary: "oklch(0.65 0.14 190)",
        accent: "oklch(0.7 0.15 320)",
        neutral: "oklch(0.55 0.01 265)",
      },
    },
  })
  assert.ok(r.ok)
  assert.equal(r.config.theme.brand.secondary, "oklch(0.65 0.14 190)")
  assert.equal(r.config.theme.brand.neutral, "oklch(0.55 0.01 265)")
})

test("validate: brand object with a subset of keys", () => {
  const r = validate({ theme: { brand: { secondary: "oklch(0.65 0.14 190)" } } })
  assert.ok(r.ok)
  assert.deepEqual(r.config.theme.brand, { secondary: "oklch(0.65 0.14 190)" })
})

test("validate: brand object unknown key errors", () => {
  const r = validate({ theme: { brand: { primary: "oklch(0.55 0.2 265)", tertiary: "oklch(0.6 0.1 100)" } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"tertiary"')))
})

test("validate: empty brand object errors", () => {
  const r = validate({ theme: { brand: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("at least one key")))
})

test("validate: brand object key must be oklch", () => {
  const r = validate({ theme: { brand: { secondary: "#00ffcc" } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("theme.brand.secondary") && e.includes("oklch()")))
})

test("validate: brand object key injection blocked", () => {
  const r = validate({ theme: { brand: { accent: "oklch(0.7 0.15 320); --evil: red" } } })
  assert.ok(!r.ok)
})

test("validate: brand object non-string value errors", () => {
  const r = validate({ theme: { brand: { primary: 42 } } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("theme.brand.primary must be a string")))
})

test("validate: brand neither string nor object errors", () => {
  const r = validate({ theme: { brand: 42 } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("string or an object")))
})

// ---------------------------------------------------------------------------
// validate: density
// ---------------------------------------------------------------------------

test("validate: density preset", () => {
  const r = validate({ theme: { density: "compact" } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.density, DENSITY_PRESETS.compact)
})

test("validate: density number", () => {
  const r = validate({ theme: { density: 0.9 } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.density, 0.9)
})

test("validate: density clamps low", () => {
  const r = validate({ theme: { density: 0.1 } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.density, 0.75)
})

test("validate: density clamps high", () => {
  const r = validate({ theme: { density: 5 } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.density, 1.5)
})

test("validate: density unknown preset errors", () => {
  const r = validate({ theme: { density: "tiny" } })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"tiny"')))
})

test("validate: an empty motion.ease, font or typeset string is unset", () => {
  const theme = {
    motion: { ease: "" },
    font: { sans: "", mono: "", serif: "" },
    typeset: { size: "", flow: "", font: { body: "", heading: "", mono: "" }, presets: { lead: { size: "", flow: "" } } },
  }
  assert.deepEqual(validate({ theme }).errors, [])
  assert.equal(generate({ theme }, { root: ROOT }), generate({}, { root: ROOT }))
})

test("validate: density refuses the names every object inherits", () => {
  for (const name of OBJECT_MEMBERS) {
    assert.deepEqual(
      validate({ theme: { density: name } }).errors,
      [`theme.density: unknown preset "${name}", expected: compact, comfortable, spacious`],
    )
  }
})

// ---------------------------------------------------------------------------
// validate: motion
// ---------------------------------------------------------------------------

test("validate: motion scale", () => {
  const r = validate({ theme: { motion: { scale: 1.5 } } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.motion.scale, 1.5)
})

test("validate: motion scale clamps to 0", () => {
  const r = validate({ theme: { motion: { scale: -1 } } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.motion.scale, 0)
})

test("validate: motion scale clamps to 3", () => {
  const r = validate({ theme: { motion: { scale: 10 } } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.motion.scale, 3)
})

test("validate: motion ease", () => {
  const r = validate({ theme: { motion: { ease: "cubic-bezier(0.22, 1, 0.36, 1)" } } })
  assert.ok(r.ok)
  assert.equal(r.config.theme.motion.ease, "cubic-bezier(0.22, 1, 0.36, 1)")
})

// ---------------------------------------------------------------------------
// validate: shadow
// ---------------------------------------------------------------------------

test("validate: every shadow preset resolves to its strength", () => {
  for (const [name, strength] of Object.entries(SHADOW_PRESETS)) {
    const r = validate({ theme: { shadow: name } })
    assert.ok(r.ok, name)
    assert.deepEqual(r.config.theme.shadow, { strength })
  }
})

test("validate: shadow none is strength 0, so shadows paint nothing", () => {
  assert.deepEqual(validate({ theme: { shadow: "none" } }).config.theme.shadow, { strength: 0 })
})

test("validate: unknown shadow preset errors with the preset list", () => {
  const r = validate({ theme: { shadow: "huge" } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes('unknown preset "huge"'))
  assert.ok(r.errors[0].includes("none, subtle, default, strong"))
})

test("validate: an Object.prototype name is not a shadow preset", () => {
  for (const name of ["toString", "constructor", "__proto__"]) {
    const r = validate({ theme: { shadow: name } })
    assert.ok(!r.ok, name)
  }
})

test("validate: shadow object with colour and strength", () => {
  const r = validate({ theme: { shadow: { color: "oklch(0.3 0.05 265)", strength: 1.5 } } })
  assert.ok(r.ok)
  assert.deepEqual(r.config.theme.shadow, { color: "oklch(0.3 0.05 265)", strength: 1.5 })
})

test("validate: shadow strength clamps to its range", () => {
  assert.equal(validate({ theme: { shadow: { strength: -1 } } }).config.theme.shadow.strength, SHADOW_STRENGTH_RANGE[0])
  assert.equal(validate({ theme: { shadow: { strength: 9 } } }).config.theme.shadow.strength, SHADOW_STRENGTH_RANGE[1])
})

test("validate: shadow strength keeps its range ends unchanged", () => {
  for (const strength of SHADOW_STRENGTH_RANGE) {
    assert.equal(validate({ theme: { shadow: { strength } } }).config.theme.shadow.strength, strength)
  }
})

test("validate: empty shadow object errors, as an empty brand object does", () => {
  const r = validate({ theme: { shadow: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.shadow object must set at least one key"))
})

test("validate: shadow strength must be a number", () => {
  const r = validate({ theme: { shadow: { strength: "2" } } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.shadow.strength must be a number"))
})

test("validate: shadow colour must be a simple oklch colour", () => {
  for (const color of ["#000", "rgb(0 0 0)", "oklch(0 0 0 / 0.5)"]) {
    const r = validate({ theme: { shadow: { color } } })
    assert.ok(!r.ok, color)
    assert.ok(r.errors[0].startsWith("theme.shadow.color"), color)
  }
})

test("validate: shadow colour injection blocked", () => {
  const r = validate({ theme: { shadow: { color: "oklch(0 0 0); } body { display: none" } } })
  assert.ok(!r.ok)
})

test("validate: unknown shadow key errors, rungs included", () => {
  for (const key of ["sm", "md", "lg", "blur"]) {
    const r = validate({ theme: { shadow: { [key]: "0 1px 2px black" } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`unknown key "${key}"`), key)
  }
})

test("validate: shadow neither string nor object errors", () => {
  for (const shadow of [1, true, null, ["none"]]) {
    const r = validate({ theme: { shadow } })
    assert.ok(!r.ok, JSON.stringify(shadow))
  }
})

// ---------------------------------------------------------------------------
// validate: border
// ---------------------------------------------------------------------------

test("validate: border width accepts a length with a unit, and a bare 0", () => {
  for (const width of ["1px", "2px", "0.5px", ".5px", "0.125rem", "1em", "0", "0px"]) {
    const r = validate({ theme: { border: { width } } })
    assert.ok(r.ok, width)
    assert.deepEqual(r.config.theme.border, { width })
  }
})

test("validate: border width without a length unit is refused", () => {
  for (const width of ["1", "2", "1.5", "50%", "-1px", "thin", "1px solid", "calc(1px + 1px)", "1.px", ""]) {
    const r = validate({ theme: { border: { width } } })
    assert.ok(!r.ok, width)
    assert.ok(r.errors[0].startsWith("theme.border.width must be a CSS length"), width)
  }
})

test("validate: border width must be a string", () => {
  for (const width of [1, 0, null, true]) {
    const r = validate({ theme: { border: { width } } })
    assert.ok(!r.ok, JSON.stringify(width))
  }
})

test("validate: border width injection blocked", () => {
  const r = validate({ theme: { border: { width: "1px; } body { display: none" } } })
  assert.ok(!r.ok)
})

test("validate: empty border object errors", () => {
  const r = validate({ theme: { border: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.border object must set at least one key"))
})

test("validate: unknown border key errors with the key list", () => {
  for (const key of ["style", "color", "radius"]) {
    const r = validate({ theme: { border: { width: "1px", [key]: "x" } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`unknown key "${key}"`), key)
    assert.ok(r.errors[0].includes("expected: width"), key)
  }
})

test("validate: border that is not an object errors", () => {
  for (const border of ["1px", 1, true, null, ["1px"]]) {
    const r = validate({ theme: { border } })
    assert.ok(!r.ok, JSON.stringify(border))
    assert.ok(r.errors[0].includes("theme.border must be an object"), JSON.stringify(border))
  }
})

// ---------------------------------------------------------------------------
// validate: ring
// ---------------------------------------------------------------------------

test("validate: ring width and offset accept px and rem", () => {
  for (const ring of [
    { width: "3px", offset: "0px" },
    { width: "2px" },
    { width: "2.5px", offset: "1.5px" },
    { width: "0.125rem", offset: "0.25rem" },
    { width: ".25rem", offset: ".1rem" },
    { offset: "4px" },
  ]) {
    const r = validate({ theme: { ring } })
    assert.ok(r.ok, JSON.stringify(ring))
    assert.deepEqual(r.config.theme.ring, ring)
  }
})

test("validate: ring width below 2px is an error that names WCAG 2.4.13", () => {
  for (const width of ["1.5px", "1px", "0px", "0.1rem", "0.124rem"]) {
    const r = validate({ theme: { ring: { width } } })
    assert.ok(!r.ok, width)
    assert.ok(r.errors[0].startsWith("theme.ring.width must be at least 2px"), width)
    assert.ok(r.errors[0].includes("WCAG 2.4.13"), width)
  }
})

test("validate: ring width at exactly 2px or 0.125rem passes the floor", () => {
  for (const width of ["2px", "2.0px", "0.125rem"]) assert.ok(validate({ theme: { ring: { width } } }).ok, width)
})

test("validate: ring offset above 4px clamps to 4px in its own unit", () => {
  assert.deepEqual(validate({ theme: { ring: { offset: "6px" } } }).config.theme.ring, { offset: "4px" })
  assert.deepEqual(validate({ theme: { ring: { offset: "1rem" } } }).config.theme.ring, { offset: "0.25rem" })
  assert.deepEqual(validate({ theme: { ring: { offset: "4.5px" } } }).config.theme.ring, { offset: "4px" })
})

test("validate: ring lengths outside <number>px or <number>rem are refused", () => {
  for (const key of ["width", "offset"]) {
    for (const value of ["3", "0", "3em", "50%", "-1px", "calc(2px + 1px)", "var(--x)", "thick", "3px 1px", "3.px", "", 3, null]) {
      const r = validate({ theme: { ring: { [key]: value } } })
      assert.ok(!r.ok, `${key} ${JSON.stringify(value)}`)
      assert.ok(r.errors[0].startsWith(`theme.ring.${key} must be a length in px or rem`), `${key} ${JSON.stringify(value)}`)
    }
  }
})

test("validate: ring width injection blocked", () => {
  assert.ok(!validate({ theme: { ring: { width: "3px; } body { display: none" } } }).ok)
})

test("validate: empty ring object errors", () => {
  const r = validate({ theme: { ring: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.ring object must set at least one key"))
})

test("validate: unknown ring key errors with the key list", () => {
  for (const key of ["color", "style"]) {
    const r = validate({ theme: { ring: { width: "3px", [key]: "x" } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`unknown key "${key}"`), key)
    assert.ok(r.errors[0].includes("expected: width, offset"), key)
  }
})

test("validate: ring that is not an object errors", () => {
  for (const ring of ["3px", 3, true, null, ["3px"]]) {
    const r = validate({ theme: { ring } })
    assert.ok(!r.ok, JSON.stringify(ring))
    assert.ok(r.errors[0].includes("theme.ring must be an object"), JSON.stringify(ring))
  }
})

// ---------------------------------------------------------------------------
// validate: text
// ---------------------------------------------------------------------------

test("validate: text scale number in range passes unchanged", () => {
  for (const scale of [0.75, 0.9, 1, 1.25, 1.5]) {
    const r = validate({ theme: { text: { scale } } })
    assert.ok(r.ok, String(scale))
    assert.deepEqual(r.config.theme.text, { scale })
  }
})

test("validate: text scale clamps low and high", () => {
  assert.equal(validate({ theme: { text: { scale: 0.5 } } }).config.theme.text.scale, TEXT_SCALE_RANGE[0])
  assert.equal(validate({ theme: { text: { scale: -1 } } }).config.theme.text.scale, TEXT_SCALE_RANGE[0])
  assert.equal(validate({ theme: { text: { scale: 2 } } }).config.theme.text.scale, TEXT_SCALE_RANGE[1])
})

test("validate: every text scale preset resolves to its number", () => {
  assert.deepEqual(TEXT_SCALE_PRESETS, { compact: 0.9375, comfortable: 1, large: 1.125 })
  for (const [name, scale] of Object.entries(TEXT_SCALE_PRESETS)) {
    const r = validate({ theme: { text: { scale: name } } })
    assert.ok(r.ok, name)
    assert.deepEqual(r.config.theme.text, { scale })
  }
})

test("validate: unknown text scale preset errors with the preset list", () => {
  for (const name of ["huge", "spacious", "toString", "__proto__", ""]) {
    const r = validate({ theme: { text: { scale: name } } })
    assert.ok(!r.ok, name)
    assert.ok(r.errors[0].includes(`theme.text.scale: unknown preset "${name}"`), name)
    assert.ok(r.errors[0].includes("compact, comfortable, large"), name)
  }
})

test("validate: text scale of the wrong type errors", () => {
  for (const scale of [true, null, [1], { value: 1 }, NaN, Infinity]) {
    const r = validate({ theme: { text: { scale } } })
    assert.ok(!r.ok, JSON.stringify(scale))
    assert.ok(r.errors[0].includes("theme.text.scale must be a preset name or a number"), JSON.stringify(scale))
  }
})

test("validate: text that is not an object errors", () => {
  for (const text of [1.25, "large", true, null, [1]]) {
    const r = validate({ theme: { text } })
    assert.ok(!r.ok, JSON.stringify(text))
    assert.ok(r.errors[0].includes("theme.text must be an object"), JSON.stringify(text))
  }
})

test("validate: empty text object errors", () => {
  const r = validate({ theme: { text: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.text object must set at least one key"))
})

test("validate: unknown text key errors with the key list", () => {
  for (const key of ["size", "steps", "md"]) {
    const r = validate({ theme: { text: { scale: 1, [key]: "1rem" } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`theme.text: unknown key "${key}", expected: scale`), key)
  }
})

test("validate: a theme with no text key validates and resolves no scale", () => {
  const r = validate({ theme: { radius: "1rem", density: "compact" } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal("text" in r.config.theme, false)
})

// ---------------------------------------------------------------------------
// validate: weight
// ---------------------------------------------------------------------------

test("validate: weights in range pass unchanged, a non-integer included", () => {
  const weight = { normal: 450, medium: 550.5, semibold: 650 }
  const r = validate({ theme: { weight } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.weight, weight)
})

test("validate: each weight key may be set alone", () => {
  for (const k of WEIGHT_KEYS) {
    const r = validate({ theme: { weight: { [k]: 700 } } })
    assert.ok(r.ok, k)
    assert.deepEqual(r.config.theme.weight, { [k]: 700 }, k)
  }
})

test("validate: weights clamp to 100 low and 900 high", () => {
  assert.deepEqual(WEIGHT_RANGE, [100, 900])
  const r = validate({ theme: { weight: { normal: 50, medium: -1, semibold: 1000 } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.weight, { normal: 100, medium: 100, semibold: 900 })
})

test("validate: weights are independent, a medium below normal is kept", () => {
  const r = validate({ theme: { weight: { normal: 500, medium: 400 } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.weight, { normal: 500, medium: 400 })
})

test("validate: a weight that is not a finite number errors", () => {
  for (const value of ["500", "bold", true, null, [500], { value: 500 }, NaN, Infinity, -Infinity]) {
    const r = validate({ theme: { weight: { medium: value } } })
    assert.ok(!r.ok, String(value))
    assert.ok(r.errors[0].includes("theme.weight.medium must be a number"), String(value))
  }
})

test("validate: weight that is not an object errors", () => {
  for (const weight of [500, "medium", true, null, [500]]) {
    const r = validate({ theme: { weight } })
    assert.ok(!r.ok, JSON.stringify(weight))
    assert.ok(r.errors[0].includes("theme.weight must be an object"), JSON.stringify(weight))
  }
})

test("validate: empty weight object errors", () => {
  const r = validate({ theme: { weight: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.weight object must set at least one key"))
})

test("validate: unknown weight key errors with the key list", () => {
  for (const key of ["bold", "light", "regular"]) {
    const r = validate({ theme: { weight: { medium: 500, [key]: 700 } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`theme.weight: unknown key "${key}", expected: normal, medium, semibold`), key)
  }
})

test("validate: a theme with no weight key validates and resolves no weights", () => {
  const r = validate({ theme: { radius: "1rem", text: { scale: 1 } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal("weight" in r.config.theme, false)
})

// ---------------------------------------------------------------------------
// validate: disabled
// ---------------------------------------------------------------------------

test("validate: a disabled opacity in range passes unchanged, both ends included", () => {
  for (const opacity of [0.3, 0.5, 0.65, 1]) {
    const r = validate({ theme: { disabled: { opacity } } })
    assert.ok(r.ok, `${opacity}: ${r.errors.join("; ")}`)
    assert.deepEqual(r.config.theme.disabled, { opacity }, String(opacity))
  }
})

test("validate: disabled opacity clamps to 0.3 low and 1 high", () => {
  assert.deepEqual(DISABLED_OPACITY_RANGE, [0.3, 1])
  for (const [opacity, clamped] of [[0, 0.3], [-1, 0.3], [0.29, 0.3], [1.01, 1], [50, 1]]) {
    const r = validate({ theme: { disabled: { opacity } } })
    assert.ok(r.ok, `${opacity}: ${r.errors.join("; ")}`)
    assert.equal(r.config.theme.disabled.opacity, clamped, String(opacity))
  }
})

test("validate: a disabled opacity that is not a finite number errors", () => {
  for (const opacity of ["0.5", "50%", true, null, [0.5], { value: 0.5 }, NaN, Infinity, -Infinity]) {
    const r = validate({ theme: { disabled: { opacity } } })
    assert.ok(!r.ok, String(opacity))
    assert.ok(r.errors[0].includes("theme.disabled.opacity must be a number"), String(opacity))
  }
})

test("validate: disabled that is not an object errors", () => {
  for (const disabled of [0.5, "faded", true, null, [0.5]]) {
    const r = validate({ theme: { disabled } })
    assert.ok(!r.ok, JSON.stringify(disabled))
    assert.ok(r.errors[0].includes("theme.disabled must be an object"), JSON.stringify(disabled))
  }
})

test("validate: empty disabled object errors", () => {
  const r = validate({ theme: { disabled: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.disabled object must set at least one key"))
})

test("validate: unknown disabled key errors with the key list", () => {
  for (const key of ["cursor", "color", "opacityHover"]) {
    const r = validate({ theme: { disabled: { opacity: 0.5, [key]: 1 } } })
    assert.ok(!r.ok, key)
    assert.ok(r.errors[0].includes(`theme.disabled: unknown key "${key}", expected: opacity`), key)
  }
  const alone = validate({ theme: { disabled: { cursor: "not-allowed" } } })
  assert.ok(!alone.ok, "an unknown key with no opacity")
  assert.deepEqual(alone.errors, ['theme.disabled: unknown key "cursor", expected: opacity'])
})

test("validate: a theme with no disabled key validates and resolves no opacity", () => {
  const r = validate({ theme: { radius: "1rem", weight: { medium: 500 } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal("disabled" in r.config.theme, false)
})

// ---------------------------------------------------------------------------
// validate: radius
// ---------------------------------------------------------------------------

test("validate: a radius string is the base radius", () => {
  const r = validate({ theme: { radius: "0.5rem" } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.radius, { base: "0.5rem" })
})

test("validate: a radius object with only base equals the string form", () => {
  assert.deepEqual(validate({ theme: { radius: { base: "0.5rem" } } }).config, validate({ theme: { radius: "0.5rem" } }).config)
})

test("validate: a radius object passes each kind through unchanged", () => {
  const radius = { base: "0.5rem", control: "9999px", item: "0", overlay: "1rem", dialog: "1.5rem", surface: "calc(var(--radius) * 2)", panel: "12px", badge: "9999px", indicator: "2px" }
  const r = validate({ theme: { radius } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.radius, radius)
  assert.deepEqual(new Set(Object.keys(radius)), RADIUS_KEYS)
})

test("validate: a radius object without base sets only the kinds given", () => {
  const r = validate({ theme: { radius: { surface: "0" } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.radius, { surface: "0" })
})

test("validate: empty radius object errors", () => {
  const r = validate({ theme: { radius: {} } })
  assert.deepEqual(r.errors, ["theme.radius object must set at least one key"])
})

test("validate: unknown radius key errors with the key list", () => {
  for (const key of ["card", "sm", "button", "md"]) {
    const r = validate({ theme: { radius: { control: "9999px", [key]: "1rem" } } })
    assert.deepEqual(r.errors, [`theme.radius: unknown key "${key}", expected: ${[...RADIUS_KEYS].join(", ")}`], key)
  }
})

test("validate: a radius kind that is not a string errors naming the key", () => {
  for (const value of [8, true, null, ["1rem"], { px: 8 }]) {
    const r = validate({ theme: { radius: { badge: value } } })
    assert.deepEqual(r.errors, ["theme.radius.badge must be a string"], JSON.stringify(value))
  }
})

test("validate: an unsafe radius value errors naming the key", () => {
  for (const value of ["1rem; color: red", "1rem}", "url(x)"]) {
    assert.deepEqual(validate({ theme: { radius: { overlay: value } } }).errors, ["theme.radius.overlay contains unsafe characters"], value)
    assert.deepEqual(validate({ theme: { radius: value } }).errors, ["theme.radius contains unsafe characters"], value)
  }
})

test("validate: a percentage radius errors naming the key, since a <length> token drops it", () => {
  for (const value of ["50%", "calc(100% - 2px)"]) {
    assert.deepEqual(validate({ theme: { radius: { control: value } } }).errors, ["theme.radius.control must be a length; a percentage is not one"], value)
    assert.deepEqual(validate({ theme: { radius: value } }).errors, ["theme.radius must be a length; a percentage is not one"], value)
  }
})

test("validate: radius that is neither a string nor an object errors", () => {
  for (const radius of [8, true, null, ["1rem"]]) {
    assert.deepEqual(validate({ theme: { radius } }).errors, ["theme.radius must be a string or an object"], JSON.stringify(radius))
  }
})

// ---------------------------------------------------------------------------
// validate: layers
// ---------------------------------------------------------------------------

test("validate: layers in range pass unchanged, both ends included", () => {
  for (const layers of [{ sidebar: 0 }, { toast: 2147483646 }, { sidebar: 10, toast: 9999, navigation: 50 }, { navigation: 200 }]) {
    const r = validate({ theme: { layers } })
    assert.ok(r.ok, `${JSON.stringify(layers)}: ${r.errors.join("; ")}`)
    assert.deepEqual(r.config.theme.layers, layers, JSON.stringify(layers))
  }
})

test("validate: a layer clamps to 0 low and 2147483646 high, one under the z-index ceiling", () => {
  assert.deepEqual(LAYER_RANGE, [0, 2147483646])
  for (const [value, clamped] of [[-1, 0], [-9999, 0], [2147483647, 2147483646], [1e20, 2147483646]]) {
    const r = validate({ theme: { layers: { toast: value } } })
    assert.ok(r.ok, `${value}: ${r.errors.join("; ")}`)
    assert.equal(r.config.theme.layers.toast, clamped, String(value))
  }
})

test("validate: a layer that is not an integer errors", () => {
  for (const value of [10.5, "10", true, null, [10], { value: 10 }, NaN, Infinity, -Infinity]) {
    const r = validate({ theme: { layers: { sidebar: value } } })
    assert.ok(!r.ok, String(value))
    assert.deepEqual(r.errors, ["theme.layers.sidebar must be an integer"], String(value))
  }
})

test("validate: layers that is not an object errors", () => {
  for (const layers of [10, "high", true, null, [10]]) {
    const r = validate({ theme: { layers } })
    assert.ok(!r.ok, JSON.stringify(layers))
    assert.ok(r.errors[0].includes("theme.layers must be an object"), JSON.stringify(layers))
  }
})

test("validate: empty layers object errors", () => {
  const r = validate({ theme: { layers: {} } })
  assert.ok(!r.ok)
  assert.ok(r.errors[0].includes("theme.layers object must set at least one key"))
})

test("validate: unknown layers key errors with the key list", () => {
  for (const key of ["tooltip", "dialog", "hoverCard"]) {
    const r = validate({ theme: { layers: { sidebar: 10, [key]: 50 } } })
    assert.ok(!r.ok, key)
    assert.deepEqual(r.errors, [`theme.layers: unknown key "${key}", expected: sidebar, toast, navigation`], key)
  }
})

test("validate: navigation clamps up to 1 while sidebar and toast keep 0", () => {
  assert.deepEqual(LAYER_MIN, { sidebar: 0, toast: 0, navigation: 1 })
  for (const [value, want] of [[0, 1], [-5, 1], [1, 1], [2, 2]]) {
    const r = validate({ theme: { layers: { navigation: value } } })
    assert.ok(r.ok, r.errors.join("; "))
    assert.equal(r.config.theme.layers.navigation, want, String(value))
  }
  const r = validate({ theme: { layers: { sidebar: 0, toast: 0 } } })
  assert.deepEqual(r.config.theme.layers, { sidebar: 0, toast: 0 })
})

test("validate: a theme with no layers key validates and resolves no layers", () => {
  const r = validate({ theme: { radius: "1rem", disabled: { opacity: 0.5 } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal("layers" in r.config.theme, false)
})

// ---------------------------------------------------------------------------
// validate: control
// ---------------------------------------------------------------------------

test("validate: control scale number in range passes unchanged, both ends included", () => {
  for (const scale of [0.75, 0.8, 1, 1.1, 1.25]) {
    const r = validate({ theme: { control: { scale } } })
    assert.ok(r.ok, String(scale))
    assert.deepEqual(r.config.theme.control, { scale })
  }
})

test("validate: control scale clamps low and high", () => {
  assert.equal(validate({ theme: { control: { scale: 0.5 } } }).config.theme.control.scale, CONTROL_SCALE_RANGE[0])
  assert.equal(validate({ theme: { control: { scale: 0 } } }).config.theme.control.scale, CONTROL_SCALE_RANGE[0])
  assert.equal(validate({ theme: { control: { scale: -1 } } }).config.theme.control.scale, CONTROL_SCALE_RANGE[0])
  assert.equal(validate({ theme: { control: { scale: 1.5 } } }).config.theme.control.scale, CONTROL_SCALE_RANGE[1])
})

test("validate: every control scale preset resolves to its number", () => {
  assert.deepEqual(CONTROL_SCALE_PRESETS, { dense: 0.778, compact: 0.889, comfortable: 1 })
  for (const [name, scale] of Object.entries(CONTROL_SCALE_PRESETS)) {
    const r = validate({ theme: { control: { scale: name } } })
    assert.ok(r.ok, name)
    assert.deepEqual(r.config.theme.control, { scale })
  }
})

test("validate: unknown control scale preset errors with the preset list", () => {
  for (const name of ["spacious", "large", "toString", "__proto__", ""]) {
    const r = validate({ theme: { control: { scale: name } } })
    assert.ok(!r.ok, name)
    assert.deepEqual(r.errors, [`theme.control.scale: unknown preset "${name}", expected: dense, compact, comfortable`], name)
  }
})

test("validate: control scale of the wrong type errors", () => {
  for (const scale of [true, null, [1], { value: 1 }, NaN, Infinity, -Infinity]) {
    const r = validate({ theme: { control: { scale } } })
    assert.ok(!r.ok, String(scale))
    assert.deepEqual(r.errors, ["theme.control.scale must be a preset name or a number"], String(scale))
  }
})

test("validate: control that is not an object errors", () => {
  for (const control of [0.889, "compact", true, null, [1]]) {
    const r = validate({ theme: { control } })
    assert.ok(!r.ok, JSON.stringify(control))
    assert.deepEqual(r.errors, ["theme.control must be an object"], JSON.stringify(control))
  }
})

test("validate: empty control object errors", () => {
  const r = validate({ theme: { control: {} } })
  assert.ok(!r.ok)
  assert.deepEqual(r.errors, ["theme.control object must set at least one key"])
})

test("validate: unknown control key errors with the key list", () => {
  for (const key of ["height", "md", "density"]) {
    const r = validate({ theme: { control: { scale: 1, [key]: "2rem" } } })
    assert.ok(!r.ok, key)
    assert.deepEqual(r.errors, [`theme.control: unknown key "${key}", expected: scale`], key)
  }
})

test("validate: a theme with no control key validates and resolves no control scale", () => {
  const r = validate({ theme: { radius: "1rem", density: "compact", text: { scale: "compact" } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal("control" in r.config.theme, false)
})

test("validate: density and control scale stay independent", () => {
  const r = validate({ theme: { density: "compact", control: { scale: "dense" } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal(r.config.theme.density, DENSITY_PRESETS.compact)
  assert.deepEqual(r.config.theme.control, { scale: CONTROL_SCALE_PRESETS.dense })
})

test("validate: shadow-color is a colour token for theme.light/dark", () => {
  const colorTokens = parseColorTokens(readFileSync(resolve(ROOT, "styles/globals.css"), "utf-8"))
  const r = validate({ theme: { dark: { "shadow-color": "oklch(0 0 0)" } } }, { colorTokens })
  assert.ok(r.ok, r.errors.join("; "))
})

// ---------------------------------------------------------------------------
// validate: preset
// ---------------------------------------------------------------------------

const PRESET_NAMES = "default, compact, rounded, sharp, dense, soft"

test("validate: the presets are the six named looks", () => {
  assert.equal(Object.keys(THEME_PRESETS).join(", "), PRESET_NAMES)
})

test("validate: every preset resolves to theme keys only, with no preset key and no components", () => {
  for (const name of Object.keys(THEME_PRESETS)) {
    const r = validate({ theme: { preset: name } }, { colorTokens })
    assert.ok(r.ok, `${name}: ${r.errors.join("; ")}`)
    assert.deepEqual(Object.keys(r.config), ["theme"], name)
    assert.equal("preset" in r.config.theme, false, name)
    for (const k of Object.keys(r.config.theme)) assert.ok(THEME_KEYS.has(k), `${name}: ${k}`)
  }
})

test("validate: a preset resolves to what its keys resolve to when written out", () => {
  for (const [name, keys] of Object.entries(THEME_PRESETS)) {
    assert.deepEqual(validate({ theme: { preset: name } }).config, validate({ theme: keys }).config, name)
  }
})

test("validate: the default preset resolves to an empty theme", () => {
  assert.deepEqual(validate({ theme: { preset: "default" } }).config, { theme: {} })
})

test("validate: no preset sets a color", () => {
  for (const [name, keys] of Object.entries(THEME_PRESETS)) {
    for (const k of ["brand", "light", "dark"]) assert.equal(k in keys, false, `${name}: ${k}`)
    assert.equal(keys.shadow?.color, undefined, name)
  }
})

test("validate: a radius string beside sharp sets base and keeps the preset's kinds", () => {
  const r = validate({ theme: { preset: "sharp", radius: "0.5rem" } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.radius, { ...THEME_PRESETS.sharp.radius, base: "0.5rem" })
})

test("validate: a radius kind beside rounded wins and the preset's other kinds stay", () => {
  const r = validate({ theme: { preset: "rounded", radius: { control: "4px" } } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.deepEqual(r.config.theme.radius, { ...THEME_PRESETS.rounded.radius, control: "4px" })
})

test("validate: a key beside a preset wins leaf by leaf", () => {
  const theme = (t) => validate({ theme: t }).config.theme
  assert.equal(theme({ preset: "dense", density: 1.25 }).density, 1.25)
  assert.equal(theme({ preset: "dense", density: "spacious" }).density, DENSITY_PRESETS.spacious)
  assert.deepEqual(theme({ preset: "dense", control: { scale: 1 } }).control, { scale: 1 })
  assert.deepEqual(theme({ preset: "compact", shadow: { color: "oklch(0.3 0.1 265)" } }).shadow, { strength: SHADOW_PRESETS.subtle, color: "oklch(0.3 0.1 265)" })
  assert.deepEqual(theme({ preset: "soft", shadow: "none" }).shadow, { strength: SHADOW_PRESETS.none })
  assert.deepEqual(theme({ preset: "sharp", ring: { offset: "2px" } }).ring, { width: "2px", offset: "2px" })
  assert.deepEqual(theme({ preset: "sharp", text: { scale: "large" } }).text, { scale: TEXT_SCALE_PRESETS.large })
})

test("validate: a preset leaves brand, colors and components as the config sets them", () => {
  const config = {
    theme: { preset: "soft", brand: "oklch(0.55 0.2 265)", light: { accent: "oklch(0.93 0.05 265)" } },
    components: { button: { tokens: { bg: "oklch(0.5 0.1 30)" } } },
  }
  const r = validate(config, { colorTokens })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal(r.config.theme.brand, config.theme.brand)
  assert.deepEqual(r.config.theme.light, config.theme.light)
  assert.deepEqual(r.config.components, { button: { tokens: { "background-color": "oklch(0.5 0.1 30)" } } })
})

test("validate: an unknown preset errors with the preset names", () => {
  for (const name of ["spacious", "Compact", "comfortable", "vega", "__proto__", "toString", ""]) {
    const r = validate({ theme: { preset: name } })
    assert.ok(!r.ok, name)
    assert.deepEqual(r.errors, [`theme.preset: unknown preset "${name}", expected: ${PRESET_NAMES}`], name)
    assert.deepEqual(r.config.theme, {}, name)
  }
})

test("validate: a preset that is not a string errors with the preset names", () => {
  for (const preset of [1, true, null, {}, ["compact"]]) {
    const r = validate({ theme: { preset } })
    assert.deepEqual(r.errors, [`theme.preset must be a string, one of: ${PRESET_NAMES}`], JSON.stringify(preset))
  }
})

test("validate: a bad key beside a preset errors naming that key, not the preset", () => {
  assert.deepEqual(validate({ theme: { preset: "dense", density: "dense" } }).errors, [
    `theme.density: unknown preset "dense", expected: ${Object.keys(DENSITY_PRESETS).join(", ")}`,
  ])
  assert.deepEqual(validate({ theme: { preset: "compact", control: { scale: "spacious" } } }).errors, [
    `theme.control.scale: unknown preset "spacious", expected: ${Object.keys(CONTROL_SCALE_PRESETS).join(", ")}`,
  ])
})

// ---------------------------------------------------------------------------
// validate: light/dark overrides
// ---------------------------------------------------------------------------

test("validate: known colour token passes", () => {
  const r = validate({ theme: { light: { primary: "oklch(0.5 0.2 260)" } } }, { colorTokens })
  assert.ok(r.ok)
})

test("validate: unknown colour token errors", () => {
  const r = validate({ theme: { light: { bogus: "red" } } }, { colorTokens })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"bogus"')))
})

test("validate: colour token injection blocked", () => {
  const r = validate({ theme: { dark: { primary: "red; --x: evil" } } }, { colorTokens })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("unsafe")))
})

// ---------------------------------------------------------------------------
// validate: components
// ---------------------------------------------------------------------------

test("validate: component unknown slug errors when knownComponents set", () => {
  const known = new Set(["button", "badge"])
  const r = validate({ components: { nonexistent: { tokens: {} } } }, { knownComponents: known })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes('"nonexistent"')))
})

test("validate: component slug allowed when knownComponents not set", () => {
  const r = validate({ components: { anything: { tokens: {} } } })
  assert.ok(r.ok)
})

test("validate: component tokens expand shorthands", () => {
  const r = validate({ components: { button: { tokens: { bg: "red" } } } })
  assert.ok(r.ok)
  assert.ok("background-color" in r.config.components.button.tokens)
  assert.ok(!("bg" in r.config.components.button.tokens))
})

test("validate: component variant property expansion", () => {
  const r = validate({
    components: { button: { variants: { x: { fg: "white", radius: "8px" } } } },
  })
  assert.ok(r.ok)
  const v = r.config.components.button.variants.x
  assert.equal(v.color, "white")
  assert.equal(v["border-radius"], "8px")
})

test("validate: component size property expansion", () => {
  const r = validate({
    components: { button: { sizes: { xs: { "padding-inline": "0.5rem" } } } },
  })
  assert.ok(r.ok)
  assert.equal(r.config.components.button.sizes.xs["padding-inline"], "0.5rem")
})

test("validate: component token injection blocked", () => {
  const r = validate({
    components: { button: { tokens: { bg: "red; --evil: 1" } } },
  })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("unsafe")))
})

test("validate: component variant injection blocked", () => {
  const r = validate({
    components: { button: { variants: { x: { bg: "url(https://evil.com)" } } } },
  })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("unsafe")))
})

test("validate: invalid CSS property name errors", () => {
  const r = validate({
    components: { button: { tokens: { "123invalid": "red" } } },
  })
  assert.ok(!r.ok)
  assert.ok(r.errors.some((e) => e.includes("invalid CSS property")))
})

// ---------------------------------------------------------------------------
// validate: derivation-vs-literal precedence
// ---------------------------------------------------------------------------

test("validate: both brand and light.primary pass (generator handles precedence)", () => {
  const r = validate(
    {
      theme: {
        brand: "oklch(0.55 0.2 265)",
        light: { primary: "oklch(0.4 0.1 200)" },
      },
    },
    { colorTokens },
  )
  assert.ok(r.ok)
  // Both are present in normalised config -- generator applies literals last
  assert.ok(r.config.theme.brand)
  assert.ok(r.config.theme.light.primary)
})

// ---------------------------------------------------------------------------
// paths
// ---------------------------------------------------------------------------

test("validate: paths accepts project-relative dirs and strips trailing slash", () => {
  const r = validate({ paths: { ui: "components/ui/", lib: "components/lib", css: "app/van.css" } })
  assert.ok(r.ok, r.errors.join("; "))
  assert.equal(r.config.paths.ui, "components/ui")
  assert.equal(r.config.paths.css, "app/van.css")
})

test("validate: paths rejects escapes, absolutes and unknown keys", () => {
  for (const value of ["../outside", "/etc", "C:\\win", "", "a\\b"]) {
    const r = validate({ paths: { ui: value } })
    assert.ok(!r.ok, `accepted paths.ui = ${JSON.stringify(value)}`)
    assert.ok(r.errors.some((e) => e.startsWith("paths.ui")), r.errors.join("; "))
  }
  const unknown = validate({ paths: { bogus: "x" } })
  assert.ok(!unknown.ok)
  assert.ok(unknown.errors.some((e) => e.includes('"bogus"')))
})

test("validate: framework and rsc", () => {
  const ok = validate({ framework: "next-app", rsc: true })
  assert.ok(ok.ok, ok.errors.join("; "))
  assert.equal(ok.config.framework, "next-app")
  assert.equal(ok.config.rsc, true)

  const bad = validate({ framework: "sveltekit", rsc: "yes" })
  assert.ok(!bad.ok)
  assert.ok(bad.errors.some((e) => e.startsWith("framework:")))
  assert.ok(bad.errors.some((e) => e.startsWith("rsc")))
})

// ---------------------------------------------------------------------------
// validate: $schema passthrough
// ---------------------------------------------------------------------------

test("validate: $schema key accepted without error", () => {
  const r = validate({ $schema: "./van.schema.json" })
  assert.ok(r.ok, r.errors.join("; "))
})

test("validate: $schema with other keys accepted", () => {
  const r = validate({ $schema: "./van.schema.json", framework: "vite", rsc: false })
  assert.ok(r.ok, r.errors.join("; "))
})

// ---------------------------------------------------------------------------
// validate: schemaVersion
// ---------------------------------------------------------------------------

test("validate: schemaVersion 1 and an absent schemaVersion both pass", () => {
  assert.equal(CONFIG_SCHEMA_VERSION, 1)
  for (const config of [{ schemaVersion: 1, framework: "vite" }, { framework: "vite" }]) {
    const r = validate(config)
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.config.framework, "vite")
  }
})

test("validate: a schemaVersion it does not know is refused with the update line", () => {
  for (const v of [99, 2, 0, -1, 1.5, "1", null]) {
    const r = validate({ schemaVersion: v })
    assert.equal(r.ok, false, `schemaVersion ${JSON.stringify(v)} accepted`)
    assert.equal(r.errors.length, 1, JSON.stringify(r.errors))
    assert.match(r.errors[0], /newer van; update the kit: git pull in your vanillin clone, or check out a newer tag there/)
  }
})

// ---------------------------------------------------------------------------
// van.schema.json — structural round-trip against config-schema.mjs constants
// ---------------------------------------------------------------------------

const schema = JSON.parse(readFileSync(resolve(ROOT, "van.schema.json"), "utf-8"))

test("schema: top-level is object with additionalProperties false", () => {
  assert.equal(schema.type, "object")
  assert.equal(schema.additionalProperties, false)
})

test("schema: framework enum matches FRAMEWORKS", () => {
  const enumValues = schema.properties.framework.enum
  assert.deepEqual(new Set(enumValues), FRAMEWORKS)
})

test("schema: rsc is boolean", () => {
  assert.equal(schema.properties.rsc.type, "boolean")
})

test("schema: paths properties match PATH_KEYS with correct defaults", () => {
  const pathProps = schema.properties.paths.properties
  assert.deepEqual(new Set(Object.keys(pathProps)), PATH_KEYS)
  for (const [k, v] of Object.entries(PATH_DEFAULTS)) {
    assert.equal(pathProps[k].default, v, `paths.${k} default`)
  }
})

test("schema: density accepts preset strings and number range", () => {
  const density = schema.properties.theme.properties.density
  assert.equal(density.oneOf.length, 2)
  const strOption = density.oneOf.find((o) => o.type === "string")
  const numOption = density.oneOf.find((o) => o.type === "number")
  assert.deepEqual(new Set(strOption.enum), new Set(Object.keys(DENSITY_PRESETS)))
  assert.equal(numOption.minimum, DENSITY_RANGE[0])
  assert.equal(numOption.maximum, DENSITY_RANGE[1])
})

test("schema: radius accepts a string or an object of RADIUS_KEYS strings", () => {
  const radius = schema.properties.theme.properties.radius
  assert.equal(radius.oneOf.length, 2)
  assert.equal(radius.oneOf.find((o) => o.type === "string").type, "string")
  const objOption = radius.oneOf.find((o) => o.type === "object")
  assert.equal(objOption.additionalProperties, false)
  assert.equal(objOption.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(objOption.properties)), RADIUS_KEYS)
  for (const k of RADIUS_KEYS) assert.equal(objOption.properties[k].type, "string", k)
})

test("schema: motion.scale range matches MOTION_SCALE_RANGE", () => {
  const scale = schema.properties.theme.properties.motion.properties.scale
  assert.equal(scale.minimum, MOTION_SCALE_RANGE[0])
  assert.equal(scale.maximum, MOTION_SCALE_RANGE[1])
})

test("schema: shadow accepts preset names or an object of SHADOW_KEYS", () => {
  const shadow = schema.properties.theme.properties.shadow
  const strOption = shadow.oneOf.find((o) => o.type === "string")
  const objOption = shadow.oneOf.find((o) => o.type === "object")
  assert.deepEqual(new Set(strOption.enum), new Set(Object.keys(SHADOW_PRESETS)))
  assert.deepEqual(new Set(Object.keys(objOption.properties)), SHADOW_KEYS)
  assert.equal(objOption.properties.strength.minimum, SHADOW_STRENGTH_RANGE[0])
  assert.equal(objOption.properties.strength.maximum, SHADOW_STRENGTH_RANGE[1])
})

test("schema: border is an object of BORDER_KEYS whose width pattern is the validator's", () => {
  const border = schema.properties.theme.properties.border
  assert.equal(border.type, "object")
  assert.equal(border.additionalProperties, false)
  assert.deepEqual(new Set(Object.keys(border.properties)), BORDER_KEYS)
  const pattern = new RegExp(border.properties.width.pattern)
  for (const width of ["1px", "0", "0.125rem"]) assert.ok(pattern.test(width), width)
  for (const width of ["1", "50%", "-1px"]) assert.ok(!pattern.test(width), width)
})

test("schema: ring is an object of RING_KEYS whose length pattern is the validator's", () => {
  const ring = schema.properties.theme.properties.ring
  assert.equal(ring.type, "object")
  assert.equal(ring.additionalProperties, false)
  assert.deepEqual(new Set(Object.keys(ring.properties)), RING_KEYS)
  for (const key of RING_KEYS) {
    const pattern = new RegExp(ring.properties[key].pattern)
    for (const v of ["3px", "0px", "0.125rem", ".5rem"]) assert.ok(pattern.test(v), `${key} ${v}`)
    for (const v of ["3", "0", "3em", "-1px", "calc(1px + 2px)"]) assert.ok(!pattern.test(v), `${key} ${v}`)
  }
})

test("schema: text is an object of TEXT_KEYS whose scale takes the presets or the clamped range", () => {
  const text = schema.properties.theme.properties.text
  assert.equal(text.type, "object")
  assert.equal(text.additionalProperties, false)
  assert.equal(text.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(text.properties)), TEXT_KEYS)
  const { oneOf } = text.properties.scale
  assert.equal(oneOf.length, 2)
  assert.deepEqual(new Set(oneOf.find((o) => o.type === "string").enum), new Set(Object.keys(TEXT_SCALE_PRESETS)))
  const num = oneOf.find((o) => o.type === "number")
  assert.equal(num.minimum, TEXT_SCALE_RANGE[0])
  assert.equal(num.maximum, TEXT_SCALE_RANGE[1])
})

test("schema: control is an object of CONTROL_KEYS whose scale takes the presets or the clamped range", () => {
  const control = schema.properties.theme.properties.control
  assert.equal(control.type, "object")
  assert.equal(control.additionalProperties, false)
  assert.equal(control.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(control.properties)), CONTROL_KEYS)
  const { oneOf } = control.properties.scale
  assert.equal(oneOf.length, 2)
  assert.deepEqual(oneOf.find((o) => o.type === "string").enum, Object.keys(CONTROL_SCALE_PRESETS))
  const num = oneOf.find((o) => o.type === "number")
  assert.equal(num.minimum, CONTROL_SCALE_RANGE[0])
  assert.equal(num.maximum, CONTROL_SCALE_RANGE[1])
})

test("schema: preset is a string naming one of THEME_PRESETS", () => {
  const preset = schema.properties.theme.properties.preset
  assert.equal(preset.type, "string")
  assert.deepEqual(preset.enum, Object.keys(THEME_PRESETS))
})

test("docs: the configuration page names every preset and lists the keys THEME_PRESETS holds", () => {
  const page = readFileSync(resolve(ROOT, "site/pages/docs/configuration.jsx"), "utf-8")
  const start = page.indexOf("<h3>theme.preset</h3>")
  const section = page.slice(start, page.indexOf("<h3>", start + 1))
  assert.ok(start >= 0, "no theme.preset heading")
  for (const name of Object.keys(THEME_PRESETS)) assert.ok(section.includes(`<li><code>"${name}"</code>:`), name)
  const listed = [...section.matchAll(/code=\{`(\{[\s\S]*?)`\}/g)].map((m) => m[1])
  assert.equal(listed.length, 1, "one code block of preset keys")
  assert.deepEqual(JSON.parse(listed[0]), THEME_PRESETS)
  assert.equal(/\b(vega|nova|maia|lyra|mira|luma|sera|rhea|shadcn)\b/i.test(section), false, "other framework names in page prose")
})

test("schema: weight is an object of WEIGHT_KEYS, each a number in the clamped range", () => {
  const weight = schema.properties.theme.properties.weight
  assert.equal(weight.type, "object")
  assert.equal(weight.additionalProperties, false)
  assert.equal(weight.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(weight.properties)), WEIGHT_KEYS)
  for (const k of WEIGHT_KEYS) {
    assert.equal(weight.properties[k].type, "number", k)
    assert.equal(weight.properties[k].minimum, WEIGHT_RANGE[0], k)
    assert.equal(weight.properties[k].maximum, WEIGHT_RANGE[1], k)
  }
})

test("schema: disabled is an object of DISABLED_KEYS whose opacity is a number in the clamped range", () => {
  const disabled = schema.properties.theme.properties.disabled
  assert.equal(disabled.type, "object")
  assert.equal(disabled.additionalProperties, false)
  assert.equal(disabled.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(disabled.properties)), DISABLED_KEYS)
  assert.equal(disabled.properties.opacity.type, "number")
  assert.equal(disabled.properties.opacity.minimum, DISABLED_OPACITY_RANGE[0])
  assert.equal(disabled.properties.opacity.maximum, DISABLED_OPACITY_RANGE[1])
})

test("schema: layers is an object of LAYER_KEYS, each an integer in the clamped range", () => {
  const layers = schema.properties.theme.properties.layers
  assert.equal(layers.type, "object")
  assert.equal(layers.additionalProperties, false)
  assert.equal(layers.minProperties, 1)
  assert.deepEqual(new Set(Object.keys(layers.properties)), LAYER_KEYS)
  for (const k of LAYER_KEYS) {
    assert.equal(layers.properties[k].type, "integer", k)
    assert.equal(layers.properties[k].minimum, LAYER_MIN[k], k)
    assert.equal(layers.properties[k].maximum, LAYER_RANGE[1], k)
  }
})

test("schema: brand oneOf covers string and object with BRAND_KEYS", () => {
  const brand = schema.properties.theme.properties.brand
  assert.equal(brand.oneOf.length, 2)
  const objOption = brand.oneOf.find((o) => o.type === "object")
  assert.deepEqual(new Set(Object.keys(objOption.properties)), BRAND_KEYS)
})

test("schema: theme properties match THEME_KEYS", () => {
  assert.deepEqual(new Set(Object.keys(schema.properties.theme.properties)), THEME_KEYS)
})

test("schema: motion properties match MOTION_KEYS", () => {
  assert.deepEqual(
    new Set(Object.keys(schema.properties.theme.properties.motion.properties)),
    MOTION_KEYS,
  )
})

test("schema: font properties match FONT_KEYS", () => {
  assert.deepEqual(
    new Set(Object.keys(schema.properties.theme.properties.font.properties)),
    FONT_KEYS,
  )
})

test("schema: component sections match COMPONENT_SECTION_KEYS", () => {
  const compDef = schema.properties.components.additionalProperties
  assert.deepEqual(new Set(Object.keys(compDef.properties)), COMPONENT_SECTION_KEYS)
})

test("schema: typeset presets, variants and sizes take only class-name safe names", () => {
  const compDef = schema.properties.components.additionalProperties
  for (const section of [schema.properties.theme.properties.typeset.properties.presets, compDef.properties.variants, compDef.properties.sizes]) {
    assert.deepEqual(section.propertyNames, { pattern: CLASS_NAME_PATTERN })
  }
})

test("schema: van.schema.json is what npm run schema writes, schemaVersion included", () => {
  assert.equal(
    readFileSync(resolve(ROOT, "van.schema.json"), "utf-8"),
    JSON.stringify(configJsonSchema(), null, 2) + "\n",
    "van.schema.json is stale — run `npm run schema`",
  )
  assert.deepEqual(schema.properties.schemaVersion, { type: "integer", minimum: 1, maximum: CONFIG_SCHEMA_VERSION })
})

test("schema: kit van.config.json has $schema pointing at van.schema.json", () => {
  const kitConfig = JSON.parse(readFileSync(resolve(ROOT, "van.config.json"), "utf-8"))
  assert.equal(kitConfig.$schema, "./van.schema.json")
})

// ---------------------------------------------------------------------------
// Every string key, against every refused value
// ---------------------------------------------------------------------------

const FULL_CONFIG = {
  theme: {
    preset: "compact",
    brand: { primary: "oklch(0.55 0.2 265)", secondary: "oklch(0.5 0.1 265)", accent: "oklch(0.5 0.1 200)", neutral: "oklch(0.5 0.02 265)" },
    radius: Object.fromEntries([...RADIUS_KEYS].map((k) => [k, "0.5rem"])),
    density: "compact",
    motion: { scale: 1, ease: "ease-out" },
    shadow: { color: "oklch(0.2 0 0)", strength: 1 },
    border: { width: "1px" },
    ring: { width: "3px", offset: "0px" },
    text: { scale: "compact" },
    control: { scale: "compact" },
    font: { sans: "Inter, sans-serif", mono: "monospace", serif: "serif" },
    typeset: {
      size: "1rem",
      flow: "1.5rem",
      font: { body: "var(--font-sans)", heading: "var(--font-serif)", mono: "var(--font-mono)" },
      presets: { lead: { size: "1.25rem", flow: "2rem" } },
    },
    light: { background: "white" },
    dark: { card: "black" },
  },
  components: {
    button: { tokens: { bg: "red" }, variants: { primary: { fg: "white" } }, sizes: { sm: { height: "2rem" } } },
  },
}
const SHORTHAND_CONFIG = { theme: { brand: "oklch(0.55 0.2 265)", radius: "0.5rem", shadow: "subtle" } }

function stringPaths(node, path = []) {
  return Object.entries(node).flatMap(([k, v]) =>
    typeof v === "string" ? [[...path, k]] : typeof v === "object" ? stringPaths(v, [...path, k]) : [],
  )
}

function withValue(config, path, value) {
  const copy = structuredClone(config)
  path.slice(0, -1).reduce((node, k) => node[k], copy)[path.at(-1)] = value
  return copy
}

function cssFault(css) {
  let bare = css.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, "")
  if (/["']/.test(bare)) return "unpaired quote"
  if (/\\;/.test(bare)) return "escaped semicolon"
  if (/:\s*;/.test(bare)) return "empty value"
  if (/function|\[object|undefined|NaN/.test(bare)) return "stringified JavaScript"
  for (let last; last !== bare; ) {
    last = bare
    bare = bare.replace(/\([^()[\]{}]*\)|\[[^()[\]{}]*\]|\{[^()[\]{}]*\}/g, "")
  }
  return /[()[\]{}]/.test(bare) ? "unbalanced bracket" : null
}

test("generate: a refused value in any string key throws or leaves the stylesheet whole", () => {
  const broken = []
  for (const config of [FULL_CONFIG, SHORTHAND_CONFIG]) {
    assert.equal(cssFault(generate(config, { root: ROOT })), null)
    for (const path of stringPaths(config)) {
      for (const value of [...Object.keys(REFUSED_VALUES), ...OBJECT_MEMBERS]) {
        let css
        try {
          css = generate(withValue(config, path, value), { root: ROOT })
        } catch (e) {
          assert.match(e.message, /^Config validation failed/)
          continue
        }
        const fault = cssFault(css)
        if (fault) broken.push(`${path.join(".")} = ${JSON.stringify(value)}: ${fault}`)
      }
    }
  }
  assert.deepEqual(broken, [])
})

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`\nconfig-schema: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)

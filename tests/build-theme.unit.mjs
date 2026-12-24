/**
 * Pure-node tests for build-theme.mjs.
 * Named .unit.mjs so the browser test runner ignores it.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { generate, buildDefaults, discoverComponents } from "../scripts/build-theme.mjs"
import { THEME_PRESETS } from "../scripts/config-schema.mjs"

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

// ---------------------------------------------------------------------------
// Fixture tree: a throwaway root with just the files generate() reads.
// ---------------------------------------------------------------------------

const FIXTURE_GLOBALS = `
@property --brand { syntax: "<color>"; inherits: true; initial-value: oklch(0.5 0 0); }
@property --surface { syntax: "<color>"; inherits: true; initial-value: oklch(1 0 0); }
:root { --brand: light-dark(oklch(0.5 0 0), oklch(0.8 0 0)); }
`

/** Build a fixture root; `components` maps slug -> CSS text. Returns its path. */
function fixtureRoot(components = {}, globalsCss = FIXTURE_GLOBALS) {
  const root = mkdtempSync(join(tmpdir(), "van-theme-"))
  mkdirSync(join(root, "styles"), { recursive: true })
  writeFileSync(join(root, "styles/globals.css"), globalsCss)
  for (const [slug, css] of Object.entries(components)) {
    mkdirSync(join(root, "ui", slug), { recursive: true })
    writeFileSync(join(root, "ui", slug, `${slug}.css`), css)
  }
  roots.push(root)
  return root
}

const roots = []

/** Run `fn` with console.warn captured; returns the collected messages. */
function captureWarnings(fn) {
  const warnings = []
  const real = console.warn
  console.warn = (...args) => warnings.push(args.join(" "))
  try {
    fn()
  } finally {
    console.warn = real
  }
  return warnings
}

const OVERRIDE_CONFIG = { components: { widget: { tokens: { "border-radius": "1rem" } } } }

// ---------------------------------------------------------------------------
// Block class: derived from the slug, not from rule order
// ---------------------------------------------------------------------------

test("block class: rule order does not move the emitted selector", () => {
  const partFirst = ".widget-part {\n  color: red;\n}\n\n.widget {\n  color: blue;\n}\n"
  const blockFirst = ".widget {\n  color: blue;\n}\n\n.widget-part {\n  color: red;\n}\n"
  const a = generate(OVERRIDE_CONFIG, { root: fixtureRoot({ widget: partFirst }), tokenSources: [] })
  const b = generate(OVERRIDE_CONFIG, { root: fixtureRoot({ widget: blockFirst }), tokenSources: [] })
  assert.equal(a, b, "reordering the component's CSS changed the generated file")
  assert.match(a, /^\.widget \{$/m)
  assert.doesNotMatch(a, /^\.widget-part \{$/m)
})

test("block class: a leading comment does not become the block class", () => {
  const css = "/* .widget-legacy {} */\n.widget-part {\n  color: red;\n}\n\n.widget {\n  color: blue;\n}\n"
  const root = fixtureRoot({ widget: css })
  assert.equal(discoverComponents(root).get("widget"), "widget")
})

test("block class: variant-first CSS still resolves to the slug", () => {
  // The shape that was broken in the kit: drawer.css opens with `.drawer--down`.
  const css = ".widget--down {\n  inset: 0;\n}\n\n.widget {\n  color: blue;\n}\n"
  assert.equal(discoverComponents(fixtureRoot({ widget: css })).get("widget"), "widget")
})

test("block class: the kit's own components resolve to their slug", () => {
  const map = discoverComponents(ROOT)
  for (const slug of ["drawer", "sheet", "sidebar", "table", "toast", "dialog"]) {
    assert.equal(map.get(slug), slug, `${slug} should anchor on .${slug}`)
  }
})

test("block class: allowlisted exceptions keep their reviewed class", () => {
  const map = discoverComponents(ROOT)
  assert.equal(map.get("button"), "btn")
  assert.equal(map.get("button-group"), "btn-group")
  assert.equal(map.get("select"), "select-trigger")
  assert.equal(map.get("alert-dialog"), "alert-dialog")
})

test("block class: no slug class and no allowlist entry warns and falls back", () => {
  const root = fixtureRoot({ widget: ".widget-part {\n  color: red;\n}\n" })
  let css
  const warnings = captureWarnings(() => {
    css = generate(OVERRIDE_CONFIG, { root, tokenSources: [] })
  })
  assert.match(css, /^\.widget-part \{$/m)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /no \.widget block class/)
  assert.match(warnings[0], /BLOCK_CLASS_OVERRIDES/)
})

test("block class: a resolved component warns about nothing", () => {
  const root = fixtureRoot({ widget: ".widget {\n  color: blue;\n}\n" })
  const warnings = captureWarnings(() => generate(OVERRIDE_CONFIG, { root, tokenSources: [] }))
  assert.deepEqual(warnings, [])
})

// ---------------------------------------------------------------------------
// One-mode colour tokens
// ---------------------------------------------------------------------------

const ONE_MODE_CONFIG = { theme: { light: { brand: "oklch(0.4 0.1 20)" } } }

test("modes: without requireBothModes the missing mode comes from the token sources", () => {
  const root = fixtureRoot()
  const css = generate(ONE_MODE_CONFIG, { root, tokenSources: ["styles/globals.css"] })
  assert.match(css, /--brand: light-dark\(oklch\(0\.4 0\.1 20\), oklch\(0\.8 0 0\)\);/)
})

test("modes: with no source for the other mode the value silently collapses", () => {
  // The bug this flag exists for: no defaults to read, so both modes get the
  // one given value and the token stops responding to the colour scheme.
  const root = fixtureRoot({}, '@property --brand { syntax: "<color>"; inherits: true; }\n')
  const css = generate(ONE_MODE_CONFIG, { root, tokenSources: [] })
  assert.match(css, /--brand: light-dark\(oklch\(0\.4 0\.1 20\), oklch\(0\.4 0\.1 20\)\);/)
})

test("modes: requireBothModes turns that silent collapse into an error", () => {
  const root = fixtureRoot({}, '@property --brand { syntax: "<color>"; inherits: true; }\n')
  assert.throws(
    () => generate(ONE_MODE_CONFIG, { root, tokenSources: [], requireBothModes: true, source: "van.defaults.json" }),
    (err) => {
      assert.match(err.message, /van\.defaults\.json/)
      assert.match(err.message, /theme\.dark\.brand/)
      return true
    },
  )
})

test("modes: requireBothModes reports every missing mode at once", () => {
  const root = fixtureRoot()
  const config = { theme: { light: { brand: "oklch(0.4 0.1 20)" }, dark: { surface: "oklch(0.2 0 0)" } } }
  assert.throws(
    () => generate(config, { root, tokenSources: ["styles/globals.css"], requireBothModes: true }),
    (err) => {
      assert.match(err.message, /theme\.dark\.brand/)
      assert.match(err.message, /theme\.light\.surface/)
      return true
    },
  )
})

test("modes: requireBothModes accepts a token given in both modes", () => {
  const root = fixtureRoot()
  const config = { theme: { light: { brand: "oklch(0.4 0.1 20)" }, dark: { brand: "oklch(0.9 0.1 20)" } } }
  const css = generate(config, { root, tokenSources: [], requireBothModes: true })
  assert.match(css, /--brand: light-dark\(oklch\(0\.4 0\.1 20\), oklch\(0\.9 0\.1 20\)\);/)
})

test("modes: the kit's own defaults build passes the both-modes rule", () => {
  assert.match(buildDefaults({ root: ROOT }), /^:root \{$/m)
})

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

const DETERMINISM_CONFIG = {
  theme: {
    light: { surface: "oklch(0.99 0 0)", brand: "oklch(0.4 0.1 20)" },
    dark: { brand: "oklch(0.9 0.1 20)", surface: "oklch(0.2 0 0)" },
    typeset: { presets: { tight: { leading: 1.2 }, airy: { leading: 2 } } },
  },
  components: {
    widget: { tokens: { "padding-inline": "1rem", "gap": "2rem" }, variants: { solid: { "padding-inline": "0" } } },
  },
}

test("determinism: the same config generates byte-identical CSS twice", () => {
  const root = fixtureRoot({ widget: ".widget {\n  color: blue;\n}\n" })
  const opts = { root, tokenSources: [] }
  assert.equal(generate(DETERMINISM_CONFIG, opts), generate(DETERMINISM_CONFIG, opts))
})

test("determinism: key order in the config does not change the output", () => {
  const root = fixtureRoot({ widget: ".widget {\n  color: blue;\n}\n" })
  const opts = { root, tokenSources: [] }
  const reversed = JSON.parse(JSON.stringify(DETERMINISM_CONFIG), (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v,
  )
  assert.equal(generate(DETERMINISM_CONFIG, opts), generate(reversed, opts))
})

test("determinism: the defaults build is stable across two runs", () => {
  assert.equal(buildDefaults({ root: ROOT }), buildDefaults({ root: ROOT }))
})

test("determinism: a Czech locale, which sorts ch after h, does not change the output", () => {
  const names = { foreground: "oklch(0.1 0 0)", destructive: "oklch(0.2 0 0)", "chart-1": "oklch(0.3 0 0)" }
  const config = {
    theme: { light: names, dark: names },
    components: { widget: { tokens: names, variants: { solid: names }, sizes: { lg: names } } },
  }
  const globals = Object.keys(names).map((name) => `@property --${name} { syntax: "<color>"; inherits: true; initial-value: red; }`)
  const opts = { root: fixtureRoot({ widget: ".widget {\n  color: blue;\n}\n" }, globals.join("\n")), tokenSources: [] }
  const script = `
    import assert from "node:assert/strict"
    import { generate } from ${JSON.stringify(new URL("../scripts/build-theme.mjs", import.meta.url).href)}
    assert.equal(["--chart-1", "--foreground"].sort((a, b) => a.localeCompare(b))[0], "--foreground", "the locale did not take effect")
    process.stdout.write(generate(${JSON.stringify(config)}, ${JSON.stringify(opts)}))
  `
  const r = spawnSync(process.execPath, ["--input-type=module", "--eval", script], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "cs_CZ.UTF-8" },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, generate(config, opts))
})

// ---------------------------------------------------------------------------
// Shadow: two root inputs, never the rungs
// ---------------------------------------------------------------------------

const SHADOW_GLOBALS = `
@property --shadow-color { syntax: "<color>"; inherits: true; initial-value: oklch(0 0 0); }
:root { --shadow-color: light-dark(oklch(0 0 0), oklch(0 0 0)); }
`

/** The declarations of the generated :root block, as name -> value. */
function rootDecls(css) {
  const block = css.match(/:root \{\n([\s\S]*?)\n\}/)
  return Object.fromEntries([...(block ? block[1] : "").matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]))
}

test("shadow: a preset emits only --shadow-strength", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  assert.deepEqual(rootDecls(generate({ theme: { shadow: "none" } }, { root })), { "--shadow-strength": "0" })
  assert.deepEqual(rootDecls(generate({ theme: { shadow: "strong" } }, { root })), { "--shadow-strength": "1.8" })
})

test("shadow: a colour is emitted for both modes", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  const css = generate({ theme: { shadow: { color: "oklch(0.3 0.05 265)" } } }, { root })
  assert.deepEqual(rootDecls(css), { "--shadow-color": "light-dark(oklch(0.3 0.05 265), oklch(0.3 0.05 265))" })
})

test("shadow: theme.dark.shadow-color replaces only the dark arm of theme.shadow.color", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  const config = { theme: { shadow: { color: "oklch(0.3 0.05 265)" }, dark: { "shadow-color": "oklch(0.1 0 0)" } } }
  const css = generate(config, { root, tokenSources: ["styles/globals.css"] })
  assert.equal(rootDecls(css)["--shadow-color"], "light-dark(oklch(0.3 0.05 265), oklch(0.1 0 0))")
})

test("shadow: theme.light.shadow-color replaces only the light arm of theme.shadow.color", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  const config = { theme: { shadow: { color: "oklch(0.3 0.05 265)" }, light: { "shadow-color": "oklch(0.1 0 0)" } } }
  const css = generate(config, { root, tokenSources: ["styles/globals.css"] })
  assert.equal(rootDecls(css)["--shadow-color"], "light-dark(oklch(0.1 0 0), oklch(0.3 0.05 265))")
})

test("shadow: theme.shadow.color satisfies requireBothModes on its own", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  const css = generate({ theme: { shadow: { color: "oklch(0.3 0.05 265)" } } }, { root, requireBothModes: true })
  assert.equal(rootDecls(css)["--shadow-color"], "light-dark(oklch(0.3 0.05 265), oklch(0.3 0.05 265))")
})

test("shadow: the rungs are machinery and never generated", () => {
  const root = fixtureRoot({}, SHADOW_GLOBALS)
  const css = generate({ theme: { shadow: { color: "oklch(0.3 0.05 265)", strength: 2 } } }, { root })
  for (const rung of ["--shadow-sm", "--shadow-md", "--shadow-lg"]) {
    assert.equal(css.includes(rung), false, rung)
  }
})

test("shadow: the kit's defaults build emits strength 1 and a black shadow colour", () => {
  const decls = rootDecls(buildDefaults({ root: ROOT }))
  assert.equal(decls["--shadow-strength"], "1")
  assert.equal(decls["--shadow-color"], "light-dark(oklch(0 0 0), oklch(0 0 0))")
})

// ---------------------------------------------------------------------------
// Border: one root length
// ---------------------------------------------------------------------------

test("border: theme.border.width emits only --border-width", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { border: { width: "2px" } } }, { root })), { "--border-width": "2px" })
  assert.deepEqual(rootDecls(generate({ theme: { border: { width: "0" } } }, { root })), { "--border-width": "0" })
})

test("border: no theme.border emits no --border-width", () => {
  const root = fixtureRoot({})
  assert.equal(generate({ theme: { radius: "1rem" } }, { root }).includes("--border-width"), false)
})

test("border: the kit's defaults build emits a 1px border width", () => {
  assert.equal(rootDecls(buildDefaults({ root: ROOT }))["--border-width"], "1px")
})

// ---------------------------------------------------------------------------
// Ring: two root lengths
// ---------------------------------------------------------------------------

test("ring: theme.ring emits --ring-width and --ring-offset, each only when set", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { ring: { width: "2px", offset: "2px" } } }, { root })), {
    "--ring-width": "2px",
    "--ring-offset": "2px",
  })
  assert.deepEqual(rootDecls(generate({ theme: { ring: { width: "0.125rem" } } }, { root })), { "--ring-width": "0.125rem" })
  assert.deepEqual(rootDecls(generate({ theme: { ring: { offset: "6px" } } }, { root })), { "--ring-offset": "4px" })
})

test("ring: no theme.ring emits no ring length", () => {
  const css = generate({ theme: { radius: "1rem" } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--ring-width"), false)
  assert.equal(css.includes("--ring-offset"), false)
})

test("ring: the kit's defaults build emits a 3px ring at offset 0px", () => {
  const decls = rootDecls(buildDefaults({ root: ROOT }))
  assert.equal(decls["--ring-width"], "3px")
  assert.equal(decls["--ring-offset"], "0px")
})

// ---------------------------------------------------------------------------
// Text: one root number
// ---------------------------------------------------------------------------

test("text: theme.text.scale emits --text-scale, a preset as its number", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { text: { scale: 1.25 } } }, { root })), { "--text-scale": "1.25" })
  assert.deepEqual(rootDecls(generate({ theme: { text: { scale: "large" } } }, { root })), { "--text-scale": "1.125" })
  assert.deepEqual(rootDecls(generate({ theme: { text: { scale: 3 } } }, { root })), { "--text-scale": "1.5" })
})

test("text: no theme.text emits no text scale", () => {
  const css = generate({ theme: { radius: "1rem" } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--text-scale"), false)
})

test("text: the kit's defaults build emits --text-scale 1", () => {
  assert.equal(rootDecls(buildDefaults({ root: ROOT }))["--text-scale"], "1")
})

// ---------------------------------------------------------------------------
// Weight: three root numbers
// ---------------------------------------------------------------------------

test("weight: each theme.weight key emits its --weight-* token, clamped", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { weight: { normal: 450, medium: 550, semibold: 1000 } } }, { root })), {
    "--weight-medium": "550",
    "--weight-normal": "450",
    "--weight-semibold": "900",
  })
  assert.deepEqual(rootDecls(generate({ theme: { weight: { medium: 450 } } }, { root })), { "--weight-medium": "450" })
})

test("weight: no theme.weight emits no weight token", () => {
  const css = generate({ theme: { radius: "1rem" } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--weight-"), false)
})

test("weight: the kit's defaults build emits 400, 500 and 600", () => {
  const decls = rootDecls(buildDefaults({ root: ROOT }))
  assert.equal(decls["--weight-normal"], "400")
  assert.equal(decls["--weight-medium"], "500")
  assert.equal(decls["--weight-semibold"], "600")
})

// ---------------------------------------------------------------------------
// Disabled: one root number
// ---------------------------------------------------------------------------

test("disabled: theme.disabled.opacity emits --disabled-opacity, clamped", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { disabled: { opacity: 0.7 } } }, { root })), { "--disabled-opacity": "0.7" })
  assert.deepEqual(rootDecls(generate({ theme: { disabled: { opacity: 0.1 } } }, { root })), { "--disabled-opacity": "0.3" })
})

test("disabled: no theme.disabled emits no --disabled-opacity", () => {
  const css = generate({ theme: { radius: "1rem", weight: { medium: 450 } } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--disabled-opacity"), false)
})

test("disabled: the kit's defaults build emits --disabled-opacity 0.5", () => {
  assert.equal(rootDecls(buildDefaults({ root: ROOT }))["--disabled-opacity"], "0.5")
})

// ---------------------------------------------------------------------------
// Layers: root integers
// ---------------------------------------------------------------------------

test("layers: theme.layers emits each --layer-* it sets, clamped", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { layers: { navigation: 200 } } }, { root })), { "--layer-navigation": "200" })
  assert.deepEqual(rootDecls(generate({ theme: { layers: { sidebar: -5, toast: 3000000000 } } }, { root })), {
    "--layer-sidebar": "0",
    "--layer-toast": "2147483646",
  })
})

test("layers: no theme.layers emits no --layer-*", () => {
  const css = generate({ theme: { radius: "1rem", disabled: { opacity: 0.6 } } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--layer-"), false)
})

test("layers: the kit's defaults build emits sidebar 10, toast 9999 and navigation 50", () => {
  const decls = rootDecls(buildDefaults({ root: ROOT }))
  assert.equal(decls["--layer-sidebar"], "10")
  assert.equal(decls["--layer-toast"], "9999")
  assert.equal(decls["--layer-navigation"], "50")
})

// ---------------------------------------------------------------------------
// Control: one root number
// ---------------------------------------------------------------------------

test("control: theme.control.scale emits --control-scale, a preset as its number", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { control: { scale: 0.9 } } }, { root })), { "--control-scale": "0.9" })
  assert.deepEqual(rootDecls(generate({ theme: { control: { scale: "dense" } } }, { root })), { "--control-scale": "0.778" })
  assert.deepEqual(rootDecls(generate({ theme: { control: { scale: 0.5 } } }, { root })), { "--control-scale": "0.75" })
})

test("control: no theme.control emits no control scale", () => {
  const css = generate({ theme: { radius: "1rem", density: "compact" } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--control-scale"), false)
})

test("control: density emits only --density-scale, never a control scale", () => {
  assert.deepEqual(rootDecls(generate({ theme: { density: "compact" } }, { root: fixtureRoot({}) })), { "--density-scale": "0.875" })
})

test("control: the kit's defaults build emits --control-scale 1", () => {
  assert.equal(rootDecls(buildDefaults({ root: ROOT }))["--control-scale"], "1")
})

// ---------------------------------------------------------------------------
// Font: serif stack
// ---------------------------------------------------------------------------

test("font: theme.font.serif emits --font-serif", () => {
  const serif = 'Source Serif 4, ui-serif, Georgia, "Times New Roman", serif'
  assert.deepEqual(rootDecls(generate({ theme: { font: { serif } } }, { root: fixtureRoot({}) })), { "--font-serif": serif })
})

test("font: no theme.font.serif, or an empty one, emits no --font-serif", () => {
  const root = fixtureRoot({})
  assert.deepEqual(rootDecls(generate({ theme: { font: { sans: "Inter, sans-serif" } } }, { root })), { "--font-sans": "Inter, sans-serif" })
  assert.equal(generate({ theme: { font: { serif: "" } } }, { root }).includes("--font-serif"), false)
})

test("font: the kit's defaults build emits the ui-serif stack", () => {
  assert.equal(rootDecls(buildDefaults({ root: ROOT }))["--font-serif"], 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif')
})

// ---------------------------------------------------------------------------
// Radius: base and kinds on the root
// ---------------------------------------------------------------------------

test("radius: a theme.radius string emits --radius alone", () => {
  assert.deepEqual(rootDecls(generate({ theme: { radius: "0.5rem" } }, { root: fixtureRoot({}) })), { "--radius": "0.5rem" })
})

test("radius: a theme.radius object with only base emits what the string form does", () => {
  const root = fixtureRoot({})
  assert.equal(generate({ theme: { radius: { base: "0.5rem" } } }, { root }), generate({ theme: { radius: "0.5rem" } }, { root }))
})

test("radius: a theme.radius object emits --radius-<kind> for each kind it sets", () => {
  const css = generate({ theme: { radius: { base: "0.5rem", control: "9999px", surface: "0" } } }, { root: fixtureRoot({}) })
  assert.deepEqual(rootDecls(css), { "--radius": "0.5rem", "--radius-control": "9999px", "--radius-surface": "0" })
})

test("radius: no theme.radius emits no radius token", () => {
  const css = generate({ theme: { disabled: { opacity: 0.6 } } }, { root: fixtureRoot({}) })
  assert.equal(css.includes("--radius"), false)
})

test("radius: the kit's defaults build emits --radius 0.625rem and no kind", () => {
  const decls = rootDecls(buildDefaults({ root: ROOT }))
  assert.equal(decls["--radius"], "0.625rem")
  assert.deepEqual(Object.keys(decls).filter((k) => k.startsWith("--radius-")), [])
})

// ---------------------------------------------------------------------------
// Preset: ordinary keys, one root block
// ---------------------------------------------------------------------------

test("preset: every preset but default emits a single :root block and no other rule", () => {
  for (const name of Object.keys(THEME_PRESETS).filter((n) => n !== "default")) {
    const css = generate({ theme: { preset: name } }, { root: ROOT })
    assert.deepEqual(css.match(/[^\n{}]+\{/g).map((s) => s.trim()), [":root {"], name)
    assert.ok(Object.keys(rootDecls(css)).length > 0, name)
  }
})

test("preset: default emits what an empty config emits", () => {
  assert.equal(generate({ theme: { preset: "default" } }, { root: ROOT }), generate({}, { root: ROOT }))
})

test("preset: each preset emits byte-identical CSS to its keys written out", () => {
  for (const [name, keys] of Object.entries(THEME_PRESETS)) {
    assert.equal(generate({ theme: { preset: name } }, { root: ROOT }), generate({ theme: keys }, { root: ROOT }), name)
  }
  assert.equal(
    generate({ theme: { preset: "dense" } }, { root: ROOT }),
    generate(
      {
        theme: {
          control: { scale: "dense" },
          density: 0.75,
          text: { scale: 0.857 },
          radius: { item: "var(--radius-md)", overlay: "var(--radius-lg)", surface: "var(--radius-lg)" },
          ring: { width: "2px" },
          shadow: "subtle",
        },
      },
      { root: ROOT },
    ),
  )
})

test("preset: a kind set beside a preset replaces only that declaration", () => {
  const preset = rootDecls(generate({ theme: { preset: "rounded" } }, { root: ROOT }))
  const own = rootDecls(generate({ theme: { preset: "rounded", radius: { control: "4px" } } }, { root: ROOT }))
  assert.deepEqual(own, { ...preset, "--radius-control": "4px" })
})

test("preset: a config with no preset emits what it emitted before presets existed", () => {
  const css = generate(
    { theme: { radius: { base: "0.5rem", control: "9999px" }, density: 0.9, shadow: "strong", ring: { width: "4px" }, text: { scale: 1.1 }, control: { scale: 0.9 } } },
    { root: ROOT },
  )
  assert.equal(
    css,
    "/* Generated by van -- do not edit by hand. */\n\n:root {\n  --control-scale: 0.9;\n  --density-scale: 0.9;\n  --radius: 0.5rem;\n  --radius-control: 9999px;\n  --ring-width: 4px;\n  --shadow-strength: 1.8;\n  --text-scale: 1.1;\n}\n",
  )
})

// ---------------------------------------------------------------------------
// Names and colors that would break the stylesheet
// ---------------------------------------------------------------------------

test("names: a typeset preset, variant or size name that is not class-name safe throws", () => {
  const root = fixtureRoot({ widget: ".widget {\n  color: red;\n}\n" })
  for (const config of [
    { theme: { typeset: { presets: { "a b{}": { leading: 1.5 } } } } },
    { components: { widget: { variants: { "x y": { bg: "red" } } } } },
    { components: { widget: { sizes: { "x y": { height: "2rem" } } } } },
  ]) {
    assert.throws(() => generate(config, { root, tokenSources: [] }), /invalid name/, JSON.stringify(config))
  }
})

test("names: a safe name emits its class", () => {
  const root = fixtureRoot({ widget: ".widget {\n  color: red;\n}\n" })
  const css = generate(
    { theme: { typeset: { presets: { "2xl": { leading: 1.5 } } } }, components: { widget: { variants: { primary_alt: { bg: "red" } }, sizes: { lg: { height: "2rem" } } } } },
    { root, tokenSources: [] },
  )
  assert.match(css, /^\.typeset-2xl \{$/m)
  assert.match(css, /^\.widget--primary_alt \{$/m)
  assert.match(css, /^\.widget--lg \{$/m)
})

test("brand: a color whose numbers do not parse throws instead of emitting NaN", () => {
  assert.throws(() => generate({ theme: { brand: "oklch(0.5.5 0.2 265)" } }, { root: ROOT }), /simple oklch\(\) colour/)
  assert.match(generate({ theme: { brand: "oklch(0.5 0.2 265)" } }, { root: ROOT }), /--primary: light-dark\(oklch\(0\.5 0\.2 265\)/)
})

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

for (const root of roots) rmSync(root, { recursive: true, force: true })

console.log(`\nbuild-theme: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)

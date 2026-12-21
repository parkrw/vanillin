import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { CONTROL_SCALE_PRESETS, SHADOW_PRESETS, TEXT_SCALE_PRESETS, THEME_PRESETS, validate } from "../scripts/config-schema.mjs"
import { DEFAULT_THEME, PRESETS, SETTINGS, presetSets, sanitizeTheme, themeConfig } from "../site/theme.js"

let passed = 0
const check = (name, fn) => {
  try {
    fn()
  } catch (error) {
    error.message = `${name}: ${error.message}`
    throw error
  }
  passed++
}

const values = (key, name) => Object.fromEntries(Object.entries(SETTINGS[key].options).map(([id, option]) => [id, Number(option.vars[name])]))

check("the shadow, text and control options are the schema's presets", () => {
  assert.deepEqual(values("shadow", "--shadow-strength"), SHADOW_PRESETS)
  assert.deepEqual(values("text", "--text-scale"), TEXT_SCALE_PRESETS)
  assert.deepEqual(values("control", "--control-scale"), CONTROL_SCALE_PRESETS)
})

check("the config for every single option validates", () => {
  for (const [key, setting] of Object.entries(SETTINGS))
    for (const id of Object.keys(setting.options)) {
      const config = JSON.parse(themeConfig({ ...DEFAULT_THEME, [key]: id }))
      assert.deepEqual(validate(config).errors, [], `${key}.${id}`)
      assert.equal(key in config.theme, id !== setting.initial, `${key}.${id}: only an option off its default reaches the config`)
    }
})

check("each preset governs the settings its THEME_PRESETS entry sets", () => {
  for (const preset of PRESETS) {
    const sets = presetSets(preset)
    const governed = Object.keys(SETTINGS).filter((key) => sets[key])
    assert.deepEqual(governed, Object.keys(SETTINGS).filter((key) => key in THEME_PRESETS[preset]), preset)
  }
})

check("the studio stage resets every setting variable to the kit default, with what globals.css derives from it", () => {
  const pairs = (css) => [...css.matchAll(/^\s*(--[\w-]+):\s*([^;{}]+);/gm)].map(([, name, value]) => [name, value.replace(/\s+/g, " ").trim()])
  const declarations = (css) => new Map(pairs(css))
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf-8")
  const defaults = declarations(read("../styles/defaults.css"))
  const globals = pairs(read("../styles/globals.css"))
  const stage = declarations([...read("../site/site.css").matchAll(/^\s*\.pg-ss-stage \{([^}]*)\}/gm)].map(([, block]) => block).join("\n"))
  const names = new Set(Object.values(SETTINGS).flatMap((setting) => Object.values(setting.options).flatMap((option) => Object.keys(option.vars))))
  for (const name of names) {
    assert.equal(stage.get(name), defaults.get(name), name)
    for (const [dependent, value] of globals) if (value.includes(`var(${name})`)) assert.equal(stage.get(dependent), value, dependent)
  }
})

check("a stored setting that is not an option id loads as its default", () => {
  const loaded = sanitizeTheme({ border: ["thick"], weight: { toString: () => "heavy" }, shadow: "constructor", text: "large" })
  assert.deepEqual([loaded.border, loaded.weight, loaded.shadow, loaded.text], ["thin", "regular", "default", "large"])
})

console.log(`site-theme-settings: ${passed}/5 passed`)

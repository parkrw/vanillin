import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { buildThemePresets, PRESETS_OUTPUT } from "../scripts/build-theme-presets.mjs"

assert.equal(
  readFileSync(PRESETS_OUTPUT, "utf-8"),
  buildThemePresets(),
  "site/theme-presets.css is stale: run npm run theme:presets",
)

console.log("site-theme-presets: 1/1 passed")

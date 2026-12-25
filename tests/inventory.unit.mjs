/**
 * The export names in the inventory (docs/COMPAT.md): the scanner that reads
 * them, and the write that refuses to lose one.
 * Named .unit.mjs so the browser test runner ignores it.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseAst, transformWithEsbuild } from "vite"
import { buildInventory, exportNames } from "../scripts/inventory.mjs"
import { listRegularFiles } from "../scripts/manifest.mjs"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), "vanillin-inventory-"))

let passed = 0
let failed = 0

async function test(name, fn) {
  try {
    await fn()
    passed++
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

const names = (src) => [...exportNames(src)].sort()

function tree(name, files) {
  const root = join(scratch, name)
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

await test("the scanner reads the name each export form gives", () => {
  for (const [src, expected] of [
    ["export function Part() {}", ["Part"]],
    ["export async function load() {}", ["load"]],
    ["export function* walk() {}", ["walk"]],
    ["export class Store {}", ["Store"]],
    ["export const pair = (a, b) => [a, b]", ["pair"]],
    ["export let $count = 0", ["$count"]],
    ["export { a, b as c }", ["a", "c"]],
    ["export {\n  a,\n  b as c,\n}", ["a", "c"]],
    ["export const a = 1; export const b = 2", ["a", "b"]],
    ['export { x } from "./x.js"', ["x"]],
    ['export { default as Y } from "./y.js"', ["Y"]],
    ["const tick = /[`/]/g\nexport const a = 1", ["a"]],
    ["const half = size / 2 + \"`\" / 2\nexport const a = 1", ["a"]],
    ["const a = 1\nfunction b() {}", []],
  ]) {
    assert.deepEqual(names(src), expected, src)
  }
})

await test("the scanner reads nothing from a comment or a string", () => {
  const src = [
    "// export const a = 1",
    "/*",
    "export const b = 1",
    "*/",
    "const sample = `",
    "export const c = 1",
    "`",
    'const text = "export const d = 1"',
    "export const real = sample",
  ].join("\n")
  assert.deepEqual(names(src), ["real"])
})

await test("the scanner throws on an export it cannot name, and says where", () => {
  for (const src of [
    "export default function Part() {}",
    "export { Part as default }",
    'export * from "./part.jsx"',
    'export * as parts from "./part.jsx"',
    "export const { a, b } = parts",
    "export const a = 1, b = 2",
  ]) {
    assert.throws(() => exportNames(`\n${src}`, "ui/part/part.jsx"), /ui\/part\/part\.jsx:2: /, src)
  }
})

// The scanner is a lexer with no grammar for a regex literal or JSX text, so a
// quote or backtick inside one can swallow the export after it.
await test("the scanner agrees with a parser on every ui/ and lib/ file", async () => {
  let count = 0
  for (const top of ["ui", "lib"]) {
    for (const rel of listRegularFiles(join(repoRoot, top)).filter((f) => /\.(jsx|js|mjs)$/.test(f))) {
      const src = readFileSync(join(repoRoot, top, rel), "utf8")
      const { code } = await transformWithEsbuild(src, rel, { loader: "jsx", sourcemap: false })
      const parsed = []
      for (const node of parseAst(code).body) {
        if (node.type === "ExportNamedDeclaration") {
          parsed.push(...node.specifiers.map((s) => s.exported.name))
          if (node.declaration) parsed.push(...(node.declaration.declarations ?? [node.declaration]).map((d) => d.id.name))
        } else if (node.type.startsWith("Export")) parsed.push(node.type)
      }
      assert.deepEqual(names(src), parsed.sort(), `${top}/${rel}`)
      count += parsed.length
    }
  }
  assert.ok(count > 500, `the parser found ${count} exports`)
})

await test("exports are recorded once under the slug or lib/ file that exports them, and a css-only slug has none", () => {
  const root = tree("shape", {
    "ui/part/part.jsx": 'export { shared } from "./seam.js"\nexport function Part() {}\n',
    "ui/part/seam.js": "export const shared = 1\n",
    "ui/alias/alias.jsx": 'import { Part } from "../part/part.jsx"\nexport { Part as Alias }\n',
    "ui/look/look.css": ".look { color: red }\n",
    "lib/tool.js": "export function tool() {}\nexport const aid = 1\n",
  })
  assert.deepEqual(buildInventory(root), {
    alias: { classes: [], data: {}, exports: ["Alias"] },
    look: { classes: ["look"], data: {} },
    part: { classes: [], data: {}, exports: ["Part", "shared"] },
    "lib/tool.js": { classes: [], data: {}, exports: ["aid", "tool"] },
  })
})

await test("--write records a new export and refuses to lose one; only --breaking drops it", () => {
  const root = join(scratch, "write")
  for (const d of ["scripts", "lib", "ui"]) cpSync(join(repoRoot, d), join(root, d), { recursive: true })
  mkdirSync(join(root, "tests", "fixtures"), { recursive: true })
  const snapshot = join(root, "tests", "fixtures", "inventory.json")
  cpSync(join(repoRoot, "tests", "fixtures", "inventory.json"), snapshot)
  const run = (...flags) => spawnSync(process.execPath, [join(root, "scripts", "inventory.mjs"), ...flags], { cwd: root, encoding: "utf8" })
  const recorded = () => JSON.parse(readFileSync(snapshot, "utf8"))
  const rewrite = (rel, change) => {
    const path = join(root, rel)
    const before = readFileSync(path, "utf8")
    assert.notEqual(change(before), before, `${rel} did not change`)
    writeFileSync(path, change(before))
  }
  assert.equal(run().status, 0, "the unchanged copy already drifts")

  rewrite("lib/cn.js", (src) => `${src}\nexport const extra = 1\n`)
  assert.equal(run().status, 1, "a dry run passes an unrecorded export")
  const added = run("--write")
  assert.equal(added.status, 0, added.stderr)
  assert.deepEqual(recorded()["lib/cn.js"].exports, ["cn", "extra"])

  rewrite("lib/cn.js", (src) => src.replace("export const extra", "const extra"))
  rewrite("ui/panel/panel.jsx", (src) => src.replace("export const PanelSlot", "const PanelSlot"))
  const removed = run("--write")
  assert.equal(removed.status, 1, "--write accepted a removed export")
  assert.match(removed.stderr, /lib\/cn\.js: export extra\n {2}panel: export PanelSlot\n[\s\S]*--write --breaking/)
  assert.deepEqual(recorded()["lib/cn.js"].exports, ["cn", "extra"])
  assert.ok(recorded().panel.exports.includes("PanelSlot"), "--write dropped the removed export")

  assert.equal(run("--write", "--breaking").status, 0)
  assert.deepEqual(recorded()["lib/cn.js"].exports, ["cn"])
  assert.ok(!recorded().panel.exports.includes("PanelSlot"), "--breaking kept the removed export")

  const before = readFileSync(snapshot, "utf8")
  const legacy = recorded()
  for (const entry of Object.values(legacy)) delete entry.exports
  writeFileSync(snapshot, JSON.stringify(legacy))
  assert.equal(run("--write").status, 0, "a snapshot from before exports were recorded is refused")
  assert.equal(readFileSync(snapshot, "utf8"), before)
})

rmSync(scratch, { recursive: true, force: true })
console.log(`\ninventory: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)

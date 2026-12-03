/**
 * The CI shard split (tests/shards.mjs).
 * Named .unit.mjs so the browser test runner ignores it.
 */

import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseShard, partition, readWeights, writeWeights } from "./shards.mjs"

const testsDir = fileURLToPath(new URL(".", import.meta.url))

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

const suiteFiles = readdirSync(testsDir)
  .filter((file) => file.endsWith(".test.mjs") || file.endsWith(".unit.mjs"))
  .sort()
const weights = readWeights(join(testsDir, "shard-weights.json"))

test("the real suite splits into eight shards that cover every file exactly once", () => {
  const shards = partition(suiteFiles, 8, weights)
  assert.equal(shards.length, 8)
  assert.ok(shards.every((files) => files.length > 0), "every shard runs something")
  assert.deepEqual(shards.flat().sort(), suiteFiles)
})

test("the split is the same on every call, so parallel jobs agree", () => {
  assert.deepEqual(partition(suiteFiles, 8, weights), partition([...suiteFiles].reverse(), 8, { ...weights }))
})

test("heavy files are spread out, not stacked", () => {
  const files = ["a", "b", "c", "d", "e", "f"]
  const shards = partition(files, 3, { a: 50, b: 50, c: 50, d: 1, e: 1, f: 1 })
  assert.deepEqual(
    shards.map((shard) => shard.filter((file) => ["a", "b", "c"].includes(file)).length),
    [1, 1, 1],
  )
})

test("the slowest shard stays within a heavy file of the ideal", () => {
  const shards = partition(suiteFiles, 8, weights)
  const loads = shards.map((files) => files.reduce((sum, file) => sum + (weights[file] ?? 0), 0))
  const total = loads.reduce((a, b) => a + b, 0)
  const heaviest = Math.max(...Object.values(weights))
  assert.ok(total > 0, "precondition: shard-weights.json has measured times")
  assert.ok(Math.max(...loads) <= total / 8 + heaviest, `loads ${loads.map(Math.round)}`)
})

test("a file without a weight counts as a median one", () => {
  const shards = partition(["light", "heavy", "new"], 2, { light: 1, heavy: 10, other: 2 })
  assert.deepEqual(shards, [["heavy"], ["light", "new"]])
})

test("files run alphabetically within a shard", () => {
  for (const files of partition(suiteFiles, 8, weights)) assert.deepEqual(files, [...files].sort())
})

test("shard specs parse, and bad ones throw", () => {
  assert.equal(parseShard(""), null)
  assert.equal(parseShard(undefined), null)
  assert.deepEqual(parseShard("3/8"), { index: 3, total: 8 })
  for (const bad of ["0/8", "9/8", "1/0", "3", "a/b", "3/8/1"])
    assert.throws(() => parseShard(bad), /VANILLIN_TEST_SHARD/, bad)
})

test("writing timings merges into the file in seconds, sorted by name", () => {
  const dir = mkdtempSync(join(tmpdir(), "vanillin-shards-"))
  try {
    const path = join(dir, "weights.json")
    writeFileSync(path, JSON.stringify({ "z.test.mjs": 4, "a.test.mjs": 9 }))
    writeWeights(path, { "a.test.mjs": 1234, "m.unit.mjs": 50 })
    const text = readFileSync(path, "utf8")
    assert.deepEqual(JSON.parse(text), { "a.test.mjs": 1.2, "m.unit.mjs": 0.1, "z.test.mjs": 4 })
    assert.deepEqual(Object.keys(JSON.parse(text)), ["a.test.mjs", "m.unit.mjs", "z.test.mjs"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

console.log(`shards: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

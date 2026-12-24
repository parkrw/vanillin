import { commandScore } from "../lib/command-score.js"
import assert from "node:assert/strict"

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

// --- basic matching ---

test("exact match scores 1", () => {
  assert.equal(commandScore("hello", "hello"), 1)
})

test("no match scores 0", () => {
  assert.equal(commandScore("hello", "xyz"), 0)
})

test("empty abbreviation scores 0", () => {
  assert.equal(commandScore("hello", ""), 0)
})

test("empty string scores 0", () => {
  assert.equal(commandScore("", "hello"), 0)
})

// --- case insensitivity ---

test("case-insensitive match scores > 0", () => {
  assert.ok(commandScore("Hello", "hello") > 0)
})

test("exact case scores higher than mismatched case", () => {
  assert.ok(commandScore("HTML", "HM") > commandScore("haml", "HM"))
})

// --- fuzzy scoring order ---

test("prefix match scores higher than mid-word match", () => {
  const prefix = commandScore("calendar", "cal")
  const mid = commandScore("local", "cal")
  assert.ok(prefix > mid, `prefix ${prefix} > mid ${mid}`)
})

test("continuous match beats character jump", () => {
  const continuous = commandScore("abc", "ab")
  const jump = commandScore("axb", "ab")
  assert.ok(continuous > jump, `continuous ${continuous} > jump ${jump}`)
})

test("'gp' ranks 'Git Push' higher than 'Grep'", () => {
  const gitPush = commandScore("Git Push", "gp")
  const grep = commandScore("Grep", "gp")
  assert.ok(gitPush > grep, `Git Push ${gitPush} > Grep ${grep}`)
})

test("word-boundary match scores higher than mid-word", () => {
  const boundary = commandScore("Git Push", "gp")
  const midWord = commandScore("Gripping", "gp")
  assert.ok(boundary > midWord, `boundary ${boundary} > midWord ${midWord}`)
})

// --- aliases / keywords ---

test("aliases extend the searchable text", () => {
  const withAlias = commandScore("Profile", "account", ["account", "me"])
  const without = commandScore("Profile", "account")
  assert.ok(withAlias > without, `with alias ${withAlias} > without ${without}`)
})

// --- transposition ---

test("transposition still matches but scores lower", () => {
  const correct = commandScore("ouch", "uc")
  const transposed = commandScore("curtain", "uc")
  assert.ok(correct > 0 && transposed > 0)
  assert.ok(correct > transposed, `correct ${correct} > transposed ${transposed}`)
})

// --- penalty: not complete ---

test("shorter candidate scores higher for exact prefix", () => {
  const short = commandScore("html", "html")
  const long = commandScore("html5", "html")
  assert.ok(short > long, `short ${short} > long ${long}`)
})

// --- input-length cap ---

test("long input does not throw", () => {
  const longStr = "a".repeat(1000)
  const longAbbr = "a".repeat(500)
  // Should not throw — just truncated and scored.
  const score = commandScore(longStr, longAbbr)
  assert.ok(score >= 0)
})

// --- port fidelity ---

const CMDK_SCORES = [
  ["hello", "hello", 1],
  ["hello", "xyz", 0],
  ["Hello", "hello", 0.9999],
  ["HTML", "HM", 0.1681317],
  ["haml", "HM", 0.16809807534131702],
  ["calendar", "cal", 0.99],
  ["local", "cal", 0.17],
  ["abc", "ab", 0.99],
  ["axb", "ab", 0.16983],
  ["Git Push", "gp", 0.8908218089100001],
  ["Grep", "gp", 0.16964320398300003],
  ["Gripping", "gp", 0.16794677194317],
  ["Profile", "account", 0.891, ["account", "me"]],
  ["ouch", "uc", 0.1683],
  ["curtain", "uc", 0.099],
  ["html", "html", 1],
  ["html5", "html", 0.99],
  ["Search Emoji", "emoji", 0.89991],
  ["Search Emoji", "semo", 0.8908218089100001],
  ["Open Recent File", "orf", 0.8016594540561981],
  ["Open Recent File", "open file", 0.899820009],
  ["Open Recent File", "rfile", 0.8098380081000001],
  ["toggle-dark-mode", "tdm", 0.8019000000000001],
  ["settings/profile.name", "spn", 0.6336],
  ["settings/profile.name", "name", 0.8],
  ["src/ui/command/command.jsx", "uicmd", 0.018237905633014154],
  ["New Window", "widnow", 0.08999100000000002],
  ["Calculator", "calcualtor", 0.09999000000000001],
  ["Billing", "bb", 0.099],
  ["Keyboard Shortcuts", "KS", 0.891],
  ["İstanbul", "ist", 0.1680812655337829],
  ["Settings", "prefs", 0.9, ["preferences", "prefs"]],
  ["a_b+c.d#e@f", "abcdef", 0.32768000000000014],
  ["Move the selected issues to another project and notify everyone who is assigned to them", "move the selected issues to another project and notify everyone who is assigned", 0.989901],
]

test("ordinary pairs keep the scores cmdk's algorithm gives them", () => {
  for (const [string, abbreviation, score, aliases] of CMDK_SCORES) {
    assert.equal(commandScore(string, abbreviation, aliases), score, `${string} / ${abbreviation}`)
  }
})

// --- bounded work ---

function scoreWithin(limit, ...args) {
  const start = performance.now()
  const score = commandScore(...args)
  const ms = performance.now() - start
  assert.ok(ms < limit, `took ${Math.round(ms)} ms`)
  return score
}

test("256 characters against 256 score without stalling", () => {
  const a = (n) => "a".repeat(n)
  assert.equal(scoreWithin(500, a(256), a(255) + "b"), 0)
  assert.ok(scoreWithin(500, a(255) + "b", a(254) + "b") > 0)
  assert.ok(scoreWithin(500, a(255) + "b", a(150) + "b") > 0)
})

test("a 5,000-character alias scores without stalling", () => {
  assert.ok(scoreWithin(500, "Profile", "a".repeat(200), ["a".repeat(5000)]) > 0)
})

test("the length cap covers alias text", () => {
  assert.ok(commandScore("Profile", "z", ["a".repeat(200) + "z"]) > 0, "precondition: an alias inside the cap matches")
  assert.equal(commandScore("Profile", "z", ["a".repeat(300) + "z"]), 0)
})

test("a letter that lowercases to two characters scores rather than overflowing the stack", () => {
  assert.equal("İ".toLowerCase().length, 2, "precondition")
  const score = commandScore("İba", "İaa")
  assert.ok(score >= 0 && score <= 1, String(score))
  assert.ok(scoreWithin(500, "İ".repeat(256), "İ".toLowerCase().repeat(128)) > 0)
})

// --- summary ---

console.log(`\ncommand-score: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

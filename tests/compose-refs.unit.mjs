import { composeRefs } from "../lib/compose-refs.js"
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

function refs() {
  const calls = { withCleanup: [], cleanup: 0, plain: [] }
  const withCleanup = (node) => {
    calls.withCleanup.push(node)
    return () => calls.cleanup++
  }
  const plain = (node) => {
    calls.plain.push(node)
  }
  const object = { current: undefined }
  return { calls, withCleanup, plain, object }
}

test("attaching reaches every ref with the node", () => {
  const { calls, withCleanup, plain, object } = refs()
  const node = {}
  composeRefs(withCleanup, plain, object)(node)
  assert.deepEqual(calls.withCleanup, [node])
  assert.deepEqual(calls.plain, [node])
  assert.equal(object.current, node)
})

test("the returned cleanup runs a ref's own cleanup once and nulls the others", () => {
  const { calls, withCleanup, plain, object } = refs()
  const node = {}
  const cleanup = composeRefs(withCleanup, plain, object)(node)
  assert.equal(calls.cleanup, 0)
  cleanup()
  assert.equal(calls.cleanup, 1)
  assert.deepEqual(calls.withCleanup, [node])
  assert.deepEqual(calls.plain, [node, null])
  assert.equal(object.current, null)
})

test("each attach keeps its own cleanup", () => {
  const seen = []
  const ref = (node) => () => seen.push(node)
  const composed = composeRefs(ref)
  const a = {}
  const b = {}
  const cleanupA = composed(a)
  composed(b)
  cleanupA()
  assert.deepEqual(seen, [a])
})

test("a call with null reaches every ref", () => {
  const { calls, withCleanup, plain, object } = refs()
  const composed = composeRefs(withCleanup, plain, object)
  composed({})
  composed(null)
  assert.equal(calls.withCleanup.at(-1), null)
  assert.equal(calls.plain.at(-1), null)
  assert.equal(object.current, null)
})

test("a callback returning a non-function value is called with null on cleanup", () => {
  const seen = []
  const ref = (node) => {
    seen.push(node)
    return node
  }
  const node = {}
  composeRefs(ref)(node)()
  assert.deepEqual(seen, [node, null])
})

test("null and undefined refs are skipped", () => {
  const object = { current: undefined }
  const cleanup = composeRefs(null, undefined, object)({})
  cleanup()
  assert.equal(object.current, null)
})

// --- summary ---

console.log(`\ncompose-refs: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

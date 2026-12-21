import assert from "node:assert/strict"
import { composeHandlers } from "../lib/compose-handlers.js"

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

function press({ prevented = false, theirs, options } = {}) {
  const ran = []
  const event = { defaultPrevented: prevented, preventDefault: () => (event.defaultPrevented = true) }
  const handler = theirs && ((e) => {
    ran.push("theirs")
    theirs(e)
  })
  composeHandlers(handler, () => ran.push("ours"), options)(event)
  return ran.join()
}

test("the consumer's handler runs first, then the component's", () => {
  assert.equal(press({ theirs: () => {} }), "theirs,ours")
  assert.equal(press(), "ours")
})

test("the consumer skips the component's handler by preventing the default", () => {
  assert.equal(press({ theirs: (e) => e.preventDefault() }), "theirs")
})

test("a default prevented further down skips nothing, with or without a consumer handler", () => {
  assert.equal(press({ prevented: true, theirs: () => {} }), "theirs,ours")
  assert.equal(press({ prevented: true }), "ours")
})

test("always runs the component's handler past a prevented default", () => {
  assert.equal(press({ theirs: (e) => e.preventDefault(), options: { always: true } }), "theirs,ours")
})

console.log(`\ncompose-handlers: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

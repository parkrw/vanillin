import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { useSwipe } from "../lib/use-swipe.js"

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

function swipePad(pointerType = "mouse") {
  const log = []
  let captured = null
  let handlers
  function Pad() {
    handlers = useSwipe({
      onMove: (delta) => log.push(`move ${delta}`),
      onEnd: ({ delta }) => log.push(`end ${delta}`),
      onCancel: () => log.push("cancel"),
    })
    return null
  }
  renderToString(createElement(Pad))
  const currentTarget = {
    setPointerCapture: (id) => (captured = id),
    hasPointerCapture: (id) => captured === id,
  }
  let timeStamp = 0
  const fire = (handler, clientY, buttons) =>
    handlers[handler]({ pointerId: 1, pointerType, button: 0, buttons, clientX: 10, clientY, timeStamp: (timeStamp += 16), currentTarget })
  return {
    log,
    captured: () => captured,
    down: (y, buttons = 1) => fire("onPointerDown", y, buttons),
    move: (y, buttons) => fire("onPointerMove", y, buttons),
    up: (y) => fire("onPointerUp", y, 0),
  }
}

for (const pointerType of ["mouse", "touch", "pen"]) {
  test(`${pointerType}: a held press past the threshold captures, moves and ends`, () => {
    const pad = swipePad(pointerType)
    pad.down(0)
    pad.move(7, 1)
    assert.deepEqual(pad.log, [])
    assert.equal(pad.captured(), null)
    pad.move(20, 1)
    assert.equal(pad.captured(), 1)
    pad.up(20)
    assert.deepEqual(pad.log, ["move 20", "end 20"])
  })
}

test("a press released off the element does not swipe when the pointer comes back", () => {
  const pad = swipePad()
  pad.down(0)
  pad.move(-7, 1)
  pad.move(21, 0)
  pad.move(41, 0)
  assert.deepEqual(pad.log, [])
  assert.equal(pad.captured(), null)

  pad.move(60, 1)
  assert.deepEqual(pad.log, [], "a button pressed elsewhere does not revive the old press")

  pad.down(0)
  pad.move(20, 1)
  assert.deepEqual(pad.log, ["move 20"], "the next press swipes")
})

test("a buttonless move under the threshold ends the press too", () => {
  const pad = swipePad()
  pad.down(0)
  pad.move(3, 0)
  pad.move(20, 1)
  assert.deepEqual(pad.log, [])
})

test("a gesture whose events report no buttons, as scripted ones do, still swipes", () => {
  const pad = swipePad()
  pad.down(0, 0)
  pad.move(20, 0)
  pad.up(20)
  assert.deepEqual(pad.log, ["move 20", "end 20"])
})

console.log(`\nuse-swipe: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

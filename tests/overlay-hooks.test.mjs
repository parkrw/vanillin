// The kit's own overlays never reach these states: nested layers that mount
// open, a second finger on a held swipe, a menu too tall for either side.
export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#primitives`)
  await page.waitForSelector('[data-pg="roving"]')

  await page.evaluate(async (lib) => {
    const reactModule = await import("/@id/react")
    const React = reactModule.default ?? reactModule
    const domModule = await import("/@id/react-dom/client")
    const createRoot = domModule.createRoot ?? domModule.default.createRoot
    window.__hooks = {
      h: React.createElement,
      useRef: React.useRef,
      ...(await import(`${lib}use-dismissable-layer.js`)),
      ...(await import(`${lib}use-swipe.js`)),
      ...(await import(`${lib}anchor-position.js`)),
      async mount(node) {
        const host = document.createElement("div")
        document.body.appendChild(host)
        const root = createRoot(host)
        root.render(node)
        await new Promise((resolve) => setTimeout(resolve, 60))
        return () => {
          root.unmount()
          host.remove()
        }
      },
    }
  }, `/@fs/${repoRoot.replace(/^\//, "")}lib/`)

  await test("nested layers that mount open dismiss innermost first", async () => {
    const dismissed = await page.evaluate(async () => {
      const { h, useRef, useDismissableLayer, mount } = window.__hooks
      const log = []
      function Layer({ name, children }) {
        const ref = useRef(null)
        useDismissableLayer(ref, { onDismiss: (event) => log.push(`${name}:${event.type}`) })
        return h("div", { ref }, children)
      }
      const unmount = await mount(h(Layer, { name: "outer" }, h(Layer, { name: "inner" })))
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
      unmount()
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      return log.join()
    })
    eq(dismissed, "inner:keydown,inner:pointerdown", "only the inner layer, and nothing after unmount")
  })

  await test("separate layers dismiss the latest to open, and two on one element still dismiss", async () => {
    const dismissed = await page.evaluate(async () => {
      const { h, useRef, useDismissableLayer, mount } = window.__hooks
      const log = []
      function Layer({ name, twice }) {
        const ref = useRef(null)
        useDismissableLayer(ref, { onDismiss: () => log.push(name) })
        useDismissableLayer(ref, { enabled: twice, onDismiss: () => log.push(`${name}-again`) })
        return h("div", { ref })
      }
      const escape = () =>
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      const first = await mount(h(Layer, { name: "first", twice: false }))
      const second = await mount(h(Layer, { name: "second", twice: true }))
      escape()
      second()
      escape()
      first()
      return log.join()
    })
    eq(dismissed, "second-again,first")
  })

  await test("a second finger does not take a swipe the first still holds", async () => {
    const run = (held) =>
      page.evaluate(async (held) => {
        const { h, useSwipe, mount } = window.__hooks
        const log = []
        function Pad() {
          const swipe = useSwipe({ onMove: (d) => log.push(`move ${d}`), onEnd: ({ delta }) => log.push(`end ${delta}`) })
          return h("div", { ...swipe, "data-pg": "swipe-pad" })
        }
        const unmount = await mount(h(Pad))
        const pad = document.querySelector('[data-pg="swipe-pad"]')
        // Capture needs a live pointer, which a dispatched event is not.
        pad.setPointerCapture = () => {}
        pad.hasPointerCapture = (id) => held && id === 1
        const fire = (type, pointerId, clientY) =>
          pad.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", pointerId, clientX: 10, clientY }))
        fire("pointerdown", 1, 10)
        fire("pointermove", 1, 80)
        fire("pointerdown", 2, 20)
        fire("pointerup", 2, 20)
        fire("pointermove", 1, 90)
        fire("pointerup", 1, 90)
        fire("pointerdown", 3, 0)
        fire("pointermove", 3, 30)
        fire("pointerup", 3, 30)
        unmount()
        return log.join()
      }, held)
    eq(await run(true), "move 70,move 80,end 80,move 30,end 30", "the first finger finishes, and the next swipe starts")
    eq(await run(false), "move 70,move 30,end 30", "a gesture that lost its capture gives way")
  })

  await test("a floating element too tall for either side takes the side that hides less of it", async () => {
    const place = (top, height, side) =>
      page.evaluate(({ top, height, side }) => {
        const anchor = { getBoundingClientRect: () => new DOMRect(50, top, 80, 30) }
        const floating = document.createElement("div")
        floating.style.cssText = `width: 100px; height: ${height}px`
        document.body.appendChild(floating)
        const placed = window.__hooks.positionAnchored(anchor, floating, { side }).side
        floating.remove()
        return placed
      }, { top, height, side })
    const { height } = page.viewportSize()
    const low = height - 150
    eq(await place(low, height - 100, "bottom"), "top", "low anchor, opened downward")
    eq(await place(100, height - 100, "top"), "bottom", "high anchor, opened upward")
    eq(await place(low, height * 2, "top"), "top", "already on the better side")
    const middle = height / 2 - 15
    eq(await place(middle - 1, height / 2, "top"), "top", "2px more room below does not move it")
    eq(await place(middle + 1, height / 2, "bottom"), "bottom", "nor 2px more above")
    eq(await place(middle - 1, middle - 12, "top"), "bottom", "but a side it fits wins over 1px hidden")
    eq(await place(100, 50, "bottom"), "bottom", "counter-precondition: one that fits stays")
  })

  // A press the browser makes runs microtasks between listeners, so the inner
  // layer is gone by the time the outer one hears the same press.
  await test("one real press closes only the inner of two layers that mount open", async () => {
    const closedBy = async (press) => {
      await page.evaluate(async () => {
        const reactModule = await import("/@id/react")
        const { useState } = reactModule.default ?? reactModule
        const { h, useRef, useDismissableLayer, mount } = window.__hooks
        const log = (window.__hooks.log = [])
        function Layer({ name, children }) {
          const ref = useRef(null)
          const [open, setOpen] = useState(true)
          useDismissableLayer(ref, {
            enabled: open,
            onDismiss: () => {
              log.push(name)
              setOpen(false)
            },
          })
          return open ? h("div", { ref }, children) : null
        }
        window.__hooks.unmount = await mount(h(Layer, { name: "outer" }, h(Layer, { name: "inner" })))
      })
      await press()
      const first = await page.evaluate(() => window.__hooks.log.join())
      await press()
      return page.evaluate((first) => {
        window.__hooks.unmount()
        return `${first} then ${window.__hooks.log.join()}`
      }, first)
    }
    eq(await closedBy(() => page.keyboard.press("Escape")), "inner then inner,outer", "Escape")
    eq(await closedBy(() => page.mouse.click(2, 2)), "inner then inner,outer", "outside press")
  })

  await page.evaluate(() => delete window.__hooks)
}

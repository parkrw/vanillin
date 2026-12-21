import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near, repoRoot }) {
  await page.goto(`${baseUrl}/#drawer`)

  const drawer = page.locator(".drawer")

  const settle = (locator) =>
    locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

  // Slow drags use Playwright's mouse API with explicit waits between steps.
  // A drag whose outcome hangs on its speed declares its timestamps instead:
  // Playwright stamps each event with wall-clock time, so a flick's px/ms
  // would depend on how fast this machine completes four round-trips — 30px
  // over 16–29ms dismisses, 30ms does not, and an idle run already measures
  // 21–27ms (docs/ISSUES.md G2). use-swipe's velocity window reads
  // event.timeStamp. Chromium carries CDP Input.dispatchMouseEvent's
  // `timestamp` through to it. Other engines have no CDP, so there the gesture
  // is dispatched as bubbling PointerEvents with timeStamp declared on each,
  // which React's handlers on the dialog read the same way.
  const cdp =
    page.context().browser().browserType().name() === "chromium"
      ? await page.context().newCDPSession(page)
      : null

  const cdpSender = (x, y) => {
    const start = Date.now() / 1000
    const types = { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" }
    return {
      send: (kind, dy, ms) =>
        cdp.send("Input.dispatchMouseEvent", {
          type: types[kind],
          x,
          y: y + dy,
          button: "left",
          buttons: kind === "up" ? 0 : 1,
          clickCount: kind === "move" ? 0 : 1,
          timestamp: start + ms / 1000,
        }),
      done: async () => {},
    }
  }

  const pointerEventSender = async (x, y) => {
    const target = await page.evaluateHandle(([px, py]) => document.elementFromPoint(px, py), [x, y])
    const start = await page.evaluate(() => performance.now())
    return {
      send: (kind, dy, ms) =>
        target.evaluate(
          (el, init) => {
            const event = new PointerEvent(init.type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              pointerId: 1,
              pointerType: "mouse",
              isPrimary: true,
              button: 0,
              buttons: init.buttons,
              clientX: init.x,
              clientY: init.y,
            })
            Object.defineProperty(event, "timeStamp", { value: init.timeStamp })
            el.dispatchEvent(event)
          },
          { type: `pointer${kind}`, buttons: kind === "up" ? 0 : 1, x, y: y + dy, timeStamp: start + ms }
        ),
      done: () => target.dispose(),
    }
  }

  // Press at (x, y), then one move per [dy, dtMs] entry — dy from the press
  // point, dtMs since the previous event — and release `liftMs` after the last.
  // `beforeLift` reads the drawer mid-gesture; its result is returned.
  const timedDrag = async (x, y, moves, { liftMs = 2, beforeLift } = {}) => {
    const { send, done } = cdp ? cdpSender(x, y) : await pointerEventSender(x, y)
    let ms = 0
    let dy = 0
    try {
      await send("down", dy, ms)
      for (const [nextDy, dtMs] of moves) {
        dy = nextDy
        ms += dtMs
        await send("move", dy, ms)
      }
      return await beforeLift?.()
    } finally {
      ms += liftMs
      await send("up", dy, ms)
      await done()
    }
  }

  await test("opens flush to the bottom edge by default", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    eq(await drawer.evaluate((el) => el.classList.contains("drawer--down")), true)
    eq(await drawer.evaluate((el) => el.matches(":modal")), true, "modal")
    eq(
      await drawer.evaluate((el) => getComputedStyle(el).position),
      "fixed",
      "position: fixed from :modal"
    )
    const [bottom, viewport] = await drawer.evaluate((el) => [
      el.getBoundingClientRect().bottom,
      window.innerHeight,
    ])
    near(bottom, viewport, 1, "flush bottom")
  })

  await test("shows the swipe handle by default", async () => {
    eq(await drawer.locator(".drawer-handle").count(), 1)
  })

  await test("title and description are wired via aria", async () => {
    const [title, description] = await drawer.evaluate((el) => [
      document.getElementById(el.getAttribute("aria-labelledby"))?.textContent,
      document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    ])
    eq(title, "Move goal", "labelledby")
    eq(description, "Set your daily activity goal.", "describedby")
  })

  await test("backdrop click closes", async () => {
    await page.mouse.click(5, 5)
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("Escape closes", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("drag past a quarter of its size dismisses", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + box.height * 0.5, { steps: 10 })
    await page.mouse.up()
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("a short drag sets data-swiping, then springs back", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10
    // A tenth of the height (23px on the demo's drawer) over 200ms, about
    // 0.1 px/ms: under both the distance and the velocity thresholds on any engine. Driven by page.mouse, WebKit
    // delivered the same drag inside 21ms, a flick, and dismissed it.
    const dy = box.height * 0.1
    const midDrag = await timedDrag(x, y, [1, 2, 3, 4, 5].map((step) => [(dy * step) / 5, 40]), {
      beforeLift: () =>
        drawer.evaluate((el) => ({
          swiping: el.hasAttribute("data-swiping"),
          transform: getComputedStyle(el).transform,
        })),
    })
    eq(midDrag.swiping, true, "swiping")
    // "sprang back" is `transform: none`, which is equally true of a drawer the
    // drag never moved — so record that it was actually displaced first.
    eq(midDrag.transform !== "none", true, `precondition: the drag displaced the drawer (${midDrag.transform})`)
    eq(await drawer.getAttribute("data-state"), "open", "stays open")
    await settle(drawer)
    eq(await drawer.evaluate((el) => getComputedStyle(el).transform), "none", "sprang back")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("a drag starting on a button does not dismiss", async () => {
    await page.locator('button:has-text("Open up")').click()
    await page.waitForSelector('.drawer--up[data-state="open"]')
    const up = page.locator(".drawer--up")
    await settle(up)
    const box = await up.boundingBox()
    const submit = await up.locator('button:has-text("Submit")').boundingBox()
    const x = submit.x + submit.width / 2
    const y = submit.y + submit.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - box.height * 0.5, { steps: 10 })
    await page.mouse.up()
    eq(await up.getAttribute("data-state"), "open", "stays open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("direction variants anchor to their edges", async () => {
    for (const [direction, edge] of [
      ["up", "top"],
      ["left", "left"],
      ["right", "right"],
    ]) {
      await page.locator(`button:has-text("Open ${direction}")`).click()
      await page.waitForSelector(`.drawer--${direction}[data-state="open"]`)
      await settle(page.locator(`.drawer--${direction}`))
      const offset = await page.locator(`.drawer--${direction}`).evaluate((el, which) => {
        const rect = el.getBoundingClientRect()
        if (which === "top") return rect.top
        if (which === "left") return rect.left
        return window.innerWidth - rect.right
      }, edge)
      near(offset, 0, 1, `flush ${edge}`)
      await page.keyboard.press("Escape")
      await page.waitForSelector(".drawer", { state: "detached" })
    }
  })

  // ── Swipe velocity tests ──────────────────────────────────────────
  await test("fast short swipe (velocity) dismisses drawer", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10

    // 50px downward in 20ms (2.5 px/ms, above the 1.0 threshold) but under
    // 25% of the drawer's height (~58px), so only velocity can dismiss.
    await timedDrag(x, y, [[17, 6], [33, 6], [50, 6]])

    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("same distance dragged slowly keeps drawer open", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10

    // 50px downward over ~300ms (~0.17 px/ms, well below threshold)
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(x, y + i * 5, { steps: 1 })
      await page.waitForTimeout(30)
    }
    await page.mouse.up()

    await page.waitForTimeout(200)
    eq(await drawer.getAttribute("data-state"), "open", "stays open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("fast swipe in wrong direction keeps drawer open", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 40

    // 50px upward (wrong direction for down drawer) — fast
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 50, { steps: 3 })
    await page.mouse.up()

    await page.waitForTimeout(200)
    eq(await drawer.getAttribute("data-state"), "open", "stays open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("long slow drag ending in flick dismisses drawer", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10

    // Slow phase: 10px over 200ms, then a 300ms pause so those samples age
    // out of the 100ms velocity window. Flick: 30px more, lifted 20ms later
    // (1.5 px/ms), the gesture's 50px total under 25% of the drawer's height (~58px).
    await timedDrag(x, y, [[5, 100], [10, 100], [20, 300], [30, 6], [40, 6], [50, 6]])

    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("bottom drawer is viewport-anchored on a tall page", async () => {
    await page.evaluate(() => {
      const spacer = document.createElement("div")
      spacer.id = "t80-spacer"
      spacer.style.height = `${window.innerHeight * 2}px`
      document.body.appendChild(spacer)
    })
    const isTall = await page.evaluate(
      () => document.body.scrollHeight > window.innerHeight * 1.5
    )
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const isModal = await drawer.evaluate((el) => el.matches(":modal"))
    const [bottom, viewport] = await drawer.evaluate((el) => [
      el.getBoundingClientRect().bottom,
      window.innerHeight,
    ])
    // Clean up before asserting so later tests start clean on failure
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
    await page.evaluate(() => document.getElementById("t80-spacer")?.remove())
    eq(isTall, true, "precondition: page is taller than viewport")
    eq(isModal, true, "modal")
    near(bottom, viewport, 1, "flush bottom on tall page")
  })

  await test("held still before lift does not dismiss drawer", async () => {
    await page.locator('button:has-text("Open down")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10

    // Move 20px quickly, then hold still for 200ms (> 100ms window)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + 20, { steps: 2 })
    await page.waitForTimeout(200)
    await page.mouse.up()

    await page.waitForTimeout(200)
    eq(await drawer.getAttribute("data-state"), "open", "stays open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("dismissible={false} stays open on an outside press, and Escape still closes", async () => {
    await page.locator('button:has-text("Start sync")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    eq(await drawer.evaluate((el) => document.elementFromPoint(5, 5) === el), true, "precondition: (5, 5) hits the backdrop")
    await page.mouse.click(5, 5)
    await page.waitForTimeout(100)
    eq(await drawer.getAttribute("data-state"), "open", "stays open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await test("dismissible={false} still closes on a swipe", async () => {
    await page.locator('button:has-text("Start sync")').click()
    await page.waitForSelector('.drawer[data-state="open"]')
    await settle(drawer)
    const box = await drawer.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + 10
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + box.height * 0.5, { steps: 10 })
    await page.mouse.up()
    await page.waitForSelector(".drawer", { state: "detached" })
  })

  await cdp?.detach()

  await openRoute(page, baseUrl, "drawer")
  const mount = mounter({ page, repoRoot })

  await test("a drawer whose owner refuses the swipe comes back into view", async () => {
    await mount(["ui/drawer/drawer.jsx"], ({ h, kit, log }) => () =>
      h(kit.Drawer, { open: true, onOpenChange: (open) => log.push(open) },
        h(kit.DrawerContent, { id: "kept", "aria-label": "Kept", style: { height: 240 } }, "Unsaved")),
    async ({ log }) => {
      const top = () => page.locator("#kept").evaluate((el) => el.getBoundingClientRect().top)
      await page.waitForFunction(() => document.querySelector("#kept").getAnimations().length === 0)
      const before = await top()
      const box = await page.locator("#kept").boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + 40)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 10 })
      eq((await top()) > before + 60, true, "precondition: the swipe moved it")
      await page.mouse.up()
      await page.waitForFunction((top) => Math.abs(document.querySelector("#kept").getBoundingClientRect().top - top) < 1, before)
      eq(await log(), "[false]", "the owner was asked once")
      eq(await page.locator("#kept").getAttribute("data-state"), "open")
    })
  })

  await test("a canceled swipe ends even when the caller prevents the default", async () => {
    await mount(["ui/drawer/drawer.jsx"], ({ h, kit, probe }) => () =>
      h(kit.Drawer, { defaultOpen: true },
        h(kit.DrawerContent, {
          id: "held", "aria-label": "Held", style: { height: 240 },
          onPointerDown: (event) => { probe.pointerId = event.pointerId },
          onPointerCancel: (event) => event.preventDefault(),
        }, "Body")),
    async () => {
      await page.waitForFunction(() => document.querySelector("#held").getAnimations().length === 0)
      const box = await page.locator("#held").boundingBox()
      const x = box.x + box.width / 2
      const transform = () => page.locator("#held").evaluate((el) => el.style.transform)
      await page.mouse.move(x, box.y + 40)
      await page.mouse.down()
      await page.mouse.move(x, box.y + 90, { steps: 5 })
      eq((await transform()) !== "", true, "precondition: the swipe moved it")
      await page.evaluate(() => document.querySelector("#held").dispatchEvent(
        new PointerEvent("pointercancel", { pointerId: window.__probe.pointerId, bubbles: true })))
      const after = await transform()
      await page.mouse.up()
      eq(after, "", "the canceled swipe let go")
    })
  })

  await test("a drag inside a dialog nested in a drawer leaves the drawer where it is", async () => {
    await mount(["ui/drawer/drawer.jsx", "ui/dialog/dialog.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [inner, setInner] = React.useState(false)
      Object.assign(probe, { setInner })
      return h(kit.Drawer, { defaultOpen: true, onOpenChange: (open) => log.push(open) },
        h(kit.DrawerContent, { id: "around", "aria-label": "Around", style: { height: 240 } }, "Body",
          h(kit.Dialog, { open: inner, onOpenChange: setInner },
            h(kit.DialogContent, { id: "nested", "aria-label": "Nested" }, "Discard?"))))
    }, async ({ log }) => {
      const transform = () => page.locator("#around").evaluate((el) => el.style.transform)
      const drag = async (x, y) => {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x, y + 60, { steps: 6 })
        const moved = await transform()
        await page.mouse.move(x, y, { steps: 6 })
        await page.waitForTimeout(150)
        await page.mouse.up()
        return moved
      }
      const settled = (id) => page.waitForFunction((id) => document.querySelector(id + "[open]")?.getAnimations().length === 0, id)
      await settled("#around")
      await page.evaluate(() => window.__probe.setInner(true))
      await settled("#nested")
      const nested = await page.locator("#nested").boundingBox()
      eq(await drag(nested.x + nested.width / 2, nested.y + nested.height / 2), "", "the drawer did not follow")
      await page.evaluate(() => window.__probe.setInner(false))
      await page.waitForFunction(() => !document.querySelector("#nested[open]"))
      const around = await page.locator("#around").boundingBox()
      eq((await drag(around.x + around.width / 2, around.y + 40)) !== "", true, "its own drag still moves it")
      eq(await log(), "[]", "neither drag asked it to close")
    })
  })
}

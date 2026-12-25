import { firstFrame } from "./helpers/first-frame.mjs"
import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#hover-card`)
  const { armFirstFrame, expectFirstFrameInPlace } = firstFrame({ page, eq, near })
  const mount = mounter({ page, repoRoot })

  const waitOpen = () => page.waitForSelector(".hover-card:popover-open")
  const waitClosed = () =>
    page.waitForFunction(() => {
      const cards = document.querySelectorAll(".hover-card")
      return (
        cards.length > 0 &&
        [...cards].every(
          (el) => !el.matches(":popover-open") && el.dataset.state === "closed"
        )
      )
    })
  const cleanup = async () => {
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.activeElement?.blur())
    await waitClosed()
  }

  const trigger = page.locator('[data-pg="hover-card-trigger"]')

  await test("hover opens after openDelay, leave closes after closeDelay", async () => {
    // Demo trigger uses openDelay=100, closeDelay=100 for test speed. The
    // delays are read from timestamps taken in the page, so a slow round trip
    // from the test cannot pass for an early open or an early close.
    await page.evaluate(() => {
      const marks = (window.__hoverMarks = {})
      const listening = (window.__hoverMarksDone = new AbortController())
      const opts = { capture: true, signal: listening.signal }
      const onTrigger = (e) => e.target instanceof Element && e.target.closest('[data-pg="hover-card-trigger"]')
      document.addEventListener("pointerover", (e) => { if (onTrigger(e)) marks.enter ??= e.timeStamp }, opts)
      document.addEventListener("pointerout", (e) => { if (onTrigger(e) && marks.open) marks.leave ??= e.timeStamp }, opts)
      // beforetoggle fires inside showPopover/hidePopover, at the moment itself.
      document.addEventListener("beforetoggle", (e) => {
        if (!e.target.matches?.(".hover-card")) return
        if (e.newState === "open") marks.open ??= performance.now()
        else if (marks.leave) marks.close ??= performance.now()
      }, opts)
    })
    try {
      await trigger.hover()
      const el = await waitOpen()
      eq(await el.getAttribute("data-state"), "open", "data-state open")
      await page.mouse.move(0, 0)
      await waitClosed()

      const m = await page.evaluate(() => window.__hoverMarks)
      eq(
        [m.enter, m.open, m.leave, m.close].every((t) => typeof t === "number"),
        true,
        `precondition: enter, open, leave and close all recorded (${JSON.stringify(m)})`
      )
      eq(m.open - m.enter >= 99, true, `opened ${Math.round(m.open - m.enter)}ms after the pointer entered, not before the delay`)
      eq(m.close - m.leave >= 99, true, `closed ${Math.round(m.close - m.leave)}ms after the pointer left, not before the grace`)
    } finally {
      await page.evaluate(() => window.__hoverMarksDone.abort())
    }
  })

  await test("pointer moving into the content keeps it open", async () => {
    await trigger.hover()
    await waitOpen()

    // Move onto the open card — the pending close must be cancelled.
    await page.locator(".hover-card:popover-open").hover()
    await page.waitForTimeout(250) // > closeDelay (100)
    const count = await page.evaluate(
      () => document.querySelectorAll(".hover-card:popover-open").length
    )
    eq(count, 1, "stays open while pointer is over content")

    await cleanup()
  })

  await test("focus opens instantly, blur closes", async () => {
    await trigger.focus()
    await waitOpen()
    await page.evaluate(() => document.activeElement?.blur())
    await waitClosed()
  })

  await test("Escape closes", async () => {
    await trigger.hover()
    await waitOpen()
    await page.keyboard.press("Escape")
    await cleanup()
  })

  await test("touch pointer does not open", async () => {
    await page.evaluate(() => {
      const el = document.querySelector('[data-pg="hover-card-trigger"]')
      el.dispatchEvent(new PointerEvent("pointerenter", {
        bubbles: true, pointerType: "touch",
      }))
    })
    await page.waitForTimeout(250)
    const count = await page.evaluate(
      () => document.querySelectorAll(".hover-card:popover-open").length
    )
    eq(count, 0, "no hover card for touch")
    await page.evaluate(() => {
      const el = document.querySelector('[data-pg="hover-card-trigger"]')
      el.dispatchEvent(new PointerEvent("pointerleave", {
        bubbles: true, pointerType: "touch",
      }))
    })
  })

  const press = (pointerType) => trigger.dispatchEvent("pointerdown", { pointerType })
  const openCount = (on = page) => on.locator(".hover-card:popover-open").count()

  await test("the focus a touch press brings opens nothing, and the next focus opens", async () => {
    await trigger.focus()
    await waitOpen()
    await cleanup()

    await press("touch")
    await trigger.focus()
    await page.waitForTimeout(250)
    eq(await trigger.evaluate((el) => el === document.activeElement), true, "precondition: the trigger took focus")
    eq(await openCount(), 0, "nothing opened")

    await page.evaluate(() => document.activeElement.blur())
    await trigger.focus()
    await waitOpen()
    await cleanup()
  })

  await test("a touch press that moved no focus does not hold back a later keyboard focus", async () => {
    await press("touch")
    await page.keyboard.press("Shift")
    await trigger.focus()
    await waitOpen()
    await cleanup()
  })

  await test("the focus a pen press brings still opens, even after a touch", async () => {
    await press("touch")
    await press("pen")
    await trigger.focus()
    await waitOpen()
    await cleanup()
  })

  await test("a tap on a touch screen activates the trigger and opens nothing", async () => {
    const context = await page.context().browser().newContext({ hasTouch: true })
    try {
      const phone = await context.newPage()
      await phone.goto(`${baseUrl}/#hover-card`)
      const tapped = phone.locator('[data-pg="hover-card-trigger"]')
      await tapped.evaluate((el) => el.addEventListener("click", () => (window.__tapped = true)))
      await tapped.tap()
      await phone.waitForFunction(() => window.__tapped)
      await phone.waitForTimeout(250)
      eq(await openCount(phone), 0, "nothing opened")
    } finally {
      await context.close()
    }
  })

  await test("a caller's onPointerDown runs, and its tap still opens nothing", async () => {
    await mount(["ui/hover-card/hover-card.jsx"], ({ h, kit, log }) => () =>
      h(kit.HoverCard, null,
        h(kit.HoverCardTrigger, { as: "button", id: "own", onPointerDown: (event) => log.push(event.pointerType) }, "Own"),
        h(kit.HoverCardContent, null, "Info")),
    async ({ at, log }) => {
      await at("#own").dispatchEvent("pointerdown", { pointerType: "touch" })
      await at("#own").focus()
      await page.waitForTimeout(250)
      eq(await log(), '["touch"]', "the handler ran")
      eq(await openCount(), 0, "nothing opened")
    })
  })

  await test("closed content is gone, whatever display its author sets", async () => {
    await mount(["ui/hover-card/hover-card.jsx"], ({ h, kit }) => () =>
      [["class", { className: "probe-grid" }], ["style", { style: { display: "grid" } }]].map(([id, look]) =>
        h("div", { key: id }, h("style", null, ".hover-card.probe-grid { display: grid }"),
          h(kit.HoverCard, null,
            h(kit.HoverCardTrigger, { as: "button", id: `${id}-trigger` }, "Open"),
            h(kit.HoverCardContent, { "data-look": id, ...look }, "Info")))),
    async ({ at }) => {
      for (const id of ["class", "style"]) {
        const reads = (display) =>
          page.waitForFunction(([id, display]) =>
            getComputedStyle(document.querySelector(`#probe [data-look="${id}"]`)).display === display, [id, display], { timeout: 5000 })
        await reads("none")
        await at(`#${id}-trigger`).focus()
        await reads("grid")
        await page.keyboard.press("Escape")
        await reads("none")
      }
    })
  })

  await test("a caller's className joins the trigger's own", async () => {
    await mount(["ui/hover-card/hover-card.jsx"], ({ h, kit }) => () =>
      h(kit.HoverCard, null, h(kit.HoverCardTrigger, { className: "mine", href: "#" }, "Ada")),
    async ({ at }) => {
      eq(await at("a").getAttribute("class"), "hover-card-trigger mine")
    })
  })

  await test("trigger defaults to an anchor with data-state", async () => {
    const tag = await trigger.evaluate((el) => el.tagName)
    eq(tag, "A", "renders <a> by default")
    eq(await trigger.getAttribute("data-state"), "closed", "data-state closed")
  })

  await test("content is anchored below the trigger", async () => {
    await trigger.hover()
    const card = await waitOpen()
    eq(await card.getAttribute("data-side"), "bottom", "data-side is bottom")
    eq(await card.getAttribute("data-align"), "center", "data-align is center")
    const triggerBox = await trigger.boundingBox()
    const cardBox = await page.locator(".hover-card:popover-open").boundingBox()
    eq(cardBox.y > triggerBox.y, true, "card is below the trigger")
    await cleanup()
  })

  await test("controlled open/onOpenChange", async () => {
    const readout = page.locator('[data-pg="controlled-hover-card-state"]')
    eq(await readout.textContent(), "closed", "initially closed")

    const ctrlTrigger = page.locator('[data-pg="controlled-hover-trigger"]')
    await ctrlTrigger.hover()
    await waitOpen()
    eq(await readout.textContent(), "open", "state says open")

    await page.mouse.move(0, 0)
    await waitClosed()
    eq(await readout.textContent(), "closed", "state says closed after leave")
  })

  await test("first frame is already in place: shown before it is positioned", async () => {
    await armFirstFrame(".hover-card")
    await trigger.hover()
    await expectFirstFrameInPlace(".hover-card")
    await cleanup()
  })
}

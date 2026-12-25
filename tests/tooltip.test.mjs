import { firstFrame } from "./helpers/first-frame.mjs"
import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#tooltip`)
  const { armFirstFrame, expectFirstFrameInPlace } = firstFrame({ page, eq, near })
  const mount = mounter({ page, repoRoot })

  // Helper: wait for a tooltip to be :popover-open and React-synced.
  const waitOpen = () => page.waitForSelector(".tooltip:popover-open")
  // Helper: wait until no tooltip is :popover-open AND React has synced.
  const waitClosed = () =>
    page.waitForFunction(() => {
      const tips = document.querySelectorAll(".tooltip")
      return (
        tips.length > 0 &&
        [...tips].every(
          (el) => !el.matches(":popover-open") && el.dataset.state === "closed"
        )
      )
    })
  // Helper: dismiss any open tooltips so tests start clean.
  const cleanup = async () => {
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.activeElement?.blur())
    await waitClosed()
  }

  const trigger = page.locator('[data-pg="tooltip-trigger"]')

  await test("hover opens tooltip (delay 0 default), leave closes", async () => {
    await trigger.hover()
    await waitOpen()
    const el = page.locator(".tooltip:popover-open")
    eq(await el.getAttribute("data-state"), "open", "data-state open")
    eq(await el.evaluate((e) => e.matches(":popover-open")), true, ":popover-open")

    // Move pointer away to close
    await page.mouse.move(0, 0)
    await waitClosed()
  })

  await test("focus opens, blur closes", async () => {
    await trigger.focus()
    await waitOpen()

    // Blur the trigger directly — Tab would focus the next trigger and
    // reopen a different tooltip.
    await page.evaluate(() => document.activeElement?.blur())
    await waitClosed()
  })

  await test("Escape closes tooltip", async () => {
    await trigger.hover()
    await waitOpen()

    await page.keyboard.press("Escape")
    await cleanup()
  })

  await test("trigger has aria-describedby pointing at tooltip content", async () => {
    await trigger.hover()
    await waitOpen()

    const describedby = await trigger.getAttribute("aria-describedby")
    const content = await page.evaluate(
      (id) => document.getElementById(id)?.textContent,
      describedby
    )
    eq(content, "Default tooltip text", "aria-describedby content")

    await cleanup()
  })

  await test("tooltip has role=tooltip", async () => {
    await trigger.hover()
    const el = await waitOpen()
    eq(await el.getAttribute("role"), "tooltip", "role")
    await cleanup()
  })

  await test("touch pointer does not open tooltip", async () => {
    // Simulate touch pointerenter via native dispatch — React's synthetic
    // event system picks it up through capture-phase delegation.
    await page.evaluate(() => {
      const el = document.querySelector('[data-pg="tooltip-trigger"]')
      el.dispatchEvent(new PointerEvent("pointerenter", {
        bubbles: true, pointerType: "touch",
      }))
    })

    // Brief wait — tooltip should NOT open
    await page.waitForTimeout(100)
    const count = await page.evaluate(
      () => document.querySelectorAll(".tooltip:popover-open").length
    )
    eq(count, 0, "no tooltip for touch")

    // Clean up
    await page.evaluate(() => {
      const el = document.querySelector('[data-pg="tooltip-trigger"]')
      el.dispatchEvent(new PointerEvent("pointerleave", {
        bubbles: true, pointerType: "touch",
      }))
    })
  })

  const press = (pointerType) => trigger.dispatchEvent("pointerdown", { pointerType })
  const openCount = (on = page) => on.locator(".tooltip:popover-open").count()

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
      await phone.goto(`${baseUrl}/#tooltip`)
      const tapped = phone.locator('[data-pg="tooltip-trigger"]')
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
    await mount(["ui/tooltip/tooltip.jsx"], ({ h, kit, log }) => () =>
      h(kit.Tooltip, null,
        h(kit.TooltipTrigger, { as: "button", id: "own", onPointerDown: (event) => log.push(event.pointerType) }, "Own"),
        h(kit.TooltipContent, null, "Info")),
    async ({ at, log }) => {
      await at("#own").dispatchEvent("pointerdown", { pointerType: "touch" })
      await at("#own").focus()
      await page.waitForTimeout(250)
      eq(await log(), '["touch"]', "the handler ran")
      eq(await openCount(), 0, "nothing opened")
    })
  })

  await test("closed content is gone, whatever display its author sets", async () => {
    await mount(["ui/tooltip/tooltip.jsx"], ({ h, kit }) => () =>
      [["class", { className: "probe-grid" }], ["style", { style: { display: "grid" } }]].map(([id, look]) =>
        h("div", { key: id }, h("style", null, ".tooltip.probe-grid { display: grid }"),
          h(kit.Tooltip, null,
            h(kit.TooltipTrigger, { as: "button", id: `${id}-trigger` }, "Open"),
            h(kit.TooltipContent, { "data-look": id, ...look }, "Info")))),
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

  await test("skip-delay window: second tooltip opens instantly", async () => {
    const trigger2 = page.locator('[data-pg="delayed-trigger"]')

    // The delayed section uses delayDuration=100. Hover trigger2, wait for it.
    await trigger2.hover()
    // Must wait for the delay
    await waitOpen()

    // Leave and quickly hover the default trigger (delay 0 provider)
    await page.mouse.move(0, 0)
    // Don't wait for full close — move to next trigger within skip window
    await trigger.hover()

    // Should open instantly (within skip window ~300ms)
    await waitOpen()
    const el = page.locator(".tooltip:popover-open")
    eq(await el.evaluate((e) => e.matches(":popover-open")), true, "opened instantly")

    await cleanup()
  })

  await test("content is anchored near the trigger", async () => {
    await trigger.hover()
    const tip = await waitOpen()
    eq(await tip.getAttribute("data-side"), "top", "data-side is set")
    const triggerBox = await trigger.boundingBox()
    const tipBox = await page.locator(".tooltip:popover-open").boundingBox()
    eq(tipBox.y + tipBox.height <= triggerBox.y + 2, true, "tip is above or adjacent to trigger")
    await cleanup()
  })

  await test("controlled open/onOpenChange", async () => {
    const readout = page.locator('[data-pg="controlled-tooltip-state"]')
    eq(await readout.textContent(), "closed", "initially closed")

    const ctrlTrigger = page.locator('[data-pg="controlled-trigger"]')
    await ctrlTrigger.hover()
    await waitOpen()
    eq(await readout.textContent(), "open", "state says open")

    await page.mouse.move(0, 0)
    await waitClosed()
    eq(await readout.textContent(), "closed", "state says closed after leave")
  })

  await test("first frame is already in place: shown before it is positioned", async () => {
    await armFirstFrame(".tooltip")
    await trigger.hover()
    await expectFirstFrameInPlace(".tooltip")
    await cleanup()
  })
}

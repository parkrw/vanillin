import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#sheet`)

  const sheet = page.locator(".sheet")

  // Safari does not focus a clicked button, so the dialog opens while <body>
  // holds focus. element.click() opens it the same way in Chrome.
  const clickWithBodyFocused = (button) =>
    button.evaluate((el) => {
      document.activeElement?.blur()
      const bodyHeld = document.activeElement === document.body
      let focused = false
      const onFocus = () => { focused = true }
      el.addEventListener("focus", onFocus)
      el.click()
      el.removeEventListener("focus", onFocus)
      return { bodyHeld, focused }
    })
  const focusNow = () =>
    page.evaluate(() => ({
      onBody: document.activeElement === document.body,
      text: document.activeElement?.textContent.trim() ?? null,
    }))

  const settle = (locator) =>
    locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

  await test("opens flush to the right edge by default", async () => {
    await page.locator('button:has-text("Open right")').click()
    await page.waitForSelector('.sheet[data-state="open"]')
    await settle(sheet)
    eq(await sheet.evaluate((el) => el.classList.contains("sheet--right")), true)
    eq(await sheet.evaluate((el) => el.matches(":modal")), true, "modal")
    const [right, viewport] = await sheet.evaluate((el) => [
      el.getBoundingClientRect().right,
      window.innerWidth,
    ])
    near(right, viewport, 1, "flush right")
  })

  await test("title and description are wired via aria", async () => {
    const [title, description] = await sheet.evaluate((el) => [
      document.getElementById(el.getAttribute("aria-labelledby"))?.textContent,
      document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    ])
    eq(title, "Edit profile", "labelledby")
    eq(description, "Make changes to your profile here.", "describedby")
  })

  await test("the X button closes", async () => {
    await sheet.locator(".dialog-close").click()
    await page.waitForSelector(".sheet", { state: "detached" })
  })

  await test("backdrop click closes", async () => {
    await page.locator('button:has-text("Open right")').click()
    await page.waitForSelector('.sheet[data-state="open"]')
    await page.mouse.click(5, 5)
    await page.waitForSelector(".sheet", { state: "detached" })
  })

  await test("side variants anchor to their edges", async () => {
    for (const side of ["left", "top", "bottom"]) {
      await page.locator(`button:has-text("Open ${side}")`).click()
      await page.waitForSelector(`.sheet--${side}[data-state="open"]`)
      await settle(page.locator(`.sheet--${side}`))
      const offset = await page.locator(`.sheet--${side}`).evaluate((el, which) => {
        const rect = el.getBoundingClientRect()
        if (which === "left") return rect.left
        if (which === "top") return rect.top
        return window.innerHeight - rect.bottom
      }, side)
      near(offset, 0, 1, `flush ${side}`)
      await page.keyboard.press("Escape")
      await page.waitForSelector(".sheet", { state: "detached" })
    }
  })

  for (const [how, close] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["the X button", () => sheet.locator(".dialog-close").click()],
  ]) {
    await test(`${how} returns focus to the trigger when opening left focus on <body>`, async () => {
      const opened = await clickWithBodyFocused(page.locator('button:has-text("Open right")'))
      await page.waitForSelector('.sheet[data-state="open"]')
      eq(opened.bodyHeld, true, "precondition: <body> held focus as it opened")
      eq(opened.focused, false, "precondition: the click did not focus the trigger")
      await close()
      await page.waitForSelector(".sheet", { state: "detached" })
      // Focus returns in an effect cleanup, which can run a task after the overlay leaves the page.
      await page.waitForFunction(() => document.activeElement !== document.body).catch(() => {})
      const after = await focusNow()
      eq(after.onBody, false, "focus did not drop to <body>")
      eq(after.text, "Open right", "focus returned to the trigger")
    })
  }

  await test("a right sheet keeps its 20rem width and slide on a fresh load", async () => {
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#sheet`)
    await page.locator('button:has-text("Open right")').click()
    await page.waitForSelector('.sheet[data-state="open"]')
    const look = await sheet.evaluate((el) => {
      const { width, animationName } = getComputedStyle(el)
      return `${width} ${animationName}`
    })
    await page.keyboard.press("Escape")
    await page.waitForSelector(".sheet", { state: "detached" })
    eq(look, "320px sheet-in-right")
  })

  const mount = mounter({ page, repoRoot })
  for (const dir of ["rtl", "ltr"]) {
    await test(`${dir}: each side names a physical edge, and the sheet enters from beyond it`, async () => {
      for (const side of ["right", "left", "top", "bottom"]) {
        const define = `({ h, kit }) => () => h("div", { dir: "${dir}", style: { "--motion-fast": "30s" } },
          h(kit.Sheet, { defaultOpen: true }, h(kit.SheetContent, { id: "edge", side: "${side}", "aria-label": "Edge" }, "Body")))`
        await mount(["ui/sheet/sheet.jsx"], { toString: () => define }, async () => {
          await page.waitForSelector("#edge:modal")
          const seen = await page.locator("#edge").evaluate((el) => {
            const gaps = () => {
              const rect = el.getBoundingClientRect()
              return { left: rect.left, right: innerWidth - rect.right, top: rect.top, bottom: innerHeight - rect.bottom }
            }
            const slide = el.getAnimations().find((animation) => animation.animationName?.startsWith("sheet-in"))
            slide.pause()
            slide.currentTime = 0
            const first = gaps()
            slide.finish()
            const { width, height } = el.getBoundingClientRect()
            return { direction: getComputedStyle(el).direction, first, rest: gaps(), width, height }
          })
          eq(seen.direction, dir, "precondition: direction")
          near(seen.rest[side], 0, 1, `${side}: rests on its edge`)
          near(seen.first[side], -(side === "left" || side === "right" ? seen.width : seen.height), 1, `${side}: first frame is past its edge`)
          if (side === "left" || side === "right") near(seen.width, 320, 1, `${side}: width`)
          else near(seen.rest.left + seen.rest.right, 0, 1, `${side}: spans the viewport`)
        })
      }
    })
  }
}

export default async function run({ page, baseUrl, test, eq }) {
  // Every visible element inside a preview card: does it scroll sideways, or
  // reach past its card's padding edge? Screen-reader-only text (a 1px box) is
  // clipped on purpose and skipped.
  const overflowsInCards = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".pg-ss-card")].flatMap((card, index) => {
        const cardStyle = getComputedStyle(card)
        const innerRight = card.getBoundingClientRect().right - parseFloat(cardStyle.borderRightWidth) - parseFloat(cardStyle.paddingRight)
        return [...card.querySelectorAll("*")].flatMap((el) => {
          const style = getComputedStyle(el)
          const rect = el.getBoundingClientRect()
          if (rect.width <= 1 || style.visibility === "hidden") return []
          const scrolls = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1
          const pastEdge = rect.right > innerRight + 1
          if (!scrolls && !pastEdge) return []
          const name = `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ")[0]}`
          return [`card ${index} ${name} scroll +${el.scrollWidth - el.clientWidth} edge +${Math.round(rect.right - innerRight)}`]
        })
      }),
    )

  const createRadius = () =>
    page.locator(".pg-ss-actions .btn").last().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)
  // The fill transitions to a new brand; read it once it has arrived.
  const createFill = () =>
    page.locator(".pg-ss-actions .btn").last().evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
      return getComputedStyle(el).backgroundColor
    })

  for (const scheme of ["light", "dark"]) {
    await test(`${scheme}: no preview card clips a control at radius 20, any density, 1024-1440px`, async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.emulateMedia({ colorScheme: scheme })
      // The site reads the scheme once, at load; a same-hash goto would not reload it.
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/#home`)
      await page.locator(".pg-ss-card").first().waitFor()
      eq(await page.evaluate(() => document.documentElement.classList.contains("dark")), scheme === "dark", "site follows the scheme")

      const before = await createRadius()
      await page.locator('.pg-ss-controls [role="slider"]').focus()
      await page.keyboard.press("End")
      eq(await page.locator(".pg-ss-controls .pg-hd-num").textContent(), "20px", "radius readout")
      const after = await createRadius()
      eq(after !== before, true, `Create button radius ${before} -> ${after}`)

      const found = []
      for (const width of [1024, 1100, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        for (const density of ["Compact", "Comfy", "Roomy"]) {
          await page.locator('.pg-ss-controls [role="radiogroup"][aria-label="Density"]').getByText(density, { exact: true }).click()
          // The chart re-measures its container after a resize; let it settle.
          await page.waitForTimeout(300)
          let lines = await overflowsInCards()
          for (let i = 0; i < 20 && lines.length; i++) {
            await page.waitForTimeout(100)
            lines = await overflowsInCards()
          }
          for (const line of lines) found.push(`${width} ${density}: ${line}`)
        }
      }
      eq(found.length, 0, found.slice(0, 5).join(" | "))
    })
  }

  await test("each brand swatch is the only one pressed, repaints the preview, and writes a config van build accepts", async () => {
    const { validate } = await import(new URL("../scripts/config-schema.mjs", import.meta.url))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${baseUrl}/#home`)
    await page.locator(".pg-ss-swatch").first().waitFor()
    await page.locator('.pg-ss-controls [role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()

    const swatches = page.locator(".pg-ss-swatch")
    const names = await swatches.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))
    eq(names.length > 1, true, `precondition: swatches ${names.join(",")}`)
    const fills = new Set()
    for (const name of names) {
      await swatches.and(page.locator(`[aria-label="${name}"]`)).click()
      const pressed = await swatches.evaluateAll((els) => els.filter((el) => el.getAttribute("aria-pressed") === "true").map((el) => el.getAttribute("aria-label")))
      eq(pressed.join(","), name, `${name}: pressed swatches`)
      fills.add(await createFill())

      const config = JSON.parse(await page.locator(".pg-ss-file + .pg-code-block pre").textContent())
      const result = validate(config)
      eq(result.errors.join("; "), "", `${name}: van.config.json errors`)
      eq("brand" in config.theme, name !== "Ink", `${name}: theme.brand present`)
      eq(config.theme.density, "spacious", `${name}: density follows the radios`)
    }
    eq(fills.size, names.length, `each brand paints its own primary: ${[...fills].join(" | ")}`)
  })

  await page.setViewportSize({ width: 1280, height: 720 })
}

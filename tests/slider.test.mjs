export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#slider`)
  await page.waitForSelector(".slider")

  const thumb = (label) => page.locator(`.slider[aria-label="${label}"] .slider-thumb`)
  const now = async (loc) => Number(await loc.getAttribute("aria-valuenow"))
  const clickAt = async (label, ratioX, ratioY = 0.5) => {
    await page.locator(`.slider[aria-label="${label}"]`).scrollIntoViewIfNeeded()
    const box = await page.locator(`.slider[aria-label="${label}"]`).boundingBox()
    await page.mouse.click(box.x + box.width * ratioX, box.y + box.height * ratioY)
  }

  await test("thumb aria", async () => {
    const t = thumb("Default")
    eq(await t.getAttribute("role"), "slider")
    eq(await t.getAttribute("aria-valuemin"), "0")
    eq(await t.getAttribute("aria-valuemax"), "100")
    eq(await t.getAttribute("aria-valuenow"), "33")
    eq(await t.getAttribute("aria-orientation"), "horizontal")
    eq(await t.getAttribute("tabindex"), "0")
  })

  await test("each thumb is named by the slider's aria-label", async () => {
    eq(await page.getByRole("slider", { name: "Default", exact: true }).count(), 1, "single thumb")
    eq(await page.getByRole("slider", { name: "Range minimum", exact: true }).getAttribute("aria-valuenow"), "25")
    eq(await page.getByRole("slider", { name: "Range maximum", exact: true }).getAttribute("aria-valuenow"), "75")
    eq(await page.locator('.slider[aria-label="Range"]').count(), 1, "root keeps aria-label")
  })

  await test("aria-labelledby names each thumb", async () => {
    eq(await page.getByRole("slider", { name: "Zoom", exact: true }).getAttribute("aria-valuenow"), "50")
    eq(await page.getByRole("slider", { name: "Price minimum", exact: true }).getAttribute("aria-valuenow"), "20")
    eq(await page.getByRole("slider", { name: "Price maximum", exact: true }).getAttribute("aria-valuenow"), "80")
  })

  await test("arrow keys", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("ArrowRight")
    eq(await now(t), 34, "ArrowRight")
    await page.keyboard.press("ArrowUp")
    eq(await now(t), 35, "ArrowUp")
    await page.keyboard.press("ArrowLeft")
    await page.keyboard.press("ArrowDown")
    eq(await now(t), 33, "ArrowLeft+ArrowDown")
  })

  await test("Shift+Arrow = 10 steps, PageUp/PageDown", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("Shift+ArrowRight")
    eq(await now(t), 43, "Shift+ArrowRight")
    await page.keyboard.press("PageDown")
    eq(await now(t), 33, "PageDown")
  })

  await test("Home/End clamp to min/max", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("End")
    eq(await now(t), 100, "End")
    await page.keyboard.press("ArrowRight")
    eq(await now(t), 100, "clamped at max")
    await page.keyboard.press("Home")
    eq(await now(t), 0, "Home")
    await page.keyboard.press("ArrowLeft")
    eq(await now(t), 0, "clamped at min")
  })

  await test("pointer click jumps nearest thumb", async () => {
    await clickAt("Default", 0.8)
    near(await now(thumb("Default")), 80, 2)
  })

  await test("pointer drag updates continuously", async () => {
    const box = await page.locator('.slider[aria-label="Default"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.8, y)
    await page.mouse.down()
    near(await now(thumb("Default")), 80, 2, "the press sets the value")
    await page.mouse.move(box.x + box.width * 0.3, y, { steps: 5 })
    // React renders a pointermove at continuous priority, in a task after the
    // event, so the last move's value can land after mouse.move resolves.
    await page
      .waitForFunction(
        () => {
          const value = document.querySelector('.slider[aria-label="Default"] .slider-thumb').getAttribute("aria-valuenow")
          return Math.abs(Number(value) - 30) <= 2
        },
        null,
        { timeout: 2000 }
      )
      .catch(() => {})
    const during = await now(thumb("Default"))
    await page.mouse.up()
    near(during, 30, 2, "mid-drag value")
  })

  await test("range thumbs clamp at each other", async () => {
    const thumbs = page.locator('.slider[aria-label="Range"] .slider-thumb')
    await thumbs.nth(1).focus()
    await page.keyboard.press("Home")
    eq(await now(thumbs.nth(1)), 25, "upper clamped to lower")
    await thumbs.nth(0).focus()
    await page.keyboard.press("End")
    eq(await now(thumbs.nth(0)), 25, "lower clamped to upper")
  })

  await test("range drag picks nearest thumb", async () => {
    await page.reload()
    await page.waitForSelector(".slider")
    await clickAt("Range", 0.9)
    const thumbs = page.locator('.slider[aria-label="Range"] .slider-thumb')
    eq(await now(thumbs.nth(0)), 25, "lower unchanged")
    near(await now(thumbs.nth(1)), 90, 2, "upper follows click")
  })

  const renderProbe = (id, sliders) =>
    page.evaluate(
      async ({ sliderUrl, id, sliders }) => {
        const reactModule = await import("/@id/react")
        const createElement = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { Slider } = await import(sliderUrl)
        const host = document.createElement("div")
        host.id = id
        host.style.cssText = "width: 200px; display: grid; gap: 2rem; padding-block: 1rem"
        document.body.appendChild(host)
        createRoot(host).render(
          sliders.map(([label, defaultValue]) => createElement(Slider, { key: label, defaultValue, "aria-label": label })),
        )
        await new Promise((resolve) => setTimeout(resolve, 50))
      },
      { sliderUrl: `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.jsx`, id, sliders },
    )
  const ends = (label) => [
    page.getByRole("slider", { name: `${label} minimum`, exact: true }),
    page.getByRole("slider", { name: `${label} maximum`, exact: true }),
  ]
  const drag = async (label, fromX, toX) => {
    await page.locator(`.slider[aria-label="${label}"]`).scrollIntoViewIfNeeded()
    const box = await page.locator(`.slider[aria-label="${label}"]`).boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * fromX, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * toX, y, { steps: 8 })
    // React renders a pointermove in a task after the event; wait for the last move's value.
    await page
      .waitForFunction(
        ({ label, target }) =>
          [...document.querySelectorAll(`.slider[aria-label="${label}"] .slider-thumb`)].some(
            (thumb) => Math.abs(Number(thumb.getAttribute("aria-valuenow")) - target) <= 2,
          ),
        { label, target: toX * 100 },
        { timeout: 2000 },
      )
      .catch(() => {})
    await page.mouse.up()
  }

  await test("a drag pulls stacked thumbs apart in either direction", async () => {
    await renderProbe("stack-probe", [["Stack up", [50, 50]], ["Stack down", [50, 50]], ["Stack click", [50, 50]], ["Stack click below", [50, 50]], ["Meet", [25, 75]], ["Meet down", [25, 75]]])
    const [upMin, upMax] = ends("Stack up")
    eq(await now(upMin), 50, "minimum starts stacked")
    eq(await now(upMax), 50, "maximum starts stacked")
    await drag("Stack up", 0.5, 0.8)
    eq(await now(upMin), 50, "minimum stays")
    near(await now(upMax), 80, 2, "maximum follows the pointer up")
    const [downMin, downMax] = ends("Stack down")
    await drag("Stack down", 0.5, 0.2)
    near(await now(downMin), 20, 2, "minimum follows the pointer down")
    eq(await now(downMax), 50, "maximum stays")
  })

  await test("a click above stacked thumbs moves the upper one, below them the lower one", async () => {
    await clickAt("Stack click", 0.9)
    const [min, max] = ends("Stack click")
    eq(await now(min), 50, "minimum stays")
    near(await now(max), 90, 2, "maximum jumps")
    await clickAt("Stack click below", 0.1)
    const [lowMin, lowMax] = ends("Stack click below")
    near(await now(lowMin), 10, 2, "minimum jumps")
    eq(await now(lowMax), 50, "maximum stays")
  })

  await test("a thumb dragged into the other hands the drag over", async () => {
    await drag("Meet", 0.25, 0.9)
    const [min, max] = ends("Meet")
    eq(await now(min), 75, "minimum stops at the maximum")
    near(await now(max), 90, 2, "maximum carries on")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Meet maximum", "focus follows the moving thumb")
  })

  await test("a single move past the other thumb hands the drag over", async () => {
    await renderProbe("flick-probe", [["Flick", [25, 75]]])
    const [min, max] = ends("Flick")
    eq(await now(min), 25, "minimum starts at 25")
    eq(await now(max), 75, "maximum starts at 75")
    await page.locator('.slider[aria-label="Flick"]').scrollIntoViewIfNeeded()
    const box = await page.locator('.slider[aria-label="Flick"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.25, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.9, y)
    await page.waitForTimeout(100)
    await page.mouse.up()
    eq(await now(min), 75, "minimum stops at the maximum")
    near(await now(max), 90, 2, "maximum takes the rest of the move")
  })

  await test("a single move past two thumbs hands the drag to the last", async () => {
    await renderProbe("flick3-probe", [["Flick three", [25, 50, 75]]])
    const thumbs = [1, 2, 3].map((n) => page.getByRole("slider", { name: `Flick three ${n} of 3`, exact: true }))
    eq(await now(thumbs[0]), 25, "first starts at 25")
    eq(await now(thumbs[2]), 75, "third starts at 75")
    await page.locator('.slider[aria-label="Flick three"]').scrollIntoViewIfNeeded()
    const box = await page.locator('.slider[aria-label="Flick three"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.25, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.9, y)
    await page.waitForTimeout(100)
    await page.mouse.up()
    eq(await now(thumbs[0]), 50, "first stops at the second")
    eq(await now(thumbs[1]), 75, "second stops at the third")
    near(await now(thumbs[2]), 90, 2, "third takes the rest of the move")
  })

  await test("the upper thumb dragged into the lower hands the drag down", async () => {
    await drag("Meet down", 0.75, 0.1)
    const [min, max] = ends("Meet down")
    near(await now(min), 10, 2, "minimum carries on down")
    eq(await now(max), 25, "maximum stops at the minimum")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Meet down minimum", "focus follows the moving thumb")
  })

  await test("controlled demo updates output", async () => {
    await thumb("Volume").focus()
    await page.keyboard.press("ArrowRight")
    const text = await page
      .locator(".pg-section", { hasText: "Controlled" })
      .locator("span")
      .last()
      .textContent()
    eq(text, "51")
  })

  await test("onValueCommit fires on pointerup and keydown", async () => {
    await page.evaluate(async (sliderUrl) => {
      const reactModule = await import("/@id/react")
      const createElement = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Slider } = await import(sliderUrl)
      const host = document.createElement("div")
      host.style.width = "200px"
      document.body.appendChild(host)
      window.__commitLog = []
      createRoot(host).render(
        createElement(Slider, {
          defaultValue: [50],
          "aria-label": "commit-probe",
          onValueCommit: (v) => window.__commitLog.push(v),
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.jsx`)
    await thumb("commit-probe").focus()
    await page.keyboard.press("ArrowRight")
    await clickAt("commit-probe", 0.25)
    const log = await page.evaluate(() => window.__commitLog)
    eq(log.length, 2, "commit count")
    eq(log[0][0], 51, "keyboard commit value")
  })

  await test("three thumbs are named by position", async () => {
    await page.evaluate(async (sliderUrl) => {
      const reactModule = await import("/@id/react")
      const createElement = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Slider } = await import(sliderUrl)
      const host = document.createElement("div")
      host.id = "three-thumb-probe"
      document.body.appendChild(host)
      createRoot(host).render([
        createElement(Slider, { key: "bare", defaultValue: [10, 50, 90] }),
        createElement(Slider, { key: "gain", defaultValue: [20, 40, 60], "aria-label": "Gain" }),
      ])
      await new Promise((resolve) => setTimeout(resolve, 50))
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.jsx`)
    const probe = page.locator("#three-thumb-probe")
    eq(await probe.getByRole("slider").count(), 6, "two three-thumb sliders render")
    eq(await probe.getByRole("slider", { name: "1 of 3", exact: true }).getAttribute("aria-valuenow"), "10")
    eq(await probe.getByRole("slider", { name: "3 of 3", exact: true }).getAttribute("aria-valuenow"), "90")
    eq(await probe.getByRole("slider", { name: "Gain 2 of 3", exact: true }).getAttribute("aria-valuenow"), "40")
  })

  await test("step snapping", async () => {
    await clickAt("Step 10", 0.44)
    const value = await now(thumb("Step 10"))
    eq(value % 10, 0, "multiple of step")
  })

  await test("disabled ignores pointer and keys", async () => {
    eq(await page.locator('.slider[aria-label="Disabled"]').getAttribute("data-disabled"), "")
    eq(await thumb("Disabled").getAttribute("tabindex"), null, "not tabbable")
    await clickAt("Disabled", 0.1)
    eq(await now(thumb("Disabled")), 60, "value unchanged")
  })

  await test("vertical orientation + keys", async () => {
    const t = thumb("Vertical")
    await t.focus()
    await page.keyboard.press("ArrowUp")
    eq(await now(t), 31, "ArrowUp increments")
    await page.keyboard.press("ArrowDown")
    eq(await now(t), 30, "ArrowDown decrements")
    await clickAt("Vertical", 0.5, 0.2)
    near(await now(t), 80, 3, "click near top")
  })

  await test("thumb position stays in track bounds", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("Home")
    const rootBox = await page.locator('.slider[aria-label="Default"]').boundingBox()
    let tb = await t.boundingBox()
    if (tb.x < rootBox.x - 0.5) throw new Error(`thumb overflows left: ${tb.x} < ${rootBox.x}`)
    await page.keyboard.press("End")
    tb = await t.boundingBox()
    if (tb.x + tb.width > rootBox.x + rootBox.width + 0.5)
      throw new Error("thumb overflows right")
  })
}

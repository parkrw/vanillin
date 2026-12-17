import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  await openRoute(page, baseUrl, "step-progress")

  const read = (selector) =>
    page.locator(selector).first().evaluate((root) => {
      const bar = root.querySelector('[role="progressbar"]')
      const spinner = root.querySelector(".spinner")
      const t = bar.getBoundingClientRect()
      const i = bar.firstElementChild.getBoundingClientRect()
      const visible = Math.max(0, Math.min(t.right, i.right) - Math.max(t.left, i.left))
      return {
        state: root.dataset.state,
        name: bar.getAttribute("aria-label"),
        now: bar.getAttribute("aria-valuenow"),
        text: bar.getAttribute("aria-valuetext"),
        busy: bar.getAttribute("aria-busy"),
        spinner: spinner ? spinner.getAttribute("aria-hidden") : null,
        ratio: visible / t.width,
        startGap: i.left - t.left,
        endGap: t.right - Math.min(t.right, i.right),
      }
    })
  const bar = (label) => `.step-progress:has(> [aria-label="${label}"])`

  await test("a live run spins beside its bar and reads its step of its steps", async () => {
    const r = await read('[data-pg="sp-live"] .step-progress')
    eq(JSON.stringify([r.state, r.name, r.text, r.busy, r.spinner]), JSON.stringify(["live", "Progress", "Step 3 of 9", "true", "true"]))
    near(r.ratio, 1 / 3, 0.01)
  })

  await test("a settled run shows its bar alone, not busy", async () => {
    const r = await read(bar("Finished"))
    eq(JSON.stringify([r.state, r.text, r.busy, r.spinner]), JSON.stringify(["settled", "Step 9 of 9", null, null]))
    near(r.ratio, 1, 0.01)
  })

  await test("pct sets the fill ahead of the step count, and label names the bar", async () => {
    const r = await read('[data-pg="sp-pct"] .step-progress')
    eq(JSON.stringify([r.name, r.now, r.text]), JSON.stringify(["Restore", "40", "Step 1 of 4"]))
    near(r.ratio, 0.4, 0.01, "the fill follows pct, not 1 / 4")
  })

  await test("out-of-range input: no steps reads empty, step and pct are held to the ends", async () => {
    const none = await read(bar("No steps yet"))
    eq(JSON.stringify([none.text, none.now, none.ratio]), JSON.stringify(["No steps", "0", 0]))
    const past = await read(bar("Step past the end"))
    eq(past.text, "Step 9 of 9")
    near(past.ratio, 1, 0.01)
    const negative = await read(bar("Negative step"))
    eq(JSON.stringify([negative.text, negative.ratio]), JSON.stringify(["Step 0 of 9", 0]))
    const missing = await read(bar("No step given"))
    eq(JSON.stringify([missing.text, missing.ratio]), JSON.stringify(["Step 0 of 9", 0]))
    const over = await read(bar("Percent past 100"))
    eq(over.now, "100")
    near(over.ratio, 1, 0.01)
    const under = await read(bar("Percent below 0"))
    eq(JSON.stringify([under.now, under.text, under.ratio]), JSON.stringify(["0", "Step 1 of 4", 0]))
  })

  await test("a live run one step short of the end is not marked complete", async () => {
    const r = await page.locator(`${bar("One step short")} [role="progressbar"]`).evaluate((el) => ({ state: el.dataset.state, now: Number(el.getAttribute("aria-valuenow")) }))
    eq(r.state, "loading", JSON.stringify(r))
    eq(r.now < 100, true, JSON.stringify(r))
  })

  await test("the bar is 6rem wide beside a 1em spinner, centered in a row", async () => {
    const g = await page.locator('[data-pg="sp-table"] .step-progress').first().evaluate((root) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const em = parseFloat(getComputedStyle(root).fontSize)
      const cs = getComputedStyle(root)
      const b = root.querySelector(".progress").getBoundingClientRect()
      const spinner = root.querySelector(".spinner")
      return { rem, em, display: cs.display, align: cs.alignItems, bar: b.width, spin: parseFloat(getComputedStyle(spinner).width), barMid: b.top + b.height / 2, spinMid: (({ top, height }) => top + height / 2)(spinner.getBoundingClientRect()) }
    })
    eq(g.em !== g.rem, true, `precondition: the cell's font size (${g.em}px) differs from the root's (${g.rem}px)`)
    eq(JSON.stringify([g.display, g.align]), JSON.stringify(["flex", "center"]))
    near(g.bar, 6 * g.rem, 0.5)
    near(g.spin, g.em, 0.5)
    near(g.barMid, g.spinMid, 1)
  })

  await test("tone paints the bar through Progress's tone classes, and an untoned bar differs", async () => {
    const bars = await page.locator('[data-pg="sp-tone"] .progress').evaluateAll((els) =>
      els.map((el) => ({ tone: [...el.classList].filter((c) => c.startsWith("progress--")), fill: getComputedStyle(el.firstElementChild).backgroundColor })))
    eq(JSON.stringify(bars.map((b) => b.tone)), JSON.stringify([["progress--success"], ["progress--warning"], ["progress--error"]]))
    const plain = await page.locator('[data-pg="sp-live"] .progress-indicator').evaluate((el) => getComputedStyle(el).backgroundColor)
    eq(new Set([...bars.map((b) => b.fill), plain]).size, 4, JSON.stringify([...bars.map((b) => b.fill), plain]))
  })

  await test("className joins the root class", async () => {
    const classes = await page.locator('[data-pg="sp-table"] .step-progress').evaluateAll((els) => els.map((el) => el.className))
    eq(classes.length, 4, "precondition: four jobs")
    eq(classes.every((c) => c === "step-progress job-progress"), true, JSON.stringify(classes))
  })

  await test("in a table the bars share one width and one start edge", async () => {
    const rects = await page.locator('[data-pg="sp-table"] .progress').evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)] }))
    eq(rects.length, 4, "precondition: four jobs")
    eq(new Set(rects.map(String)).size, 1, JSON.stringify(rects))
  })

  await test("the fill starts at the right in right-to-left text, at the left otherwise", async () => {
    const ltr = await read('[data-pg="sp-live"] .step-progress')
    eq(ltr.startGap < 1 && ltr.endGap > 10, true, `counter-precondition, ltr: ${JSON.stringify(ltr)}`)
    const rtl = await read('[data-pg="sp-rtl"] .step-progress')
    near(rtl.ratio, 0.3, 0.01)
    eq(rtl.endGap < 1 && rtl.startGap > 10, true, `rtl: ${JSON.stringify(rtl)}`)
  })

  const ADVANCE = '[data-pg="sp-advance"]'
  const fill = () => read(`${ADVANCE} .step-progress`).then((r) => r.ratio)
  const frames = (n) => page.evaluate((n) => new Promise((done) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : done())
    tick()
  }), n)

  await test("the fill moves to the next step over --motion-medium", async () => {
    const timing = await page.locator(`${ADVANCE} .progress-indicator`).evaluate((el) => {
      const probe = document.createElement("div")
      probe.style.transitionDuration = "var(--motion-medium)"
      el.append(probe)
      const medium = getComputedStyle(probe).transitionDuration
      probe.remove()
      return { own: getComputedStyle(el).transitionDuration, medium }
    })
    eq(timing.own, timing.medium)
    await page.locator(ADVANCE).evaluate((el) => el.style.setProperty("--motion-medium", "4s"))
    near(await fill(), 0.25, 0.01, "precondition: step 1 of 4")
    await page.locator(`${ADVANCE} button`).click()
    const series = await page.locator(`${ADVANCE} .progress`).evaluate((t) => new Promise((done) => {
      const out = []
      const tick = () => {
        const a = t.getBoundingClientRect()
        const b = t.firstElementChild.getBoundingClientRect()
        out.push(Math.max(0, Math.min(a.right, b.right) - a.left) / a.width)
        if (out.length < 30) requestAnimationFrame(tick)
        else done(out)
      }
      requestAnimationFrame(tick)
    }))
    eq(series.some((r) => r > 0.26 && r < 0.49), true, `a frame between steps 1 and 2: ${series.map((r) => r.toFixed(3)).join(" ")}`)
    eq(series.at(-1) < 0.49, true, "still moving half a second into a 4s transition")
  })

  await test("reduced motion: the fill jumps to the next step", async () => {
    const transition = () => page.locator(`${ADVANCE} .progress-indicator`).evaluate((el) => getComputedStyle(el).transitionProperty)
    eq(await transition(), "transform", "precondition: the fill transitions at no-preference")
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await frames(2)
      eq(await transition(), "none")
      await page.locator(`${ADVANCE} button`).click()
      await frames(2)
      near(await fill(), 0.75, 0.01)
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" })
      await page.locator(ADVANCE).evaluate((el) => el.style.removeProperty("--motion-medium"))
    }
  })

  await test("every bar on the page has a name", async () => {
    const names = await page.locator('.step-progress [role="progressbar"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))
    eq(names.length > 10, true, "precondition: the page renders its bars")
    eq(names.every(Boolean), true, JSON.stringify(names))
  })
}

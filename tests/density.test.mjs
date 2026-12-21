/*
 * Density mode tests (task 36).
 *
 * Verifies:
 * 1. Each mode produces distinct computed padding on a table cell and a button.
 * 2. A nested data-density overrides its ancestor.
 * 3. Font size is unchanged across all three modes.
 * 4. Touch targets (checkbox, switch, button) stay >= 24px in compact.
 */

export default async function run({ page, baseUrl, test, eq, near }) {
  /** Parse a CSS px value like "12px" to a number. */
  function px(v) { return parseFloat(v) }

  /** Set data-density on :root and wait for reflow. */
  async function setRootDensity(mode) {
    await page.evaluate(
      (m) => document.documentElement.setAttribute("data-density", m),
      mode
    )
    await page.waitForTimeout(50)
  }

  /** Remove data-density from :root. */
  async function clearRootDensity() {
    await page.evaluate(() =>
      document.documentElement.removeAttribute("data-density")
    )
    await page.waitForTimeout(50)
  }

  /* ------------------------------------------------------------------ */
  /* 1. Table cell padding differs across modes                         */
  /* ------------------------------------------------------------------ */
  await page.goto(`${baseUrl}/#table`)
  await page.waitForSelector(".table-cell")

  await test("table cell padding differs across all three density modes", async () => {
    const paddings = {}
    for (const mode of ["compact", "comfortable", "spacious"]) {
      await setRootDensity(mode)
      paddings[mode] = await page.evaluate(() => {
        const cell = document.querySelector(".table-cell")
        return parseFloat(getComputedStyle(cell).paddingTop)
      })
    }
    await clearRootDensity()

    eq(paddings.compact < paddings.comfortable, true,
      `compact (${paddings.compact}) < comfortable (${paddings.comfortable})`)
    eq(paddings.comfortable < paddings.spacious, true,
      `comfortable (${paddings.comfortable}) < spacious (${paddings.spacious})`)
  })

  /* ------------------------------------------------------------------ */
  /* 2. Button padding differs across modes                             */
  /* ------------------------------------------------------------------ */
  await page.goto(`${baseUrl}/#button`)
  await page.waitForSelector(".btn")

  await test("button padding differs across all three density modes", async () => {
    const paddings = {}
    for (const mode of ["compact", "comfortable", "spacious"]) {
      await setRootDensity(mode)
      paddings[mode] = await page.evaluate(() => {
        const btn = document.querySelector(".btn")
        return parseFloat(getComputedStyle(btn).paddingLeft)
      })
    }
    await clearRootDensity()

    eq(paddings.compact < paddings.comfortable, true,
      `compact (${paddings.compact}) < comfortable (${paddings.comfortable})`)
    eq(paddings.comfortable < paddings.spacious, true,
      `comfortable (${paddings.comfortable}) < spacious (${paddings.spacious})`)
  })

  /* ------------------------------------------------------------------ */
  /* 3. Nested data-density overrides ancestor                          */
  /* ------------------------------------------------------------------ */
  await page.goto(`${baseUrl}/#density`)
  await page.waitForSelector("[data-testid='density-outer']")

  await test("nested data-density overrides its ancestor", async () => {
    // The demo page has outer=spacious, inner=compact by default.
    // Measure button padding in the outer scope vs inner scope.
    const outerPad = await page.evaluate(() => {
      const outer = document.querySelector("[data-testid='density-outer']")
      const btn = outer.querySelector(".btn")
      return parseFloat(getComputedStyle(btn).paddingLeft)
    })

    const innerPad = await page.evaluate(() => {
      const inner = document.querySelector("[data-testid='density-inner']")
      const btn = inner.querySelector(".btn")
      return parseFloat(getComputedStyle(btn).paddingLeft)
    })

    // Inner is compact (0.875), outer is spacious (1.25), so inner < outer
    eq(innerPad < outerPad, true,
      `inner compact (${innerPad}) < outer spacious (${outerPad})`)
  })

  for (const [slug, selector] of [
    ["button", ".btn"],
    ["density", ".btn"],
    ["table", ".table-cell"],
    ["tabs", ".tabs-trigger"],
  ]) {
    await page.goto(`${baseUrl}/#${slug}`)
    const scaled = page.locator('.pg-main [style*="--density-scale"]')
    await scaled.first().waitFor()

    await test(`#${slug}: a custom scale resizes the padding of ${selector}`, async () => {
      const got = await scaled.evaluateAll((els, sel) =>
        els.map((el) => {
          const pad = () => parseFloat(getComputedStyle(el.querySelector(sel)).paddingInlineStart)
          const now = pad()
          const scale = el.style.getPropertyValue("--density-scale")
          el.style.setProperty("--density-scale", "1")
          const base = pad()
          el.style.setProperty("--density-scale", scale)
          return { ratio: now / base, scale: Number(scale) }
        }), selector)
      for (const { ratio, scale } of got) near(ratio, scale, 0.01)
    })
  }

  await page.goto(`${baseUrl}/#density`)
  await page.waitForSelector("[data-testid='density-outer']")

  for (const width of [1280, 320]) {
    await test(`at ${width}px no button is narrower than its label, and no demo row leaves its card`, async () => {
      const viewport = page.viewportSize()
      await page.setViewportSize({ width, height: 800 })
      const got = await page.locator(".pg-preview .card .btn").evaluateAll((els) =>
        els.map((el) => {
          const label = document.createRange()
          label.selectNodeContents(el)
          const row = el.parentElement
          const preview = el.closest(".pg-preview-content")
          return {
            text: el.textContent,
            clipped: label.getBoundingClientRect().width > el.clientWidth,
            spilled: row.scrollWidth > row.clientWidth || preview.scrollWidth > preview.clientWidth,
          }
        })
      )
      await page.setViewportSize(viewport)
      eq(got.length, 8, "precondition: the demo buttons rendered")
      eq(got.filter((b) => b.clipped).map((b) => b.text).join(), "", "clipped")
      eq(got.filter((b) => b.spilled).map((b) => b.text).join(), "", "spilled")
    })
  }

  /* ------------------------------------------------------------------ */
  /* 4. Font size unchanged across modes                                */
  /* ------------------------------------------------------------------ */
  await page.goto(`${baseUrl}/#button`)
  await page.waitForSelector(".btn")

  await test("font size unchanged across all three density modes", async () => {
    const sizes = {}
    for (const mode of ["compact", "comfortable", "spacious"]) {
      await setRootDensity(mode)
      sizes[mode] = await page.evaluate(() => {
        const btn = document.querySelector(".btn")
        return getComputedStyle(btn).fontSize
      })
    }
    await clearRootDensity()

    eq(sizes.compact, sizes.comfortable, "compact font-size == comfortable")
    eq(sizes.comfortable, sizes.spacious, "comfortable font-size == spacious")
  })

  /* ------------------------------------------------------------------ */
  /* 5. Touch targets stay >= 24px in compact                           */
  /* ------------------------------------------------------------------ */
  await test("button height stays >= 24px in compact mode", async () => {
    await setRootDensity("compact")
    const height = await page.evaluate(() => {
      const btn = document.querySelector(".btn")
      return btn.getBoundingClientRect().height
    })
    await clearRootDensity()

    eq(height >= 24, true, `button height ${height}px >= 24px`)
  })

  await page.goto(`${baseUrl}/#checkbox`)
  await page.waitForSelector(".checkbox")

  await test("checkbox size stays >= 24px hit area in compact mode", async () => {
    // The checkbox visual is 16px but the touch-target clamp enforces
    // min-height/min-width: 24px inside [data-density].
    await setRootDensity("compact")
    const size = await page.evaluate(() => {
      const cb = document.querySelector(".checkbox")
      const rect = cb.getBoundingClientRect()
      return { w: rect.width, h: rect.height }
    })
    await clearRootDensity()

    eq(size.h >= 24, true, `checkbox height ${size.h}px >= 24px`)
    eq(size.w >= 24, true, `checkbox width ${size.w}px >= 24px`)
  })

  for (const [slug, selector] of [
    ["button", ".btn"],
    ["tabs", ".tabs-trigger"],
    ["select", ".select-trigger"],
    ["navigation-menu", ".navigation-menu-trigger"],
    ["stepper", "button.stepper-step"],
    ["menubar", ".menubar-trigger"],
    ["accordion", ".accordion-trigger"],
    ["data-table", ".data-table-sort-btn"],
  ]) {
    await page.goto(`${baseUrl}/#${slug}`)
    await page.waitForSelector(`.pg-main ${selector}`)

    await test(`a full row squeezes ${selector} no further under a density mode`, async () => {
      const got = await page.locator(`.pg-main ${selector}`).first().evaluate((el) => {
        const row = document.createElement("div")
        row.style.cssText = "display: flex; width: 30px"
        el.replaceWith(row)
        row.append(el)
        const width = () => el.getBoundingClientRect().width
        const plain = width()
        document.documentElement.setAttribute("data-density", "comfortable")
        const dense = width()
        document.documentElement.removeAttribute("data-density")
        row.replaceWith(el)
        return { plain, dense }
      })
      eq(got.plain > 30, true, `precondition: wider than its row, ${got.plain}px`)
      eq(got.dense, got.plain)
    })
  }

  for (const [slug, selector] of [
    ["badge", ".badge-chip-remove"],
    ["radio-group", ".radio-group-item"],
  ]) {
    await page.goto(`${baseUrl}/#${slug}`)
    await page.waitForSelector(`.pg-main ${selector}`)

    await test(`${selector} stays >= 24px wide in compact mode`, async () => {
      const width = () =>
        page.locator(`.pg-main ${selector}`).first().evaluate((el) => el.getBoundingClientRect().width)
      eq((await width()) < 24, true, "precondition: narrower without a density mode")
      await setRootDensity("compact")
      const compact = await width()
      await clearRootDensity()

      eq(compact >= 24, true, `${compact}px >= 24px`)
    })
  }

  for (const [slug, selector] of [
    ["button", ".btn--icon"],
    ["calendar", ".calendar-nav-button"],
  ]) {
    await page.goto(`${baseUrl}/#${slug}`)
    await page.waitForSelector(`.pg-main ${selector}`)

    await test(`a full row leaves ${selector} >= 24px wide in compact mode`, async () => {
      const got = await page.locator(`.pg-main ${selector}`).first().evaluate((el) => {
        const row = document.createElement("div")
        row.style.cssText = "display: flex; width: 10px"
        el.replaceWith(row)
        row.append(el)
        const width = () => el.getBoundingClientRect().width
        const plain = width()
        document.documentElement.setAttribute("data-density", "compact")
        const dense = width()
        document.documentElement.removeAttribute("data-density")
        row.replaceWith(el)
        return { plain, dense }
      })
      eq(got.plain < 24, true, `precondition: narrower without a density mode, ${got.plain}px`)
      eq(got.dense >= 24, true, `${got.dense}px >= 24px`)
    })
  }

  await page.goto(`${baseUrl}/#toggle`)
  await page.waitForSelector(".toggle")

  await test("a density mode keeps a component's own minimum width", async () => {
    const min = () => page.evaluate(() => getComputedStyle(document.querySelector(".toggle")).minWidth)
    const before = await min()
    eq(px(before) > 24, true, `precondition: toggle sets its own, ${before}`)
    await setRootDensity("compact")
    const compact = await min()
    await clearRootDensity()

    eq(compact, before)
  })

  await page.goto(`${baseUrl}/#switch`)
  await page.waitForSelector(".switch")

  await test("switch height stays >= 24px in compact mode", async () => {
    await setRootDensity("compact")
    const height = await page.evaluate(() => {
      const sw = document.querySelector(".switch")
      return sw.getBoundingClientRect().height
    })
    await clearRootDensity()

    eq(height >= 24, true, `switch height ${height}px >= 24px`)
  })
}

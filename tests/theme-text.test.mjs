/**
 * theme.text.scale: --text-scale, set on the root where theme.text lands,
 * multiplies the --text-* steps every component font size is drawn from, and
 * the rem line-heights beside them. Body text is --text-md, so a component
 * that inherits its size scales too; .typeset prose sizes off --typeset-size.
 */

export default async function run({ page, baseUrl, test, eq }) {
  /**
   * Opens `route` with `vars` on the root and returns, for each selector in
   * `selectors`, the first match's computed font-size and line-height in px.
   */
  const sizes = async (route, selectors, { vars = {}, dark = false } = {}) => {
    await page.goto(`${baseUrl}/#${route}`)
    for (const s of selectors) await page.waitForSelector(s, { state: "attached" })
    return page.evaluate(
      ({ selectors, vars, dark }) => {
        const root = document.documentElement
        root.classList.toggle("dark", dark)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) {
          const cs = getComputedStyle(document.querySelector(s))
          out[s] = { size: parseFloat(cs.fontSize), leading: parseFloat(cs.lineHeight) }
        }
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        root.classList.remove("dark")
        return out
      },
      { selectors, vars, dark },
    )
  }
  const scaled = { "--text-scale": "1.25" }

  await test("at the default a button is 14px on a 20px line and a badge is 12px", async () => {
    const r = await sizes("button", [".btn"])
    eq(r[".btn"].size, 14, "button font-size")
    eq(r[".btn"].leading, 20, "button line-height")
    const b = await sizes("badge", [".badge"])
    eq(b[".badge"].size, 12, "badge font-size")
  })

  await test("--text-scale 1.25 makes a button 17.5px on a 25px line and a badge 15px", async () => {
    const r = await sizes("button", [".btn"], { vars: scaled })
    eq(r[".btn"].size, 17.5, "button font-size")
    eq(r[".btn"].leading, 25, "button rem line-height scales with its text")
    const b = await sizes("badge", [".badge"], { vars: scaled })
    eq(b[".badge"].size, 15, "badge font-size")
  })

  await test("a card title, which inherits body text, scales by 1.25", async () => {
    const before = await sizes("card", [".card-title"])
    const after = await sizes("card", [".card-title"], { vars: scaled })
    eq(before[".card-title"].size, 14, "precondition: the title inherits body's 14px")
    eq(after[".card-title"].size, before[".card-title"].size * 1.25, "scaled title")
  })

  await test("a typeset paragraph keeps its size while the page text around it scales", async () => {
    const selectors = ['[data-pg="typeset-base"] p', ".pg-desc"]
    const before = await sizes("typography", selectors)
    const after = await sizes("typography", selectors, { vars: scaled })
    eq(before[selectors[0]].size, 16, "precondition: typeset paragraph is --typeset-size")
    eq(after[selectors[0]].size, before[selectors[0]].size, "typeset paragraph font-size")
    eq(after[selectors[0]].leading, before[selectors[0]].leading, "typeset paragraph line-height")
    eq(after[selectors[1]].size, before[selectors[1]].size * 1.25, "counter-precondition: body text on the page scales")
  })

  await test("the typography component's headings, helpers and paragraphs all scale, so .lead stays above body text at 1.5", async () => {
    await page.goto(`${baseUrl}/#typography`)
    await page.waitForSelector(".typography h1")
    const measure = (scale) =>
      page.evaluate((scale) => {
        const root = document.documentElement
        if (scale) root.style.setProperty("--text-scale", scale)
        const host = document.querySelector(".typography")
        const made = ["lead", "large", "small", "muted"].map((c) => {
          const el = document.createElement("p")
          el.className = c
          host.append(el)
          return el
        })
        const out = {}
        for (const s of ["h1", "h2", "h3", "h4", "p", ".lead", ".large", ".small", ".muted"]) {
          out[s] = parseFloat(getComputedStyle(host.querySelector(s)).fontSize)
        }
        for (const el of made) el.remove()
        root.style.removeProperty("--text-scale")
        return out
      }, scale)
    const before = await measure(null)
    const after = await measure("1.25")
    eq(before.h1, 36, "precondition: h1 is --typeset-size * 2.25")
    for (const s of Object.keys(before)) eq(after[s], before[s] * 1.25, s)
    const big = await measure("1.5")
    eq(big[".lead"] > big.p, true, `.lead ${big[".lead"]}px above body text ${big.p}px`)
  })

  await test("light and dark schemes give the same scaled sizes", async () => {
    const selectors = [".btn", ".btn--outline"]
    const light = await sizes("button", selectors, { vars: scaled })
    const dark = await sizes("button", selectors, { vars: scaled, dark: true })
    eq(JSON.stringify(dark), JSON.stringify(light), "dark vs light")
    eq(light[".btn"].size, 17.5, "precondition: the scale applied")
  })

  await test("at the smallest scale, controls inside a density region stay at least the 24px floor", async () => {
    await page.goto(`${baseUrl}/#density`)
    await page.waitForSelector('[data-density="compact"] button')
    const r = await page.evaluate(() => {
      const root = document.documentElement
      root.style.setProperty("--text-scale", "0.75")
      const controls = [
        ...document.querySelectorAll(
          '[data-density] :is(button, [role="button"], [role="switch"], [role="checkbox"], [role="radio"], input:not([type="hidden"]), select, textarea)',
        ),
      ].filter((el) => el.getClientRects().length)
      const small = controls
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width < 24 || rect.height < 24)
        .map(({ el, rect }) => `${el.tagName.toLowerCase()}.${el.className} ${rect.width}x${rect.height}`)
      const out = {
        count: controls.length,
        floor: getComputedStyle(controls[0]).minHeight,
        textSize: parseFloat(getComputedStyle(document.querySelector('[data-density="compact"] .btn')).fontSize),
        small,
      }
      root.style.removeProperty("--text-scale")
      return out
    })
    eq(r.count > 3, true, `precondition: found ${r.count} controls`)
    eq(r.floor, "24px", "precondition: the floor rule applies")
    eq(r.textSize, 10.5, "precondition: button text is at 0.75")
    eq(r.small.join(", "), "", "controls under 24px")
  })
}

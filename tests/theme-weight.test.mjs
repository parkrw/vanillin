/**
 * theme.weight: --weight-normal, --weight-medium and --weight-semibold, set on
 * the root where theme.weight lands, are the three weights every component
 * draws from. Body text is --weight-normal.
 */

export default async function run({ page, baseUrl, test, eq }) {
  /**
   * Opens `route` with `vars` on the root and returns, for each selector in
   * `selectors`, the first match's computed font-weight as a number.
   */
  const weights = async (route, selectors, { vars = {}, dark = false } = {}) => {
    await page.goto(`${baseUrl}/#${route}`)
    for (const s of selectors) await page.waitForSelector(s, { state: "attached" })
    return page.evaluate(
      ({ selectors, vars, dark }) => {
        const root = document.documentElement
        root.classList.toggle("dark", dark)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) out[s] = Number(getComputedStyle(document.querySelector(s)).fontWeight)
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        root.classList.remove("dark")
        return out
      },
      { selectors, vars, dark },
    )
  }

  await test("at the defaults body text is 400, a button 500 and a card title 600", async () => {
    const b = await weights("button", ["body", ".btn"])
    eq(b.body, 400, "body font-weight")
    eq(b[".btn"], 500, "button font-weight")
    const c = await weights("card", [".card-title"])
    eq(c[".card-title"], 600, "card title font-weight")
  })

  await test("--weight-medium 450 makes a button 450 and leaves a card title at 600", async () => {
    const b = await weights("button", [".btn"], { vars: { "--weight-medium": "450" } })
    eq(b[".btn"], 450, "button font-weight")
    const c = await weights("card", [".card-title"], { vars: { "--weight-medium": "450" } })
    eq(c[".card-title"], 600, "card title font-weight")
  })

  await test("--weight-semibold 700 makes a card title 700 and a button ignores it", async () => {
    const c = await weights("card", [".card-title"], { vars: { "--weight-semibold": "700" } })
    eq(c[".card-title"], 700, "card title font-weight")
    const b = await weights("button", [".btn"], { vars: { "--weight-semibold": "700" } })
    eq(b[".btn"], 500, "button font-weight")
  })

  await test("--weight-normal 350 moves body text and a component's normal-weight reset alike", async () => {
    const vars = { "--weight-normal": "350" }
    const r = await weights("breadcrumb", ["body", ".breadcrumb-page", ".btn, .breadcrumb-link"], { vars })
    eq(r.body, 350, "body font-weight")
    eq(r[".breadcrumb-page"], 350, "breadcrumb page font-weight")
    const b = await weights("button", [".btn"], { vars })
    eq(b[".btn"], 500, "counter-precondition: a medium weight stays 500")
  })

  await test("light and dark schemes give the same weights", async () => {
    const vars = { "--weight-medium": "450", "--weight-semibold": "700" }
    const selectors = [".btn", ".btn--outline", ".btn--secondary"]
    const light = await weights("button", selectors, { vars })
    const dark = await weights("button", selectors, { vars, dark: true })
    eq(JSON.stringify(dark), JSON.stringify(light), "dark vs light")
    eq(light[".btn"], 450, "precondition: the weight applied")
  })

  await test("an invalid --weight-medium on the root falls back to its registered 500", async () => {
    const vars = { "--weight-normal": "300", "--weight-medium": "var(--undefined-weight)" }
    const r = await weights("button", ["body", ".btn"], { vars })
    eq(r.body, 300, "precondition: inherited text is 300, so an unregistered token would read 300")
    eq(r[".btn"], 500, "button font-weight")
  })
}

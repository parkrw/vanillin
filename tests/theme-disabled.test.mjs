/**
 * theme.disabled.opacity: --disabled-opacity, set on the root where
 * theme.disabled lands, is the opacity of every disabled control.
 */

const CONTROLS = {
  button: [".btn:disabled", ".btn:not(:disabled)"],
  input: [".input:disabled", ".input:not(:disabled)"],
  checkbox: [".checkbox:disabled", ".checkbox:not(:disabled)"],
  switch: [".switch:disabled", ".switch:not(:disabled)"],
}

export default async function run({ page, baseUrl, test, eq }) {
  /**
   * Opens `route` with `vars` on the root and returns, for each selector in
   * `selectors`, the first match's computed opacity as a number.
   */
  const opacities = async (route, selectors, { vars = {}, dark = false, open } = {}) => {
    await page.goto(`${baseUrl}/#${route}`)
    if (open) await page.locator(open).first().click()
    for (const s of selectors) await page.waitForSelector(s, { state: "attached" })
    return page.evaluate(
      ({ selectors, vars, dark }) => {
        const root = document.documentElement
        root.classList.toggle("dark", dark)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) out[s] = Number(getComputedStyle(document.querySelector(s)).opacity)
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        root.classList.remove("dark")
        return out
      },
      { selectors, vars, dark },
    )
  }

  await test("at the default a disabled button, input, checkbox and switch are 0.5 and their enabled siblings 1", async () => {
    for (const [route, [disabled, enabled]] of Object.entries(CONTROLS)) {
      const r = await opacities(route, [disabled, enabled])
      eq(r[disabled], 0.5, `${disabled} opacity`)
      eq(r[enabled], 1, `${enabled} opacity`)
    }
  })

  await test("--disabled-opacity 0.7 makes each disabled control 0.7 and leaves its enabled sibling at 1", async () => {
    const vars = { "--disabled-opacity": "0.7" }
    for (const [route, [disabled, enabled]] of Object.entries(CONTROLS)) {
      const r = await opacities(route, [disabled, enabled], { vars })
      eq(r[disabled], 0.7, `${disabled} opacity`)
      eq(r[enabled], 1, `${enabled} opacity`)
    }
  })

  await test("--disabled-opacity leaves the data-table facet check's unselected 0.5 alone", async () => {
    const check = ".data-table-facet-check:not([data-selected])"
    const previous = '[data-pg="dt"] [aria-label="Previous page"]:disabled'
    const r = await opacities("data-table", [check, previous], {
      vars: { "--disabled-opacity": "0.7" },
      open: '[data-pg="dt"] .data-table-facet-trigger',
    })
    eq(r[previous], 0.7, "precondition: the disabled pagination button on the same page took 0.7")
    eq(r[check], 0.5, "facet check opacity")
  })

  await test("light and dark schemes give the same opacities", async () => {
    const vars = { "--disabled-opacity": "0.7" }
    const selectors = [...CONTROLS.button]
    const light = await opacities("button", selectors, { vars })
    const dark = await opacities("button", selectors, { vars, dark: true })
    eq(JSON.stringify(dark), JSON.stringify(light), "dark vs light")
    eq(light[".btn:disabled"], 0.7, "precondition: the opacity applied")
  })

  await test("--disabled-opacity set on a subtree fades the disabled controls inside it and no others", async () => {
    await page.goto(`${baseUrl}/#input`)
    await page.waitForSelector(".input:disabled", { state: "attached" })
    const r = await page.evaluate(() => {
      const disabled = document.querySelector(".input:disabled")
      const section = disabled.closest(".pg-section")
      section.style.setProperty("--disabled-opacity", "0.7")
      const outside = document.createElement("input")
      outside.className = "input"
      outside.disabled = true
      section.before(outside)
      const out = {
        inside: Number(getComputedStyle(disabled).opacity),
        outside: Number(getComputedStyle(outside).opacity),
      }
      outside.remove()
      section.style.removeProperty("--disabled-opacity")
      return out
    })
    eq(r.inside, 0.7, "disabled input inside the subtree")
    eq(r.outside, 0.5, "disabled input outside the subtree")
  })

  await test("an invalid --disabled-opacity on the root falls back to its registered 0.5", async () => {
    const vars = { "--disabled-opacity": "var(--undefined-opacity)" }
    const r = await opacities("button", CONTROLS.button, { vars })
    eq(r[".btn:disabled"], 0.5, "disabled button opacity; an unregistered token would read 1")
    eq(r[".btn:not(:disabled)"], 1, "enabled button opacity")
  })
}

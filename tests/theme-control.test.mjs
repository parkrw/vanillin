/**
 * theme.control.scale: --control-scale, set on the root where theme.control
 * lands, multiplies the --control-height-* steps every control height is drawn
 * from. Density scales padding through --space-*, never height.
 */

export default async function run({ page, baseUrl, test, eq, near }) {
  /**
   * Opens `route` with `vars` on the root and returns, for each selector in
   * `selectors`, the first match's box height and width and its computed
   * inline padding.
   */
  const boxes = async (route, selectors, { vars = {}, dark = false } = {}) => {
    await page.goto(`${baseUrl}/#${route}`)
    for (const s of selectors) await page.waitForSelector(s, { state: "attached" })
    return page.evaluate(
      ({ selectors, vars, dark }) => {
        const root = document.documentElement
        root.classList.toggle("dark", dark)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) {
          const el = document.querySelector(s)
          const r = el.getBoundingClientRect()
          out[s] = { h: r.height, w: r.width, pad: getComputedStyle(el).paddingInlineStart }
        }
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        root.classList.remove("dark")
        return out
      },
      { selectors, vars, dark },
    )
  }
  const dense = { "--control-scale": "0.778" }
  const buttons = [".btn:not(.btn--sm):not(.btn--lg):not(.btn--icon)", ".btn--sm", ".btn--lg", ".btn--icon"]

  await test("at the default a button is 36px, small 32px, large 40px, an icon button 36px square and an input 36px", async () => {
    const b = await boxes("button", buttons)
    eq(b[buttons[0]].h, 36, "button")
    eq(b[".btn--sm"].h, 32, "small button")
    eq(b[".btn--lg"].h, 40, "large button")
    eq(`${b[".btn--icon"].w}x${b[".btn--icon"].h}`, "36x36", "icon button")
    eq((await boxes("input", [".input"]))[".input"].h, 36, "input")
  })

  await test("--control-scale 0.778 makes a button and an input 28px, a small button 24.9px and an icon button 28px square", async () => {
    const b = await boxes("button", buttons, { vars: dense })
    near(b[buttons[0]].h, 28, 0.01, "button")
    near(b[".btn--sm"].h, 24.89, 0.01, "small button")
    near(b[".btn--lg"].h, 31.11, 0.01, "large button")
    near(b[".btn--icon"].w, 28, 0.01, "icon button width")
    near(b[".btn--icon"].h, 28, 0.01, "icon button height")
    near((await boxes("input", [".input"], { vars: dense }))[".input"].h, 28, 0.01, "input")
  })

  await test("an input group's field and its inner buttons scale together", async () => {
    const selectors = [".input-group-input", ".input-group-btn", ".input-group-btn--icon-xs"]
    const before = await boxes("input-group", selectors)
    const after = await boxes("input-group", selectors, { vars: dense })
    eq(before[".input-group-btn"].h, 24, "precondition: the inner button is 24px")
    eq(before[".input-group-input"].h, 36, "precondition: the field is 36px")
    near(after[".input-group-input"].h, 28, 0.01, "field")
    near(after[".input-group-btn"].h, 18.67, 0.01, "inner button")
    near(after[".input-group-btn--icon-xs"].w, 18.67, 0.01, "inner icon button width")
  })

  await test("an avatar and an empty-state icon keep their size at any control scale", async () => {
    const before = await boxes("avatar", [".avatar"])
    const after = await boxes("avatar", [".avatar"], { vars: { "--control-scale": "0.75" } })
    eq(before[".avatar"].h, 40, "precondition: the avatar is 40px")
    eq(after[".avatar"].h, 40, "avatar")
    const icon = ".empty-media--icon"
    const e = await boxes("empty", [icon], { vars: { "--control-scale": "0.75" } })
    eq(`${e[icon].w}x${e[icon].h}`, "48x48", "empty-state icon tile")
    const counter = await boxes("button", [".btn--sm"], { vars: { "--control-scale": "0.75" } })
    eq(counter[".btn--sm"].h, 24, "counter-precondition: the same scale moves a control")
  })

  await test("density moves a control's padding and not its height; the control scale moves its height and not its padding", async () => {
    const s = buttons[0]
    const base = await boxes("button", [s])
    const density = await boxes("button", [s], { vars: { "--density-scale": "0.75" } })
    const control = await boxes("button", [s], { vars: { "--control-scale": "0.75" } })
    eq(base[s].pad, "16px", "precondition: default padding")
    eq(density[s].pad, "12px", "density padding")
    eq(density[s].h, 36, "density height")
    eq(control[s].pad, "16px", "control-scale padding")
    eq(control[s].h, 27, "control-scale height")
  })

  await test("light and dark schemes give the same scaled heights", async () => {
    const selectors = [buttons[0], ".btn--outline"]
    const light = await boxes("button", selectors, { vars: dense })
    const dark = await boxes("button", selectors, { vars: dense, dark: true })
    eq(JSON.stringify(dark), JSON.stringify(light), "dark vs light")
    near(light[buttons[0]].h, 28, 0.01, "precondition: the scale applied")
  })

  await test("at the smallest scale, controls inside a density region stay at least the 24px floor", async () => {
    await page.goto(`${baseUrl}/#density`)
    await page.waitForSelector('[data-density="compact"] button')
    const r = await page.evaluate(() => {
      const root = document.documentElement
      root.style.setProperty("--control-scale", "0.75")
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
        input: document.querySelector('[data-density="compact"] .input').getBoundingClientRect().height,
        small,
      }
      root.style.removeProperty("--control-scale")
      return out
    })
    eq(r.count > 3, true, `precondition: found ${r.count} controls`)
    eq(r.floor, "24px", "precondition: the floor rule applies")
    eq(r.input, 27, "precondition: an input is at 0.75")
    eq(r.small.join(", "), "", "controls under 24px")
  })
}

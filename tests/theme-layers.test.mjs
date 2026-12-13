/**
 * theme.layers: --layer-sidebar, --layer-toast and --layer-navigation, set on
 * the root where theme.layers lands, are the z-index of the sidebar, the
 * toaster and the navigation-menu viewport panel.
 */

const SIDEBAR = '[data-pg="sb-main"] .sidebar-wrapper > .sidebar'
const RAIL = '[data-pg="sb-main"] .sidebar-rail'
const TOASTER = '[data-pg="toaster"]'
const WRAPPER = '[data-pg="nm-vp"] .navigation-menu-viewport-wrapper'
const PANEL = '[data-pg="nm-vp"] .navigation-menu-viewport'
const INDICATOR = '[data-pg="nm-vp"] .navigation-menu-indicator'

export default async function run({ page, baseUrl, test, eq }) {
  /** Computed z-index of each selector's first match, with `vars` on the root. */
  const zIndexes = (selectors, vars = {}) =>
    page.evaluate(
      ({ selectors, vars }) => {
        const root = document.documentElement
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) out[s] = getComputedStyle(document.querySelector(s)).zIndex
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        return out
      },
      { selectors, vars },
    )

  /**
   * Puts a z-index 100 header, the app's own, beside `anchor` (same parent,
   * so the same stacking context) over the top band of `target`, then
   * reports whether `target` or the header is hit there, with `vars` on the
   * root. One synchronous evaluate, so no pointer event lands in between.
   */
  const coveredBy = (anchor, target, vars = {}) =>
    page.evaluate(
      ({ anchor, target, vars }) => {
        const root = document.documentElement
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const el = document.querySelector(target)
        const box = el.getBoundingClientRect()
        const header = document.createElement("div")
        header.style.cssText = "position: fixed; z-index: 100; background: red; left: 0; top: 0"
        header.style.width = box.width + "px"
        header.style.height = Math.min(40, box.height) + "px"
        document.querySelector(anchor).after(header)
        const at = header.getBoundingClientRect()
        header.style.left = box.left - at.left + "px"
        header.style.top = box.top - at.top + "px"
        const placed = header.getBoundingClientRect()
        const x = placed.left + placed.width / 2
        const y = placed.top + placed.height / 2
        const hit = document.elementFromPoint(x, y)
        const out = {
          aligned: Math.abs(placed.left - box.left) < 1 && Math.abs(placed.top - box.top) < 1,
          z: getComputedStyle(document.querySelector(anchor)).zIndex,
          hit: hit === header ? "header" : el.contains(hit) ? "component" : String(hit?.className || hit?.tagName),
        }
        header.remove()
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        return out
      },
      { anchor, target, vars },
    )

  const openSidebarPage = async () => {
    await page.goto(`${baseUrl}/#sidebar`)
    await page.waitForSelector(SIDEBAR)
  }
  const openToast = async () => {
    await page.goto(`${baseUrl}/#toast`)
    await page.locator('button:has-text("Default")').first().click()
    await page.waitForSelector(`${TOASTER} .toast`)
    await page.locator(`${TOASTER} .toast`).first().hover()
  }
  const openPanel = async () => {
    await page.goto(`${baseUrl}/#navigation-menu`)
    await page.locator('[data-pg="nm-vp-trigger-learn"]').hover()
    await page.waitForFunction(() => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.state === "open")
    await page.waitForFunction((s) => document.querySelector(s)?.getBoundingClientRect().height > 8, PANEL)
  }

  await test("at the defaults the sidebar, rail, toaster, viewport wrapper and indicator stack at 10, 20, 9999, 50 and 51", async () => {
    await openSidebarPage()
    eq(JSON.stringify(await zIndexes([SIDEBAR, RAIL])), JSON.stringify({ [SIDEBAR]: "10", [RAIL]: "20" }), "sidebar")
    await page.goto(`${baseUrl}/#toast`)
    await page.waitForSelector(TOASTER, { state: "attached" })
    eq((await zIndexes([TOASTER]))[TOASTER], "9999", "toaster")
    await page.goto(`${baseUrl}/#navigation-menu`)
    await page.waitForSelector(WRAPPER, { state: "attached" })
    eq(JSON.stringify(await zIndexes([WRAPPER, INDICATOR])), JSON.stringify({ [WRAPPER]: "50", [INDICATOR]: "51" }), "navigation")
  })

  await test("a z-index 100 header covers the sidebar by default, and --layer-sidebar 200 lifts the sidebar and its rail over it", async () => {
    await openSidebarPage()
    const before = await coveredBy(SIDEBAR, SIDEBAR)
    eq(before.aligned, true, "precondition: the header sits over the sidebar")
    eq(before.hit, "header", "default: hit over the overlap")
    const after = await coveredBy(SIDEBAR, SIDEBAR, { "--layer-sidebar": "200" })
    eq(after.z, "200", "precondition: the sidebar took 200")
    eq(after.hit, "component", "--layer-sidebar 200: hit over the overlap")
    eq((await zIndexes([RAIL], { "--layer-sidebar": "200" }))[RAIL], "210", "rail stays 10 above the sidebar")
  })

  await test("a toast stays over a z-index 100 header by default, --layer-toast 50 puts it under and 200 lifts it back", async () => {
    await openToast()
    const toast = `${TOASTER} .toast`
    const at = async (vars) => coveredBy(TOASTER, toast, vars)
    const def = await at()
    eq(def.aligned, true, "precondition: the header sits over the toast")
    eq(def.hit, "component", "default 9999: the toast is above a z-index 100 header")
    eq((await at({ "--layer-toast": "50" })).hit, "header", "--layer-toast 50")
    const high = await at({ "--layer-toast": "200" })
    eq(high.z, "200", "precondition: the toaster took 200")
    eq(high.hit, "component", "--layer-toast 200")
  })

  await test("a z-index 100 header covers the open navigation panel by default, and --layer-navigation 200 lifts the panel over it", async () => {
    await openPanel()
    const before = await coveredBy(WRAPPER, PANEL)
    eq(before.aligned, true, "precondition: the header sits over the panel")
    eq(before.hit, "header", "default: hit over the overlap")
    const after = await coveredBy(WRAPPER, PANEL, { "--layer-navigation": "200" })
    eq(after.z, "200", "precondition: the wrapper took 200")
    eq(after.hit, "component", "--layer-navigation 200: hit over the overlap")
  })

  await test("the indicator stays one above the viewport wrapper at any --layer-navigation, so its arrow tip still paints over the panel", async () => {
    await openPanel()
    for (const value of ["0", "50", "200", "2147483646"]) {
      const z = await zIndexes([WRAPPER, INDICATOR], { "--layer-navigation": value })
      eq(z[WRAPPER], value, `wrapper at ${value}`)
      eq(Number(z[INDICATOR]), Number(value) + 1, `indicator at ${value}`)
    }
    for (const value of ["50", "200", "2147483646"]) {
      const probe = await page.evaluate(
        ({ value, PANEL, INDICATOR }) => {
          const root = document.documentElement
          root.style.setProperty("--layer-navigation", value)
          const arrow = document.querySelector(`${INDICATOR} .navigation-menu-indicator-arrow`).getBoundingClientRect()
          const panel = document.querySelector(PANEL).getBoundingClientRect()
          const y = (Math.max(arrow.top, panel.top) + Math.min(arrow.bottom, panel.bottom)) / 2
          const hit = document.elementFromPoint(arrow.left + arrow.width / 2, y)
          root.style.removeProperty("--layer-navigation")
          return { overlap: Math.min(arrow.bottom, panel.bottom) - Math.max(arrow.top, panel.top), onArrow: !!hit?.closest(".navigation-menu-indicator") }
        },
        { value, PANEL, INDICATOR },
      )
      eq(probe.overlap > 0, true, `precondition at ${value}: the arrow overlaps the panel (${probe.overlap}px)`)
      eq(probe.onArrow, true, `arrow over the panel at ${value}`)
    }
  })

  const overLaterRow = async (value) => {
    await openPanel()
    return page.evaluate(
      ({ PANEL, value }) => {
        document.documentElement.style.setProperty("--layer-navigation", value)
        const vp = document.querySelector(PANEL)
        const panel = vp.getBoundingClientRect()
        const row = document.querySelector('[data-pg="nm"] .navigation-menu-list').getBoundingClientRect()
        const w = Math.min(panel.right, row.right) - Math.max(panel.left, row.left)
        const h = Math.min(panel.bottom, row.bottom) - Math.max(panel.top, row.top)
        const hit = document.elementFromPoint(Math.max(panel.left, row.left) + w / 2, Math.max(panel.top, row.top) + h / 2)
        document.documentElement.style.removeProperty("--layer-navigation")
        return { w, h, onTop: hit === vp || vp.contains(hit), hitBy: String(hit?.className || hit?.tagName) }
      },
      { PANEL, value },
    )
  }

  for (const value of ["1", "200"]) {
    await test(`at --layer-navigation ${value} the open panel still paints over the later menu's triggers`, async () => {
      const probe = await overLaterRow(value)
      eq(probe.w > 0 && probe.h > 0, true, `precondition: the panel overlaps the later menu's row (${probe.w}x${probe.h})`)
      eq(probe.onTop, true, `panel on top (hit: ${probe.hitBy})`)
    })
  }

  await test("at --layer-navigation 0, below the config floor of 1, the later menu's triggers draw through the panel", async () => {
    const probe = await overLaterRow("0")
    eq(probe.w > 0 && probe.h > 0, true, `precondition: the panel overlaps the later menu's row (${probe.w}x${probe.h})`)
    eq(probe.onTop, false, `a later trigger on top (hit: ${probe.hitBy})`)
  })

  await test("an invalid --layer-sidebar on the root falls back to its registered 10", async () => {
    await openSidebarPage()
    const z = await zIndexes([SIDEBAR, RAIL], { "--layer-sidebar": "var(--undefined-layer)" })
    eq(z[SIDEBAR], "10", "sidebar z-index; an unregistered token would read auto")
    eq(z[RAIL], "20", "rail z-index")
  })
}

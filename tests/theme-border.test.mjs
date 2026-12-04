/**
 * theme.border.width: one inherited --border-width sets every component
 * outline, the inner parts' dividers and separators included, and at the
 * kit's default (1px) every one of them is 1px.
 */

/**
 * [route, selector, the computed property that carries the outline or the
 * line's thickness]. Computed, not a bounding box: the menu opens under a
 * scale transform.
 */
const PARTS = [
  ["card", ".card", "border-top-width"],
  ["input", ".input", "border-top-width"],
  ["button", ".btn--outline", "border-top-width"],
  ["item", ".item-footer", "border-top-width"],
  ["dropdown-menu", '.dropdown-menu[role="menu"]:popover-open .dropdown-menu-separator', "height"],
]

export default async function run({ page, baseUrl, test, eq }) {
  /*
   * Measures `selector` on `route` with `rootWidth` set as --border-width on
   * the root (where theme.border.width lands), or with `blockStyle` written on
   * the `.item-group` that holds the part, then clears both.
   */
  const measure = async (route, selector, side, { rootWidth, blockStyle } = {}) => {
    await page.goto(`${baseUrl}/#${route}`)
    if (route === "dropdown-menu") {
      await page.locator('[data-pg="dropdown-trigger"]').click()
    }
    await page.waitForSelector(selector)
    return page.evaluate(
      ({ selector, side, rootWidth, blockStyle }) => {
        const root = document.documentElement
        if (rootWidth) root.style.setProperty("--border-width", rootWidth)
        const el = document.querySelector(selector)
        const block = blockStyle && el.closest(".item-group")
        const before = block && block.getAttribute("style")
        if (block) block.style.cssText += blockStyle
        const value = getComputedStyle(el)[side]
        if (block) before === null ? block.removeAttribute("style") : block.setAttribute("style", before)
        root.style.removeProperty("--border-width")
        return value
      },
      { selector, side, rootWidth, blockStyle },
    )
  }

  await test("at the default every outline, divider and separator is 1px", async () => {
    for (const [route, selector, side] of PARTS) {
      eq(await measure(route, selector, side), "1px", `${route} ${selector}`)
    }
  })

  await test("--border-width 3px at the root makes every one of them 3px", async () => {
    for (const [route, selector, side] of PARTS) {
      eq(await measure(route, selector, side, { rootWidth: "3px" }), "3px", `${route} ${selector}`)
    }
  })

  await test("0 removes the outlines and collapses the separator", async () => {
    eq(await measure("card", ".card", "border-top-width", { rootWidth: "0" }), "0px", "card")
    eq(
      await measure("dropdown-menu", PARTS[4][1], "height", { rootWidth: "0" }),
      "0px",
      "menu separator",
    )
  })

  // The counter-check: border-width on a container — all an override on a
  // block class could set before the token — does not inherit, so the inner
  // divider keeps 1px; the inherited token on that same container reaches it.
  await test("border-width on the item group misses its footer divider; --border-width on it does not", async () => {
    eq(
      await measure("item", ".item-footer", "border-top-width", { blockStyle: "border-width: 3px" }),
      "1px",
      "block border-width",
    )
    eq(
      await measure("item", ".item-footer", "border-top-width", { blockStyle: "--border-width: 3px" }),
      "3px",
      "block --border-width",
    )
  })
}

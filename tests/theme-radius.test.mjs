/**
 * theme.radius kinds: each --radius-<kind>, set on the root where theme.radius
 * lands, reaches every component of that kind, wherever it is nested, and no
 * component of another kind.
 */

import { openRoute } from "./route.mjs"

const BTN = ".btn"
const INPUT = ".input"
const SELECT_TRIGGER = '[data-pg="sel-trigger"]'
const TOGGLE_GROUP_START = ".toggle-group > .toggle-group-item:first-child"
const CARD = ".card"
const POPOVER = ".popover:popover-open"
const INPUT_GROUP_BTN = ".input-group-btn"

export default async function run({ page, baseUrl, test, eq }) {
  /** Computed top-left radius of each selector's first match, with `vars` on the root. */
  const corners = (selectors, vars = {}, rootClass = "") =>
    page.evaluate(
      ({ selectors, vars, rootClass }) => {
        const root = document.documentElement
        const had = rootClass && root.classList.contains(rootClass)
        if (rootClass) root.classList.add(rootClass)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) {
          const el = document.querySelector(s)
          out[s] = el ? getComputedStyle(el).borderTopLeftRadius : "missing"
        }
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        if (rootClass && !had) root.classList.remove(rootClass)
        return out
      },
      { selectors, vars, rootClass },
    )

  const open = async (slug, selector) => {
    await openRoute(page, baseUrl, slug)
    await page.waitForSelector(selector)
  }

  await test("--radius-control turns buttons, inputs, select triggers and a toggle group's end item into pills", async () => {
    for (const [slug, selector] of [
      ["button", BTN],
      ["input", INPUT],
      ["select", SELECT_TRIGGER],
      ["toggle-group", TOGGLE_GROUP_START],
    ]) {
      await open(slug, selector)
      eq((await corners([selector]))[selector], "8px", `${selector} default`)
      eq((await corners([selector], { "--radius-control": "9999px" }))[selector], "9999px", `${selector} with --radius-control`)
    }
  })

  await test("--radius-control leaves cards and popovers", async () => {
    await open("card", CARD)
    eq((await corners([CARD], { "--radius-control": "9999px" }))[CARD], "14px", "card")
    await open("popover", '[data-pg="popover-trigger"]')
    await page.locator('[data-pg="popover-trigger"]').click()
    await page.waitForSelector(`${POPOVER}:popover-open`)
    eq((await corners([POPOVER]))[POPOVER], "8px", "popover default")
    eq((await corners([POPOVER], { "--radius-control": "9999px" }))[POPOVER], "8px", "popover with --radius-control")
    eq((await corners([POPOVER], { "--radius-overlay": "0px" }))[POPOVER], "0px", "popover with --radius-overlay")
  })

  await test("--radius-surface squares cards and leaves the buttons on them", async () => {
    await open("card", `${CARD} ${BTN}`)
    const sel = [CARD, `${CARD} ${BTN}`]
    const before = await corners(sel)
    eq(before[CARD], "14px", "card default")
    eq(before[sel[1]], "8px", "button default")
    const after = await corners(sel, { "--radius-surface": "0px" })
    eq(after[CARD], "0px", "card with --radius-surface")
    eq(after[sel[1]], "8px", "button with --radius-surface")
  })

  await test("an input group's button follows --radius-item, not --radius-control", async () => {
    await open("input-group", INPUT_GROUP_BTN)
    eq((await corners([INPUT_GROUP_BTN]))[INPUT_GROUP_BTN], "6px", "default")
    eq((await corners([INPUT_GROUP_BTN], { "--radius-control": "9999px" }))[INPUT_GROUP_BTN], "6px", "with --radius-control")
    eq((await corners([INPUT_GROUP_BTN], { "--radius-item": "0px" }))[INPUT_GROUP_BTN], "0px", "with --radius-item")
  })

  await test("dialogs, panels, badges and checkboxes each follow their own kind", async () => {
    for (const [slug, selector, kind, fallback] of [
      ["alert", ".alert", "--radius-panel", "10px"],
      ["badge", ".badge", "--radius-badge", "8px"],
      ["checkbox", ".checkbox", "--radius-indicator", "6px"],
    ]) {
      await open(slug, selector)
      eq((await corners([selector]))[selector], fallback, `${selector} default`)
      eq((await corners([selector], { [kind]: "0px" }))[selector], "0px", `${selector} with ${kind}`)
      eq((await corners([selector], { "--radius-control": "0px" }))[selector], fallback, `${selector} with --radius-control`)
    }
    await open("dialog", '[data-pg="controlled-open"]')
    await page.locator('[data-pg="controlled-open"]').click()
    await page.waitForSelector(".dialog[open]")
    eq((await corners([".dialog[open]"]))[".dialog[open]"], "10px", "dialog default")
    eq((await corners([".dialog[open]"], { "--radius-dialog": "0px" }))[".dialog[open]"], "0px", "dialog with --radius-dialog")
    eq((await corners([".dialog[open]"], { "--radius-panel": "0px" }))[".dialog[open]"], "10px", "dialog with --radius-panel")
  })

  await test("the tab list stays one 2px step outside its control-radius triggers", async () => {
    await open("tabs", ".tabs-list")
    eq((await corners([".tabs-list"]))[".tabs-list"], "10px", "default")
    eq((await corners([".tabs-list"], { "--radius-control": "0px" }))[".tabs-list"], "2px", "with --radius-control 0")
    eq((await corners([".tabs-list"], { "--radius-control": "20px" }))[".tabs-list"], "22px", "with --radius-control 20px")
  })

  await test("every kind still derives from --radius at the root", async () => {
    await open("card", `${CARD} ${BTN}`)
    const sel = [CARD, `${CARD} ${BTN}`]
    const at = await corners(sel, { "--radius": "1rem" })
    eq(at[CARD], "20px", "card at --radius 1rem")
    eq(at[sel[1]], "14px", "button at --radius 1rem")
  })

  await test("dark mode keeps every corner", async () => {
    await open("card", `${CARD} ${BTN}`)
    const sel = [CARD, `${CARD} ${BTN}`]
    const light = await corners(sel)
    const dark = await corners(sel, {}, "dark")
    eq(dark[CARD], light[CARD], "card")
    eq(dark[sel[1]], light[sel[1]], "button")
  })
}

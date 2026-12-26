import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

const LONG = "Production East Datacenter 1 — primary database cluster"
const EMAIL = "test.account+billing@example.com"
const REPORTED = "Reporting replica EU West 1 — nightly finance exports"
const RESIZED = "Staging West Datacenter 2 — secondary cache cluster"

export default async function run({ page, baseUrl, repoRoot, engine, test, eq, near }) {
  await openRoute(page, baseUrl, "truncate")

  const measure = (sel) =>
    page.locator(`${sel} .truncate-text`).first().evaluate((el) => ({
      clipped: el.scrollWidth > el.clientWidth,
      widths: `${el.scrollWidth}/${el.clientWidth}`,
      tabindex: el.parentElement.getAttribute("tabindex"),
      overflow: getComputedStyle(el).textOverflow,
      space: getComputedStyle(el).whiteSpace,
    }))
  const tip = (text, on = page) =>
    on.evaluate((text) => {
      const found = [...document.querySelectorAll(".truncate-tooltip")].filter((el) => el.textContent === text)
      return found.map((el) => ({ open: el.matches(":popover-open"), hidden: el.getAttribute("aria-hidden"), parent: el.parentElement.tagName }))
    }, text)
  const waitTip = (text, open, on = page) =>
    on.waitForFunction(
      ([text, open]) => {
        const el = [...document.querySelectorAll(".truncate-tooltip")].find((t) => t.textContent === text)
        return open ? !!el?.matches(":popover-open") : !el?.matches(":popover-open")
      },
      [text, open],
    )
  const away = () => page.mouse.move(1, 1)
  const setWidth = (sel, width) => page.locator(sel).evaluate((el, width) => (el.style.inlineSize = width), width)
  const tabStop = (sel, want) =>
    page.waitForFunction(([sel, want]) => document.querySelector(sel)?.getAttribute("tabindex") === want, [sel, want])

  await test("truncate: text that fits has no tooltip and no tab stop", async () => {
    const m = await measure('[data-pg="tr-fit"]')
    eq(m.clipped, false, m.widths)
    eq(m.tabindex, null)
    await page.locator('[data-pg="tr-fit"]').hover()
    eq((await tip("web-01")).length, 0)
    await away()
  })

  await test("truncate: clipped text ends in an ellipsis and takes a tab stop that shows it whole", async () => {
    const m = await measure('[data-pg="tr-clipped"]')
    eq(m.clipped, true, m.widths)
    eq(m.overflow, "ellipsis")
    eq(m.space, "nowrap")
    eq(m.tabindex, "0")
    const clipped = page.locator('[data-pg="tr-clipped"]')
    eq(await clipped.getAttribute("aria-describedby"), null)
    eq(JSON.stringify(await tip(LONG)), JSON.stringify([{ open: false, hidden: "true", parent: "BODY" }]))
    await clipped.focus()
    await waitTip(LONG, true)
    await clipped.blur()
    await waitTip(LONG, false)
    await clipped.hover()
    await waitTip(LONG, true)
    await away()
    await waitTip(LONG, false)
  })

  await test("truncate: Escape closes an open tooltip", async () => {
    const clipped = page.locator('[data-pg="tr-clipped"]')
    await clipped.focus()
    await waitTip(LONG, true)
    await page.keyboard.press("Escape")
    await waitTip(LONG, false)
    await clipped.blur()
  })

  await test("truncate: clipped text in a control shows the whole text through the control", async () => {
    const button = page.locator('[data-pg="tr-control"] button')
    const m = await measure('[data-pg="tr-control"]')
    eq(m.clipped, true, m.widths)
    eq(m.tabindex, null)
    eq(await button.evaluate((el) => el.textContent), EMAIL)
    eq(await button.evaluate((el) => getComputedStyle(el.querySelector(".truncate")).pointerEvents), "none")
    eq(await button.evaluate((el) => !!el.querySelector(".tooltip")), false)
    await button.focus()
    eq((await tip(EMAIL))[0].open, true, "focus opens it at once, without the hover delay")
    await button.blur()
    await waitTip(EMAIL, false)
    const corner = await button.evaluate((el) => {
      const b = el.getBoundingClientRect()
      const t = el.querySelector(".truncate").getBoundingClientRect()
      const x = b.left + 2
      const y = b.top + 2
      return { x, y, outside: x < t.left || y < t.top }
    })
    eq(corner.outside, true, "the hover point is the button's padding")
    await page.mouse.move(corner.x, corner.y)
    await waitTip(EMAIL, true)
    await page.locator('[data-pg="tr-control"] .truncate-text').hover()
    eq((await tip(EMAIL))[0].open, true, "moving onto the text keeps it open")
    await away()
    await waitTip(EMAIL, false)
  })

  await test("truncate: a control holds its hover reveal back by delay, and a touch never opens it", async () => {
    const button = page.locator('[data-pg="tr-control"] button')
    const enter = (pointerType) =>
      button.evaluate((el, pointerType) => {
        el.dispatchEvent(new PointerEvent("pointerleave", { pointerType }))
        el.dispatchEvent(new PointerEvent("pointerenter", { pointerType }))
      }, pointerType)
    await enter("touch")
    await page.waitForTimeout(800)
    eq((await tip(EMAIL))[0].open, false, "a touch never opens it")
    await enter("mouse")
    const started = Date.now()
    eq((await tip(EMAIL))[0].open, false, "closed right after a mouse enters")
    await waitTip(EMAIL, true)
    const waited = Date.now() - started
    eq(waited >= 300, true, `opened after ${waited}ms`)
    await button.evaluate((el) => el.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" })))
    await waitTip(EMAIL, false)
  })

  await test("truncate: a tap on a control opens nothing, and a keyboard focus or a mouse hover after it does", async () => {
    const context = await page.context().browser().newContext({ hasTouch: true })
    try {
      const phone = await context.newPage()
      await openRoute(phone, baseUrl, "truncate")
      const button = phone.locator('[data-pg="tr-control"] button')
      await phone.waitForFunction((text) => [...document.querySelectorAll(".truncate-tooltip")].some((el) => el.textContent === text), EMAIL)
      await button.evaluate((el) => el.addEventListener("click", () => (window.__tapped = true)))
      await button.tap()
      await phone.waitForFunction(() => window.__tapped)
      // Safari's tap moves no focus to a button, so only Chrome proves the focus was skipped.
      if (engine === "chrome") eq(await button.evaluate((el) => el === document.activeElement), true, "precondition: the tap focused the button")
      eq((await tip(EMAIL, phone))[0].open, false, "the tap opened nothing")
      await phone.keyboard.press("Tab")
      await button.focus()
      await waitTip(EMAIL, true, phone)
      await button.blur()
      await waitTip(EMAIL, false, phone)
      // WebKit leaves the mouse where the tap was, and entering needs it outside.
      await phone.mouse.move(1, 1)
      await button.hover({ position: { x: 3, y: 3 } })
      await waitTip(EMAIL, true, phone)
    } finally {
      await context.close()
    }
  })

  await test("truncate: in a button or a link, only the focus a touch press brings opens nothing", async () => {
    const texts = { button: "Backup vault North 1 — weekly retention copies", link: "Archive bucket South 3 — quarterly cold storage" }
    await mounter({ page, repoRoot })(["ui/truncate/truncate.jsx"], { toString: () => `({ h, kit }) => () => h("div", null,
      h("button", { id: "button", style: { width: 120 } }, h(kit.Truncate, { text: "${texts.button}" })),
      h("a", { id: "link", href: "#truncate", style: { display: "block", width: 120 } }, h(kit.Truncate, { text: "${texts.link}" })),
      h("button", { id: "fits" }, h(kit.Truncate, { text: "db-07" })))` }, async ({ at }) => {
      const press = (id, pointerType) => at(id).dispatchEvent("pointerdown", { pointerType })
      for (const [name, text] of Object.entries(texts)) {
        const id = `#${name}`
        const focusOpens = async (want, label) => {
          await at(id).focus()
          eq(await at(id).evaluate((el) => el === document.activeElement), true, `${name}: precondition: it took focus`)
          eq((await tip(text))[0].open, want, `${name}: ${label}`)
          await at(id).blur()
          await waitTip(text, false)
        }
        await press(id, "touch")
        await focusOpens(false, "the focus of a touch press")
        await focusOpens(true, "the next focus")
        await press(id, "touch")
        await page.keyboard.press("Shift")
        await focusOpens(true, "a keyboard focus after a touch press that moved none")
        for (const pointerType of ["mouse", "pen"]) {
          await press(id, "touch")
          await press(id, pointerType)
          await focusOpens(true, `the focus of a ${pointerType} press after a touch`)
        }
      }
      await press("#fits", "touch")
      await at("#fits").focus()
      eq((await tip("db-07")).length, 0, "text that fits has nothing to open")
    })
  })

  await test("truncate: outside a control a touch press opens nothing, and an open tooltip leaves the text undescribed", async () => {
    const clipped = page.locator('[data-pg="tr-clipped"]')
    await clipped.dispatchEvent("pointerdown", { pointerType: "touch" })
    await clipped.focus()
    eq(await clipped.evaluate((el) => el === document.activeElement), true, "precondition: it took focus")
    eq((await tip(LONG))[0].open, false, "the focus of a touch press")
    await clipped.blur()
    await clipped.focus()
    await waitTip(LONG, true)
    eq(await clipped.getAttribute("aria-describedby"), null)
    await clipped.blur()
    await waitTip(LONG, false)
  })

  await test("truncate: an empty cell renders nothing clipped", async () => {
    const states = await page
      .locator('[data-pg="tr-table"] tbody .truncate')
      .evaluateAll((els) => els.map((el) => ({ text: el.textContent, tabindex: el.getAttribute("tabindex") })))
    eq(states.length, 6)
    const width = await page.locator('[data-pg="tr-table"]').evaluate((el) => el.getBoundingClientRect().width)
    eq(width > 300, true, `the table is laid out at ${width}px`)
    eq(states.find((s) => s.text === "web-01").tabindex, null, "a short name fits its cell")
    eq(JSON.stringify(states.filter((s) => s.text === "")), JSON.stringify([{ text: "", tabindex: null }]))
    eq(states.some((s) => s.tabindex === "0"), true, "a long name in the table is clipped")
  })

  await test("truncate: delay holds the hover reveal back, and focus shows it at once", async () => {
    const delayed = page.locator('[data-pg="tr-delay"] .truncate')
    const key = await delayed.textContent()
    eq((await measure('[data-pg="tr-delay"]')).clipped, true)
    await delayed.hover()
    const started = Date.now()
    eq((await tip(key))[0].open, false, "closed right after the hover")
    await waitTip(key, true)
    const waited = Date.now() - started
    eq(waited >= 400, true, `opened after ${waited}ms`)
    await away()
    await waitTip(key, false)
    await delayed.focus()
    eq((await tip(key))[0].open, true)
    await delayed.blur()
    await waitTip(key, false)
  })

  await test("truncate: a delay set after mount keeps measuring the clip", async () => {
    const trigger = '[data-pg="tr-delay"] .truncate'
    const toggle = page.locator('[data-pg="tr-delay-demo"] button')
    await tabStop(trigger, "0")
    eq(await toggle.textContent(), "Remove delay")
    await toggle.click()
    await toggle.click()
    eq(await toggle.textContent(), "Remove delay")
    await page.waitForTimeout(200)
    eq(await page.locator(trigger).getAttribute("tabindex"), "0", "still clipped once delay is set")
    await setWidth('[data-pg="tr-delay"]', "120rem")
    await page.waitForTimeout(200)
    eq(await page.locator(trigger).getAttribute("tabindex"), null, "widened to fit, the tab stop goes")
    await setWidth('[data-pg="tr-delay"]', "12rem")
    await tabStop(trigger, "0")
  })

  await test("truncate: onClipChange reports the clip, and no tooltip or tab stop is drawn", async () => {
    const box = '[data-pg="tr-report"] > div'
    const status = (want) =>
      page.waitForFunction((want) => document.querySelector('[data-pg="tr-report"] .tr-status').textContent === want, want)
    await setWidth(box, "10rem")
    await status("Clipped")
    const m = await measure('[data-pg="tr-report"]')
    eq(m.clipped, true, m.widths)
    eq(m.tabindex, null)
    await page.locator('[data-pg="tr-report"] .truncate').hover()
    eq((await tip(REPORTED)).length, 0)
    await away()
    await setWidth(box, "60rem")
    await status("Fits")
    eq((await measure('[data-pg="tr-report"]')).clipped, false)
    await setWidth(box, "14rem")
    await status("Clipped")
  })

  await test("truncate: a new text is measured again without a resize", async () => {
    const swap = page.locator('[data-pg="tr-report"] button')
    const status = (want) =>
      page.waitForFunction((want) => document.querySelector('[data-pg="tr-report"] .tr-status').textContent === want, want)
    eq(await swap.textContent(), "Short name")
    await swap.click()
    await status("Fits")
    eq(await page.locator('[data-pg="tr-report"] .truncate').textContent(), "replica-01")
    await swap.click()
    await status("Clipped")
  })

  await test("truncate: a resize closes an open tooltip, and widening to fit drops it", async () => {
    const box = '[data-pg="tr-resize"]'
    const trigger = '[data-pg="tr-resize"] .truncate'
    await tabStop(trigger, "0")
    await page.locator(trigger).focus()
    await waitTip(RESIZED, true)
    await setWidth(box, "13rem")
    await waitTip(RESIZED, false)
    eq(await page.locator(trigger).getAttribute("tabindex"), "0", "still clipped after a small resize")
    await setWidth(box, "60rem")
    await tabStop(trigger, null)
    eq((await measure(box)).clipped, false)
    eq((await tip(RESIZED)).length, 0)
    await setWidth(box, "14rem")
    await tabStop(trigger, "0")
  })

  await test("truncate: text clipped by under a pixel still takes a tab stop", async () => {
    const box = '[data-pg="tr-resize"]'
    const trigger = `${box} .truncate`
    await setWidth(box, "60rem")
    await tabStop(trigger, null)
    const natural = await page.locator(`${box} .truncate-text`).evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().width
    })
    for (let k = 4; k <= 60; k += 4) {
      await setWidth(box, `${natural - k / 64}px`)
      const state = await page.locator(`${box} .truncate-text`).evaluate(
        (el) =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                setTimeout(() => {
                  const range = document.createRange()
                  range.selectNodeContents(el)
                  resolve({
                    overflow: range.getBoundingClientRect().width - el.getBoundingClientRect().width,
                    widths: `${el.scrollWidth}/${el.clientWidth}`,
                    tabindex: el.parentElement.getAttribute("tabindex"),
                  })
                }, 50),
              ),
            ),
          ),
      )
      eq(state.overflow > 0, true, `k=${k}: the text overflows its box`)
      eq(state.tabindex, "0", `overflow ${state.overflow}px, scroll/client ${state.widths}`)
    }
    await setWidth(box, "14rem")
    await tabStop(trigger, "0")
  })

  await test("truncate: RTL clips at the left end, LTR at the right", async () => {
    const ends = (sel) =>
      page.locator(`${sel} .truncate-text`).first().evaluate((el) => {
        const node = el.firstChild
        const range = document.createRange()
        const glyph = (i) => {
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const r = range.getBoundingClientRect()
          return { left: r.left, right: r.right }
        }
        range.selectNodeContents(node)
        const all = range.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        return {
          dir: getComputedStyle(el).direction,
          clipped: el.scrollWidth > el.clientWidth,
          left: box.left,
          right: box.right,
          first: glyph(0),
          text: { left: all.left, right: all.right },
        }
      })
    const rtl = await ends('[data-pg="tr-rtl"]')
    eq(rtl.dir, "rtl")
    eq(rtl.clipped, true)
    near(rtl.first.right, rtl.right, 2, "the first letter sits at the right edge")
    eq(rtl.text.left < rtl.left - 20, true, `the text runs past the left edge: ${rtl.text.left} < ${rtl.left}`)
    const ltr = await ends('[data-pg="tr-clipped"]')
    eq(ltr.dir, "ltr")
    near(ltr.first.left, ltr.left, 2, "the first letter sits at the left edge")
    eq(ltr.text.right > ltr.right + 20, true, `the text runs past the right edge: ${ltr.text.right} > ${ltr.right}`)
  })
  await test("truncate: text that grows past an unchanged box is measured again", async () => {
    const text = page.locator('[data-pg="tr-fit"] .truncate-text')
    eq((await measure('[data-pg="tr-fit"]')).tabindex, null)
    await text.evaluate((el) => (el.style.letterSpacing = "3rem"))
    const state = await text.evaluate(
      (el) =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              setTimeout(
                () =>
                  resolve({
                    clipped: el.scrollWidth > el.clientWidth,
                    widths: `${el.scrollWidth}/${el.clientWidth}`,
                    tabindex: el.parentElement.getAttribute("tabindex"),
                  }),
                50,
              ),
            ),
          ),
        ),
    )
    await text.evaluate((el) => (el.style.letterSpacing = ""))
    eq(state.clipped, true, state.widths)
    eq(state.tabindex, "0", "text that now overflows must take a tab stop")
  })
  await test("truncate: the tooltip of RTL text keeps the right-to-left direction", async () => {
    const trigger = page.locator('[data-pg="tr-rtl"] .truncate')
    const text = await trigger.textContent()
    eq(await trigger.getAttribute("tabindex"), "0", "the RTL text is clipped")
    await trigger.focus()
    await waitTip(text, true)
    const dir = await page.evaluate((text) => {
      const el = [...document.querySelectorAll(".truncate-tooltip")].find((t) => t.textContent === text)
      return getComputedStyle(el).direction
    }, text)
    await trigger.blur()
    await waitTip(text, false)
    eq(dir, "rtl")
    const ltr = await page.evaluate(
      (text) => getComputedStyle([...document.querySelectorAll(".truncate-tooltip")].find((t) => t.textContent === text)).direction,
      LONG,
    )
    eq(ltr, "ltr", "an LTR tooltip stays LTR")
  })

  await test("truncate: clipped text in a menu checkbox item takes no tab stop of its own", async () => {
    const text = "Region and availability zone of the primary replica"
    await page.locator('[data-pg="tr-menu-trigger"]').click()
    await page.locator('[data-pg="tr-menu"] .truncate').first().waitFor()
    const m = await measure('[data-pg="tr-menu"] [role="menuitemcheckbox"]')
    eq(m.clipped, true, m.widths)
    eq(m.tabindex, null)
    await page.locator('[data-pg="tr-menu"] [role="menuitemcheckbox"]').first().hover({ position: { x: 4, y: 4 } })
    await waitTip(text, true)
    await page.keyboard.press("Escape")
    await page.locator('[data-pg="tr-menu"]').waitFor({ state: "hidden" })
    await away()
  })
  await test("truncate: the tooltip follows a direction change made after mount", async () => {
    const box = page.locator('[data-pg="tr-default"]')
    const clipped = page.locator('[data-pg="tr-clipped"]')
    await box.evaluate((el) => el.setAttribute("dir", "rtl"))
    eq(await clipped.locator(".truncate-text").evaluate((el) => getComputedStyle(el).direction), "rtl", "the text itself is now RTL")
    eq(await clipped.getAttribute("tabindex"), "0", "still clipped")
    await clipped.focus()
    await waitTip(LONG, true)
    const dir = await page.evaluate(
      (text) => getComputedStyle([...document.querySelectorAll(".truncate-tooltip")].find((t) => t.textContent === text)).direction,
      LONG,
    )
    await clipped.blur()
    await waitTip(LONG, false)
    await box.evaluate((el) => el.removeAttribute("dir"))
    eq(dir, "rtl")
  })
}

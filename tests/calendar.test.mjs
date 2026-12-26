import { readFileSync } from "node:fs"
import { join } from "node:path"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#calendar`)

  const cal = (pg) => page.locator(`[data-pg="${pg}"]`)
  const day = (pg, key) => page.locator(`[data-pg="${pg}"] [data-day-key="${key}"]`)
  const focusedKey = () => page.evaluate(() => document.activeElement?.dataset.dayKey ?? null)

  await cal("cal-single").waitFor()

  await test("month grid: caption, weekday headers, the weeks of January 2026", async () => {
    eq(await cal("cal-single").locator(".calendar-caption-label").textContent(), "January 2026")
    eq(await cal("cal-single").locator(".calendar-weekday").count(), 7, "seven weekday headers")
    eq(
      await cal("cal-single").locator(".calendar-weekday").first().textContent(),
      "Sun",
      "en-US weeks start on Sunday"
    )
    eq(
      await cal("cal-single").locator(".calendar-weekday").first().getAttribute("abbr"),
      "Sunday",
      "abbr carries the long name"
    )
    eq(await cal("cal-single").locator("[role=grid]").count(), 1, "the month is a grid")
    eq(await cal("cal-single").locator(".calendar-week").count(), 5, "January 2026 spans 5 weeks")
    eq(
      await day("cal-single", "2025-12-28").getAttribute("data-outside"),
      "",
      "leading outside day rendered"
    )
  })

  await test("the selected day is marked and labelled", async () => {
    eq(await day("cal-single", "2026-01-15").getAttribute("data-selected-single"), "true", "selected")
    eq(await day("cal-single", "2026-01-15").getAttribute("aria-selected"), "true", "aria-selected")
    eq(
      await day("cal-single", "2026-01-15").getAttribute("aria-label"),
      "January 15, 2026",
      "long date label"
    )
    eq(await day("cal-single", "2026-01-16").getAttribute("data-selected-single"), null, "others not")
  })

  await test("clicking selects, clicking the selected day clears", async () => {
    await day("cal-single", "2026-01-20").click()
    eq(await cal("cal-single-state").textContent(), "2026-01-20", "state updated")
    await day("cal-single", "2026-01-20").click()
    eq(await cal("cal-single-state").textContent(), "none", "same day clears the selection")
    await day("cal-single", "2026-01-15").click()
    eq(await cal("cal-single-state").textContent(), "2026-01-15", "reselected")
  })

  await test("nav buttons move the displayed month", async () => {
    await cal("cal-single").locator('[aria-label="Next month"]').click()
    eq(await cal("cal-single").locator(".calendar-caption-label").textContent(), "February 2026")
    await cal("cal-single").locator('[aria-label="Previous month"]').click()
    await cal("cal-single").locator('[aria-label="Previous month"]').click()
    eq(await cal("cal-single").locator(".calendar-caption-label").textContent(), "December 2025")
    await cal("cal-single").locator('[aria-label="Next month"]').click()
    eq(await cal("cal-single").locator(".calendar-caption-label").textContent(), "January 2026")
  })

  await test("one tab stop: the selected day carries tabindex 0", async () => {
    eq(await day("cal-single", "2026-01-15").getAttribute("tabindex"), "0", "selected day roves")
    eq(await day("cal-single", "2026-01-16").getAttribute("tabindex"), "-1", "the rest are -1")
  })

  await test("arrows, Home/End and PageDown walk the grid", async () => {
    await day("cal-single", "2026-01-15").focus()
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-01-16", "ArrowRight = next day")
    await page.keyboard.press("ArrowDown")
    eq(await focusedKey(), "2026-01-23", "ArrowDown = next week")
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("ArrowLeft")
    eq(await focusedKey(), "2026-01-15", "ArrowUp/ArrowLeft come back")
    await page.keyboard.press("Home")
    eq(await focusedKey(), "2026-01-11", "Home = start of the week")
    await page.keyboard.press("End")
    eq(await focusedKey(), "2026-01-17", "End = end of the week")
    await page.keyboard.press("PageDown")
    eq(await focusedKey(), "2026-02-17", "PageDown = same day next month")
    eq(
      await cal("cal-single").locator(".calendar-caption-label").textContent(),
      "February 2026",
      "the grid followed the focus"
    )
    await page.keyboard.down("Shift")
    await page.keyboard.press("PageUp")
    await page.keyboard.up("Shift")
    eq(await focusedKey(), "2025-02-17", "Shift+PageUp = same day a year back")
    // walk back to January 2026 for the remaining tests (a same-URL goto is a
    // same-document hash navigation — it would not reset the page)
    await page.keyboard.down("Shift")
    await page.keyboard.press("PageDown")
    await page.keyboard.up("Shift")
    await page.keyboard.press("PageUp")
    eq(await focusedKey(), "2026-01-17", "back in January 2026")
  })

  await test("focus stepping over the month edge navigates the grid", async () => {
    await day("cal-single", "2026-01-31").focus()
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-02-01", "stepped into February")
    eq(await cal("cal-single").locator(".calendar-caption-label").textContent(), "February 2026")
  })

  await test("disabled matchers block selection", async () => {
    const saturday = day("cal-disabled", "2026-01-17")
    eq(await saturday.isDisabled(), true, "weekend disabled by dayOfWeek")
    eq(await saturday.getAttribute("aria-disabled"), "true", "aria-disabled")
    eq(await day("cal-disabled", "2026-01-05").isDisabled(), true, "before the cutoff disabled")
    eq(await day("cal-disabled", "2026-01-13").isDisabled(), false, "a Tuesday after it is enabled")
  })

  await test("disabled days: the tab stop falls to the first enabled day in view", async () => {
    eq(await day("cal-disabled", "2026-01-01").isDisabled(), true, "the first of the month is disabled")
    const stops = cal("cal-disabled").locator('[data-day-key][tabindex="0"]')
    eq(await stops.count(), 1, "one tab stop")
    eq(await stops.first().getAttribute("data-day-key"), "2026-01-12", "first enabled day holds it")
    await cal("cal-disabled").locator('[aria-label="Next month"]').focus()
    await page.keyboard.press("Tab")
    eq(await focusedKey(), "2026-01-12", "Tab from the nav reaches the grid")
  })

  await test("disabled today: the tab stop moves past it", async () => {
    const { todayKey, tomorrowKey, sameMonth } = await page.evaluate(() => {
      const pad = (n) => String(n).padStart(2, "0")
      const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      return { todayKey: key(now), tomorrowKey: key(next), sameMonth: next.getMonth() === now.getMonth() }
    })
    eq(await day("cal-past", todayKey).isDisabled(), true, "today is disabled")
    const stops = cal("cal-past").locator('[data-day-key][tabindex="0"]:not([disabled])')
    // on the last day of a month nothing in view is enabled, so no day can hold the stop
    eq(await stops.count(), sameMonth ? 1 : 0, "one enabled tab stop when any day is enabled")
    if (sameMonth) eq(await stops.first().getAttribute("data-day-key"), tomorrowKey, "tomorrow holds it")
  })

  await test("disabled days: arrows, Home and End step over them", async () => {
    await day("cal-disabled", "2026-01-16").focus()
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-01-19", "Friday → Monday over the weekend")
    await page.keyboard.press("ArrowLeft")
    eq(await focusedKey(), "2026-01-16", "Monday → Friday")
    await day("cal-disabled", "2026-01-14").focus()
    await page.keyboard.press("Home")
    eq(await focusedKey(), "2026-01-12", "Home lands on the week's first enabled day")
    await page.keyboard.press("End")
    eq(await focusedKey(), "2026-01-16", "End lands on the week's last enabled day")
    await day("cal-disabled", "2026-01-12").focus()
    await page.keyboard.press("ArrowUp")
    eq(await focusedKey(), "2026-01-12", "no enabled day above: focus stays")
    eq(
      await cal("cal-disabled").locator(".calendar-caption-label").textContent(),
      "January 2026",
      "and the month stays"
    )
  })

  await test("disabled days: PageUp and PageDown step over them in the page direction", async () => {
    await day("cal-disabled", "2026-01-30").focus()
    await page.keyboard.press("PageDown")
    eq(await focusedKey(), "2026-03-02", "Feb 28 is a Saturday: on through the weekend to Monday")
    await page.keyboard.press("PageUp")
    eq(await focusedKey(), "2026-02-02", "back a month to an enabled Monday")
    await page.keyboard.press("PageUp")
    eq(await focusedKey(), "2026-02-02", "everything before the cutoff is disabled: focus stays")
    eq(
      await cal("cal-disabled").locator(".calendar-caption-label").textContent(),
      "February 2026",
      "and the month stays"
    )
  })

  await test("keys in the dropdowns and nav buttons stay with those controls", async () => {
    const year = cal("cal-dropdown").locator('[aria-label="Year"]')
    await year.focus()
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Escape")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Year", "Year select keeps focus")
    await year.selectOption("2027")
    eq(await year.inputValue(), "2027", "the year changed")
    eq(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      "Year",
      "a picked year keeps focus on the select"
    )
    await year.selectOption("2026")
    const next = cal("cal-single").locator('[aria-label="Next month"]')
    await next.focus()
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("End")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Next month", "nav button keeps focus")
  })

  await test("today is marked in the current month", async () => {
    const key = await page.evaluate(() => {
      const now = new Date()
      const pad = (n) => String(n).padStart(2, "0")
      return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    })
    eq(await day("cal-today", key).getAttribute("data-today"), "", "today's button marked")
    eq(await day("cal-today", key).getAttribute("tabindex"), "0", "today is the tab stop")
  })

  await test("bounds hide outside days and stop the nav", async () => {
    eq(
      await cal("cal-bounded").locator(".calendar-day--hidden").count() > 0,
      true,
      "outside days rendered as empty cells"
    )
    eq(
      await cal("cal-bounded").locator('[aria-label="Previous month"]').isDisabled(),
      true,
      "January 2026 is the start bound"
    )
    eq(
      await cal("cal-bounded").locator('[aria-label="Next month"]').isDisabled(),
      false,
      "next month is in bounds"
    )
  })

  await test("bounds: Home steps back inside the bounds", async () => {
    await day("cal-bounded", "2026-01-02").focus()
    await page.keyboard.press("Home")
    eq(await focusedKey(), "2026-01-01", "Home lands on the week's first in-bounds day")
  })

  await test("dropdown caption jumps month and year", async () => {
    const dropdowns = cal("cal-dropdown").locator(".calendar-dropdown")
    await dropdowns.first().selectOption("5")
    await dropdowns.last().selectOption("2027")
    eq(await day("cal-dropdown", "2027-06-15").count(), 1, "June 2027 rendered")
    eq(
      await dropdowns.first().locator("option").first().textContent(),
      "Jan",
      "months are short names"
    )
  })

  await test("multiple: days toggle independently", async () => {
    await day("cal-multiple", "2026-01-05").click()
    await day("cal-multiple", "2026-01-09").click()
    eq(await cal("cal-multiple-state").textContent(), "5,9", "both kept, sorted")
    await day("cal-multiple", "2026-01-05").click()
    eq(await cal("cal-multiple-state").textContent(), "9", "clicking again removes one")
    eq(
      await day("cal-multiple", "2026-01-09").getAttribute("data-selected-single"),
      "true",
      "each selected day is marked"
    )
  })

  await test("range: two clicks build it, a third restarts, an earlier click swaps", async () => {
    await day("cal-range", "2026-01-12").click()
    eq(await cal("cal-range-state").textContent(), "2026-01-12 → …", "first click sets from")
    await day("cal-range", "2026-01-16").click()
    eq(await cal("cal-range-state").textContent(), "2026-01-12 → 2026-01-16", "second completes it")
    eq(
      await day("cal-range", "2026-01-12").getAttribute("data-range-start"),
      "true",
      "start marked"
    )
    eq(await day("cal-range", "2026-01-14").getAttribute("data-range-middle"), "true", "middle")
    eq(await day("cal-range", "2026-01-16").getAttribute("data-range-end"), "true", "end marked")
    eq(
      await day("cal-range", "2026-01-14").getAttribute("data-selected-single"),
      null,
      "range days are not marked as single selections"
    )

    await day("cal-range", "2026-01-20").click()
    eq(await cal("cal-range-state").textContent(), "2026-01-20 → …", "third click restarts")
    await day("cal-range", "2026-01-18").click()
    eq(
      await cal("cal-range-state").textContent(),
      "2026-01-18 → 2026-01-20",
      "an earlier second click swaps the ends"
    )
  })

  await test("range: an in-progress range previews the hovered end", async () => {
    await day("cal-range", "2026-01-05").click()
    await day("cal-range", "2026-01-08").hover()
    eq(await day("cal-range", "2026-01-06").getAttribute("data-range-middle"), "true", "preview fill")
    eq(await day("cal-range", "2026-01-08").getAttribute("data-range-end"), "true", "preview end")
    eq(
      await day("cal-range", "2026-01-08").getAttribute("aria-selected"),
      null,
      "the preview is visual only — nothing is selected yet"
    )
    await page.mouse.move(0, 0)
    eq(
      await day("cal-range", "2026-01-06").getAttribute("data-range-middle"),
      null,
      "leaving clears the preview"
    )
  })

  await test("two months share one nav; week numbers label the rows", async () => {
    const captions = cal("cal-range").locator(".calendar-caption-label")
    eq(await captions.count(), 2, "two month grids")
    eq(await captions.first().textContent(), "January 2026")
    eq(await captions.last().textContent(), "February 2026")
    eq(await cal("cal-range").locator('[aria-label="Next month"]').count(), 1, "one nav")
    await cal("cal-range").locator('[aria-label="Next month"]').click()
    eq(await captions.first().textContent(), "February 2026", "the window slides by one month")
    eq(await captions.last().textContent(), "March 2026")
    await cal("cal-range").locator('[aria-label="Previous month"]').click()

    const weekNumbers = cal("cal-range").locator(".calendar-week-number")
    eq(await weekNumbers.first().textContent(), "1", "ISO week 1 holds 2026-01-01")
    eq(await weekNumbers.nth(1).textContent(), "2", "then week 2")
  })

  await test("two months: an outside day yields its key and tab stop to its own month", async () => {
    const next = cal("cal-range").locator('[aria-label="Next month"]')
    await next.click()
    await next.click()
    const grids = cal("cal-range").locator(".calendar-month")
    eq(await grids.first().locator(".calendar-caption-label").textContent(), "March 2026")
    const outsideCopy = grids.first().locator('[data-day="April 1, 2026"]')
    eq(await outsideCopy.getAttribute("data-outside"), "", "March's grid shows April 1 as an outside day")
    eq(await outsideCopy.getAttribute("data-day-key"), null, "the outside copy carries no key")
    eq(await day("cal-range", "2026-04-01").count(), 1, "one button holds April 1's key")

    await day("cal-range", "2026-03-31").focus()
    eq(await cal("cal-range").locator('[tabindex="0"]').count(), 1, "one tab stop in the root")
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-04-01", "ArrowRight from March 31 reaches April 1")
    eq(
      await page.evaluate(() => document.activeElement.closest(".calendar-month") === document.querySelectorAll('[data-pg="cal-range"] .calendar-month')[1]),
      true,
      "focus landed in April's grid"
    )
    eq(await cal("cal-range").locator('[tabindex="0"]').count(), 1, "still one tab stop")

    await outsideCopy.focus()
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-04-02", "arrows still work from the outside copy")

    const prev = cal("cal-range").locator('[aria-label="Previous month"]')
    await prev.click()
    await prev.click()
  })

  await test("one month: outside days keep their key and stay out of the tab order", async () => {
    eq(await day("cal-multiple", "2025-12-28").getAttribute("data-outside"), "", "outside day")
    eq(await day("cal-multiple", "2025-12-28").getAttribute("tabindex"), "-1", "not a tab stop")
    eq(await cal("cal-multiple").locator('[tabindex="0"]').count(), 1, "one tab stop in the root")
  })

  await test("rtl: arrow keys mirror and the locale sets the week start", async () => {
    eq(
      await cal("cal-rtl").locator(".calendar-weekday").first().getAttribute("abbr"),
      "السبت",
      "ar-EG weeks start on Saturday"
    )
    await day("cal-rtl", "2026-01-15").focus()
    await page.keyboard.press("ArrowLeft")
    eq(await focusedKey(), "2026-01-16", "ArrowLeft moves forward under rtl")
    await page.keyboard.press("ArrowRight")
    eq(await focusedKey(), "2026-01-15", "ArrowRight moves back")
  })

  await openRoute(page, baseUrl, "calendar")
  const mount = mounter({ page, repoRoot })

  await test("a year whose current month is out of bounds opens its nearest month", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () =>
      h(kit.Calendar, { captionLayout: "dropdown", defaultMonth: new Date(2025, 0, 1), startMonth: new Date(2024, 2, 1), endMonth: new Date(2026, 5, 1) }),
    async ({ at }) => {
      const shown = async () => `${await at('select[aria-label="Year"]').inputValue()}-${await at('select[aria-label="Month"]').inputValue()}`
      eq(await shown(), "2025-0", "precondition: January 2025")
      await at('select[aria-label="Year"]').selectOption("2024")
      eq(await shown(), "2024-2", "March 2024 is the first allowed month")
      await at('select[aria-label="Year"]').selectOption("2025")
      await at('select[aria-label="Month"]').selectOption("10")
      await at('select[aria-label="Year"]').selectOption("2026")
      eq(await shown(), "2026-5", "June 2026 is the last")
    })
  })

  await test("two months stay inside endMonth when a year past it is picked", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () =>
      h(kit.Calendar, { captionLayout: "dropdown", numberOfMonths: 2, defaultMonth: new Date(2025, 10, 1), startMonth: new Date(2025, 0, 1), endMonth: new Date(2026, 5, 1) }),
    async ({ at }) => {
      await at('select[aria-label="Year"]').first().selectOption("2026")
      eq((await at('select[aria-label="Month"]').evaluateAll((els) => els.map((el) => el.value))).join(), "4,5", "May and June")
    })
  })

  const selectedDays = (at, root = "") =>
    at(`${root} [aria-selected="true"]`).evaluateAll((days) => days.map((day) => day.dataset.dayKey).join())

  for (const [mode, picked] of [
    ["single", "2026-01-20"],
    ["multiple", "2026-01-15,2026-01-20"],
    ["range", "2026-01-15,2026-01-16,2026-01-17,2026-01-18,2026-01-19,2026-01-20"],
  ]) {
    await test(`${mode}: an owner that starts and ends with undefined shows no day at the end`, async () => {
      const warnings = []
      const onConsole = (message) => message.type() === "warning" && warnings.push(message.text())
      page.on("console", onConsole)
      try {
        await mount(["ui/calendar/calendar.jsx"], ({ React, h, kit, probe }) => () => {
          const [selected, setSelected] = React.useState()
          const [mode, setMode] = React.useState(null)
          probe.setMode = setMode
          return mode && h("div", null,
            h(kit.Calendar, { mode, selected, onSelect: setSelected, defaultMonth: new Date(2026, 0, 1), locale: "en-US" }),
            h("button", { id: "clear", onClick: () => setSelected(undefined) }, "Clear"),
            h("b", null, selected === undefined ? "none" : "some"))
        }, async ({ at }) => {
          await page.evaluate((mode) => window.__probe.setMode(mode), mode)
          await at('[data-day-key="2026-01-15"]').click()
          await at('[data-day-key="2026-01-20"]').click()
          eq(await selectedDays(at), picked, "precondition: the clicks selected")
          await at(mode === "single" ? '[data-day-key="2026-01-20"]' : "#clear").click()
          eq(await at("b").textContent(), "none", "precondition: the owner holds nothing")
          eq(await selectedDays(at), "", "no day is selected")
        })
      } finally {
        page.off("console", onConsole)
      }
      eq(warnings.join("\n"), "", "no controlled-mode warning")
    })
  }

  await test("the selected prop decides who holds the selection: absent the calendar does, null the owner", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit, log }) => () => {
      const props = { defaultMonth: new Date(2026, 0, 1), onSelect: (date) => log.push(date?.getDate() ?? null) }
      return [
        h(kit.Calendar, { key: 1, className: "own", ...props }),
        h(kit.Calendar, { key: 2, className: "owned", selected: null, ...props }),
      ]
    }, async ({ at, log }) => {
      await at('.own [data-day-key="2026-01-15"]').click()
      eq(await selectedDays(at, ".own"), "2026-01-15", "absent: the click selects")
      await at('.own [data-day-key="2026-01-15"]').click()
      eq(await selectedDays(at, ".own"), "", "and a second click clears")
      await at('.owned [data-day-key="2026-01-15"]').click()
      eq(await selectedDays(at, ".owned"), "", "null: nothing until the owner says so")
      eq(await log(), "[15,null,15]", "every click is reported")
    })
  })

  await test("an Invalid Date in any date prop is no date", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () => {
      const bad = new Date("")
      const cases = {
        single: { mode: "single", value: bad },
        multiple: { mode: "multiple", value: [bad] },
        range: { mode: "range", value: { from: bad, to: bad } },
      }
      return [
        ...Object.entries(cases).flatMap(([name, { mode, value }]) => [
          h(kit.Calendar, { key: name, className: `${name}-selected`, mode, selected: value, locale: "en-US" }),
          h(kit.Calendar, { key: `${name}-default`, className: `${name}-default`, mode, defaultSelected: value, locale: "en-US" }),
        ]),
        h(kit.Calendar, { key: "months", className: "months", month: bad, defaultMonth: bad, locale: "en-US" }),
        h(kit.Calendar, { key: "bounds", className: "bounds", startMonth: bad, endMonth: bad, captionLayout: "dropdown" }),
      ]
    }, async ({ at }) => {
      const now = await page.evaluate(() => new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date()))
      for (const name of ["single-selected", "single-default", "multiple-selected", "multiple-default", "range-selected", "range-default", "months"]) {
        eq(await at(`.${name} .calendar-caption-label`).textContent(), now, `${name} opens this month`)
        eq(await selectedDays(at, `.${name}`), "", `${name} selects nothing`)
      }
      eq(await at('.bounds [aria-label="Year"] option').count(), 21, "ten years either side of this one")
    })
  })

  await test("a null startMonth or endMonth is no bound, each on its own", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () => {
      const april = new Date(2026, 3, 1)
      const cases = {
        start: { startMonth: null },
        end: { endMonth: null },
        both: { startMonth: null, endMonth: null },
        until: { startMonth: null, endMonth: april },
        since: { startMonth: april, endMonth: null },
      }
      return Object.entries(cases).map(([name, bounds]) =>
        h(kit.Calendar, { key: name, className: name, defaultMonth: april, locale: "en-US", ...bounds }))
    }, async ({ at }) => {
      const nav = (name, label) => at(`.${name} [aria-label="${label} month"]`)
      const caption = (name) => at(`.${name} .calendar-caption-label`).textContent()
      const disabledDays = (name) =>
        at(`.${name} .calendar-day-button:disabled`).evaluateAll((days) => days.map((day) => day.dataset.dayKey).join())
      for (const name of ["start", "end", "both"]) {
        eq(await at(`.${name} .calendar-day-button`).count(), 35, "precondition: five weeks, with days of March and May")
        eq(await disabledDays(name), "", `${name}: every day is enabled`)
        // The tall probe is fixed, so a button below the fold cannot be scrolled to.
        await nav(name, "Previous").dispatchEvent("click")
        eq(await caption(name), "March 2026", `${name}: back a month`)
        await nav(name, "Next").dispatchEvent("click")
        await nav(name, "Next").dispatchEvent("click")
        eq(await caption(name), "May 2026", `${name}: and past where it opened`)
        await at(`.${name} [data-day-key="2026-05-31"]`).focus()
        await page.keyboard.press("ArrowRight")
        eq(await focusedKey(), "2026-06-01", `${name}: the arrow keys cross the month`)
      }
      eq(await disabledDays("until"), "2026-05-01,2026-05-02", "endMonth alone limits")
      eq(await nav("until", "Next").isDisabled(), true)
      eq(await nav("until", "Previous").isDisabled(), false)
      eq(await disabledDays("since"), "2026-03-29,2026-03-30,2026-03-31", "startMonth alone limits")
      eq(await nav("since", "Previous").isDisabled(), true)
      eq(await nav("since", "Next").isDisabled(), false)
    })
  })

  await test("two months: a bound that turns null frees the nav and the year menu", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ React, h, kit }) => () => {
      const [endMonth, setEndMonth] = React.useState(new Date(2026, 3, 1))
      return [
        h("button", { key: "free", id: "free", onClick: () => setEndMonth(null) }, "Free"),
        h(kit.Calendar, { key: "calendar", captionLayout: "dropdown", numberOfMonths: 2, defaultMonth: new Date(2026, 2, 1), startMonth: null, endMonth }),
      ]
    }, async ({ at }) => {
      const next = at('[aria-label="Next month"]')
      const years = () => at('[aria-label="Year"]').first().locator("option").count()
      eq(await next.isDisabled(), true, "precondition: April is the last month")
      eq(await years(), 11, "precondition: ten years back, none ahead")
      await at("#free").click()
      eq(await years(), 21, "ten years either side")
      await next.click()
      eq((await at('[aria-label="Month"]').evaluateAll((els) => els.map((el) => el.value))).join(), "3,4", "April and May")
    })
  })

  await test("each month's grid says when several days can be selected", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () =>
      [undefined, "single", "multiple", "range"].map((mode) =>
        h(kit.Calendar, { key: `${mode}`, className: `mode-${mode}`, mode, numberOfMonths: 2 })),
    async ({ at }) => {
      const said = (mode) =>
        at(`.mode-${mode} [role="grid"]`).evaluateAll((grids) => grids.map((grid) => `${grid.getAttribute("aria-multiselectable")}`).join())
      eq(await said("multiple"), "true,true")
      eq(await said("range"), "true,true")
      eq(await said("single"), "null,null", "single leaves it off")
      eq(await said("undefined"), "null,null", "and so does no mode")
    })
  })

  await test("a pick beside an Invalid Date reports only real dates", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit, log }) => () => {
      const bad = new Date("")
      const day = (date) => date?.getDate() ?? null
      const props = { defaultMonth: new Date(2026, 0, 1) }
      return [
        h(kit.Calendar, { key: 1, className: "multiple", mode: "multiple", selected: [bad, new Date(2026, 0, 9)], onSelect: (dates) => log.push(dates.map(day)), ...props }),
        h(kit.Calendar, { key: 2, className: "range", mode: "range", selected: { from: bad, to: new Date(2026, 0, 9) }, onSelect: ({ from, to }) => log.push([day(from), day(to)]), ...props }),
        h(kit.Calendar, { key: 3, className: "open", mode: "range", selected: { from: new Date(2026, 0, 9), to: bad }, onSelect: ({ from, to }) => log.push([day(from), day(to)]), ...props }),
      ]
    }, async ({ at, log }) => {
      eq(await selectedDays(at, ".multiple"), "2026-01-09", "the real date shows")
      eq(await selectedDays(at, ".open"), "2026-01-09", "a range with a bad end is still open")
      // The tall probe is fixed, so a day below the fold cannot be scrolled to.
      for (const name of ["multiple", "range", "open"]) await at(`.${name} [data-day-key="2026-01-05"]`).dispatchEvent("click")
      eq(await log(), "[[5,9],[5,null],[5,9]]")
    })
  })

  await test("the selected day is a gridcell that says so, and axe finds a whole grid", async () => {
    await mount(["ui/calendar/calendar.jsx"], ({ h, kit }) => () =>
      h(kit.Calendar, { selected: new Date(2026, 0, 15), locale: "en-US", showWeekNumber: true, showOutsideDays: false }),
    async ({ at }) => {
      const cells = at("[role=grid]").getByRole("gridcell", { selected: true })
      eq(await cells.count(), 1, "one selected cell")
      eq(await cells.getAttribute("aria-label"), "January 15, 2026", "named by its date")
      eq(await at("[role=grid]").getByRole("gridcell", { name: /2026/ }).count(), 31, "one named cell a day")
      await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
      const { ran, violations } = await page.evaluate(async () => {
        const rules = ["aria-allowed-attr", "aria-allowed-role", "aria-required-children", "aria-required-parent"]
        const result = await window.axe.run(document.querySelector("#probe .calendar"), { runOnly: rules })
        return {
          ran: result.passes.map((rule) => rule.id).sort().join(),
          violations: result.violations.map((rule) => `${rule.id}: ${rule.nodes[0].html}`).join("\n"),
        }
      })
      eq(violations, "")
      eq(ran, "aria-allowed-attr,aria-allowed-role,aria-required-children,aria-required-parent", "precondition: each rule found something to judge")
    })
  })

  await test("the caption, weekdays and week start follow DirectionProvider's locale until the prop names one", async () => {
    await mount(["ui/calendar/calendar.jsx", "lib/direction.jsx"], ({ h, kit }) => () =>
      h(kit.DirectionProvider, { dir: "rtl", locale: "ar-EG" },
        ["provider", "prop"].map((name) =>
          h(kit.Calendar, { key: name, className: name, defaultMonth: new Date(2026, 0, 1), ...(name === "prop" && { locale: "en-US" }) }))),
    async ({ at }) => {
      const heading = async (name) => [
        await at(`.${name} .calendar-caption-label`).textContent(),
        await at(`.${name} .calendar-weekday`).first().getAttribute("abbr"),
      ]
      const arabic = await page.evaluate(() => new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric" }).format(new Date(2026, 0, 1)))
      eq(/^\p{Script=Arabic}/u.test(arabic), true, "precondition: the engine writes Arabic")
      eq((await heading("provider")).join(), `${arabic},السبت`, "Saturday starts the Egyptian week")
      eq((await heading("prop")).join(), "January 2026,Sunday", "the prop wins")
    })
  })

  await test("a locale whose calendar has other months still names the grid's own", async () => {
    await mount(["ui/calendar/calendar.jsx", "lib/direction.jsx"], ({ h, kit }) => () =>
      ["fa-IR", "th-TH"].map((locale) =>
        h(kit.DirectionProvider, { key: locale, locale },
          h(kit.Calendar, { className: `${locale} label`, selected: new Date(2026, 0, 15), defaultMonth: new Date(2026, 0, 1) }),
          h(kit.Calendar, { className: `${locale} menu`, captionLayout: "dropdown", defaultMonth: new Date(2026, 0, 1) }))),
    async ({ at }) => {
      const engine = await page.evaluate(() => {
        const format = (locale, options) => new Intl.DateTimeFormat(locale, options).format(new Date(2026, 0, 1))
        return {
          calendar: new Intl.DateTimeFormat("fa-IR").resolvedOptions().calendar,
          persian: format("fa-IR", { month: "long", year: "numeric" }),
          january: format("fa-IR", { calendar: "gregory", month: "long", year: "numeric" }),
          short: format("fa-IR", { calendar: "gregory", month: "short" }),
          thai: format("th-TH", { month: "long", year: "numeric" }),
        }
      })
      eq(engine.calendar, "persian", "precondition: the locale's own calendar is not Gregorian")
      const caption = (locale) => at(`.${locale}.label .calendar-caption-label`).textContent()
      eq(await caption("fa-IR"), engine.january, "January, not the Persian month it starts in")
      eq((await caption("fa-IR")) === engine.persian, false)
      eq(await at('.fa-IR.menu [aria-label="Month"] option').first().textContent(), engine.short, "the menu agrees")
      const label = await at('.fa-IR.label [aria-selected="true"]').getAttribute("aria-label")
      eq(label.startsWith("۱۵"), true, `the 15th is read as the 15th: ${label}`)
      eq(await caption("th-TH"), engine.thai, "Thai keeps its Buddhist year over the same months")
    })
  })

  for (const timezoneId of ["Europe/Berlin", "America/Los_Angeles"]) {
    await test(`in ${timezoneId} the day and range print as picked`, async () => {
      const context = await page.context().browser().newContext({ timezoneId })
      try {
        const there = await context.newPage()
        await there.goto(`${baseUrl}/#calendar`)
        const at = (pg) => there.locator(`[data-pg="${pg}"]`)
        const pick = async (demo, ...keys) => {
          for (const key of keys) await at(demo).locator(`[data-day-key="${key}"]`).click()
          return at(`${demo}-state`).textContent()
        }
        eq(await pick("cal-single"), "2026-01-15", "the day the demo starts on")
        eq(await pick("cal-single", "2026-01-20"), "2026-01-20")
        eq(await pick("cal-range", "2026-01-12", "2026-01-16"), "2026-01-12 → 2026-01-16")
        eq(await there.evaluate(() => new Intl.DateTimeFormat().resolvedOptions().timeZone), timezoneId, "precondition: the page's time zone")
      } finally {
        await context.close()
      }
    })
  }
}

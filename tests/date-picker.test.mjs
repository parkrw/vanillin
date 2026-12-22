export default async function run({ page, baseUrl, test, eq }) {
  await page.goto(`${baseUrl}/#date-picker`)

  const trigger = (pg) => page.locator(`[data-pg="${pg}"]`)
  const content = (pg) => page.locator(`[data-pg="${pg}"]`)
  const state = (pg) => page.locator(`[data-pg="${pg}"]`)
  const day = (pg, key) => page.locator(`[data-pg="${pg}"] [data-day-key="${key}"]`)

  const waitOpen = (pg) =>
    page.waitForFunction(
      (sel) => {
        const el = document.querySelector(`[data-pg="${sel}"]`)
        return el && el.matches(":popover-open")
      },
      pg
    )

  const waitClosed = (pg) =>
    page.waitForFunction(
      (sel) => {
        const el = document.querySelector(`[data-pg="${sel}"]`)
        return el && !el.matches(":popover-open") && el.dataset.state === "closed"
      },
      pg
    )

  await trigger("dp-single-trigger").waitFor()

  await test("single: trigger opens the popover with a calendar inside", async () => {
    await trigger("dp-single-trigger").click()
    await waitOpen("dp-single-content")
    const calendarVisible = await content("dp-single-calendar").isVisible()
    eq(calendarVisible, true, "calendar is visible inside popover")
    eq(
      await trigger("dp-single-trigger").getAttribute("aria-expanded"),
      "true",
      "trigger aria-expanded"
    )
  })

  await test("single: picking a day updates the trigger label and closes the popover", async () => {
    await day("dp-single-calendar", "2026-01-20").click()
    await waitClosed("dp-single-content")
    eq(await state("dp-single-state").textContent(), "2026-01-20", "state updated")
    eq(
      await trigger("dp-single-trigger").getAttribute("aria-expanded"),
      "false",
      "trigger shows closed"
    )
    // trigger text should contain the formatted date, not the placeholder
    const text = await trigger("dp-single-trigger").textContent()
    eq(text.includes("Pick a date"), false, "placeholder replaced")
    eq(
      await trigger("dp-single-trigger").getAttribute("data-empty"),
      null,
      "data-empty removed"
    )
  })

  await test("single: trigger initially shows placeholder with data-empty", async () => {
    // reopen and clear: pick the same day to deselect
    await trigger("dp-single-trigger").click()
    await waitOpen("dp-single-content")
    await day("dp-single-calendar", "2026-01-20").click()
    await waitClosed("dp-single-content")
    eq(await state("dp-single-state").textContent(), "none", "cleared")
    eq(
      await trigger("dp-single-trigger").getAttribute("data-empty"),
      "true",
      "data-empty restored"
    )
    const text = await trigger("dp-single-trigger").textContent()
    eq(text.includes("Pick a date"), true, "placeholder shown when empty")
  })

  await test("single: keyboard — open, arrows, Enter to select", async () => {
    // focus trigger and press Enter to open
    await trigger("dp-single-trigger").focus()
    await page.keyboard.press("Enter")
    await waitOpen("dp-single-content")

    // the calendar's roving tab stop should be today or first of month;
    // tab into the calendar grid and use arrows
    const firstButton = content("dp-single-calendar").locator(".calendar-day-button[tabindex='0']")
    await firstButton.focus()
    const startKey = await page.evaluate(() => document.activeElement?.dataset.dayKey ?? null)

    await page.keyboard.press("ArrowRight")
    const afterRight = await page.evaluate(() => document.activeElement?.dataset.dayKey ?? null)
    eq(afterRight !== startKey, true, "arrow moved focus")

    // press Enter to select
    await page.keyboard.press("Enter")
    await waitClosed("dp-single-content")
    eq(await state("dp-single-state").textContent() !== "none", true, "Enter selected a date")
  })

  // Reset single state for cleanliness: deselect
  await trigger("dp-single-trigger").click()
  await waitOpen("dp-single-content")
  const selectedKey = await state("dp-single-state").textContent()
  if (selectedKey !== "none") {
    await day("dp-single-calendar", selectedKey).click()
    await waitClosed("dp-single-content")
  } else {
    await page.keyboard.press("Escape")
    await waitClosed("dp-single-content")
  }

  await test("range: two clicks build the range and close", async () => {
    await trigger("dp-range-trigger").click()
    await waitOpen("dp-range-content")

    // pick start
    await day("dp-range-calendar", "2026-01-12").click()
    // popover should still be open (only from is set)
    eq(
      await content("dp-range-content").evaluate((el) => el.matches(":popover-open")),
      true,
      "stays open after first click"
    )
    eq(await state("dp-range-state").textContent(), "2026-01-12 → …", "from set, to pending")

    // pick end
    await day("dp-range-calendar", "2026-01-16").click()
    await waitClosed("dp-range-content")
    eq(
      await state("dp-range-state").textContent(),
      "2026-01-12 → 2026-01-16",
      "range complete, popover closed"
    )

    // trigger should show formatted range
    const text = await trigger("dp-range-trigger").textContent()
    eq(text.includes("Pick a date range"), false, "placeholder replaced by range")
  })

  await test("dob: dropdown caption is present, selecting closes", async () => {
    await trigger("dp-dob-trigger").click()
    await waitOpen("dp-dob-content")

    // dropdown caption should have month/year selects
    const dropdowns = content("dp-dob-calendar").locator(".calendar-dropdown")
    eq(await dropdowns.count(), 2, "month + year dropdowns")

    // pick a date
    await day("dp-dob-calendar", "1990-01-15").click()
    await waitClosed("dp-dob-content")
    eq(await state("dp-dob-state").textContent(), "1990-01-15", "dob set")
  })

  await test("the calendar sits flush in its popover after a page that loads popover.css later", async () => {
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#date-picker`)
    await trigger("dp-single-trigger").waitFor()
    await page.evaluate(() => { location.hash = "popover" })
    await page.waitForSelector('.pg-main > h2:text-is("Popover")')
    await page.evaluate(() => { location.hash = "date-picker" })
    await trigger("dp-single-trigger").waitFor()
    const popoverLast = await page.evaluate((own) => {
      const selectors = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).map((rule) => rule.selectorText ?? "")
      const mine = selectors.findLastIndex((selector) => selector.startsWith(own))
      return mine >= 0 && selectors.lastIndexOf(".popover") > mine
    }, ".date-picker-popover")
    eq(popoverLast, true, "precondition: popover.css comes after the component's stylesheet")
    eq(await page.locator(".date-picker-popover").first().evaluate((el) => getComputedStyle(el).paddingTop), "0px", "popover padding")
  })

  for (const timezoneId of ["Europe/Berlin", "America/Los_Angeles"]) {
    await test(`in ${timezoneId} the day, range and birthday print as picked`, async () => {
      const context = await page.context().browser().newContext({ timezoneId })
      try {
        const there = await context.newPage()
        await there.goto(`${baseUrl}/#date-picker`)
        const at = (pg) => there.locator(`[data-pg="${pg}"]`)
        const pick = async (demo, ...keys) => {
          await at(`dp-${demo}-trigger`).click()
          for (const key of keys) await at(`dp-${demo}-calendar`).locator(`[data-day-key="${key}"]`).click()
          return at(`dp-${demo}-state`).textContent()
        }
        eq(await pick("single", "2026-01-15"), "2026-01-15")
        eq(await pick("range", "2026-01-12", "2026-01-16"), "2026-01-12 → 2026-01-16")
        eq(await pick("dob", "1990-01-15"), "1990-01-15")
        eq(await there.evaluate(() => new Intl.DateTimeFormat().resolvedOptions().timeZone), timezoneId, "precondition: the page's time zone")
      } finally {
        await context.close()
      }
    })
  }
}

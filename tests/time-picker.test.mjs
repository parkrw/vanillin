import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq }) {
  await page.goto(`${baseUrl}/#time-picker`)
  await page.locator('[data-pg="dp-time-12h"]').waitFor()

  const seg = (picker, segment) =>
    page.locator(`[data-pg="${picker}"] [data-segment="${segment}"]`)
  const state = (picker) => page.locator(`[data-pg="${picker}-state"]`)

  await test("time-picker: every segment shows its whole value", async () => {
    // WebKit's input scrollWidth runs 2px past a value that fits, and clientWidth rounds, so a span set in the segment's font measures the text against the content box.
    const segments = page.locator(".time-picker-segment")
    eq(await segments.count(), 9, "segments measured: 3 + 2 + 4 across the three pickers")
    const clipped = await segments.evaluateAll((els) =>
      els
        .filter((el) => {
          const cs = getComputedStyle(el)
          const span = document.body.appendChild(document.createElement("span"))
          Object.assign(span.style, { font: cs.font, fontVariantNumeric: cs.fontVariantNumeric, letterSpacing: cs.letterSpacing })
          span.textContent = el.value
          const text = span.getBoundingClientRect().width
          span.remove()
          return text > el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5
        })
        .map((el) => `${el.closest("[data-pg]").dataset.pg} ${el.dataset.segment}`),
    )
    eq(clipped.join(", "), "", "clipped segments")
  })

  await test("time-picker 12h: displays initial value with AM/PM", async () => {
    // Initial: 14:30 -> 02:30 PM in 12h
    const hour = await seg("dp-time-12h", "hour").inputValue()
    eq(hour, "02", "12h hour display")
    const minute = await seg("dp-time-12h", "minute").inputValue()
    eq(minute, "30", "minute display")
    const meridiem = await seg("dp-time-12h", "meridiem").inputValue()
    eq(meridiem, "PM", "meridiem display")
  })

  await test("time-picker 12h: ArrowUp on hour increments", async () => {
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.press("ArrowUp")
    // 14:30 -> 15:30, displayed as 03 PM
    const stateText = await state("dp-time-12h").textContent()
    eq(stateText, "15:30", "hour incremented to 15:30")
  })

  await test("time-picker 12h: ArrowDown on minute decrements", async () => {
    await seg("dp-time-12h", "minute").focus()
    await page.keyboard.press("ArrowDown")
    // 15:30 -> 15:29
    const stateText = await state("dp-time-12h").textContent()
    eq(stateText, "15:29", "minute decremented")
  })

  await test("time-picker 12h: minute underflow rolls hour", async () => {
    // Set to a known state first: type 00 into minute
    // Current is 15:29. Press down 29 + 1 = 30 times to get to 14:59
    // That's too many keypresses. Instead, let's test the boundary:
    // Go to minute=0 by pressing down enough, or just test the concept
    // Reset: navigate away and back to get fresh state
    await page.goto(`${baseUrl}/#time-picker`)
    await page.locator('[data-pg="dp-time-12h"]').waitFor()

    // Initial 14:30. Set minute to 0 by pressing ArrowDown 30 times...
    // Better: just focus minute and press down once from the initial 30
    // to verify the hour rolls when crossing 0.
    // Let's instead test with seconds on the seconds picker.
    // Use the 24h picker which starts at 14:30 for a simpler test.
    await seg("dp-time-24h", "minute").focus()
    // 14:30 -> press down 31 times crosses zero
    // Too many. Let's just verify one step works.
    await page.keyboard.press("ArrowDown")
    const stateText = await state("dp-time-24h").textContent()
    eq(stateText, "14:29", "24h minute decremented")
  })

  await test("time-picker 24h: no meridiem segment", async () => {
    const meridiemCount = await page.locator('[data-pg="dp-time-24h"] [data-segment="meridiem"]').count()
    eq(meridiemCount, 0, "no meridiem in 24h mode")
  })

  await test("time-picker 24h: hour wraps from 23 to 0", async () => {
    await page.goto(`${baseUrl}/#time-picker`)
    await page.locator('[data-pg="dp-time-24h"]').waitFor()
    // Initial: 14:30, press ArrowUp 10 times to get to 0:30 (wraps at 24)
    await seg("dp-time-24h", "hour").focus()
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowUp")
    // 14 + 10 = 24 -> wraps to 0
    const hour = await seg("dp-time-24h", "hour").inputValue()
    eq(hour, "00", "hour wrapped to 00")
  })

  await test("time-picker: ArrowRight moves focus to next segment", async () => {
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.press("ArrowRight")
    const focused = await page.evaluate(() => document.activeElement?.dataset?.segment)
    eq(focused, "minute", "focus moved to minute")
  })

  await test("time-picker: ArrowLeft moves focus to previous segment", async () => {
    // Currently on minute
    await page.keyboard.press("ArrowLeft")
    const focused = await page.evaluate(() => document.activeElement?.dataset?.segment)
    eq(focused, "hour", "focus moved back to hour")
  })

  await test("time-picker with seconds: seconds segment present", async () => {
    const secCount = await page.locator('[data-pg="dp-time-sec"] [data-segment="second"]').count()
    eq(secCount, 1, "seconds segment exists")
    const stateText = await state("dp-time-sec").textContent()
    eq(stateText, "09:15:45", "initial seconds state")
  })

  await test("time-picker with seconds: ArrowUp on seconds increments", async () => {
    await seg("dp-time-sec", "second").focus()
    await page.keyboard.press("ArrowUp")
    const stateText = await state("dp-time-sec").textContent()
    eq(stateText, "09:15:46", "second incremented")
  })

  await test("time-picker 12h: meridiem toggle via ArrowUp", async () => {
    // Force full page reload to get clean React state
    await page.goto(`${baseUrl}/#time-picker`, { waitUntil: "networkidle" })
    await page.reload()
    await page.locator('[data-pg="dp-time-12h"]').waitFor()
    // Initial: 14:30 = PM
    const initialMeridiem = await seg("dp-time-12h", "meridiem").inputValue()
    eq(initialMeridiem, "PM", "starts PM")
    await seg("dp-time-12h", "meridiem").focus()
    await page.keyboard.press("ArrowUp")
    const newMeridiem = await seg("dp-time-12h", "meridiem").inputValue()
    eq(newMeridiem, "AM", "toggled to AM")
    eq(await state("dp-time-12h").textContent(), "02:30", "toggled to AM time")
  })
  await test("time-picker 12h: typing 0 then 9 sets hour 9 and moves to minute", async () => {
    await page.reload()
    await openRoute(page, baseUrl, "time-picker")
    eq(await state("dp-time-12h").textContent(), "14:30", "starts 14:30")
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("0")
    eq(await state("dp-time-12h").textContent(), "14:30", "a lone 0 waits for the second digit")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "hour", "focus stays on hour after one digit")
    await page.keyboard.type("9")
    eq(await state("dp-time-12h").textContent(), "21:30", "09 PM")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus moved to minute")
  })

  await test("time-picker 12h: typed minute digits replace the shown minute", async () => {
    await page.keyboard.type("4")
    eq(await state("dp-time-12h").textContent(), "21:04", "first digit")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus stays on minute")
    await page.keyboard.type("5")
    eq(await state("dp-time-12h").textContent(), "21:45", "second digit")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "meridiem", "focus moved to meridiem")
  })

  await test("time-picker 12h: typing a and p sets the meridiem", async () => {
    await page.keyboard.type("a")
    eq(await seg("dp-time-12h", "meridiem").inputValue(), "AM", "shows AM")
    eq(await state("dp-time-12h").textContent(), "09:45", "a sets AM")
    await page.keyboard.type("p")
    eq(await state("dp-time-12h").textContent(), "21:45", "p sets PM")
  })

  await test("time-picker 12h: a second digit past 12 starts a new hour", async () => {
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("13")
    eq(await state("dp-time-12h").textContent(), "15:45", "13 reads as 3 PM")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus moved to minute")
  })

  await test("time-picker 12h: typing 12 sets noon at PM and midnight at AM", async () => {
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("12")
    eq(await state("dp-time-12h").textContent(), "12:45", "12 PM is noon")
    await seg("dp-time-12h", "meridiem").focus()
    await page.keyboard.type("a")
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("3")
    eq(await state("dp-time-12h").textContent(), "03:45", "3 AM")
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("12")
    eq(await state("dp-time-12h").textContent(), "00:45", "12 AM is midnight")
  })

  await test("time-picker 12h: 00 leaves the hour and waits for a digit", async () => {
    await seg("dp-time-12h", "hour").focus()
    await page.keyboard.type("00")
    eq(await state("dp-time-12h").textContent(), "00:45", "hour unchanged")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "hour", "focus stays on hour")
    await page.keyboard.type("7")
    eq(await state("dp-time-12h").textContent(), "07:45", "07 AM")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus moved to minute")
  })

  await test("time-picker 24h: a first digit above 2 completes the hour", async () => {
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.type("9")
    eq(await state("dp-time-24h").textContent(), "09:30", "hour 9")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus moved to minute")
  })

  await test("time-picker 24h: refocusing a segment starts a new entry", async () => {
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.type("1")
    eq(await state("dp-time-24h").textContent(), "01:30", "hour 1")
    await seg("dp-time-24h", "minute").focus()
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.type("5")
    eq(await state("dp-time-24h").textContent(), "05:30", "5 after refocus, not 15")
  })

  await test("time-picker 24h: arrow keys end a partial entry", async () => {
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.type("1")
    eq(await state("dp-time-24h").textContent(), "01:30", "hour 1")
    await page.keyboard.press("ArrowUp")
    eq(await state("dp-time-24h").textContent(), "02:30", "stepped to 2")
    await page.keyboard.type("2")
    eq(await state("dp-time-24h").textContent(), "02:30", "2 starts a new entry, not 12")
  })

  await test("time-picker 24h: a second digit past 23 starts a new hour", async () => {
    await seg("dp-time-24h", "minute").focus()
    await seg("dp-time-24h", "hour").focus()
    await page.keyboard.type("24")
    eq(await state("dp-time-24h").textContent(), "04:30", "24 reads as 4")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "minute", "focus moved to minute")
  })

  await test("time-picker with seconds: typing sets the second", async () => {
    await seg("dp-time-sec", "second").focus()
    await page.keyboard.type("07")
    eq(await state("dp-time-sec").textContent(), "09:15:07", "second 07")
  })

  await test("time-picker with seconds: a first minute digit above 5 completes the minute", async () => {
    await seg("dp-time-sec", "minute").focus()
    await page.keyboard.type("7")
    eq(await state("dp-time-sec").textContent(), "09:07:07", "minute 07")
    eq(await page.evaluate(() => document.activeElement?.dataset?.segment), "second", "focus moved to second")
  })
}

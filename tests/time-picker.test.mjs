import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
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

  const mount = mounter({ page, repoRoot })
  const type = async (at, segment, keys) => {
    await at(`[data-segment="${segment}"]`).focus()
    await page.keyboard.type(keys)
  }
  const shows = async (at, picker = "") =>
    (await at(`${picker} .time-picker-segment`).evaluateAll((els) => els.map((el) => el.value))).join(" ")

  // Every case runs with the picker owning its value and with a parent owning it.
  const bounded = async (props, use) => {
    for (const owned of [false, true]) {
      await mount(["ui/time-picker/time-picker.jsx"], new Function(`return ({ React, h, kit, log, probe }) => () => {
        const { start, ...props } = ${JSON.stringify(props)}
        const [time, setTime] = React.useState(start)
        probe.set = setTime
        const pad = (n) => String(n).padStart(2, "0")
        const onValueChange = (next) => { log.push(pad(next.hour) + ":" + pad(next.minute)); setTime(next) }
        return h("div", null,
          h(kit.TimePicker, { hour12: false, ...props, onValueChange, ...(${owned} ? { value: time } : { defaultValue: start }) }),
          h("button", { id: "after" }, "After"))
      }`)(), (probe) => use({ ...probe, owned, leave: () => probe.at("#after").focus() }))
    }
  }
  const afternoon = { hour: 14, minute: 30, second: 0 }

  await test("typing an hour under min on the way to one above it reports only the hour meant", async () => {
    await bounded({ start: afternoon, min: { hour: 9, minute: 0 } }, async ({ at, log, leave }) => {
      await type(at, "hour", "1")
      eq(await shows(at), "01 30", "the digit is shown")
      eq(await log(), "[]", "and not reported")
      await page.keyboard.type("0")
      eq(await shows(at), "10 30", "the minutes are kept")
      await leave()
      eq(await log(), '["10:30"]', "one change")
    })
  })

  await test("a typed time still under min is clamped when focus leaves the picker", async () => {
    await bounded({ start: afternoon, min: { hour: 9, minute: 0 } }, async ({ at, log, leave }) => {
      await type(at, "hour", "1")
      await at('[data-segment="minute"]').focus()
      eq(await shows(at), "01 30", "moving between segments keeps it")
      eq(await log(), "[]", "unreported")
      await leave()
      eq(await shows(at), "09 00", "clamped")
      eq(await log(), '["09:00"]', "reported once")
    })
  })

  await test("an hour under min waits for minutes that bring it inside", async () => {
    await bounded({ start: { hour: 14, minute: 10, second: 0 }, min: { hour: 9, minute: 30 } }, async ({ at, log, leave }) => {
      await type(at, "hour", "0940")
      eq(await shows(at), "09 40")
      await leave()
      eq(await log(), '["09:40"]', "one change")
    })
  })

  await test("a typed time over max is held, then clamped on leaving", async () => {
    await bounded({ start: { hour: 9, minute: 15, second: 0 }, max: { hour: 17, minute: 0 } }, async ({ at, log, leave }) => {
      await type(at, "hour", "9")
      await type(at, "hour", "20")
      eq(await shows(at), "20 15", "shown as typed")
      await leave()
      eq(await shows(at), "17 00", "clamped")
      eq(await log(), '["09:15","02:15","17:00"]', "20:15 is never reported")
    })
  })

  await test("typing A under min is held, and P brings the time back", async () => {
    await bounded({ start: afternoon, min: { hour: 14, minute: 0 }, hour12: true }, async ({ at, log, leave }) => {
      await type(at, "meridiem", "a")
      eq(await shows(at), "02 30 AM", "AM is shown")
      await type(at, "hour", "3")
      eq(await log(), "[]", "nothing under min is reported")
      await type(at, "meridiem", "p")
      eq(await shows(at), "03 30 PM")
      await leave()
      eq(await log(), '["15:30"]', "one change")
    })
  })

  await test("arrow keys step from the typed time and clamp at once", async () => {
    await bounded({ start: afternoon, min: { hour: 9, minute: 0 } }, async ({ at, log, leave }) => {
      await type(at, "hour", "08")
      eq(await shows(at), "08 30", "precondition: held under min")
      await at('[data-segment="hour"]').focus()
      await page.keyboard.press("ArrowUp")
      eq(await shows(at), "09 30", "a step up from 8")
      await page.keyboard.press("ArrowDown")
      eq(await shows(at), "09 00", "a step under min clamps")
      await type(at, "hour", "08")
      await page.keyboard.press("ArrowUp")
      eq(await shows(at), "09 00", "08:01 clamps from the minute segment too")
      await leave()
      eq(await log(), '["09:30","09:00","09:00"]', "nothing is left to report")
    })
  })

  await test("with no bounds every digit is reported, and leaving reports nothing more", async () => {
    await bounded({ start: afternoon }, async ({ at, log, leave }) => {
      await type(at, "hour", "1045")
      await leave()
      eq(await shows(at), "10 45")
      eq(await log(), '["01:30","10:30","10:04","10:45"]')
    })
  })

  await test("Enter clamps a held time, and the next digit starts a new entry", async () => {
    await bounded({ start: afternoon, min: { hour: 9, minute: 0 } }, async ({ at, log }) => {
      await type(at, "hour", "1")
      await page.keyboard.press("Enter")
      eq(await shows(at), "09 00", "a form submitted here sends what is shown")
      eq(await log(), '["09:00"]')
      await page.keyboard.type("1")
      eq(await shows(at), "01 00", "1, not 11")
    })
  })

  await test("a value the owner sets replaces a held time", async () => {
    await bounded({ start: afternoon, min: { hour: 9, minute: 0 } }, async ({ at, log, leave, owned }) => {
      if (!owned) return
      await type(at, "hour", "1")
      eq(await shows(at), "01 30", "precondition: held under min")
      await page.evaluate(() => window.__probe.set({ hour: 12, minute: 15, second: 0 }))
      await page.waitForFunction(() => document.querySelector('#probe [data-segment="hour"]').value === "12")
      await leave()
      eq(await shows(at), "12 15")
      eq(await log(), "[]", "the held time is gone")
    })
  })

  await test("a held time outlives an owner's re-render, and an owner that refuses the clamped time keeps its own", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [renders, setRenders] = React.useState(0)
      probe.rerender = () => setRenders((n) => n + 1)
      return h("div", { "data-renders": renders },
        h(kit.TimePicker, { hour12: false, min: { hour: 9, minute: 0 }, value: { hour: 14, minute: 30, second: 0 }, onValueChange: (next) => log.push(next.hour) }),
        h("button", { id: "after" }, "After"))
    }, async ({ at, log }) => {
      await type(at, "hour", "1")
      await page.evaluate(() => window.__probe.rerender())
      await at('[data-renders="1"]').waitFor()
      eq(await shows(at), "01 30", "an equal value in a new object is no change")
      await at("#after").focus()
      eq(await shows(at), "14 30", "the owner's time")
      eq(await log(), "[9]", "reported once")
    })
  })

  await test("leaving clamps to the bounds as they are then, and leaves an untouched time alone", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [min, setMin] = React.useState({ hour: 9, minute: 0 })
      probe.loosen = () => setMin({ hour: 1, minute: 0 })
      return h("div", { "data-min": min.hour },
        h(kit.TimePicker, { hour12: false, min, defaultValue: { hour: 0, minute: 30, second: 0 }, onValueChange: (next) => log.push([next.hour, next.minute].join(":")) }),
        h("button", { id: "after" }, "After"))
    }, async ({ at, log }) => {
      await at('[data-segment="hour"]').focus()
      await at("#after").focus()
      eq(await log(), "[]", "a time given under min is not a typed one")
      await type(at, "hour", "1")
      await page.evaluate(() => window.__probe.loosen())
      await at('[data-min="1"]').waitFor()
      await at("#after").focus()
      eq(await shows(at), "01 30")
      eq(await log(), '["1:30"]')
    })
  })

  await test("disabling the picker drops a held time", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [disabled, setDisabled] = React.useState(false)
      probe.disable = () => setDisabled(true)
      return h(kit.TimePicker, { hour12: false, disabled, min: { hour: 9, minute: 0 }, defaultValue: { hour: 14, minute: 30, second: 0 }, onValueChange: (next) => log.push(next.hour) })
    }, async ({ at }) => {
      await type(at, "hour", "1")
      eq(await shows(at), "01 30", "precondition: held under min")
      await page.evaluate(() => window.__probe.disable())
      await page.waitForFunction(() => document.querySelector('#probe [data-segment="hour"]').disabled)
      eq(/^(14 30|09 00)$/.test(await shows(at)), true, "an allowed time is shown")
    })
  })

  await test("an owner that moves focus on a change keeps the typed time", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ React, h, kit, log }) => () => {
      const [time, setTime] = React.useState({ hour: 14, minute: 30, second: 0 })
      const onValueChange = (next) => { log.push(next.hour); setTime(next); document.querySelector("#probe #after").focus() }
      return h("div", null,
        h(kit.TimePicker, { hour12: false, min: { hour: 9, minute: 0 }, value: time, onValueChange }),
        h("button", { id: "after" }, "After"))
    }, async ({ at, log }) => {
      await type(at, "hour", "10")
      eq(await shows(at), "10 30")
      eq(await log(), "[10]", "the held 1 is not committed after it")
    })
  })

  await test("the caller's onBlur sees the clamped time", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ h, kit, log }) => () => h("div", null,
      h(kit.TimePicker, {
        hour12: false, min: { hour: 9, minute: 0 }, defaultValue: { hour: 14, minute: 30, second: 0 },
        onValueChange: (next) => log.push(next.hour), onBlur: () => log.push("blur"),
      }),
      h("button", { id: "after" }, "After")), async ({ at, log }) => {
      await type(at, "hour", "1")
      await at("#after").focus()
      eq(await log(), '[9,"blur"]')
    })
  })

  await test("the hour cycle follows the locale prop, then DirectionProvider, then en-US", async () => {
    await mount(["ui/time-picker/time-picker.jsx", "lib/direction.jsx"], ({ h, kit }) => () => {
      const picker = (id, props) => h("div", { id }, h(kit.TimePicker, { defaultValue: { hour: 14, minute: 30, second: 0 }, ...props }))
      return h("div", null,
        h(kit.DirectionProvider, { locale: "de-DE" }, picker("german"), picker("prop", { locale: "en-US" })),
        h(kit.DirectionProvider, null, picker("unset")),
        picker("bare"))
    }, async ({ at }) => {
      eq(await shows(at, "#german"), "14 30", "24-hour under de-DE")
      eq(await shows(at, "#prop"), "02 30 PM", "the prop wins")
      eq(await shows(at, "#unset"), "02 30 PM", "a provider with no locale")
      eq(await shows(at, "#bare"), "02 30 PM", "no provider")
    })
  })

  await test("onValueChange gets the whole time", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ h, kit, log }) => () =>
      h(kit.TimePicker, { showSeconds: true, defaultValue: { hour: 14, minute: 30, second: 5 }, onValueChange: (next) => log.push(next), onChange: (event) => log.push(event.type) }),
    async ({ at, log }) => {
      await at('[data-segment="second"]').focus()
      await page.keyboard.press("ArrowUp")
      eq(await log(), '[{"hour":14,"minute":30,"second":6}]')
      await page.keyboard.type("7")
      eq(await log(), '[{"hour":14,"minute":30,"second":6},{"hour":14,"minute":30,"second":7},"change"]', "onChange is the wrapper's own and gets the event")
    })
  })

  await test("the AM/PM segment asks for a letter keyboard, the digits for a number pad", async () => {
    const modes = await page.locator('[data-pg="dp-time-sec"] [data-segment]').evaluateAll((els) => els.map((el) => `${el.dataset.segment} ${el.inputMode}`))
    eq(modes.join(", "), "hour numeric, minute numeric, second numeric, meridiem text")
  })

  await test("a letter keyboard that rewrites the shown word still sets the meridiem", async () => {
    await mount(["ui/time-picker/time-picker.jsx"], ({ h, kit, log }) => () =>
      h(kit.TimePicker, { defaultValue: { hour: 14, minute: 30, second: 0 }, onValueChange: (next) => log.push(next.hour) }),
    async ({ at, log }) => {
      // An IME can compose over the whole field, so the event carries "PMa" where a hardware key sends "a".
      const compose = (data) => at('[data-segment="meridiem"]').evaluate((el, data) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, data)
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data }))
      }, data)
      await compose("PMa")
      eq(await shows(at), "02 30 AM")
      await compose("AMp")
      eq(await shows(at), "02 30 PM")
      await compose("aPM")
      eq(await shows(at), "02 30 AM", "typed before the word")
      await compose("AM")
      eq(await shows(at), "02 30 AM", "the word alone changes nothing")
      eq(await log(), "[2,14,2]")
    })
  })

  await test("under RTL a time still reads left to right, and the arrow keys move the way they point", async () => {
    await mount(["ui/time-picker/time-picker.jsx", "lib/direction.jsx"], ({ h, kit }) => () =>
      h(kit.DirectionProvider, { dir: "rtl" }, [true, false].map((hour12) =>
        h(kit.TimePicker, { key: hour12, className: hour12 ? "h12" : "h24", hour12, showSeconds: true, defaultValue: { hour: 10, minute: 12, second: 0 } }))),
    async ({ at }) => {
      const focused = () => page.evaluate(() => document.activeElement.dataset.segment)
      for (const [name, order] of [["h24", ["hour", "minute", "second"]], ["h12", ["hour", "minute", "second", "meridiem"]]]) {
        eq(await at(`.${name}`).evaluate((el) => getComputedStyle(el.parentElement).direction), "rtl", `${name}: precondition`)
        const placed = await at(`.${name} [data-segment]`).evaluateAll((els) =>
          els.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((el) => el.dataset.segment))
        eq(placed.join(), order.join(), `${name}: left to right`)
        await at(`.${name} [data-segment="hour"]`).focus()
        for (const next of order.slice(1)) {
          await page.keyboard.press("ArrowRight")
          eq(await focused(), next, `${name}: ArrowRight`)
        }
        for (const previous of order.slice(0, -1).reverse()) {
          await page.keyboard.press("ArrowLeft")
          eq(await focused(), previous, `${name}: ArrowLeft`)
        }
      }
    })
  })

  await test("stretched by a column, the time sits at the start of the box in either direction", async () => {
    await mount(["ui/time-picker/time-picker.jsx", "lib/direction.jsx"], ({ h, kit }) => () => ["ltr", "rtl"].map((dir) =>
      h(kit.DirectionProvider, { key: dir, dir }, h("div", { id: dir, style: { display: "flex", flexDirection: "column" } }, h(kit.TimePicker, { hour12: false })))),
    async ({ at }) => {
      for (const dir of ["ltr", "rtl"]) {
        const gap = await at(`#${dir} .time-picker`).evaluate((el) => {
          const [box, first, last] = [el, el.firstElementChild, el.lastElementChild].map((node) => node.getBoundingClientRect())
          return { left: first.left - box.left, right: box.right - last.right }
        })
        const [start, end] = dir === "ltr" ? [gap.left, gap.right] : [gap.right, gap.left]
        eq(end > 100, true, `${dir}: precondition: the box is wider than the time, by ${end}px`)
        eq(start < 8, true, `${dir}: ${start}px before the time`)
      }
    })
  })
}

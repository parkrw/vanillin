import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#date-input`)
  await page.locator('[data-pg="dp-typed-input"]').waitFor()

  const input = () => page.locator('[data-pg="dp-typed-input"]')
  const state = () => page.locator('[data-pg="dp-typed-state"]')

  await test("date-input: typing 'tomorrow' and blurring parses to a date", async () => {
    await input().fill("tomorrow")
    await input().blur()
    const val = await state().textContent()
    eq(val !== "none", true, "state shows a date")
    // The input should have been reformatted (not still "tomorrow")
    const fieldVal = await input().inputValue()
    eq(fieldVal.includes("tomorrow"), false, "input reformatted")
  })

  await test("date-input: typing 'next fri' and blurring parses", async () => {
    await input().fill("next fri")
    await input().blur()
    const val = await state().textContent()
    eq(val !== "none", true, "state shows a date for 'next fri'")
  })

  await test("date-input: typing numeric date parses in en-US order", async () => {
    await input().fill("3/4/2026")
    await input().blur()
    const val = await state().textContent()
    eq(val, "2026-03-04", "3/4/2026 parsed as March 4")
  })

  await test("date-input: calendar syncs with typed date", async () => {
    // Type a known date
    await input().fill("1/15/2026")
    await input().blur()
    eq(await state().textContent(), "2026-01-15", "Jan 15 parsed")

    // Open calendar and check it shows the right month
    await page.locator('[data-pg="dp-typed-trigger"]').click()
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="dp-typed-content"]')
      return el && el.matches(":popover-open")
    })
    // The selected day should be visible
    const selected = page.locator('[data-pg="dp-typed-calendar"] .calendar-day-button[aria-selected="true"]')
    eq(await selected.count(), 1, "one day selected in calendar")
    // Close
    await page.keyboard.press("Escape")
  })

  await test("date-input: unparseable text stays as typed with aria-invalid", async () => {
    await input().fill("not a real date")
    await input().blur()
    const fieldVal = await input().inputValue()
    eq(fieldVal, "not a real date", "text preserved")
    eq(await input().getAttribute("aria-invalid"), "true", "aria-invalid set")
    eq(await state().textContent(), "none", "state cleared on invalid")
  })

  await test("date-input: live region announces interpretation", async () => {
    // Type a valid date to get the announcement
    await input().fill("today")
    await input().blur()
    // Find the live region (sibling of input)
    const live = page.locator(".date-input-live")
    const text = await live.first().textContent()
    eq(text.startsWith("Date set to"), true, "announces 'Date set to ...'")
  })

  await test("date-input: live region announces error for bad input", async () => {
    await input().fill("xyz")
    await input().blur()
    const live = page.locator(".date-input-live")
    const text = await live.first().textContent()
    eq(text, "Unrecognised date format", "error announced")
  })

  await test("date-input: clearing the field resets state", async () => {
    // First set a value
    await input().fill("today")
    await input().blur()
    eq((await state().textContent()) !== "none", true, "has value")
    // Now clear
    await input().fill("")
    await input().blur()
    eq(await state().textContent(), "none", "cleared")
    eq(await input().getAttribute("aria-invalid"), null, "aria-invalid removed")
  })

  const todayText = () =>
    page.evaluate(() => new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date()))

  await test("date-input: a date the parent sets replaces the typed text", async () => {
    await input().fill("1/15/2026")
    await input().blur()
    eq(await input().inputValue(), "Jan 15, 2026", "typed date shown first")
    await page.locator('[data-pg="dp-typed-today"]').click()
    eq(await input().inputValue(), await todayText(), "field shows the parent's date")
  })

  await test("date-input: a day picked in the calendar shows in the field", async () => {
    await input().fill("1/15/2026")
    await input().blur()
    await page.locator('[data-pg="dp-typed-trigger"]').click()
    await page.locator('[data-pg="dp-typed-calendar"] [data-day-key="2026-01-20"]').click()
    eq(await state().textContent(), "2026-01-20", "value is the picked day")
    eq(await input().inputValue(), "Jan 20, 2026", "field shows the picked day")
  })

  await test("date-input: a date the parent sets after unparseable text clears aria-invalid", async () => {
    await input().fill("1/15/2026")
    await input().blur()
    await input().fill("xyz")
    await input().blur()
    eq(await input().inputValue(), "xyz", "unparseable text kept after the value is cleared")
    eq(await input().getAttribute("aria-invalid"), "true", "aria-invalid set")
    await page.locator('[data-pg="dp-typed-today"]').click()
    eq(await input().inputValue(), await todayText(), "field shows the parent's date")
    eq(await input().getAttribute("aria-invalid"), null, "aria-invalid removed")
    eq(await page.locator(".date-input-live").first().textContent(), "", "error announcement cleared")
  })

  await test("date-input: the parent clearing the value empties the field", async () => {
    await input().fill("1/15/2026")
    await input().blur()
    eq(await input().inputValue(), "Jan 15, 2026", "typed date shown first")
    await page.locator('[data-pg="dp-typed-clear"]').click()
    eq(await state().textContent(), "none", "value cleared")
    eq(await input().inputValue(), "", "field emptied")
  })

  await test("date-input: a pt-BR typed date announces its interpretation", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__ptbrTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(DateInput, { locale: "pt-BR", "data-pg": "dp-ptbr" }))
    }, url)
    const field = page.locator('[data-pg="dp-ptbr"]')
    await field.waitFor()
    await field.fill("15/01/2026")
    await field.blur()
    eq(await field.inputValue(), "15 de jan. de 2026", "field reformatted")
    eq(await page.locator('[data-pg="dp-ptbr"] + .date-input-live').textContent(), "Date set to 15 de jan. de 2026", "interpretation announced")
    await page.evaluate(() => window.__ptbrTeardown())
  })

  await test("date-input: an untouched pt-BR date keeps its value on blur", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__ptbrKeepTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(DateInput, { locale: "pt-BR", defaultValue: new Date(2026, 0, 15), "data-pg": "dp-ptbr-keep" }))
    }, url)
    const field = page.locator('[data-pg="dp-ptbr-keep"]')
    await field.waitFor()
    eq(await field.inputValue(), "15 de jan. de 2026", "default date shown first")
    await field.focus()
    await field.blur()
    eq(await field.inputValue(), "15 de jan. de 2026", "text unchanged")
    eq(await field.getAttribute("aria-invalid"), null, "no aria-invalid")
    eq(await page.locator('[data-pg="dp-ptbr-keep"] + .date-input-live').textContent(), "Date set to 15 de jan. de 2026", "date kept")
    await page.evaluate(() => window.__ptbrKeepTeardown())
  })

  await test("date-input: pt-BR, the parent clearing the value empties the field", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      function Host() {
        const [d, setD] = React.useState(null)
        return React.createElement(React.Fragment, null,
          React.createElement(DateInput, { locale: "pt-BR", value: d, onChange: setD, "data-pg": "dp-ptbr-ctl" }),
          React.createElement("button", { "data-pg": "dp-ptbr-clear", onClick: () => setD(null) }, "Clear"))
      }
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__ptbrCtlTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(Host))
    }, url)
    const field = page.locator('[data-pg="dp-ptbr-ctl"]')
    await field.waitFor()
    await field.fill("15/01/2026")
    await field.blur()
    eq(await field.inputValue(), "15 de jan. de 2026", "typed date shown first")
    await page.locator('[data-pg="dp-ptbr-clear"]').click()
    eq(await field.inputValue(), "", "field emptied")
    await page.evaluate(() => window.__ptbrCtlTeardown())
  })

  await test("date-input: a parent that commits after a tick keeps the announcement", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      function Host() {
        const [d, setD] = React.useState(null)
        return React.createElement(React.Fragment, null,
          React.createElement(DateInput, { value: d, onChange: (x) => setTimeout(() => setD(x), 0), "data-pg": "dp-async" }),
          React.createElement("span", { "data-pg": "dp-async-state" }, d ? "set" : "none"))
      }
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__asyncTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(Host))
    }, url)
    const field = page.locator('[data-pg="dp-async"]')
    await field.waitFor()
    await field.fill("1/15/2026")
    await field.blur()
    await page.locator('[data-pg="dp-async-state"]', { hasText: "set" }).waitFor()
    eq(await field.inputValue(), "Jan 15, 2026", "field reformatted")
    eq(await page.locator('[data-pg="dp-async"] + .date-input-live').textContent(), "Date set to Jan 15, 2026", "interpretation announced")
    await page.evaluate(() => window.__asyncTeardown())
  })

  await test("date-input: a parent that commits after a tick keeps unparseable text", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      function Host() {
        const [d, setD] = React.useState(new Date(2026, 0, 15))
        return React.createElement(React.Fragment, null,
          React.createElement(DateInput, { value: d, onChange: (x) => setTimeout(() => setD(x), 0), "data-pg": "dp-async-bad" }),
          React.createElement("span", { "data-pg": "dp-async-bad-state" }, d ? "set" : "none"))
      }
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__asyncBadTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(Host))
    }, url)
    const field = page.locator('[data-pg="dp-async-bad"]')
    await field.waitFor()
    eq(await field.inputValue(), "Jan 15, 2026", "parent's date shown first")
    await field.fill("xyz")
    await field.blur()
    await page.locator('[data-pg="dp-async-bad-state"]', { hasText: "none" }).waitFor()
    eq(await field.inputValue(), "xyz", "unparseable text kept after the late commit")
    eq(await field.getAttribute("aria-invalid"), "true", "aria-invalid kept")
    eq(await page.locator('[data-pg="dp-async-bad"] + .date-input-live').textContent(), "Unrecognised date format", "error announcement kept")
    await page.evaluate(() => window.__asyncBadTeardown())
  })

  await test("date-input: pt-BR, the parent setting the shown date clears aria-invalid", async () => {
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/date-input/date-input.jsx`
    await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { DateInput } = await import(url)
      function Host() {
        const [d, setD] = React.useState(new Date(2026, 0, 15))
        return React.createElement(React.Fragment, null,
          React.createElement(DateInput, { locale: "pt-BR", value: d, onChange: setD, "data-pg": "dp-ptbr-same" }),
          React.createElement("button", { "data-pg": "dp-ptbr-same-set", onClick: () => setD(new Date(2026, 0, 15)) }, "Set"))
      }
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host)
      window.__ptbrSameTeardown = () => { root.unmount(); host.remove() }
      root.render(React.createElement(Host))
    }, url)
    const field = page.locator('[data-pg="dp-ptbr-same"]')
    await field.waitFor()
    eq(await field.inputValue(), "15 de jan. de 2026", "parent's date shown first")
    await field.fill("xyz")
    await field.blur()
    eq(await field.getAttribute("aria-invalid"), "true", "precondition: junk text is rejected on blur")
    await page.locator('[data-pg="dp-ptbr-same-set"]').click()
    eq(await field.inputValue(), "15 de jan. de 2026", "field shows the parent's date")
    eq(await field.getAttribute("aria-invalid"), null, "aria-invalid removed")
    eq(await page.locator('[data-pg="dp-ptbr-same"] + .date-input-live').textContent(), "", "error announcement cleared")
    await page.evaluate(() => window.__ptbrSameTeardown())
  })

  await openRoute(page, baseUrl, "date-input")
  const mount = mounter({ page, repoRoot })

  await test("a relative date past the calendar's end is rejected, and the page survives", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit }) => () => h(kit.DateInput, {}), async ({ at }) => {
      await at("input").fill("in 99999999999 days")
      await at("input").blur()
      eq(await at("input").getAttribute("aria-invalid"), "true", "marked invalid")
      eq(await at("input").inputValue(), "in 99999999999 days", "the text is kept")
    })
  })

  await test("a field left without an edit reports no change", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () => [
      h(kit.DateInput, { key: 1, className: "set", defaultValue: new Date(2026, 0, 15, 14, 30), onChange: (date) => log.push(date) }),
      h(kit.DateInput, { key: 2, className: "bare", value: null, onChange: (date) => log.push(date) }),
    ], async ({ at, log }) => {
      for (const field of [".set input", ".bare input"]) {
        await at(field).focus()
        await at(field).blur()
      }
      eq(await log(), "[]", "tabbing through is not a change")
      await at(".set input").fill("")
      await at(".set input").blur()
      eq(await log(), "[null]", "clearing is")
    })
  })

  await test("Enter that confirms an IME composition commits no date", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () => h(kit.DateInput, { onChange: (date) => log.push(date?.getFullYear()) }), async ({ at, log }) => {
      const enter = (init) => at("input").evaluate((el, init) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })), init)
      await at("input").fill("2026-03-04")
      await enter({ isComposing: true })
      await enter({ keyCode: 229 })
      eq(await log(), "[]", "both spellings of a composing Enter")
      await enter({})
      eq(await log(), "[2026]", "a plain Enter commits")
    })
  })

  await test("text that is no date reports a cleared value once, and nothing where there was none", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, log }) => () => {
      const [date, setDate] = React.useState(() => new Date(2026, 0, 15))
      return [
        h(kit.DateInput, { key: 1, className: "empty", value: null, onChange: () => log.push("empty") }),
        h(kit.DateInput, { key: 2, className: "set", value: date, onChange: (next) => { log.push(next); setDate(next) } }),
      ]
    }, async ({ at, log }) => {
      await at(".empty input").fill("soonish")
      await at(".empty input").blur()
      eq(await at(".empty input").getAttribute("aria-invalid"), "true", "precondition: the text is rejected")
      eq(await log(), "[]", "null to null is no change")
      await at(".set input").fill("soonish")
      await at(".set input").blur()
      eq(await log(), "[null]", "a lost date is")
    })
  })

  await test("a date that only gained spaces is reformatted on blur", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit }) => () =>
      h(kit.DateInput, { defaultValue: new Date(2026, 0, 15) }),
    async ({ at }) => {
      eq(await at("input").inputValue(), "Jan 15, 2026", "precondition: the default is shown")
      await at("input").fill("Jan 15, 2026 ")
      await at("input").blur()
      eq(await at("input").inputValue(), "Jan 15, 2026", "blur reformats the field")
    })
  })

  await test("a required date typed and left is not reported missing", async () => {
    await mount(["ui/date-input/date-input.jsx", "lib/use-form.js"], ({ h, kit }) => () => {
      const form = kit.useForm({ mode: "onBlur", defaultValues: { due: null } })
      return [
        h(kit.Controller, {
          key: 1, name: "due", control: form.control, rules: { required: "Pick a date" },
          render: ({ field }) => h(kit.DateInput, { ...field, value: field.value ?? null }),
        }),
        h("b", { key: 2 }, form.formState.errors.due?.message ?? ""),
      ]
    }, async ({ at }) => {
      await at("input").focus()
      await at("input").blur()
      await page.waitForFunction(() => document.querySelector("#probe b").textContent === "Pick a date")
      await at("input").fill("2026-03-04")
      await at("input").blur()
      eq(await at("input").inputValue(), "Mar 4, 2026", "precondition: the date was committed")
      await page.waitForFunction(() => document.querySelector("#probe b").textContent === "")
      await at("input").fill("")
      await at("input").blur()
      await page.waitForFunction(() => document.querySelector("#probe b").textContent === "Pick a date")
    })
  })

  await test("dates are read and shown in the locale prop's order, then DirectionProvider's, then en-US", async () => {
    await mount(["ui/date-input/date-input.jsx", "lib/direction.jsx"], ({ h, kit, log }) => () => {
      const field = (className, props) => h(kit.DateInput, { className, onChange: (date) => log.push([date.getMonth() + 1, date.getDate()].join("/")), ...props })
      return h("div", null,
        h(kit.DirectionProvider, { locale: "de-DE" }, field("german"), field("prop", { locale: "en-US" })),
        h(kit.DirectionProvider, null, field("unset")),
        field("bare"))
    }, async ({ at, log }) => {
      const enter = async (name, text) => {
        await at(`.${name} input`).fill(text)
        await at(`.${name} input`).blur()
        return at(`.${name} input`).inputValue()
      }
      eq(await enter("german", "04.03.2026"), "04.03.2026", "4 March, as German writes it")
      eq(await enter("prop", "3/4/26"), "Mar 4, 2026", "the prop wins")
      eq(await enter("unset", "3/4/26"), "Mar 4, 2026", "a provider with no locale")
      eq(await enter("bare", "3/4/26"), "Mar 4, 2026", "no provider")
      eq(await log(), '["3/4","3/4","3/4","3/4"]', "each is 4 March")
    })
  })

  await test("a new DirectionProvider locale rewrites a date and keeps text that is none", async () => {
    await mount(["ui/date-input/date-input.jsx", "lib/direction.jsx"], ({ React, h, kit, probe }) => () => {
      const [locale, setLocale] = React.useState("en-US")
      probe.setLocale = setLocale
      return h(kit.DirectionProvider, { locale },
        h(kit.DateInput, { className: "set", defaultValue: new Date(2026, 2, 4) }), h(kit.DateInput, { className: "junk" }))
    }, async ({ at }) => {
      await at(".junk input").fill("soonish")
      await at(".junk input").blur()
      eq(await at(".set input").inputValue(), "Mar 4, 2026", "precondition: English first")
      await page.evaluate(() => window.__probe.setLocale("de-DE"))
      await page.waitForFunction(() => document.querySelector("#probe .set input").value === "04.03.2026")
      eq(await at(".junk input").inputValue(), "soonish")
      eq(await at(".junk input").getAttribute("aria-invalid"), "true")
    })
  })

  for (const timezoneId of ["Europe/Berlin", "America/Los_Angeles"]) {
    await test(`in ${timezoneId} a typed date and a picked day print as entered`, async () => {
      const context = await page.context().browser().newContext({ timezoneId })
      try {
        const there = await context.newPage()
        await there.goto(`${baseUrl}/#date-input`)
        const at = (pg) => there.locator(`[data-pg="${pg}"]`)
        await at("dp-typed-input").fill("3/4/2026")
        await at("dp-typed-input").blur()
        eq(await at("dp-typed-state").textContent(), "2026-03-04", "typed")
        await at("dp-typed-trigger").click()
        await at("dp-typed-calendar").locator('[data-day-key="2026-01-20"]').click()
        eq(await at("dp-typed-state").textContent(), "2026-01-20", "picked")
        await at("dp-dt-date").fill("3/4/2026")
        await at("dp-dt-date").blur()
        eq(await at("dp-dt-state").textContent(), "2026-03-04 09:00", "with a time")
        eq(await there.evaluate(() => new Intl.DateTimeFormat().resolvedOptions().timeZone), timezoneId, "precondition: the page's time zone")
      } finally {
        await context.close()
      }
    })
  }

  await test("each DateInput sample sets the value through onChange, the prop the component has", async () => {
    await openRoute(page, baseUrl, "date-input")
    const usage = await page.locator(".pg-section", { has: page.locator('h3:text-is("Usage")') }).locator("code[data-language]").textContent()
    eq(usage.includes("<DateInput value={date} onChange={setDate}"), true, usage)
    eq(usage.includes("onValueChange"), false, usage)
  })
}

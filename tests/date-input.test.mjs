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
          React.createElement(DateInput, { locale: "pt-BR", value: d, onValueChange: setD, "data-pg": "dp-ptbr-ctl" }),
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
          React.createElement(DateInput, { value: d, onValueChange: (x) => setTimeout(() => setD(x), 0), "data-pg": "dp-async" }),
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
          React.createElement(DateInput, { value: d, onValueChange: (x) => setTimeout(() => setD(x), 0), "data-pg": "dp-async-bad" }),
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
          React.createElement(DateInput, { locale: "pt-BR", value: d, onValueChange: setD, "data-pg": "dp-ptbr-same" }),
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
      h(kit.DateInput, { key: 1, className: "set", defaultValue: new Date(2026, 0, 15, 14, 30), onValueChange: (date) => log.push(date) }),
      h(kit.DateInput, { key: 2, className: "bare", value: null, onValueChange: (date) => log.push(date) }),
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
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () => h(kit.DateInput, { onValueChange: (date) => log.push(date?.getFullYear()) }), async ({ at, log }) => {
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
        h(kit.DateInput, { key: 1, className: "empty", value: null, onValueChange: () => log.push("empty") }),
        h(kit.DateInput, { key: 2, className: "set", value: date, onValueChange: (next) => { log.push(next); setDate(next) } }),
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
          render: ({ field: { onChange, ...field } }) => h(kit.DateInput, { ...field, value: field.value ?? null, onValueChange: onChange }),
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
      const field = (className, props) => h(kit.DateInput, { className, onValueChange: (date) => log.push([date.getMonth() + 1, date.getDate()].join("/")), ...props })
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

  await test("an Invalid Date is an empty field that still takes a date", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, log }) => () => {
      const [date, setDate] = React.useState(() => new Date(""))
      const report = (next) => log.push(next && [next.getMonth() + 1, next.getDate()].join("/"))
      return [
        h(kit.DateInput, { key: 1, className: "value", value: date, onValueChange: (next) => { report(next); setDate(next) } }),
        h(kit.DateInput, { key: 2, className: "default", defaultValue: new Date(""), onValueChange: report }),
      ]
    }, async ({ at, log }) => {
      for (const name of ["value", "default"]) {
        const field = at(`.${name} input`)
        eq(await field.inputValue(), "", `${name}: empty`)
        await field.focus()
        await field.blur()
        eq(await field.getAttribute("aria-invalid"), null, `${name}: and not an error`)
        await field.fill("3/4/2026")
        await field.blur()
        eq(await field.inputValue(), "Mar 4, 2026", `${name}: takes a date`)
      }
      eq(await log(), '["3/4","3/4"]', "only the typed dates are reported")
    })
  })

  // useFormReset acts in a timer it sets on the event, so one set after it runs later.
  const afterReset = () => page.evaluate(() => new Promise((resolve) => setTimeout(() => requestAnimationFrame(resolve))))

  await test("a form reset returns an uncontrolled field to its default, unless it is canceled or the value is owned", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [owned, setOwned] = React.useState(null)
      const [cleared, setCleared] = React.useState(null)
      probe.cancel ??= true
      return h("form", { onReset: (event) => { if (probe.cancel) event.preventDefault(); else setCleared(null) } },
        h(kit.DateInput, { name: "due", onValueChange: (date) => log.push(date?.getDate() ?? null) }),
        h(kit.DateInput, { name: "start", defaultValue: new Date(2026, 0, 15) }),
        h(kit.DateInput, { name: "still", defaultValue: new Date(2026, 0, 15), onValueChange: () => log.push("still") }),
        h(kit.DateInput, { name: "junk" }),
        h(kit.DateInput, { name: "owned", value: owned, onValueChange: setOwned }),
        h(kit.DateInput, { name: "cleared", value: cleared, onValueChange: setCleared }),
        h("button", { type: "reset" }, "Reset"))
    }, async ({ at, log }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify(Object.fromEntries(new FormData(form))))
      for (const name of ["due", "start", "owned", "cleared"]) {
        await at(`[name=${name}]`).fill("3/4/2026")
        await at(`[name=${name}]`).blur()
      }
      await at("[name=junk]").fill("soonish")
      await at("[name=junk]").blur()
      eq(await at("[name=junk]").getAttribute("aria-invalid"), "true", "precondition: the junk is rejected")
      const typed = '{"due":"Mar 4, 2026","start":"Mar 4, 2026","still":"Jan 15, 2026","junk":"soonish","owned":"Mar 4, 2026","cleared":"Mar 4, 2026"}'
      eq(await sent(), typed, "precondition: the typed values submit")
      await at("[type=reset]").click()
      await afterReset()
      eq(await sent(), typed, "a canceled reset changes nothing")
      await page.evaluate(() => (window.__probe.cancel = false))
      await at("[type=reset]").click()
      await afterReset()
      eq(await sent(), '{"due":"","start":"Jan 15, 2026","still":"Jan 15, 2026","junk":"","owned":"Mar 4, 2026","cleared":""}')
      eq(await at("[name=junk]").getAttribute("aria-invalid"), null, "the error goes with its text")
      eq(await log(), "[4,null]", "the emptied field reports it, one already at its default does not")
    })
  })

  await test("Enter commits the date, keeps focus in the field and submits the form once", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, log }) => () => {
      const [date, setDate] = React.useState(null)
      return h("form", { onSubmit: (event) => { event.preventDefault(); log.push([new FormData(event.currentTarget).get("due"), date && date.getDate()]) } },
        h(kit.DateInput, { name: "due", value: date, onValueChange: setDate }))
    }, async ({ at, log }) => {
      await at("input").fill("3/4/2026")
      await at("input").press("Enter")
      eq(await log(), '[["Mar 4, 2026",4]]', "one submit, holding the parsed date")
      eq(await at("input").evaluate((el) => el === document.activeElement), true, "focus stays")
      await at("input").press("Enter")
      eq(await log(), '[["Mar 4, 2026",4],["Mar 4, 2026",4]]', "an untouched date submits again")
    })
  })

  await test("a parent that takes the date late hears each entry once and never replaces newer typing", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [date, setDate] = React.useState(() => new Date(2026, 0, 15))
      probe.set = (day) => setDate(day && new Date(2026, 2, day))
      return h("div", null,
        h(kit.DateInput, { value: date, onValueChange: (next) => log.push(next && next.getDate()) }),
        h("b", null, date ? String(date.getDate()) : "none"))
    }, async ({ at, log }) => {
      const field = at("input")
      const land = async (day) => {
        await page.evaluate((day) => window.__probe.set(day), day)
        await page.waitForFunction((day) => document.querySelector("#probe b").textContent === String(day ?? "none"), day)
      }
      await field.fill("soonish")
      await field.press("Enter")
      await field.blur()
      eq(await log(), "[null]", "Enter then blur is one report of a lost date")
      await field.fill("3/4/2026")
      await land(null)
      eq(await field.inputValue(), "3/4/2026", "the correction being typed stays")
      await field.press("Enter")
      await field.blur()
      eq(await log(), "[null,4]", "and one report of a new one")
      await field.fill("3/5/2026")
      await land(4)
      eq(await field.inputValue(), "3/5/2026", "typing past a date that lands stays too")
      await field.blur()
      eq(await log(), "[null,4,5]")
      await land(20)
      eq(await field.inputValue(), "Mar 20, 2026", "a date the field never asked for replaces the text")
      await land(5)
      eq(await field.inputValue(), "Mar 5, 2026", "even one it asked for before")
    })
  })

  await test("text put back to the held date while another is pending ends on the date that lands", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ React, h, kit, probe }) => () => {
      const [date, setDate] = React.useState(() => new Date(2026, 0, 15))
      probe.set = () => setDate(new Date(2026, 2, 4))
      return h(kit.DateInput, { value: date, onValueChange: () => {} })
    }, async ({ at }) => {
      await at("input").fill("3/4/2026")
      await at("input").press("Enter")
      await at("input").fill("Jan 15, 2026")
      await at("input").press("Enter")
      await page.evaluate(() => window.__probe.set())
      await page.waitForFunction(() => document.querySelector("#probe input").value === "Mar 4, 2026")
    })
  })

  await test("junk retyped after an edit is marked invalid again", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit }) => () => h(kit.DateInput, {}), async ({ at }) => {
      await at("input").fill("soonish")
      await at("input").blur()
      await at("input").fill("soon")
      eq(await at("input").getAttribute("aria-invalid"), null, "precondition: typing clears the error")
      await at("input").fill("soonish")
      await at("input").blur()
      eq(await at("input").getAttribute("aria-invalid"), "true")
    })
  })

  await test("Enter on text that is no date submits nothing and keeps the text", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () =>
      h("form", { onSubmit: (event) => { event.preventDefault(); log.push("submitted") } },
        h(kit.DateInput, { name: "due", defaultValue: new Date(2026, 0, 15), onValueChange: (date) => log.push(date) }),
        h("button", null, "Save")),
    async ({ at, log }) => {
      await at("input").press("Enter")
      eq(await log(), '["submitted"]', "precondition: Enter submits this form")
      await at("input").fill("soonish")
      await at("input").press("Enter")
      eq(await log(), '["submitted",null]', "the old date is dropped and nothing is sent")
      eq(await at("input").inputValue(), "soonish")
      eq(await at("input").getAttribute("aria-invalid"), "true")
      eq(await at("input").evaluate((el) => el === document.activeElement), true, "focus stays")
    })
  })

  await test("a form action gets the entered date, and React's reset after it empties the field", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () =>
      h("form", { action: (data) => { log.push(data.get("due")) } }, h(kit.DateInput, { name: "due" })),
    async ({ at, log }) => {
      await at("input").fill("3/4/2026")
      await at("input").press("Enter")
      await page.waitForFunction(() => document.querySelector("#probe input").value === "")
      eq(await log(), '["Mar 4, 2026"]')
    })
  })

  await test("onChange is the input's own: it hears each edit, and the field still commits", async () => {
    await mount(["ui/date-input/date-input.jsx"], ({ h, kit, log }) => () =>
      h(kit.DateInput, { onChange: (event) => log.push(event.target.value), onValueChange: (date) => log.push(date.getDate()) }),
    async ({ at, log }) => {
      await at("input").fill("3/4/2026")
      eq(await log(), '["3/4/2026"]', "the text, before any date")
      await at("input").blur()
      eq(await log(), '["3/4/2026",4]')
      eq(await at("input").inputValue(), "Mar 4, 2026")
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

  await test("each DateInput sample sets the value through onValueChange, the prop the component has", async () => {
    await openRoute(page, baseUrl, "date-input")
    const usage = await page.locator(".pg-section", { has: page.locator('h3:text-is("Usage")') }).locator("code[data-language]").textContent()
    eq(usage.includes("<DateInput value={date} onValueChange={setDate}"), true, usage)
    const props = await page.locator(".pg-api-prop").allTextContents()
    eq(props.includes("onValueChange") && !props.includes("onChange"), true, props.join())
  })

  await test("the demo's calendar clears the field when its selected day is clicked again", async () => {
    await openRoute(page, baseUrl, "date-input")
    const warnings = []
    const onConsole = (message) => message.type() === "warning" && warnings.push(message.text())
    page.on("console", onConsole)
    try {
      await input().fill("1/15/2026")
      await input().blur()
      await page.locator('[data-pg="dp-typed-trigger"]').click()
      await page.locator('[data-pg="dp-typed-calendar"] [data-day-key="2026-01-15"]').click()
      eq(await state().textContent(), "none", "the value is cleared")
      eq(await input().inputValue(), "", "and the field with it")
    } finally {
      page.off("console", onConsole)
    }
    eq(warnings.join("\n"), "", "the field stays controlled")
  })
}

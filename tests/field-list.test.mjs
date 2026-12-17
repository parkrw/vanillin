import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "field-list")

  const base = `/@fs/${repoRoot.replace(/^\//, "")}`
  const json = (value) => JSON.stringify(value)
  const list = (pg) => page.locator(`[data-pg="${pg}"]`)
  const add = (pg) => list(pg).locator(".field-list-add")
  const box = (pg, n) => list(pg).getByRole("textbox", { name: `DNS server ${n}`, exact: true })
  const remove = (pg, n) => list(pg).getByRole("button", { name: `Remove DNS server ${n}`, exact: true })
  const values = (pg) => list(pg).locator("input").evaluateAll((els) => els.map((el) => el.value))
  const removeNames = (pg) =>
    list(pg).locator(".field-list-remove").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return "BODY"
      return el.getAttribute("aria-label") ?? el?.textContent ?? el?.tagName
    })
  const description = (locator) =>
    locator.evaluate((el) =>
      (el.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent)
        .join(" "),
    )
  const press = async (locator) => {
    await locator.focus()
    await page.keyboard.press("Enter")
  }
  const token = (locator, prop, value) =>
    locator.evaluate(
      (el, [prop, value]) => {
        const probe = document.createElement("div")
        probe.style.setProperty(prop, value)
        el.appendChild(probe)
        const out = getComputedStyle(probe).getPropertyValue(prop)
        probe.remove()
        return out
      },
      [prop, value],
    )
  const rect = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, width: r.width }
    })

  const mount = async (pg, opts = {}) => {
    await page.evaluate(
      async ({ base, pg, opts }) => {
        const reactMod = await import("/@id/react")
        const React = reactMod.default ?? reactMod
        const domMod = await import("/@id/react-dom/client")
        const createRoot = domMod.createRoot ?? domMod.default.createRoot
        const { FieldList } = await import(`${base}ui/field-list/field-list.jsx`)
        const { Input } = await import(`${base}ui/input/input.jsx`)
        const h = React.createElement
        function List() {
          const start = opts.start ?? ["a"]
          const made = React.useRef(start.length)
          const elsewhere = React.useRef(null)
          const [items, setItems] = React.useState(() => start.map((value, at) => ({ key: `k${at}`, value })))
          const props = {
            "data-pg": pg,
            label: "DNS server",
            items,
            renderItem: (item, index) =>
              opts.bare ? item.value : h(Input, { "aria-label": `DNS server ${index + 1}`, defaultValue: item.value }),
            ...opts.props,
          }
          if (!opts.noAdd)
            props.onAdd = () =>
              setItems((held) => (opts.grows === false ? [...held] : [...held, { key: `k${made.current++}`, value: "" }]))
          if (!opts.noRemove)
            props.onRemove = (gone) => {
              if (opts.steal) elsewhere.current.focus()
              setItems((held) => held.filter((item) => item.key !== gone.key))
            }
          if (opts.pinned) props.pinned = (item, index) => item.value === opts.pinned[0] && (opts.pinned[1] === null || index === opts.pinned[1])
          return h(
            React.Fragment,
            null,
            opts.steal ? h("button", { ref: elsewhere, type: "button" }, "Elsewhere") : null,
            h(FieldList, props),
          )
        }
        window.__flUnmount ??= []
        window.__flSubmits = 0
        const host = document.createElement(opts.form ? "form" : "div")
        host.dataset.flHost = pg
        host.style.cssText = opts.hostStyle ?? "inline-size: 40rem"
        if (opts.dir) host.dir = opts.dir
        host.addEventListener("submit", (event) => {
          event.preventDefault()
          window.__flSubmits++
        })
        document.querySelector("main").appendChild(host)
        const root = createRoot(host)
        window.__flUnmount.push(() => {
          root.unmount()
          host.remove()
        })
        root.render(h(List))
      },
      { base, pg, opts },
    )
    await page.locator(`[data-fl-host="${pg}"]`).waitFor({ state: "attached" })
    if (!opts.noAdd || (opts.start ?? ["a"]).length) await list(pg).waitFor({ state: "attached" })
  }

  await test("Add appends an empty row and moves focus to its first control", async () => {
    eq(json(await values("fl-default")), json(["1.1.1.1", "8.8.8.8"]), "precondition: two rows")
    await add("fl-default").click()
    eq(json(await values("fl-default")), json(["1.1.1.1", "8.8.8.8", ""]))
    eq(await focused(), "DNS server 3")
  })

  await test("an empty list draws only Add, and the row it adds takes focus", async () => {
    await mount("fl-empty", { start: [] })
    eq(await list("fl-empty").locator(".field-list-row").count(), 0)
    eq(await list("fl-empty").locator(".field-list-rows").count(), 0)
    eq(await add("fl-empty").textContent(), "Add DNS server")
    await press(add("fl-empty"))
    eq(json(await values("fl-empty")), json([""]))
    eq(await focused(), "DNS server 1")
  })

  await test("an Add that brings no new row, or a row with no control, leaves focus on Add", async () => {
    await mount("fl-still", { grows: false })
    await press(add("fl-still"))
    eq(await list("fl-still").locator(".field-list-row").count(), 1, "precondition: no row was added")
    eq(await focused(), "Add DNS server")
    await mount("fl-bare", { bare: true })
    await press(add("fl-bare"))
    eq(await list("fl-bare").locator(".field-list-row").count(), 2, "precondition: a row was added")
    eq(await focused(), "Add DNS server")
  })

  await test("an Add that added nothing does not pull focus into a row that arrives later", async () => {
    await page.evaluate(async ({ base }) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { FieldList } = await import(`${base}ui/field-list/field-list.jsx`)
      const { Input } = await import(`${base}ui/input/input.jsx`)
      const h = React.createElement
      function List() {
        const [items, setItems] = React.useState([{ key: "k0" }])
        window.__flPush = () => setItems((held) => [...held, { key: `k${held.length}` }])
        return h(
          React.Fragment,
          null,
          h("input", { "aria-label": "Elsewhere" }),
          h(FieldList, {
            "data-pg": "fl-stale",
            label: "DNS server",
            items,
            renderItem: (item, index) => h(Input, { "aria-label": `DNS server ${index + 1}` }),
            onAdd: () => {},
          }),
        )
      }
      const host = document.createElement("div")
      host.dataset.flHost = "fl-stale"
      document.querySelector("main").appendChild(host)
      const root = createRoot(host)
      ;(window.__flUnmount ??= []).push(() => {
        root.unmount()
        host.remove()
      })
      root.render(h(List))
    }, { base })
    await add("fl-stale").waitFor()
    await press(add("fl-stale"))
    eq(await list("fl-stale").locator(".field-list-row").count(), 1, "precondition: Add added nothing")
    await page.locator('[data-fl-host="fl-stale"]').getByRole("textbox", { name: "Elsewhere", exact: true }).focus()
    await page.evaluate(() => window.__flPush())
    await list("fl-stale").locator(".field-list-row").nth(1).waitFor()
    eq(await list("fl-stale").locator(".field-list-row").count(), 2, "precondition: a row arrived from elsewhere")
    eq(await focused(), "Elsewhere")
  })

  await test("an Add whose row fills the list, so the caller drops onAdd, still hands focus to the new row", async () => {
    await page.evaluate(async ({ base }) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { FieldList } = await import(`${base}ui/field-list/field-list.jsx`)
      const { Input } = await import(`${base}ui/input/input.jsx`)
      const h = React.createElement
      function List() {
        const [items, setItems] = React.useState([{ key: "k0" }])
        return h(FieldList, {
          "data-pg": "fl-full",
          label: "DNS server",
          items,
          renderItem: (item, index) => h(Input, { "aria-label": `DNS server ${index + 1}` }),
          onAdd: items.length < 2 ? () => setItems((held) => [...held, { key: `k${held.length}` }]) : undefined,
        })
      }
      const host = document.createElement("div")
      host.dataset.flHost = "fl-full"
      document.querySelector("main").appendChild(host)
      const root = createRoot(host)
      ;(window.__flUnmount ??= []).push(() => {
        root.unmount()
        host.remove()
      })
      root.render(h(List))
    }, { base })
    await add("fl-full").waitFor()
    await press(add("fl-full"))
    eq(await list("fl-full").locator(".field-list-row").count(), 2, "precondition: the row was added")
    eq(await add("fl-full").count(), 0, "precondition: the caller dropped Add")
    eq(await focused(), "DNS server 2")
  })

  await test("an empty list with no Add draws nothing", async () => {
    await mount("fl-nothing", { start: [], noAdd: true })
    await mount("fl-something", { start: ["a"], noAdd: true })
    await list("fl-something").locator(".field-list-row").waitFor()
    eq(await list("fl-something").locator(".field-list-add").count(), 0, "counter-precondition: a list with no Add and a row draws the row, rendered after the empty one")
    eq(await page.locator('[data-fl-host="fl-nothing"]').evaluate((el) => el.innerHTML), "")
  })

  await test("Remove drops its own row, and the rows left keep what was typed in them", async () => {
    await mount("fl-typed", { start: ["1.1.1.1", "8.8.8.8", "9.9.9.9"] })
    await box("fl-typed", 3).fill("9.9.9.10")
    await remove("fl-typed", 1).click()
    eq(json(await values("fl-typed")), json(["8.8.8.8", "9.9.9.10"]))
    eq(json(await removeNames("fl-typed")), json(["Remove DNS server 1", "Remove DNS server 2"]))
  })

  await test("Remove hands focus to the previous row's Remove, the next row's from the first, and Add from the last", async () => {
    await mount("fl-handoff", { start: ["a", "b", "c"] })
    await press(remove("fl-handoff", 2))
    eq(json(await values("fl-handoff")), json(["a", "c"]))
    eq(await focused(), "Remove DNS server 1")
    await press(remove("fl-handoff", 1))
    eq(json(await values("fl-handoff")), json(["c"]))
    eq(await focused(), "Remove DNS server 1")
    await press(remove("fl-handoff", 1))
    eq(json(await values("fl-handoff")), json([]))
    eq(await focused(), "Add DNS server")
  })

  await test("a ref the caller passes reaches the list and leaves the Remove handoff working", async () => {
    await page.evaluate(async ({ base }) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { FieldList } = await import(`${base}ui/field-list/field-list.jsx`)
      const { Input } = await import(`${base}ui/input/input.jsx`)
      const h = React.createElement
      function List() {
        const ref = React.useRef(null)
        const [items, setItems] = React.useState([{ key: "k0" }, { key: "k1" }, { key: "k2" }])
        window.__flRef = ref
        return h(FieldList, {
          ref,
          "data-pg": "fl-ref",
          label: "DNS server",
          items,
          renderItem: (item, index) => h(Input, { "aria-label": `DNS server ${index + 1}` }),
          onAdd: () => {},
          onRemove: (gone) => setItems((held) => held.filter((item) => item.key !== gone.key)),
        })
      }
      const host = document.createElement("div")
      host.dataset.flHost = "fl-ref"
      document.querySelector("main").appendChild(host)
      const root = createRoot(host)
      ;(window.__flUnmount ??= []).push(() => {
        root.unmount()
        host.remove()
      })
      root.render(h(List))
    }, { base })
    await remove("fl-ref", 2).waitFor()
    eq(await page.evaluate(() => window.__flRef.current?.dataset.pg), "fl-ref", "precondition: the caller's ref holds the list")
    await press(remove("fl-ref", 2))
    eq(await list("fl-ref").locator(".field-list-row").count(), 2, "precondition: the row was removed")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Remove DNS server 1")
  })

  await test("past a pinned row, Remove hands focus to the next row's Remove", async () => {
    await mount("fl-past-pin", { start: ["a", "b", "c"], props: { min: 1 } })
    await press(remove("fl-past-pin", 2))
    eq(json(await values("fl-past-pin")), json(["a", "c"]))
    eq(await focused(), "Remove DNS server 2")
    await press(remove("fl-past-pin", 2))
    eq(json(await values("fl-past-pin")), json(["a"]))
    eq(await focused(), "Add DNS server", "with no next row, focus goes to Add")
  })

  await test("with no Add, a removal whose neighbors have no Remove keeps focus in the list", async () => {
    await mount("fl-no-add", { start: ["a", "b"], noAdd: true, props: { min: 1 } })
    eq(await add("fl-no-add").count(), 0, "precondition: no Add")
    await press(remove("fl-no-add", 2))
    eq(json(await values("fl-no-add")), json(["a"]), "precondition: the row was removed")
    eq(await list("fl-no-add").evaluate((el) => el.contains(document.activeElement)), true)
  })

  await test("with no Add, a removal before a pinned row hands focus to that row's first control", async () => {
    await mount("fl-no-add-next", { start: ["a", "b"], noAdd: true, pinned: ["b", null] })
    eq(await remove("fl-no-add-next", 2).count(), 0, "precondition: the second row is pinned")
    await press(remove("fl-no-add-next", 1))
    eq(json(await values("fl-no-add-next")), json(["b"]))
    eq(await focused(), "DNS server 1")
  })

  await test("a removal that moved focus itself, as a question first does, keeps it there", async () => {
    await mount("fl-steal", { start: ["a", "b"], steal: true })
    await press(remove("fl-steal", 2))
    eq(json(await values("fl-steal")), json(["a"]))
    eq(await focused(), "Elsewhere")
  })

  await test("at max Add stays a tab stop marked off with its reason, adds nothing, and a removal turns it on", async () => {
    await mount("fl-max", { start: ["a", "b"], props: { max: 2 } })
    const plus = add("fl-max")
    eq(await plus.getAttribute("aria-disabled"), "true")
    eq(await plus.evaluate((el) => el.disabled), false, "a native disabled would drop it from the tab order")
    eq(await description(plus), "At most 2.")
    eq(await list("fl-max").locator(".field-list-reason").isVisible(), true)
    await box("fl-max", 2).focus()
    await page.keyboard.press("Tab")
    await page.keyboard.press("Tab")
    eq(await focused(), "Add DNS server", "Tab reaches Add after the last Remove")
    await page.keyboard.press("Enter")
    await page.keyboard.press(" ")
    await plus.evaluate((el) => el.click())
    eq(json(await values("fl-max")), json(["a", "b"]))
    await remove("fl-max", 2).click()
    eq(await plus.getAttribute("aria-disabled"), null)
    eq(await plus.getAttribute("aria-describedby"), null)
    eq(await list("fl-max").locator(".field-list-reason").count(), 0)
    await plus.click()
    eq(json(await values("fl-max")), json(["a", ""]))
  })

  await test("a reason the caller gives turns Add off under max, and replaces the one max gives", async () => {
    const reason = "Every network already holds an interface."
    await mount("fl-reason", { props: { addReason: reason, max: 8 } })
    eq(await add("fl-reason").getAttribute("aria-disabled"), "true")
    eq(await description(add("fl-reason")), reason)
    await press(add("fl-reason"))
    eq(json(await values("fl-reason")), json(["a"]))
    await mount("fl-reason-max", { start: ["a", "b"], props: { addReason: reason, max: 2 } })
    eq(await description(add("fl-reason-max")), reason)
    await press(remove("fl-reason-max", 2))
    await press(remove("fl-reason-max", 1))
    eq(await focused(), "Add DNS server", "Add is still focusable while off")
  })

  await test("min={1} pins the first row: it has no Remove, and the rows after it do", async () => {
    eq(json(await removeNames("fl-limits")), json(["Remove tag 2"]))
    await mount("fl-min", { start: ["a", "b", "c"], props: { min: 1 } })
    eq(json(await removeNames("fl-min")), json(["Remove DNS server 2", "Remove DNS server 3"]))
  })

  await test("pinned pins each row it answers true for, wherever the row stands", async () => {
    await mount("fl-pin", { start: ["a", "b", "c"], pinned: ["b", 1] })
    eq(json(await removeNames("fl-pin")), json(["Remove DNS server 1", "Remove DNS server 3"]))
  })

  await test("disabled turns Add and every Remove off and names no reason, even at max", async () => {
    await mount("fl-off", { start: ["a", "b"], props: { max: 2, disabled: true } })
    const parts = [add("fl-off"), remove("fl-off", 1), remove("fl-off", 2)]
    eq(json(await Promise.all(parts.map((part) => part.isDisabled()))), json([true, true, true]))
    eq(await add("fl-off").getAttribute("aria-disabled"), null)
    eq(await add("fl-off").getAttribute("aria-describedby"), null)
    eq(await list("fl-off").getAttribute("data-disabled"), "")
    eq(await list("fl-default").getAttribute("data-disabled"), null)
  })

  await test("Add reads Add and the label unless addLabel names it, and is an outline button unless addVariant names another", async () => {
    await mount("fl-named", { props: { addLabel: "Add a resolver", addVariant: "secondary" } })
    eq(await add("fl-named").textContent(), "Add a resolver")
    await page.mouse.move(0, 0)
    await page.waitForFunction(() => !document.getAnimations().some((animation) => animation instanceof CSSTransition))
    const paint = (locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor)
    const outline = await token(list("fl-default"), "background-color", "var(--background)")
    const secondary = await token(list("fl-default"), "background-color", "var(--secondary)")
    eq(outline === secondary, false, "precondition: the two variants paint apart")
    eq(await paint(add("fl-default")), outline)
    eq(await paint(add("fl-named")), secondary)
  })

  await test("inside a form, Add and Remove change the list and submit nothing", async () => {
    await mount("fl-form", { start: ["a", "b"], form: true })
    await add("fl-form").click()
    await remove("fl-form", 1).click()
    eq(json(await values("fl-form")), json(["b", ""]), "precondition: both buttons acted")
    eq(await page.evaluate(() => window.__flSubmits), 0)
  })

  await test("Tab reaches each row's fields, then its Remove, row by row, then Add", async () => {
    await mount("fl-tab", { start: ["a", "b"] })
    await box("fl-tab", 1).focus()
    const order = [await focused()]
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab")
      order.push(await focused())
    }
    eq(json(order), json(["DNS server 1", "Remove DNS server 1", "DNS server 2", "Remove DNS server 2", "Add DNS server"]))
  })

  await test("rows stack --space-2 apart with Add --space-2 under them, and Remove sits --space-2 after its fields", async () => {
    await mount("fl-space", { start: ["a", "b"] })
    const root = list("fl-space")
    const space2 = await token(root, "row-gap", "var(--space-2)")
    const rows = await rect(root.locator(".field-list-rows"))
    const all = await root.locator(".field-list-row").evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom }
    }))
    const px = parseFloat(space2)
    near(all[1].top - all[0].bottom, px, 0.5)
    near((await rect(add("fl-space"))).top - all[1].bottom, px, 0.5)
    near((await rect(remove("fl-space", 1))).left - (await rect(box("fl-space", 1))).right, px, 0.5)
    eq((await rect(add("fl-space"))).width < rows.width / 2, true, "Add keeps its own width")
  })

  await test("a pinned row keeps a Remove's width empty, so its fields line up with the rows that have one", async () => {
    await mount("fl-align", { start: ["a", "b"], props: { min: 1 } })
    eq(await remove("fl-align", 1).count(), 0, "precondition: the first row has no Remove")
    const first = await rect(box("fl-align", 1))
    const second = await rect(box("fl-align", 2))
    near(first.right, second.right, 0.5)
    eq(first.right < (await rect(remove("fl-align", 2))).left, true)
  })

  await test("a list with no Remove gives its fields the whole row", async () => {
    await mount("fl-keep", { start: ["a"], noRemove: true })
    eq(await list("fl-keep").locator(".field-list-remove").count(), 0)
    near((await rect(box("fl-keep", 1))).right, (await rect(list("fl-keep").locator(".field-list-row"))).right, 0.5)
  })

  await test("a list with no Remove inside a row of a list with Remove gives its fields the whole row", async () => {
    await page.evaluate(async ({ base }) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.default ?? reactMod
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { FieldList } = await import(`${base}ui/field-list/field-list.jsx`)
      const { Input } = await import(`${base}ui/input/input.jsx`)
      const h = React.createElement
      const inner = h(FieldList, {
        "data-pg": "fl-inner",
        label: "address",
        items: [{ key: "i0" }],
        renderItem: () => h(Input, { "aria-label": "Address 1" }),
      })
      const host = document.createElement("div")
      host.dataset.flHost = "fl-nest"
      host.style.cssText = "inline-size: 40rem"
      document.querySelector("main").appendChild(host)
      const root = createRoot(host)
      ;(window.__flUnmount ??= []).push(() => {
        root.unmount()
        host.remove()
      })
      root.render(
        h(FieldList, {
          "data-pg": "fl-outer",
          label: "network",
          items: [{ key: "o0" }],
          renderItem: () => inner,
          onRemove: () => {},
        }),
      )
    }, { base })
    const row = list("fl-inner").locator(".field-list-row")
    await row.waitFor()
    eq(await list("fl-outer").locator(":scope > .field-list-rows > .field-list-row > .field-list-remove").count(), 1, "precondition: the outer list has a Remove")
    eq(await list("fl-inner").locator(".field-list-remove").count(), 0, "precondition: the inner list has none")
    near((await rect(list("fl-inner").getByRole("textbox", { name: "Address 1", exact: true }))).right, (await rect(row)).right, 0.5)
  })

  await test("cols={2} sets the rows two across, --space-8 apart, and a count that is not whole sets one", async () => {
    await mount("fl-two", { start: ["a", "b"], props: { cols: 2 } })
    const one = await rect(list("fl-two").locator(".field-list-row").nth(0))
    const two = await rect(list("fl-two").locator(".field-list-row").nth(1))
    near(two.top, one.top, 0.5)
    near(two.left - one.right, parseFloat(await token(list("fl-two"), "column-gap", "var(--space-8)")), 0.5)
    for (const [i, cols] of [0, -2, 1.5, "2", null].entries()) {
      await mount(`fl-cols-${i}`, { start: ["a", "b"], props: { cols } })
      const rows = list(`fl-cols-${i}`).locator(".field-list-row")
      eq((await rect(rows.nth(1))).top > (await rect(rows.nth(0))).top, true, `cols=${json(cols)} stacks`)
    }
  })

  await test("a list narrower than 32rem sets its rows in one column", async () => {
    await mount("fl-narrow", { start: ["a", "b"], props: { cols: 2 }, hostStyle: "inline-size: 300px" })
    const rows = list("fl-narrow").locator(".field-list-row")
    eq((await rect(list("fl-narrow"))).width, 300, "precondition: the list is 300px wide")
    eq((await rect(rows.nth(1))).top > (await rect(rows.nth(0))).top, true)
    near((await rect(rows.nth(0))).width, 300, 0.5)
  })

  await test("a right-to-left list puts Remove on the left of its fields, a left-to-right one on the right", async () => {
    const rtlBox = await rect(list("fl-rtl").getByRole("textbox", { name: "DNS server 1" }))
    const rtlRemove = await rect(list("fl-rtl").getByRole("button", { name: "Remove DNS server 1" }))
    eq(rtlRemove.right <= rtlBox.left, true)
    const ltrBox = await rect(box("fl-default", 1))
    const ltrRemove = await rect(remove("fl-default", 1))
    eq(ltrRemove.left >= ltrBox.right, true)
  })

  await test("a class and attributes reach the list, the class after its own, and a style keeps its columns", async () => {
    await mount("fl-attrs", {
      start: ["a", "b"],
      props: { cols: 2, className: "subnet-form-dns", "aria-label": "DNS servers", style: { marginTop: "4px" } },
    })
    const root = list("fl-attrs")
    eq(await root.getAttribute("class"), "field-list field-list--removable subnet-form-dns")
    eq(await root.getAttribute("aria-label"), "DNS servers")
    eq(await root.evaluate((el) => getComputedStyle(el).marginTop), "4px")
    const rows = root.locator(".field-list-row")
    near((await rect(rows.nth(1))).top, (await rect(rows.nth(0))).top, 0.5)
  })

  await page.evaluate(() => {
    for (const unmount of window.__flUnmount ?? []) unmount()
    window.__flUnmount = []
  })
}

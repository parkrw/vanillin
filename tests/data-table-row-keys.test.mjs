import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/data-table/data-table.jsx`
  await openRoute(page, baseUrl, "data-table")
  await page.mouse.move(1, 1)

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const open = (table, subject) => pg(table).getByRole("button", { name: subject, exact: true })
  const pick = (table, subject) => pg(table).getByRole("checkbox", { name: `Select ${subject}` })
  const focusedText = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent.trim())
  const blur = () => page.evaluate(() => document.activeElement?.blur())
  // dispatchEvent answers false once a handler cancels the key, which is what stops the browser acting on it.
  const send = (key) =>
    page.evaluate((key) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })), key)

  await test("data-table row keys: a table taking row keys marks its open controls J K O and its checkboxes X; one without marks nothing", async () => {
    eq(await open("dt-row-keys", "Disk full on web-01").getAttribute("aria-keyshortcuts"), "J K O")
    eq(await pick("dt-row-keys", "Disk full on web-01").getAttribute("aria-keyshortcuts"), "X")
    eq(await pg("dt-row-actions").locator("[aria-keyshortcuts]").count(), 0)
  })

  await test("data-table row keys: j and k walk the rows, o opens and x ticks the row holding focus", async () => {
    await blur()
    eq(await send("j"), false)
    eq(await focusedText(), "Disk full on web-01")
    await page.keyboard.press("j")
    eq(await focusedText(), "VPN drops every hour")
    await page.keyboard.press("x")
    eq(await pick("dt-row-keys", "VPN drops every hour").getAttribute("aria-checked"), "true")
    eq(await pg("dt-row-keys-selected").textContent(), "T-102")
    eq(await focusedText(), "VPN drops every hour")
    await page.keyboard.press("j")
    await page.keyboard.press("j")
    eq(await focusedText(), "Printer offline")
    await page.keyboard.press("j")
    eq(await focusedText(), "Printer offline")
    await page.keyboard.press("k")
    eq(await focusedText(), "Certificate expires Friday")
    await open("dt-row-keys", "Disk full on web-01").focus()
    await page.keyboard.press("k")
    eq(await focusedText(), "Disk full on web-01")
    await open("dt-row-keys", "Certificate expires Friday").focus()
    eq(await pg("dt-row-keys-opened").textContent(), "")
    await page.keyboard.press("o")
    eq(await pg("dt-row-keys-opened").textContent(), "Certificate expires Friday")
    await page.keyboard.press("x")
    eq(await pg("dt-row-keys-selected").textContent(), "T-102 T-103")
    await pick("dt-row-keys", "VPN drops every hour").focus()
    await page.keyboard.press("x")
    eq(await pg("dt-row-keys-selected").textContent(), "T-103")
    await page.keyboard.press("x")
    await page.keyboard.press("x")
  })

  await test("data-table row keys: j and k pass over a detail row's control, and o and x there act on the row above", async () => {
    await pg("dt-row-keys").getByRole("button", { name: "Details of Disk full on web-01" }).click()
    const reassign = pg("dt-row-keys").getByRole("button", { name: "Reassign Disk full on web-01" })
    await reassign.focus()
    await page.keyboard.press("j")
    eq(await focusedText(), "VPN drops every hour")
    await page.keyboard.press("k")
    eq(await focusedText(), "Disk full on web-01")
    await reassign.focus()
    await page.keyboard.press("o")
    eq(await pg("dt-row-keys-opened").textContent(), "Disk full on web-01")
    await page.keyboard.press("x")
    eq(await pg("dt-row-keys-selected").textContent(), "T-101 T-103")
    eq(await focusedText(), "Reassign Disk full on web-01")
    await page.keyboard.press("x")
    await pg("dt-row-keys").getByRole("button", { name: "Details of Disk full on web-01" }).click()
  })

  await test("data-table row keys: with two tables, the one holding focus takes j and k, and the first shown takes them from outside", async () => {
    const network = pg("dt-row-keys-grouped").getByRole("button", { name: /^Network/ })
    await network.click()
    eq(await network.getAttribute("aria-expanded"), "true")
    await open("dt-row-keys-grouped", "VPN drops every hour").focus()
    await page.keyboard.press("j")
    eq(await focusedText(), "Printer offline")
    eq(await page.evaluate(() => document.activeElement.closest("[data-pg]").dataset.pg), "dt-row-keys-grouped")
    await page.keyboard.press("k")
    eq(await focusedText(), "VPN drops every hour")
    await blur()
    await page.keyboard.press("j")
    eq(await page.evaluate(() => document.activeElement.closest("[data-pg]").dataset.pg), "dt-row-keys")
  })

  await test("data-table row keys: x on a group row selects nothing and passes the key on", async () => {
    const network = pg("dt-row-keys-grouped").getByRole("button", { name: /^Network/ })
    eq(await network.getAttribute("aria-expanded"), "true")
    eq(await pick("dt-row-keys-grouped", "VPN drops every hour").getAttribute("aria-checked"), "false")
    await network.focus()
    eq(await send("x"), true)
    eq(await send("o"), true)
    eq(await pg("dt-row-keys-grouped-selected").textContent(), "")
    eq(await pg("dt-row-keys-grouped-opened").textContent(), "")
    await open("dt-row-keys-grouped", "VPN drops every hour").focus()
    eq(await send("x"), false)
    eq(await pg("dt-row-keys-grouped-selected").textContent(), "T-102")
    await send("x")
  })

  await test("data-table row keys: a body that mounts after the hook takes the keys, and j passes over a disabled control", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef, useState, useEffect } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      let show
      function Late() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        const [ready, setReady] = useState(false)
        useEffect(() => void (show = () => setReady(true)), [])
        if (!ready) return h("p", null, "Loading")
        return h("table", { "data-case": "late" }, h("tbody", { ref: bodyRef },
          h("tr", null, h("td", null, h("button", { ...keys.open, disabled: true }, "Held"))),
          h("tr", null, h("td", null, h("button", keys.open, "Free"))),
        ))
      }
      const host = document.createElement("div")
      document.body.prepend(host)
      const root = createRoot(host)
      root.render(h(Late))
      const until = (check) => new Promise((resolve) => {
        const poll = () => (check() ? resolve() : requestAnimationFrame(poll))
        poll()
      })
      await until(() => show)
      show()
      await until(() => document.querySelector('[data-case="late"] tbody'))
      document.activeElement?.blur()
      const canceled = !document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }))
      const focused = document.activeElement.textContent
      root.unmount()
      host.remove()
      return { canceled, focused }
    }, kitUrl)
    eq(got.canceled, true)
    eq(got.focused, "Free")
  })

  await test("data-table row keys: x in a row whose checkbox is disabled leaves the row above unselected", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      function Locked() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        return h("table", { "data-case": "locked" }, h("tbody", { ref: bodyRef },
          h("tr", null, h("td", null, h("input", { type: "checkbox", ...keys.select, "data-case": "free" }))),
          h("tr", null, h("td", null, h("input", { type: "checkbox", ...keys.select, disabled: true }), h("button", { "data-case": "actions" }, "Actions"))),
        ))
      }
      const host = document.createElement("div")
      document.body.prepend(host)
      const root = createRoot(host)
      root.render(h(Locked))
      await new Promise((resolve) => {
        const poll = () => (document.querySelector('[data-case="locked"] tbody') ? setTimeout(resolve, 50) : requestAnimationFrame(poll))
        poll()
      })
      const actions = document.querySelector('[data-case="actions"]')
      actions.focus()
      const passed = actions.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true, cancelable: true }))
      const aboveChecked = document.querySelector('[data-case="free"]').checked
      root.unmount()
      host.remove()
      return { passed, aboveChecked }
    }, kitUrl)
    eq(got.aboveChecked, false)
    eq(got.passed, true)
  })

  await test("data-table row keys: focus in an opted-in table's header keeps j in that table", async () => {
    const network = pg("dt-row-keys-grouped").getByRole("button", { name: /^Network/ })
    if ((await network.getAttribute("aria-expanded")) !== "true") await network.click()
    await pg("dt-row-keys-grouped").getByRole("checkbox", { name: "Select all tickets" }).focus()
    await page.keyboard.press("j")
    eq(await page.evaluate(() => document.activeElement.closest("[data-pg]").dataset.pg), "dt-row-keys-grouped")
  })

  await test("data-table row keys: from outside every table, a hidden opted-in table is passed over for the first one shown", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      function Keyed({ label, hidden }) {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        return h("table", { hidden, "data-case": "shown-first" }, h("tbody", { ref: bodyRef }, h("tr", null, h("td", null, h("button", keys.open, label)))))
      }
      const host = document.createElement("div")
      document.body.prepend(host)
      const root = createRoot(host)
      root.render(h(Fragment, null, h(Keyed, { label: "In a hidden tab", hidden: true }), h(Keyed, { label: "Shown" })))
      await new Promise((resolve) => {
        const poll = () => (document.querySelectorAll('[data-case="shown-first"] tbody').length === 2 ? setTimeout(resolve, 50) : requestAnimationFrame(poll))
        poll()
      })
      const first = document.querySelector('[data-case="shown-first"] tbody').textContent
      document.activeElement?.blur()
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }))
      const focused = document.activeElement.textContent
      root.unmount()
      host.remove()
      return { first, focused }
    }, kitUrl)
    eq(got.first, "In a hidden tab")
    eq(got.focused, "Shown")
  })

  await test("data-table row keys: the listed shortcuts draw in ShortcutsDialog as the four keys the table takes", async () => {
    const shortcutsUrl = kitUrl.replace("data-table/data-table.jsx", "shortcuts/shortcuts.jsx")
    const rows = await page.evaluate(async ({ kitUrl, shortcutsUrl }) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      const { ShortcutsDialog } = await import(shortcutsUrl)
      function Listed() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        return h("div", null, h("table", null, h("tbody", { ref: bodyRef })), h(ShortcutsDialog, { open: true, onOpenChange: () => {}, shortcuts: keys.shortcuts, "data-case": "row-list" }))
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      root.render(h(Listed))
      const dialog = await new Promise((resolve) => {
        const poll = () => (document.querySelector('[data-case="row-list"]')?.open ? resolve(document.querySelector('[data-case="row-list"]')) : requestAnimationFrame(poll))
        poll()
      })
      const out = [...dialog.querySelectorAll(".shortcuts-row")].map((row) => [row.querySelector("dt").textContent, row.querySelector("kbd").textContent])
      root.unmount()
      host.remove()
      return out
    }, { kitUrl, shortcutsUrl })
    eq(JSON.stringify(rows), JSON.stringify([["Next row", "j"], ["Previous row", "k"], ["Open row", "o"], ["Select row", "x"]]))
  })

  await test("data-table row keys: a body a child component mounts later takes the keys", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef, useState, useEffect } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      let show
      function Rows({ bodyRef, open }) {
        const [ready, setReady] = useState(false)
        useEffect(() => void (show = () => setReady(true)), [])
        if (!ready) return h("p", null, "Loading")
        return h("table", { "data-case": "child-late" }, h("tbody", { ref: bodyRef },
          h("tr", null, h("td", null, h("button", open, "Row one"))),
          h("tr", null, h("td", null, h("button", open, "Row two"))),
        ))
      }
      function Host() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        return h(Rows, { bodyRef, open: keys.open })
      }
      const host = document.createElement("div")
      document.body.prepend(host)
      const root = createRoot(host)
      root.render(h(Host))
      const until = (check) => new Promise((resolve) => {
        const poll = () => (check() ? resolve() : requestAnimationFrame(poll))
        poll()
      })
      await until(() => show)
      show()
      await until(() => document.querySelector('[data-case="child-late"] button'))
      await new Promise((resolve) => setTimeout(resolve, 50))
      const first = document.querySelector('[data-case="child-late"] button')
      first.focus()
      first.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }))
      const focused = document.activeElement.textContent
      root.unmount()
      host.remove()
      return focused
    }, kitUrl)
    eq(got, "Row two")
  })

  await test("data-table row keys: a keyed table nested in a row takes its own keys, and the outer row ignores its controls", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, useRef, useState, useEffect } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useDataTableRowKeys } = await import(kitUrl)
      const row = (keys, name) => h("tr", { key: name }, h("td", null, h("button", keys.open, name), h("input", { type: "checkbox", ...keys.select, "aria-label": `pick ${name}` })))
      function Inner() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        return h("table", null, h("tbody", { ref: bodyRef }, row(keys, "a1"), row(keys, "a2")))
      }
      function Outer() {
        const bodyRef = useRef(null)
        const keys = useDataTableRowKeys(bodyRef)
        // Inner mounts after Outer registers, so the outer body is listed first and "innermost" must be chosen, not found first.
        const [nested, setNested] = useState(false)
        useEffect(() => setNested(true), [])
        return h("table", { "data-case": "nested" }, h("tbody", { ref: bodyRef },
          h("tr", null, h("td", null, h("button", keys.open, "A"), h("input", { type: "checkbox", ...keys.select, "aria-label": "pick A" })), h("td", null, nested && h(Inner))),
          row(keys, "B"),
          h("tr", null, h("td", null, h("button", keys.open, "C")), h("td", null, h("table", null, h("tbody", null, h("tr", null, h("td", null, h("button", null, "deep"))))))),
        ))
      }
      const host = document.createElement("div")
      document.body.prepend(host)
      const root = createRoot(host)
      root.render(h(Outer))
      await new Promise((resolve) => {
        const poll = () => (document.querySelector('[data-case="nested"] table') ? setTimeout(resolve, 50) : requestAnimationFrame(poll))
        poll()
      })
      const scope = document.querySelector('[data-case="nested"]')
      const button = (name) => [...scope.querySelectorAll("button")].find((el) => el.textContent === name)
      const box = (name) => scope.querySelector(`[aria-label="pick ${name}"]`)
      const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      const out = {}
      button("a1").focus()
      press("j")
      out.innerWalk = document.activeElement.textContent
      button("A").focus()
      press("x")
      out.outerTick = [box("A").checked, box("a1").checked, box("a2").checked]
      button("deep").focus()
      press("k")
      out.fromDeep = document.activeElement.textContent
      root.unmount()
      host.remove()
      return out
    }, kitUrl)
    eq(got.innerWalk, "a2")
    eq(JSON.stringify(got.outerTick), "[true,false,false]")
    eq(got.fromDeep, "B")
  })

  await test("data-table row keys: o and x leave a table without row keys alone, and a text field, an open menu and slash keep their letters", async () => {
    const plain = pg("dt-row-actions").getByRole("checkbox").nth(1)
    await plain.focus()
    for (const key of ["o", "x"]) eq(await send(key), true, key)
    eq(await plain.getAttribute("aria-checked"), "false")
    eq(await page.evaluate(() => document.activeElement.closest("[data-pg]").dataset.pg), "dt-row-actions")
    eq(await send("j"), false)
    eq(await page.evaluate(() => document.activeElement.closest("[data-pg]").dataset.pg), "dt-row-keys")
    await blur()
    eq(await send("/"), true)
    const search = page.locator("main input[type=search], main input[type=text]").first()
    await search.focus()
    await page.keyboard.type("j")
    eq(await search.evaluate((el) => el === document.activeElement), true)
    eq((await search.inputValue()).endsWith("j"), true)
    await search.fill("")
    const trigger = pg("dt-row-actions").getByRole("button", { name: "Actions for Alice Chen" })
    await trigger.click()
    const menu = page.getByRole("menu")
    await menu.waitFor()
    await page.waitForFunction(() => document.activeElement?.closest('[role="menu"]'))
    await page.keyboard.press("j")
    eq(await page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')), true)
    await page.keyboard.press("Escape")
    await menu.waitFor({ state: "hidden" })
  })
}

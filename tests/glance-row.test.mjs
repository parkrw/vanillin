import { openRoute } from "./route.mjs"

const KEY = "vanillin-demo:glance"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/glance-row/glance-row.jsx`
  const untilUrl = `/@fs/${repoRoot.replace(/^\//, "")}tests/helpers/until.mjs`
  const panelUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/panel/panel.jsx`
  await openRoute(page, baseUrl, "glance-row")
  const clear = () => page.evaluate((key) => localStorage.removeItem(key), KEY)
  const reopen = async () => {
    await page.reload()
    await openRoute(page, baseUrl, "glance-row")
  }
  await clear()
  await reopen()

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const tab = (id, name) => pg(id).getByRole("tab", { name, exact: true })
  const selected = (id) => pg(id).locator('[role="tab"][aria-selected="true"]').textContent()
  const show = async (id, name) => {
    await tab(id, name).click()
    await page.waitForFunction(
      ([id, name]) => document.querySelector(`[data-pg="${id}"] [aria-selected="true"]`)?.textContent === name,
      [id, name],
    )
  }
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))))
  const heightOf = (id, part) => pg(id).locator(part).evaluate((el) => el.getBoundingClientRect().height)
  const resize = async (id, width) => {
    await pg(id).evaluate((el, width) => {
      el.style.inlineSize = width
      el.style.flexShrink = "0"
    }, width)
    await frames()
  }
  const json = JSON.stringify

  try {
    await test("the first view opens under tabs named by the label", async () => {
      eq(await pg("gr-default").getByRole("tablist", { name: "Overview" }).count(), 1)
      eq(await selected("gr-default"), "Usage")
      eq(await pg("gr-default").getByRole("tabpanel").getByText("vCPU").count(), 1)
      eq(await pg("gr-default").locator(".glance-row-tools").count(), 0)
    })

    await test("a chosen view is stored and opens after a reload; an unknown one opens the first", async () => {
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "precondition: nothing stored")
      await show("gr-default", "Spend")
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), "spend")
      await reopen()
      eq(await selected("gr-default"), "Spend")
      await page.evaluate((key) => localStorage.setItem(key, "gone"), KEY)
      await reopen()
      eq(await selected("gr-default"), "Usage")
      await clear()
    })

    await test("arrow keys switch views", async () => {
      await tab("gr-default", "Usage").focus()
      await page.keyboard.press("ArrowRight")
      eq(await selected("gr-default"), "Spend")
      await page.keyboard.press("ArrowLeft")
      eq(await selected("gr-default"), "Usage")
    })

    await test("a controlled row follows its value and stores nothing", async () => {
      const stored = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))
      const was = await stored()
      eq(await selected("gr-controlled"), "Spend")
      await pg("gr-show-usage").click()
      eq(await selected("gr-controlled"), "Usage")
      const stop = pg("gr-controlled").locator('[role="tab"][tabindex="0"]')
      eq(await stop.textContent(), "Usage", "Tab lands on the shown view")
      await stop.focus()
      eq(await selected("gr-controlled"), "Usage")
      await show("gr-controlled", "Spend")
      eq(await stored(), was)
    })

    const ranges = () =>
      pg("gr-ranged").getByRole("group", { name: "Range" }).getByRole("button").evaluateAll((els) =>
        els.map((el) => `${el.textContent}${el.disabled ? " off" : ""}${el.getAttribute("aria-pressed") === "true" ? " on" : ""}`),
      )
    const drawn = () => pg("gr-ranged").getByRole("tabpanel").textContent()

    await test("a view draws the range picked, else the nearest wider one, else its widest", async () => {
      eq(await drawn(), "Traffic over 1h")
      eq(json(await ranges()), json(["1h on", "1d", "7d", "30d off"]))
      await show("gr-ranged", "Cost")
      eq(await drawn(), "Cost over 7d")
      eq(json(await ranges()), json(["1h off", "1d off", "7d on", "30d"]))
      await show("gr-ranged", "Traffic")
      eq(await drawn(), "Traffic over 1h", "the pick returns")
      await show("gr-ranged", "Cost")
      await pg("gr-ranged").getByRole("button", { name: "30d" }).click()
      eq(await drawn(), "Cost over 30d")
      await show("gr-ranged", "Traffic")
      eq(await drawn(), "Traffic over 7d")
    })

    await test("a view with no ranges disables them all and keeps the pick pressed", async () => {
      await show("gr-ranged", "Owners")
      eq(json(await ranges()), json(["1h off", "1d off", "7d off", "30d off on"]))
    })

    await test("a range's tooltip gives its full name", async () => {
      await show("gr-ranged", "Traffic")
      await pg("gr-ranged").getByRole("button", { name: "1d" }).focus()
      eq(await pg("gr-ranged").locator(".tooltip:popover-open").textContent(), "1 day")
      await page.evaluate(() => document.activeElement.blur())
    })

    await test("the tab line holds the shown view's tools and actions, then the row's", async () => {
      const line = () =>
        pg("gr-tables").locator(".glance-row-tools").evaluate((el) =>
          [...el.querySelectorAll("input, button")].map((c) => c.getAttribute("aria-label") ?? c.textContent),
        )
      eq(await selected("gr-tables"), "Disks", "defaultValue")
      eq(json(await line()), json(["Search disks", "Export"]))
      await show("gr-tables", "Machines")
      await pg("gr-tables").getByLabel("Search machines").waitFor()
      eq(json(await line()), json(["Search machines", "New machine", "Export"]))
      eq(await pg("gr-tables").locator(".glance-row-body input").count(), 0)
      const padding = await pg("gr-tables").locator(".data-table-toolbar").evaluate((el) => {
        const loose = document.createElement("div")
        loose.className = "data-table-toolbar"
        document.body.append(loose)
        const read = (node) => getComputedStyle(node).paddingBlockEnd
        const out = { line: read(el), loose: read(loose) }
        loose.remove()
        return out
      })
      eq(json(padding), json({ line: "0px", loose: "16px" }))
    })

    await test("the row keeps its tallest height across a filter and a shorter view, until its width changes", async () => {
      await resize("gr-tables", "700px")
      await show("gr-tables", "Machines")
      await frames()
      const tall = await heightOf("gr-tables", ".glance-row-view")
      await pg("gr-tables").getByLabel("Search machines").fill("db-01")
      await frames()
      eq((await heightOf("gr-tables", ".glance-row-body")) < tall - 50, true, "precondition: the content shrank")
      near(await heightOf("gr-tables", ".glance-row-view"), tall, 1)
      await show("gr-tables", "Disks")
      await frames()
      near(await heightOf("gr-tables", ".glance-row-view"), tall, 1)
      await resize("gr-tables", "720px")
      const own = await heightOf("gr-tables", ".glance-row-body")
      eq(own < tall - 50, true)
      near(await heightOf("gr-tables", ".glance-row-view"), own, 1)
    })

    await test("a row under 640px takes the height of the view it shows; one of 640px holds the tallest", async () => {
      const drop = async (width) => {
        await resize("gr-tables", width)
        await show("gr-tables", "Machines")
        await frames()
        const tall = await heightOf("gr-tables", ".glance-row-view")
        await show("gr-tables", "Disks")
        await frames()
        return tall - (await heightOf("gr-tables", ".glance-row-view"))
      }
      near(await drop("640px"), 0, 1)
      eq((await drop("639px")) > 50, true)
      eq((await drop("400px")) > 50, true)
    })

    await test("from 64rem a view's cards are at least the row's height; below it they keep their own", async () => {
      const card = () => pg("gr-default").locator(".card").first().evaluate((el) => el.getBoundingClientRect().height)
      await resize("gr-default", "63rem")
      eq((await card()) < 280, true, "counter-precondition")
      await resize("gr-default", "64rem")
      near(await card(), 290, 1)
    })

    await test("one view draws no tabs and keeps its tools and actions", async () => {
      eq(await pg("gr-one").getByRole("tablist").count(), 0)
      eq(await pg("gr-one").getByRole("tabpanel").count(), 0)
      eq(await pg("gr-one").locator(".glance-row-tools input, .glance-row-tools button").count(), 2)
      eq(await pg("gr-one").locator("tbody tr").count(), 6)
    })

    await test("the tools end the line in both directions", async () => {
      const gaps = (id) =>
        pg(id).evaluate((el) => {
          const row = el.getBoundingClientRect()
          const tools = el.querySelector(".glance-row-tools").getBoundingClientRect()
          return { left: tools.left - row.left, right: row.right - tools.right }
        })
      const ltr = await gaps("gr-ranged")
      near(ltr.right, 0, 1)
      eq(ltr.left > 50, true)
      const rtl = await gaps("gr-rtl")
      near(rtl.left, 0, 1)
    })
    await test("one pick reports once, refocusing the shown tab reports nothing, and a stored view beats defaultValue", async () => {
      const got = await page.evaluate(async ({ kitUrl, untilUrl, key }) => {
        const react = await import("/@id/react")
        const { createElement: h, use, useEffect } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { createRoot } = dom.createRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        // Holds the first mount back as a slow machine does, so a read that
        // does not wait for the row finds an empty host.
        const slow = new Promise((done) => setTimeout(done, 200))
        const views = ["a", "b", "c"].map((value) => ({ value, label: value, render: () => `view ${value}` }))
        const shown = (host) => host.querySelector('[role="tabpanel"]')?.textContent
        const calls = []
        const mount = async (props) => {
          const host = document.createElement("div")
          document.body.append(host)
          const root = createRoot(host)
          let drawn = false
          const Row = () => {
            use(slow)
            useEffect(() => { drawn = true }, [])
            return h(GlanceRow, { views, label: "Views", ...props })
          }
          root.render(h(Row))
          await until(() => drawn, "the row")
          await frames()
          return { host, done: () => { root.unmount(); host.remove() } }
        }
        const out = {}

        const free = await mount({ defaultValue: "b", onValueChange: (v) => calls.push(v), className: "mine", style: { color: "red" }, id: "own" })
        const row = free.host.firstElementChild
        out.root = [row.className, row.style.color, row.id, row.style.getPropertyValue("--glance-row-height")]
        out.first = shown(free.host)
        const tabs = [...free.host.querySelectorAll('[role="tab"]')]
        tabs[1].focus()
        await frames()
        out.refocus = [...calls]
        tabs[2].focus()
        await frames()
        tabs[2].click()
        await frames()
        out.picked = [...calls]
        out.after = shown(free.host)
        free.done()

        localStorage.setItem(key, "c")
        const kept = await mount({ defaultValue: "b", storageKey: key })
        out.stored = shown(kept.host)
        kept.done()

        const unknown = await mount({ value: "gone", storageKey: key })
        out.unknown = shown(unknown.host)
        unknown.done()

        const refused = []
        const stuck = await mount({ value: "a", storageKey: key, onValueChange: (v) => refused.push(v) })
        stuck.host.querySelectorAll('[role="tab"]')[1].click()
        await frames()
        out.stuck = [shown(stuck.host), ...refused, localStorage.getItem(key)]
        stuck.done()

        const ranged = [{ value: "r", label: "R", ranges: ["1d", "7d"], render: (range) => `at ${range}` }]
        const rangeOptions = ["1h", "1d", "7d"].map((value) => ({ value, label: value }))
        out.ranges = []
        for (const range of ["3mo", "1h", undefined]) {
          const each = await mount({ views: ranged, range, rangeOptions, onRangeChange() {} })
          out.ranges.push([each.host.querySelector(".glance-row-body").textContent, each.host.querySelectorAll(".glance-row-ranges").length])
          each.done()
        }

        const none = await mount({ views: [] })
        out.none = none.host.childElementCount
        none.done()

        const own = Object.getOwnPropertyDescriptor(window, "localStorage")
        Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("blocked") } })
        try {
          const blocked = await mount({ storageKey: key })
          out.blocked = [shown(blocked.host)]
          blocked.host.querySelectorAll('[role="tab"]')[1].click()
          await frames()
          out.blocked.push(shown(blocked.host))
          blocked.done()
        } finally {
          Object.defineProperty(window, "localStorage", own)
        }
        localStorage.removeItem(key)
        return out
      }, { kitUrl, untilUrl, key: KEY })
      eq(json(got.root), json(["tabs glance-row mine", "red", "own", "290px"]))
      eq(got.first, "view b")
      eq(json(got.refocus), "[]")
      eq(json(got.picked), json(["c"]))
      eq(got.after, "view c")
      eq(got.stored, "view c")
      eq(got.unknown, "view a", "a controlled row ignores storage")
      eq(json(got.stuck), json(["view a", "b", "c"]), "a refused pick shows and stores nothing new")
      eq(json(got.ranges), json([["at 7d", 1], ["at 1d", 1], ["at null", 0]]), "off the list draws the widest, below the ranges the nearest wider, unset none")
      eq(got.none, 0)
      eq(json(got.blocked), json(["view a", "view b"]))
    })

    await test("a view's tools reach the tab line once each, and a panel inside the view keeps its own", async () => {
      const got = await page.evaluate(async ({ kitUrl, panelUrl, untilUrl }) => {
        const react = await import("/@id/react")
        const { createElement: h } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { createRoot } = dom.createRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const { Panel, PanelTools } = await import(panelUrl)
        const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))))
        const tool = (name) => h(PanelTools, { key: name }, h("input", { "aria-label": name }))
        const views = [
          { value: "a", label: "A", render: () => h("div", null, tool("one"), tool("two"), h(Panel, { title: "Inner" }, tool("inner"))) },
          { value: "b", label: "B", render: () => h("p", null, "no tools") },
        ]
        const host = document.createElement("div")
        document.body.append(host)
        const root = createRoot(host)
        root.render(h(GlanceRow, { views, label: "Views" }))
        await until(() => host.querySelector(".glance-row-tools input"), "the row's tools")
        const names = (selector) => [...host.querySelectorAll(`${selector} input`)].map((el) => el.getAttribute("aria-label"))
        const out = { line: names(".glance-row-tools"), inner: names(".panel-head"), all: names("") }
        host.querySelectorAll('[role="tab"]')[1].click()
        await frames()
        out.cleared = host.querySelectorAll(".glance-row-tools, input").length
        host.querySelectorAll('[role="tab"]')[0].click()
        await frames()
        out.back = names(".glance-row-tools")
        root.unmount()
        host.remove()
        return out
      }, { kitUrl, panelUrl, untilUrl })
      eq(json(got.line), json(["one", "two"]))
      eq(json(got.inner), json(["inner"]))
      eq(got.all.length, 3)
      eq(got.cleared, 0)
      eq(json(got.back), json(["one", "two"]))
    })

    await test("a server-rendered row with a stored view hydrates without a mismatch", async () => {
      const { createServer } = await import("vite")
      const { default: react } = await import("@vitejs/plugin-react")
      const { renderToString } = await import("react-dom/server")
      const { createElement } = await import("react")
      const views = ["a", "b"].map((value) => ({ value, label: value, render: () => `view ${value}` }))
      const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
      let html
      try {
        const { GlanceRow } = await vite.ssrLoadModule("/ui/glance-row/glance-row.jsx")
        html = renderToString(createElement(GlanceRow, { views, label: "Views", storageKey: KEY }))
      } finally {
        await vite.close()
      }
      eq(html.includes("view a"), true, "precondition: the server draws the first view")
      const out = await page.evaluate(async ({ html, kitUrl, untilUrl, key }) => {
        const react = await import("/@id/react")
        const { createElement } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { hydrateRoot } = dom.hydrateRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const views = ["a", "b"].map((value) => ({ value, label: value, render: () => `view ${value}` }))
        localStorage.setItem(key, "b")
        const host = document.createElement("div")
        host.innerHTML = html
        document.body.append(host)
        const errors = []
        const root = hydrateRoot(host, createElement(GlanceRow, { views, label: "Views", storageKey: key }), { onRecoverableError: (e) => errors.push(e.message) })
        const { textContent: text } = await until(
          () => [...host.querySelectorAll('[role="tabpanel"]')].find((el) => el.textContent === "view b"),
          "the stored view",
        )
        root.unmount()
        host.remove()
        localStorage.removeItem(key)
        return { errors, text }
      }, { html, kitUrl, untilUrl, key: KEY })
      eq(json(out.errors), "[]")
      eq(out.text, "view b")
    })

    await test("after hydration the tab stop is on the stored view, and focusing it keeps the choice", async () => {
      const { createServer } = await import("vite")
      const { default: react } = await import("@vitejs/plugin-react")
      const { renderToString } = await import("react-dom/server")
      const { createElement } = await import("react")
      const views = ["a", "b"].map((value) => ({ value, label: value, render: () => `view ${value}` }))
      const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
      let html
      try {
        const { GlanceRow } = await vite.ssrLoadModule("/ui/glance-row/glance-row.jsx")
        html = renderToString(createElement(GlanceRow, { views, label: "Views", storageKey: KEY }))
      } finally {
        await vite.close()
      }
      const out = await page.evaluate(async ({ html, kitUrl, untilUrl, key }) => {
        const react = await import("/@id/react")
        const { createElement } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { hydrateRoot } = dom.hydrateRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const views = ["a", "b"].map((value) => ({ value, label: value, render: () => `view ${value}` }))
        const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        localStorage.setItem(key, "b")
        const host = document.createElement("div")
        host.innerHTML = html
        document.body.append(host)
        const root = hydrateRoot(host, createElement(GlanceRow, { views, label: "Views", storageKey: key }))
        const shown = () => host.querySelector('[role="tabpanel"]').textContent
        await until(() => shown() === "view b", "the stored view")
        await frames()
        const before = shown()
        const stop = host.querySelector('[role="tab"][tabindex="0"]')
        const stopOn = stop.textContent
        stop.focus()
        await frames()
        const result = { before, stopOn, after: shown(), stored: localStorage.getItem(key) }
        root.unmount()
        host.remove()
        localStorage.removeItem(key)
        return result
      }, { html, kitUrl, untilUrl, key: KEY })
      eq(out.before, "view b", "precondition: the stored view shows after hydration")
      eq(out.stopOn, "b")
      eq(out.after, "view b")
      eq(out.stored, "b")
    })

    await test("a tabbed row keeps its gap when tabs.css loads after it", async () => {
      const { readFile } = await import("node:fs/promises")
      const gap = (id) => pg(id).evaluate((el) => getComputedStyle(el).rowGap)
      const sheet = await page.addStyleTag({ content: await readFile(`${repoRoot}ui/tabs/tabs.css`, "utf8") })
      const tabbed = await gap("gr-default")
      const single = await gap("gr-one")
      await sheet.evaluate((el) => el.remove())
      eq(single, "16px", "precondition: a row without tabs has the row's own gap")
      eq(tabbed, single)
    })

    await test("a view's actions start from their own state", async () => {
      const got = await page.evaluate(async ({ kitUrl, untilUrl }) => {
        const react = await import("/@id/react")
        const { createElement: h, useState } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { createRoot } = dom.createRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const Metric = ({ first }) => {
          const [metric] = useState(first)
          return h("output", null, metric)
        }
        const views = [
          { value: "a", label: "A", actions: h(Metric, { first: "cpu" }), render: () => "a" },
          { value: "b", label: "B", actions: h(Metric, { first: "cost" }), render: () => "b" },
        ]
        const host = document.createElement("div")
        document.body.append(host)
        const root = createRoot(host)
        root.render(h(GlanceRow, { views, label: "Views" }))
        await until(() => host.querySelector(".glance-row-tools output"), "the view's action")
        const shown = () => host.querySelector(".glance-row-tools output").textContent
        const before = shown()
        host.querySelectorAll('[role="tab"]')[1].click()
        await frames()
        const after = shown()
        root.unmount()
        host.remove()
        return { before, after }
      }, { kitUrl, untilUrl })
      eq(got.before, "cpu", "precondition: the first view's action")
      eq(got.after, "cost")
    })

    await test("a view of two elements takes the least height once", async () => {
      const got = await page.evaluate(async ({ kitUrl, untilUrl }) => {
        const react = await import("/@id/react")
        const { createElement: h, Fragment } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const { createRoot } = dom.createRoot ? dom : dom.default
        const { GlanceRow } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const views = [
          { value: "a", label: "A", render: () => h(Fragment, null, h("div", null, "note"), h("div", null, "body")) },
        ]
        const host = document.createElement("div")
        host.style.inlineSize = "1100px"
        document.body.append(host)
        const root = createRoot(host)
        root.render(h(GlanceRow, { views }))
        const body = await until(() => host.querySelector(".glance-row-body"), "the view")
        const { height } = body.getBoundingClientRect()
        root.unmount()
        host.remove()
        return height
      }, { kitUrl, untilUrl })
      near(got, 290, 1)
    })
  } finally {
    await clear()
  }
}

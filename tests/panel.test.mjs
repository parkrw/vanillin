import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/panel/panel.jsx`
  const settle = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
  await openRoute(page, baseUrl, "panel")
  await page.mouse.move(1, 1)
  // The suite before can leave the pointer where a panel loads: its stripe is still closing here.
  await settle()

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const stripe = (id) =>
    pg(id).evaluate((el) => {
      const s = getComputedStyle(el, "::before")
      return { left: s.borderLeftWidth, right: s.borderRightWidth, leftStyle: s.borderLeftStyle, rightStyle: s.borderRightStyle, color: s.borderLeftColor }
    })
  const painted = async (id, side) => {
    const el = pg(id)
    await el.scrollIntoViewIfNeeded()
    const box = await el.evaluate((n) => {
      const r = n.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    const png = (await page.screenshot()).toString("base64")
    return page.evaluate(
      async ({ png, box, side }) => {
        const img = new Image()
        img.src = `data:image/png;base64,${png}`
        await img.decode()
        const canvas = document.createElement("canvas")
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext("2d")
        ctx.drawImage(img, 0, 0)
        const scale = img.width / window.innerWidth
        const x = side === "left" ? box.x + 2 : box.x + box.width - 3
        const probe = document.createElement("span")
        probe.style.color = "var(--primary)"
        document.querySelector(".panel").append(probe)
        const c = document.createElement("canvas").getContext("2d")
        c.fillStyle = getComputedStyle(probe).color
        probe.remove()
        c.fillRect(0, 0, 1, 1)
        const want = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3)
        const got = [...ctx.getImageData(Math.round(x * scale), Math.round((box.y + box.height / 2) * scale), 1, 1).data].slice(0, 3)
        return Math.max(...want.map((v, i) => Math.abs(v - got[i])))
      },
      { png, box, side },
    )
  }

  await test("panel: titles its card with a heading, a subtitle and an action over a body", async () => {
    const p = pg("pn-default")
    eq(await p.evaluate((el) => el.classList.contains("card")), true)
    eq(await p.locator(".panel-head .panel-title").evaluate((el) => el.tagName), "H3")
    eq(await p.locator(".panel-title").textContent(), "Storage")
    eq(await p.locator(".panel-subtitle .truncate-text").textContent(), "Usage across all data centers")
    eq(await p.locator(".panel-actions button").textContent(), "Resize")
    eq(await p.locator(".panel-body").textContent(), "4.2 TB of 10 TB used.")
    const order = await p.evaluate((el) => [...el.children].map((c) => c.className))
    eq(JSON.stringify(order), JSON.stringify(["panel-head", "panel-body"]))
  })

  await test("panel: level sets the heading's level", async () => {
    eq(await pg("pn-level").locator(".panel-title").evaluate((el) => el.tagName), "H4")
  })

  await test("panel: a note follows the title, outside the heading, behind a dot screen readers skip", async () => {
    const row = pg("pn-note").locator(".panel-title-row")
    eq(JSON.stringify(await row.evaluate((el) => [...el.children].map((c) => c.className))), JSON.stringify(["panel-title", "panel-note"]))
    eq(await pg("pn-note").locator(".panel-title").textContent(), "Machines")
    eq(await row.locator(".panel-note-dot").getAttribute("aria-hidden"), "true")
    eq(await row.locator(".panel-note").textContent(), "·3 running")
    const [note, muted] = await row.locator(".panel-note").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--muted-foreground)"
      el.append(probe)
      const out = [getComputedStyle(el).color, getComputedStyle(probe).color]
      probe.remove()
      return out
    })
    eq(note, muted)
  })

  await test("panel: with no title, subtitle or action there is no head; with children that render nothing there is no body", async () => {
    eq(await pg("pn-headless").locator(".panel-body").count(), 1)
    eq(await pg("pn-headless").locator(".panel-head").count(), 0)
    eq(await pg("pn-bodiless").locator(".panel-head").count(), 1)
    eq(await pg("pn-bodiless").locator(".panel-body").count(), 0)
  })

  await test("panel: a long title wraps and the actions wrap under it instead of widening the page", async () => {
    const m = await pg("pn-wrap-box").evaluate((box) => {
      const panel = box.firstElementChild
      const title = panel.querySelector(".panel-title")
      const buttons = [...panel.querySelectorAll(".panel-actions button")].map((b) => b.getBoundingClientRect())
      const lh = parseFloat(getComputedStyle(title).lineHeight)
      return {
        boxW: box.getBoundingClientRect().width,
        panelW: panel.getBoundingClientRect().width,
        titleLines: Math.round(title.getBoundingClientRect().height / lh),
        titleBottom: title.getBoundingClientRect().bottom,
        firstTop: buttons[0].top,
        rows: new Set(buttons.map((b) => Math.round(b.top))).size,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        right: Math.max(...buttons.map((b) => b.right)),
        panelRight: panel.getBoundingClientRect().right,
      }
    })
    near(m.panelW, m.boxW, 1)
    eq(m.titleLines > 1, true, `title lines ${m.titleLines}`)
    eq(m.firstTop >= m.titleBottom, true, `actions top ${m.firstTop} under title bottom ${m.titleBottom}`)
    eq(m.rows > 1, true, `button rows ${m.rows}`)
    eq(m.right <= m.panelRight, true, `buttons end ${m.right} inside panel ${m.panelRight}`)
    eq(m.overflow, 0)
  })

  await test("panel: a string subtitle too long for its head ends in an ellipsis and shows whole on focus", async () => {
    const sub = pg("pn-wrap").locator(".panel-subtitle")
    const m = await sub.evaluate((el) => {
      const text = el.querySelector(".truncate-text")
      return { clipped: text.scrollWidth > text.clientWidth, overflow: getComputedStyle(text).textOverflow, tab: el.getAttribute("tabindex") }
    })
    eq(m.clipped, true)
    eq(m.overflow, "ellipsis")
    eq(m.tab, "0")
    await sub.focus()
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".truncate-tooltip")].some((t) => t.matches(":popover-open") && t.textContent.startsWith("Replicated nightly")),
    )
    await sub.blur()
  })

  await test("panel: flush drops the body's inline padding so a table meets the card's edges", async () => {
    const pad = (id) => pg(id).locator(".panel-body").evaluate((el) => [getComputedStyle(el).paddingInlineStart, getComputedStyle(el).paddingInlineEnd])
    eq(JSON.stringify(await pad("pn-flush")), JSON.stringify(["0px", "0px"]))
    const inset = await pad("pn-default")
    eq(inset[0] !== "0px", true, inset[0])
    const m = await pg("pn-flush").evaluate((el) => ({
      card: el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).borderLeftWidth),
      table: el.querySelector("table").getBoundingClientRect().left,
    }))
    near(m.table, m.card, 1)
  })

  await test("panel: hovering grows a primary stripe down the inline-start edge, and none paints at rest", async () => {
    const rest = await stripe("pn-default")
    eq(rest.left, "0px")
    eq(rest.leftStyle, "solid")
    eq((await painted("pn-default", "left")) > 40, true, "no stripe at rest")
    await pg("pn-default").hover()
    await settle()
    const hovered = await stripe("pn-default")
    eq(hovered.left, "4px")
    eq(hovered.right, "0px")
    eq((await painted("pn-default", "left")) <= 8, true, "stripe paints primary")
    await page.mouse.move(1, 1)
    await settle()
  })

  await test("panel: reduced motion drops the stripe's transition", async () => {
    const duration = () => pg("pn-default").evaluate((el) => getComputedStyle(el, "::before").transitionDuration)
    eq(await duration() !== "0s", true, "the stripe transitions by default")
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await duration(), "0s")
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" })
    }
  })

  await test("panel: right to left, the stripe grows down the right edge", async () => {
    await pg("pn-rtl").hover()
    await settle()
    const s = await stripe("pn-rtl")
    eq(s.right, "4px")
    eq(s.left, "0px")
    eq((await painted("pn-rtl", "right")) <= 8, true, "stripe paints primary on the right")
    await page.mouse.move(1, 1)
    await settle()
  })

  await test("panel: in dark mode the stripe takes dark --primary", async () => {
    const light = (await stripe("pn-default")).color
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    await settle()
    await pg("pn-default").hover()
    await settle()
    eq((await painted("pn-default", "left")) <= 8, true, "stripe paints dark primary")
    const dark = (await stripe("pn-default")).color
    eq(dark !== light, true, `${light} vs ${dark}`)
    await page.mouse.move(1, 1)
    await page.evaluate(() => document.documentElement.classList.remove("dark"))
    await settle()
  })

  await test("panel: PanelTools mounts a table's toolbar once, in the head after the action", async () => {
    const p = pg("pn-tools")
    const search = page.getByRole("searchbox", { name: "Search servers" })
    eq(await search.evaluate((el) => el.closest(".panel-tools")?.parentElement.className), "panel-actions")
    eq(await p.locator(".panel-body .data-table-toolbar").count(), 0)
    eq(await page.locator('[data-pg="pn-first-home"]').getAttribute("data-first"), "panel-tools")
    const order = await p.locator(".panel-actions").evaluate((el) => [...el.querySelectorAll("button, input")].map((c) => c.getAttribute("aria-label") ?? c.textContent))
    eq(JSON.stringify(order), JSON.stringify(["New server", "Search servers"]))
    const pad = await p.locator(".data-table-toolbar").evaluate((el) => getComputedStyle(el).paddingBlockEnd)
    eq(pad, "0px")
    const loose = await pg("pn-loose").locator(".data-table-toolbar").evaluate((el) => getComputedStyle(el).paddingBlockEnd)
    eq(loose, "16px")
    await search.fill("db")
    eq(JSON.stringify(await p.locator(".panel-body tbody tr td:first-child").allTextContents()), JSON.stringify(["db-01"]))
    await search.fill("")
  })

  await test("panel: a short title keeps the action and tools on its row", async () => {
    const m = await pg("pn-tools").evaluate((el) => ({
      title: el.querySelector(".panel-title").getBoundingClientRect().top,
      actions: el.querySelector(".panel-actions").getBoundingClientRect().top,
      inputs: el.querySelectorAll(".panel-actions input").length,
    }))
    eq(m.inputs, 1)
    near(m.actions, m.title, 8)
  })

  await test("panel: an untitled panel draws a head for its tools alone, with no heading", async () => {
    const p = pg("pn-untitled")
    eq(await p.locator(".panel-head").count(), 1)
    eq(await p.locator(".panel-head :is(h1, h2, h3, h4, h5, h6)").count(), 0)
    eq(await p.locator(".panel-head").getByRole("searchbox", { name: "Search untitled" }).count(), 1)
  })

  await test("panel: an untitled panel drops its head when its tools unmount, and draws it again when they return", async () => {
    const p = pg("pn-untitled")
    await pg("pn-untitled-toggle").click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="pn-untitled"] .panel-head'))
    eq(await p.locator(".panel-body tbody tr").count(), 3)
    await pg("pn-untitled-toggle").click()
    await page.waitForFunction(() => !!document.querySelector('[data-pg="pn-untitled"] .panel-head input'))
    eq(await p.locator(".panel-body .data-table-toolbar").count(), 0)
  })

  await test("panel: outside a panel, PanelTools renders its toolbar where it stands", async () => {
    const search = page.getByRole("searchbox", { name: "Search loose" })
    eq(await search.evaluate((el) => el.closest(".panel-tools-anchor")?.parentElement.dataset.pg), "pn-loose")
    eq(await search.evaluate((el) => el.closest(".panel") === null), true)
  })

  await test("panel: tools in a disclosure, a table or header cell or a hidden container stay with their table", async () => {
    const p = pg("pn-nested")
    eq(await p.locator(".panel-head").count(), 1)
    eq(await p.locator(".panel-actions").count(), 0)
    eq(await page.getByRole("searchbox", { name: "Search replicas" }).evaluate((el) => !!el.closest(".collapsible-content")), true)
    eq(await page.getByRole("searchbox", { name: "Search parts" }).evaluate((el) => !!el.closest("td")), true)
    eq(await page.getByRole("searchbox", { name: "Search headers" }).evaluate((el) => !!el.closest("th")), true)
    eq(await p.locator('[hidden] input[aria-label="Search archived"]').count(), 1)
  })

  await test("panel: takes a caller's class, titles an h2 by default, keeps a composed subtitle whole, draws no note without a title, stops at details and popovers, and keeps one of two tools when the other unmounts", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { Panel, PanelTools } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const tool = (label) => h(PanelTools, { key: label, className: "mine-tools" }, h("input", { "aria-label": label }))
      const root = createRoot(host)
      const draw = (pair) =>
        h(Fragment, null,
          h(Panel, { title: "Spend", subtitle: h(Fragment, null, h("span", null, "$1,200"), h("span", null, "this month")), "data-case": "plain", className: "mine" },
            tool("direct"),
            h("details", { open: true }, h("summary", null, "More"), tool("in details")),
            h("div", { popover: "manual" }, tool("in popover")),
          ),
          h(Panel, { note: "3 running", "data-case": "noted" }, h("p", null, "body")),
          h(Panel, { "data-case": "pair" }, pair.map(tool)),
        )
      root.render(draw(["first", "second"]))
      for (let i = 0; i < 120 && !host.querySelector('[data-case="plain"] .panel-head input'); i++) await new Promise(requestAnimationFrame)
      const plain = host.querySelector('[data-case="plain"]')
      const noted = host.querySelector('[data-case="noted"]')
      const pairBefore = [...host.querySelectorAll('[data-case="pair"] .panel-head input')].map((el) => el.getAttribute("aria-label"))
      root.render(draw(["second"]))
      for (let i = 0; i < 120 && host.querySelector('[data-case="pair"] input[aria-label="first"]'); i++) await new Promise(requestAnimationFrame)
      const pairAfter = [...host.querySelectorAll('[data-case="pair"] .panel-head input')].map((el) => el.getAttribute("aria-label"))
      const out = {
        pairBefore,
        pairAfter,
        classes: [...plain.classList].join(" "),
        anchors: [...plain.querySelectorAll(".panel-tools-anchor")].map((el) => el.className),
        heading: plain.querySelector(".panel-title").tagName,
        subtitle: plain.querySelector(".panel-subtitle").tagName,
        parts: [...plain.querySelector(".panel-subtitle").children].map((el) => el.textContent),
        clipped: plain.querySelector(".panel-subtitle .truncate-text") !== null,
        head: [...plain.querySelectorAll(".panel-head input")].map((el) => el.getAttribute("aria-label")),
        details: !!plain.querySelector('details input[aria-label="in details"]'),
        popover: !!plain.querySelector('[popover] input[aria-label="in popover"]'),
        notedHead: noted.querySelectorAll(".panel-head").length,
        notedNote: noted.querySelectorAll(".panel-note").length,
      }
      root.unmount()
      host.remove()
      return out
    }, kitUrl)
    eq(got.classes, "card panel mine")
    eq(JSON.stringify(got.anchors), JSON.stringify(Array(3).fill("panel-tools-anchor mine-tools")))
    eq(got.heading, "H2")
    eq(got.subtitle, "DIV")
    eq(JSON.stringify(got.parts), JSON.stringify(["$1,200", "this month"]))
    eq(got.clipped, false)
    eq(JSON.stringify(got.head), JSON.stringify(["direct"]))
    eq(got.details, true)
    eq(got.popover, true)
    eq(JSON.stringify(got.pairBefore), JSON.stringify(["first", "second"]))
    eq(JSON.stringify(got.pairAfter), JSON.stringify(["second"]))
    eq(got.notedHead, 0)
    eq(got.notedNote, 0)
  })

  await test("panel: tools in a dialog opened from a panel stay in the dialog", async () => {
    await pg("pn-dialog-open").click()
    const dialog = page.getByRole("dialog")
    await dialog.waitFor()
    eq(await dialog.getByRole("searchbox", { name: "Search picker" }).count(), 1)
    eq(await pg("pn-nested").locator(".panel-actions").count(), 0)
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "hidden" })
  })
}

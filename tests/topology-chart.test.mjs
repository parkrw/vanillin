import { readFileSync } from "node:fs"
import { join } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, engine, test, eq, near }) {
  await openRoute(page, baseUrl, "topology-chart")
  await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))

  const chart = (row) => page.locator(`[data-pg="${row}"]`)
  const figure = (row) => chart(row).locator("svg.topology-chart-figure")
  const widthOf = (row) => figure(row).evaluate((el) => el.getBoundingClientRect().width)
  const settle = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const setWidth = async (row, width) => {
    await chart(row).evaluate((el, width) => {
      el.style.inlineSize = width
      el.style.minInlineSize = width
    }, width)
    await settle()
  }
  const centerOf = (locator) =>
    locator.evaluate((el) => {
      el.scrollIntoView({ block: "center" })
      const r = el.getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    })
  const kitUrl = `/@fs${join(repoRoot, "ui/topology-chart/topology-chart.jsx")}`
  const untilUrl = `/@fs${join(repoRoot, "tests/helpers/until.mjs")}`

  const mount = (row, props) =>
    page.evaluate(
      async ([kitUrl, untilUrl, row, props]) => {
        const react = await import("/@id/react")
        const dom = await import("/@id/react-dom/client")
        const { createElement } = react.createElement ? react : react.default
        const createRoot = dom.createRoot ?? dom.default.createRoot
        const { TopologyChart } = await import(kitUrl)
        const { until } = await import(untilUrl)
        const host = document.createElement("div")
        document.body.append(host)
        const root = createRoot(host)
        root.render(createElement(TopologyChart, { "data-pg": row, label: row, ...props }))
        window.__unmount = () => {
          root.unmount()
          host.remove()
        }
        await until(() => host.querySelector(".topology-chart-figure"), "the chart")
        host.scrollIntoView({ block: "center" })
      },
      [kitUrl, untilUrl, row, props],
    )
  const unmount = () => page.evaluate(() => window.__unmount())

  const paint = (row, selector, prop) =>
    chart(row).locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), prop)
  const token = (value) =>
    page.evaluate((value) => {
      const probe = document.createElement("span")
      probe.style.color = value
      document.body.append(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    }, value)

  const pixels = async (clip) => {
    const shot = await page.screenshot({ clip })
    return page.evaluate(async (b64) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext("2d")
      ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, img.width, img.height)
      return Array.from({ length: data.length / 4 }, (_, i) => data.slice(i * 4, i * 4 + 3).join(","))
    }, shot.toString("base64"))
  }

  await test("the figure is a group named by label and described by its lanes and edges", async () => {
    const named = page.getByRole("group", { name: "How traffic reaches the network", exact: true })
    eq(await named.count(), 1)
    const text = await named.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent)
    eq(
      text,
      "Outside: Internet, Office VPN. Edge: Gateway. Inside: default, backup. Internet to Gateway. Office VPN to Gateway, down. 192.0.2.17 to web-1, :8080. 192.0.2.9 to backup.",
    )
    const summary = await chart("tc-default").locator(".topology-chart-summary").evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { w: r.width, h: r.height, display: getComputedStyle(el).display }
    })
    eq(JSON.stringify(summary), JSON.stringify({ w: 1, h: 1, display: "block" }), "readable, and not on screen")
  })

  await test("each lane is a group of its nodes, and drawn edges stay out of the accessibility tree", async () => {
    const outside = chart("tc-default").getByRole("group", { name: "Outside", exact: true })
    eq(await outside.getByRole("link").count(), 1)
    const drawn = await chart("tc-default").evaluate((root) => {
      const parts = [...root.querySelectorAll(".topology-chart-edge, .topology-chart-label, .topology-chart-heading")]
      return { count: parts.length, exposed: parts.filter((el) => !el.closest('[aria-hidden="true"]')).length }
    })
    eq(drawn.count, 10, "precondition: four edges, one of them in two pieces, two labels, three headings")
    eq(drawn.exposed, 0)
  })

  await test("a node, port or chip with an href is a link named by what it shows; the rest is text", async () => {
    const links = await chart("tc-default").locator("a").evaluateAll((els) => els.map((a) => `${a.getAttribute("aria-label")} > ${a.getAttribute("href")}`))
    eq(
      JSON.stringify(links),
      JSON.stringify([
        "Internet, anyone, anywhere > #topology-chart",
        "Gateway > #topology-chart",
        "192.0.2.17, 1 rule > #topology-chart",
        "default, Routed, DHCP > #topology-chart",
        "web-1, .14 > #topology-chart",
      ]),
    )
    const plain = await chart("tc-default").getByText("Office VPN", { exact: true }).evaluate((el) => el.closest("a"))
    eq(plain, null)
  })

  await test("a plain click runs onOpen in place, and a modified one is left to the browser", async () => {
    const status = chart("tc-open").getByRole("status")
    const gateway = chart("tc-open").getByRole("link", { name: "Gateway", exact: true })
    const click = (init) =>
      gateway.evaluate((el, init) => {
        let taken
        const last = (event) => {
          taken = event.defaultPrevented
          event.preventDefault()
        }
        window.addEventListener("click", last, { once: true })
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }))
        return taken
      }, init)
    for (const held of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) eq(await click({ [held]: true }), false, held)
    eq(await status.textContent(), "Opened: nothing yet", "precondition: no modified click ran it")
    await page.mouse.click(...(await centerOf(gateway.locator(".topology-chart-title"))))
    eq(await status.textContent(), "Opened: Gateway")
    eq(await click({}), true, "and the link is not followed")
    const bare = await chart("tc-default").getByRole("link", { name: "Gateway", exact: true }).evaluate((el) => {
      let taken
      window.addEventListener("click", (event) => { taken = event.defaultPrevented; event.preventDefault() }, { once: true })
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
      return taken
    })
    eq(bare, false, "counter-precondition: with no onOpen a plain click follows the link")
  })

  await test("lanes run across in order, and nothing in a box leaves it", async () => {
    for (const row of ["tc-default", "tc-card", "tc-edges", "tc-long", "tc-rtl"]) {
      const { spills, boxes } = await chart(row).evaluate((root) => {
        const spills = []
        const groups = [...root.querySelectorAll(".topology-chart-face, .topology-chart-port, .topology-chart-chip, .topology-chart-tag, .topology-chart-label")]
        for (const group of groups) {
          const box = group.querySelector(":scope > rect").getBoundingClientRect()
          for (const text of group.querySelectorAll(":scope > text")) {
            const t = text.getBoundingClientRect()
            if (t.left < box.left || t.right > box.right || t.top < box.top - 1 || t.bottom > box.bottom + 1) spills.push(text.textContent)
          }
        }
        return { spills, boxes: groups.length }
      })
      eq(boxes > 2, true, `precondition: ${row} has boxes (${boxes})`)
      eq(JSON.stringify(spills), "[]", row)
    }
    const xs = await chart("tc-default").locator(".topology-chart-lane").evaluateAll((els) => els.map((el) => el.querySelector("rect").getBoundingClientRect().left))
    eq(xs[0] < xs[1] && xs[1] < xs[2], true)
  })

  await test("cut text holds the whole of it in a title, and text that fits holds none", async () => {
    const titles = await chart("tc-long").locator("text").evaluateAll((els) =>
      els.map((el) => ({ cut: el.lastChild.textContent.endsWith("…"), title: el.querySelector("title")?.textContent ?? null })),
    )
    eq(titles.some((t) => t.cut) && titles.some((t) => !t.cut), true, "precondition: both kinds are drawn")
    eq(titles.every((t) => t.cut === (t.title !== null)), true)
    eq(titles.some((t) => t.title === "a-network-with-a-name-far-too-long-for-any-box"), true)
  })

  await test("the chart lays out again when its box resizes", async () => {
    const resize = async (width) => {
      await setWidth("tc-card", width)
      return {
        figure: await widthOf("tc-card"),
        chips: await chart("tc-card").locator(".topology-chart-chip").count(),
      }
    }
    const before = await resize("")
    const wide = await resize("60rem")
    near(wide.figure, 960, 0.5, "the figure takes its box's width")
    eq(wide.chips > before.chips, true, `more chips fit (${before.chips} then ${wide.chips})`)
    const back = await resize("")
    eq(JSON.stringify(back), JSON.stringify(before))
    await setWidth("tc-card", "600.6px")
    eq(await chart("tc-card").evaluate((el) => el.scrollWidth > el.clientWidth), false, "a fractional width does not scroll")
    await setWidth("tc-card", "")
  })

  await test("a figure wider than its box scrolls, with a named Tab stop only while it does", async () => {
    const read = () =>
      chart("tc-default").evaluate((el) => ({ over: el.scrollWidth > el.clientWidth, tab: el.getAttribute("tabindex"), role: el.getAttribute("role"), name: el.getAttribute("aria-label") }))
    await setWidth("tc-default", "24rem")
    eq(JSON.stringify(await read()), JSON.stringify({ over: true, tab: "0", role: "region", name: "How traffic reaches the network" }))
    await chart("tc-default").evaluate((el) => {
      const before = document.createElement("button")
      el.before(before)
      before.focus()
    })
    await page.keyboard.press("Tab")
    eq(await chart("tc-default").evaluate((el) => el === document.activeElement), true, "Tab reaches it")
    await chart("tc-default").evaluate((el) => el.previousElementSibling.remove())
    const ring = await chart("tc-default").evaluate((el) => getComputedStyle(el).boxShadow)
    await chart("tc-default").evaluate((el) => el.blur())
    await setWidth("tc-default", "60rem")
    eq(JSON.stringify(await read()), JSON.stringify({ over: false, tab: null, role: null, name: null }), "counter-precondition: it fits")
    eq(ring !== "none", true, "focus draws a ring")
    eq(await chart("tc-default").evaluate((el) => getComputedStyle(el).boxShadow), "none", "counter-precondition: no ring without focus")
    await setWidth("tc-default", "")
  })

  await test("list takes the figure's place in a narrow box, and only there", async () => {
    const seen = () =>
      chart("tc-list").evaluate((el) => Object.fromEntries(["list", "figure", "summary"].map((part) => [part, getComputedStyle(el.querySelector(`.topology-chart-${part}`)).display])))
    eq(JSON.stringify(await seen()), JSON.stringify({ list: "block", figure: "none", summary: "none" }))
    await setWidth("tc-list", "45rem")
    eq(JSON.stringify(await seen()), JSON.stringify({ list: "none", figure: "block", summary: "block" }))
    await setWidth("tc-list", "20rem")
    await setWidth("tc-default", "20rem")
    const bare = await paint("tc-default", ".topology-chart-figure", "display")
    await setWidth("tc-default", "")
    eq(bare, "block", "counter-precondition: with no list a narrow box keeps the figure")
  })

  await test("a tone colors its own line, head and box, and nothing nested inside it", async () => {
    const [muted, red, blue, border] = [await token("var(--muted-foreground)"), await token("var(--destructive)"), await token("var(--info)"), await token("var(--border)")]
    eq(await paint("tc-default", ".topology-chart-edge:not([data-tone]) .topology-chart-wire", "stroke"), muted)
    eq(await paint("tc-default", '.topology-chart-edge[data-tone="destructive"] .topology-chart-wire', "stroke"), red)
    eq(await paint("tc-default", '.topology-chart-edge[data-tone="destructive"] .topology-chart-head', "fill"), red)
    eq(await paint("tc-default", '.topology-chart-node[data-tone="destructive"] .topology-chart-box', "stroke"), red)
    eq(await paint("tc-default", '.topology-chart-label[data-tone="destructive"] > rect', "stroke"), red, "its label too")
    eq(await paint("tc-edges", ".topology-chart-label > rect", "stroke"), border, "counter-precondition: a plain label")
    const farm = '.topology-chart-node[data-tone="info"]'
    eq(await paint("tc-card", `${farm} > .topology-chart-face > .topology-chart-box`, "stroke"), blue)
    eq(await paint("tc-card", `${farm} .topology-chart-edge .topology-chart-wire`, "stroke"), muted, "a plain edge inside a toned node")
    eq(await paint("tc-card", `${farm} .topology-chart-chip .topology-chart-box`, "stroke"), border, "a plain chip inside a toned node")
    eq(await paint("tc-card", 'a[aria-label$="more in farm"] .topology-chart-box', "stroke"), border, "the +n chip, though it opens the node")
  })

  await test("dashes mark a dashed edge and a muted node, and no other", async () => {
    eq(await paint("tc-default", ".topology-chart-edge[data-dashed] .topology-chart-wire", "stroke-dasharray") !== "none", true)
    eq(await paint("tc-default", ".topology-chart-edge:not([data-dashed]) .topology-chart-wire", "stroke-dasharray"), "none")
    eq(await paint("tc-default", '.topology-chart-node[data-tone="muted"] .topology-chart-box', "stroke-dasharray") !== "none", true)
    eq(await paint("tc-default", '.topology-chart-node[data-tone="primary"] .topology-chart-box', "stroke-dasharray"), "none")
  })

  await test("ports and chips take every tone, and a muted one is dashed with muted text", async () => {
    const tones = ["primary", "info", "success", "destructive", "muted", undefined]
    const parts = (kind) => tones.map((tone, i) => ({ id: `${kind}${i}`, label: `${kind}${i}`, tone }))
    await mount("tc-tones", { graph: { lanes: [{ nodes: [{ title: "ports", ports: parts("p") }, { title: "chips", chips: parts("c") }] }] }, style: { inlineSize: "40rem" } })
    try {
      const color = { primary: "--primary", info: "--info", success: "--success", destructive: "--destructive", muted: "--muted-foreground" }
      for (const kind of ["port", "chip"]) {
        const seen = await chart("tc-tones").locator(`.topology-chart-${kind}`).evaluateAll((els) =>
          els.map((el) => {
            const box = getComputedStyle(el.querySelector("rect"))
            return { stroke: box.stroke, dashed: box.strokeDasharray !== "none", text: getComputedStyle(el.querySelector("text")).fill }
          }),
        )
        eq(seen.length, tones.length, `precondition: every ${kind} is drawn`)
        for (const [i, tone] of tones.entries()) {
          eq(seen[i].stroke, await token(`var(${color[tone] ?? "--border"})`), `${kind} ${tone}`)
          eq(seen[i].dashed, tone === "muted", `${kind} ${tone} dash`)
          eq(seen[i].text, await token(`var(${tone === "muted" ? "--muted-foreground" : "--card-foreground"})`), `${kind} ${tone} text`)
        }
      }
    } finally {
      await unmount()
    }
  })

  await test("an edge that skips a lane paints behind that lane's box", async () => {
    const lanes = ["a", "b", "c"].map((id) => ({ title: id, nodes: [{ id, title: id }] }))
    await mount("tc-skip", { graph: { lanes, edges: [{ from: "a", to: "c" }] }, style: { inlineSize: "50rem" } })
    try {
      const hits = await chart("tc-skip").evaluate((root) => {
        const wire = root.querySelector(".topology-chart-wire").getBoundingClientRect()
        const box = root.querySelectorAll(".topology-chart-box")[1].getBoundingClientRect()
        const at = (x) => document.elementFromPoint(x, wire.top + wire.height / 2).getAttribute("class")
        return { runsUnder: wire.left < box.left && wire.right > box.right, before: at(box.left - 20), inside: at(box.right - 20), after: at(box.right + 20) }
      })
      eq(JSON.stringify(hits), JSON.stringify({ runsUnder: true, before: "topology-chart-wire", inside: "topology-chart-box", after: "topology-chart-wire" }))
    } finally {
      await unmount()
    }
  })

  await test("hovering a link fills its box with the accent, at once under reduced motion", async () => {
    const box = chart("tc-default").locator(".topology-chart-link .topology-chart-box").first()
    const read = () => box.evaluate((el) => ({ fill: getComputedStyle(el).fill, time: getComputedStyle(el).transitionDuration }))
    const before = await read()
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await settle()
      await page.mouse.move(...(await centerOf(box)))
      await settle()
      const after = await read()
      eq(before.fill, await token("var(--card)"), "counter-precondition: a card at rest")
      eq(after.fill, await token("var(--accent)"))
      eq(after.time, "0s")
    } finally {
      await page.mouse.move(1, 1)
      await page.emulateMedia({ reducedMotion: "no-preference" })
    }
    eq((await read()).time !== "0s", true, "counter-precondition: it eases otherwise")
  })

  await test("an edge paints between its boxes, and its arrowhead meets the target", async () => {
    await chart("tc-default").evaluate((el) => el.scrollIntoView({ block: "center" }))
    const at = await chart("tc-default").evaluate((root) => {
      const wire = root.querySelector(".topology-chart-wire").getBoundingClientRect()
      const head = root.querySelector(".topology-chart-head").getBoundingClientRect()
      const gateway = root.querySelectorAll(".topology-chart-lane")[1].querySelector("rect").getBoundingClientRect()
      return { x: wire.left + 20, y: wire.top + wire.height / 2, tip: head.right, box: gateway.left }
    })
    near(at.tip, at.box, 1, "the head touches the gateway")
    const column = await pixels({ x: Math.round(at.x), y: Math.round(at.y) - 8, width: 1, height: 16 })
    eq(column[0], column.at(-1), "precondition: the page shows on both sides")
    eq(column.some((pixel) => pixel !== column[0]), true, `the line paints (${[...new Set(column)].join(" | ")})`)
  })

  await test("chips past two rows fold into +n, which links to the node", async () => {
    const more = chart("tc-card").getByRole("link", { name: /^\d+ more in farm$/ })
    eq(await more.count(), 1)
    const shown = await chart("tc-card").locator('.topology-chart-node[data-tone="info"] .topology-chart-chip').count()
    eq(await more.textContent(), `+${24 - shown + 1}`)
    eq(await more.getAttribute("href"), "#topology-chart")
    eq(await chart("tc-card").getByRole("link", { name: /more in pool/ }).count(), 0, "a node with no href gives its +n none")
  })

  const card = (name) => chart("tc-card").locator(`.hover-card[aria-label="${name}"]`)
  const isOpen = (name) => card(name).evaluate((el) => el.matches(":popover-open"))
  const waitForCard = (name, open) =>
    page.waitForFunction(
      ([name, open]) => document.querySelector(`[data-pg="tc-card"] .hover-card[aria-label="${name}"]`).matches(":popover-open") === open,
      [name, open],
    )

  await test("hovering a node with folded chips paints its card; a node whose chips all fit has none", async () => {
    await chart("tc-card").evaluate((el) => el.scrollIntoView({ block: "center" }))
    await page.mouse.move(1, 1)
    eq(await isOpen("farm"), false, "precondition: closed")
    await page.mouse.move(...(await centerOf(chart("tc-card").locator('a[aria-label="farm"] .topology-chart-title'))))
    await waitForCard("farm", true)
    const box = await card("farm").evaluate((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { role: el.getAttribute("role"), text: el.textContent, height: r.height, painted: el.contains(hit), inSvg: !!el.closest("svg") }
    })
    eq(box.role, "group")
    eq(box.text, "24 machines, 22 running and 2 stopped")
    eq(box.height > 20 && box.painted, true, "it is on screen, on top")
    eq(box.inSvg, false, "outside the svg, where HTML would not paint")
    await page.mouse.move(1, 1)
    await waitForCard("farm", false)
    eq(await card("pair").count(), 0)
  })

  await test("a port's detail with no room is still readable on hover", async () => {
    const seen = await page.evaluate(async ({ kitUrl, untilUrl }) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { TopologyChart } = await import(kitUrl)
      const { until } = await import(untilUrl)
      const graph = { lanes: [{ nodes: [{ id: "gw", title: "Gateway", ports: [{ id: "p", label: "203.0.113.117", detail: "NAT" }] }] }] }
      const at = async (width) => {
        const host = document.createElement("div")
        host.style.width = width
        document.body.append(host)
        const root = createRoot(host)
        root.render(h(TopologyChart, { label: "Ports", graph }))
        const { textContent: text } = await until(() => host.querySelector(".topology-chart-port"), "the port")
        root.unmount()
        host.remove()
        return text
      }
      return { wide: await at("600px"), narrow: await at("160px") }
    }, { kitUrl, untilUrl })
    eq(seen.wide.includes("NAT"), true, "precondition: it shows when it fits")
    eq(seen.narrow.includes("NAT"), true, `narrow port reads ${seen.narrow}`)
  })

  await test("a touch tap leaves the card shut, as the page says", async () => {
    const context = await page.context().browser().newContext({ hasTouch: true })
    try {
      const phone = await context.newPage()
      await openRoute(phone, baseUrl, "topology-chart")
      const pool = phone.locator('[data-pg="tc-card"] g.topology-chart-node[tabindex="0"]')
      await pool.evaluate((el) => el.addEventListener("pointerdown", (event) => { window.__pressed = event.pointerType }))
      await phone.touchscreen.tap(...(await centerOf(pool.locator(".topology-chart-title"))))
      await phone.waitForTimeout(800)
      eq(await phone.evaluate(() => window.__pressed), "touch", "precondition: the tap reached the node")
      const open = await phone.locator('[data-pg="tc-card"] .hover-card[aria-label="pool"]').evaluate((el) => el.matches(":popover-open"))
      eq(open, false)
    } finally {
      await context.close()
    }
  })

  await test("the card opens on keyboard focus, stays while focus moves within the node, and closes on Escape", async () => {
    const pool = chart("tc-card").getByRole("group", { name: "pool", exact: true }).first()
    eq(await pool.getAttribute("tabindex"), "0", "a folded node with a card and no link takes a Tab stop")
    await chart("tc-card").getByRole("link", { name: /more in farm/ }).focus()
    await page.keyboard.press("Tab")
    eq(await pool.evaluate((el) => el === document.activeElement), true, "Tab reaches it")
    await waitForCard("pool", true)
    await page.keyboard.press("Escape")
    await waitForCard("pool", false)
    await chart("tc-card").evaluate((root) => {
      window.__toggles = 0
      root.querySelector('.hover-card[aria-label="farm"]').addEventListener("toggle", () => window.__toggles++)
    })
    await page.keyboard.press(engine === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab")
    await waitForCard("farm", true)
    await page.waitForFunction(() => window.__toggles === 1)
    await page.keyboard.press(engine === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab")
    eq(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "farm", "focus moved from +n to the node")
    await settle()
    eq(await isOpen("farm"), true)
    eq(await page.evaluate(() => window.__toggles), 1, "it never blinked shut on the way")
    await page.evaluate(() => document.activeElement.blur())
    await waitForCard("farm", false)
    eq(await chart("tc-card").locator('.topology-chart-node[tabindex]').count(), 1, "counter-precondition: linked nodes add no second stop")
  })

  await test("a link focused from the keyboard draws the ring on its own box", async () => {
    const link = chart("tc-default").getByRole("link", { name: "Gateway", exact: true })
    const read = (el) => {
      const s = getComputedStyle(el.querySelector(":scope > .topology-chart-box"))
      return { stroke: s.stroke, width: parseFloat(s.strokeWidth) }
    }
    const before = await link.evaluate(read)
    await chart("tc-default").getByRole("link", { name: /^Internet/ }).focus()
    await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab")
    eq(await link.evaluate((el) => el === document.activeElement), true, "Tab reaches the next link")
    const after = await link.evaluate(read)
    eq(after.stroke, await token("var(--ring)"))
    eq(after.width, 3)
    eq(before.width, 1, "counter-precondition: no ring before focus")
    const inner = await chart("tc-default").locator(".topology-chart-port .topology-chart-box").first().evaluate((el) => parseFloat(getComputedStyle(el).strokeWidth))
    eq(inner, 1, "the ports inside keep their own edge")
    await page.evaluate(() => document.activeElement.blur())
  })

  await test("only edges with two ends are drawn, and a shared id means the first node", async () => {
    const text = await chart("tc-edges").locator(".topology-chart-summary").textContent()
    eq(text, "Build: source, shared, first, lint. Release: shared, second, staging. source to lint, same lane. shared, first to staging. staging to source, back.")
    eq(await chart("tc-edges").locator(".topology-chart-wire").count(), 3)
    eq(await chart("tc-edges").locator(".topology-chart-node").count(), 5, "both nodes with one id are drawn")
  })

  await test("a lane alone draws its edge beside it", async () => {
    const { head, box, wire } = await chart("tc-one").evaluate((root) => {
      const rect = (selector) => {
        const r = root.querySelector(selector).getBoundingClientRect()
        return { left: r.left, right: r.right }
      }
      return { head: rect(".topology-chart-head"), box: rect(".topology-chart-box"), wire: rect(".topology-chart-wire") }
    })
    near(head.left, box.right, 1)
    eq(wire.right > box.right + 10, true, "the line runs outside the boxes")
  })

  await test("an empty graph draws an empty figure, and says nothing", async () => {
    const empty = await figure("tc-empty").evaluate((el) => ({ width: el.getAttribute("width"), described: el.hasAttribute("aria-describedby"), parts: el.querySelectorAll("rect, path, text").length }))
    eq(JSON.stringify(empty), JSON.stringify({ width: "0em", described: false, parts: 0 }))
  })

  await test("right to left mirrors the lanes and arrowheads, and dir wins over the direction around it", async () => {
    const read = (row) =>
      chart(row).evaluate((root) => {
        const [first, second] = [...root.querySelectorAll(".topology-chart-lane")].map((el) => el.querySelector("rect").getBoundingClientRect().left)
        const title = root.querySelector(".topology-chart-title").getBoundingClientRect()
        const icon = root.querySelector(".topology-chart-icon svg").getBoundingClientRect()
        const [tip, base] = root.querySelector(".topology-chart-head").getAttribute("d").slice(1).split("L").map((point) => parseFloat(point))
        return { around: getComputedStyle(root.parentElement).direction, firstLeft: first < second, iconLeft: icon.left < title.left, pointsRight: tip > base }
      })
    eq(JSON.stringify(await read("tc-rtl")), JSON.stringify({ around: "rtl", firstLeft: false, iconLeft: false, pointsRight: false }))
    eq(JSON.stringify(await read("tc-dir")), JSON.stringify({ around: "rtl", firstLeft: true, iconLeft: true, pointsRight: true }))
  })

  await test("right to left keeps a label with no letters in its own order", async () => {
    const order = (row) =>
      chart(row).locator(".topology-chart-label text").evaluate((el) => {
        const colon = el.textContent.indexOf(":")
        return el.getExtentOfChar(colon).x < el.getExtentOfChar(colon + 1).x
      })
    eq(await order("tc-dir"), true, "precondition: the colon leads left to right")
    eq(await order("tc-rtl"), true, ":8080 does not read 8080:")
  })

  await test("the whole figure scales when the root's font size changes, and still fits its box", async () => {
    const read = () =>
      chart("tc-card").evaluate((root) => {
        const r = root.querySelector(".topology-chart-chip rect").getBoundingClientRect()
        return { height: r.height, over: root.scrollWidth > root.clientWidth }
      })
    await setWidth("tc-card", "60rem")
    const before = await read()
    await chart("tc-card").evaluate((el) => { el.style.fontSize = "21px" })
    await settle()
    const after = await read()
    await chart("tc-card").evaluate((el) => { el.style.fontSize = "" })
    await setWidth("tc-card", "")
    near(after.height, before.height * 1.5, 0.5)
    eq(after.over, false)
  })

  await test("forced colors: boxes, lines and text take system colors, and focus shows as Highlight", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      const [text, link, highlight, canvas] = [await token("CanvasText"), await token("LinkText"), await token("Highlight"), await token("Canvas")]
      eq(await paint("tc-default", '.topology-chart-node[data-tone="destructive"] .topology-chart-box', "stroke"), text)
      eq(await paint("tc-default", '.topology-chart-node[data-tone="destructive"] .topology-chart-box', "fill"), canvas)
      eq(await paint("tc-default", ".topology-chart-wire", "stroke"), text)
      eq(await paint("tc-default", "a .topology-chart-title", "fill"), link)
      eq(await paint("tc-default", '.topology-chart-node[data-tone="destructive"] .topology-chart-title', "fill"), text)
      const gateway = chart("tc-default").getByRole("link", { name: "Gateway", exact: true })
      await gateway.focus()
      await page.keyboard.press("Shift")
      eq(await gateway.evaluate((el) => getComputedStyle(el.querySelector("rect")).stroke), highlight)
      await setWidth("tc-default", "24rem")
      await chart("tc-default").focus()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Tab")
      const scroller = await chart("tc-default").evaluate((el) => ({ focused: el === document.activeElement, outline: getComputedStyle(el).outlineStyle }))
      eq(JSON.stringify(scroller), JSON.stringify({ focused: true, outline: "solid" }), "the scroller's ring is an outline here")
    } finally {
      await page.evaluate(() => document.activeElement.blur())
      await setWidth("tc-default", "")
      await page.emulateMedia({ forcedColors: "none" })
    }
  })

  for (const dark of [false, true]) {
    await test(`${dark ? "dark" : "light"}: text clears 4.5:1 on its box, lines clear 3:1, and axe finds nothing`, async () => {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), dark)
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      try {
        const low = await chart("tc-default").evaluate((root) => {
          const canvas = document.createElement("canvas")
          canvas.width = canvas.height = 1
          const ctx = canvas.getContext("2d", { willReadFrequently: true })
          const page = getComputedStyle(document.documentElement).getPropertyValue("--background")
          const luminance = (...layers) => {
            for (const color of [page, ...layers]) {
              ctx.fillStyle = color
              ctx.fillRect(0, 0, 1, 1)
            }
            const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
              const c = v / 255
              return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
          }
          const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
          const low = []
          for (const text of root.querySelectorAll("text")) {
            const box = text.parentElement.querySelector(":scope > rect")
            const behind = box ? [getComputedStyle(box).fill] : []
            const seen = ratio(luminance(...behind, getComputedStyle(text).fill), luminance(...behind))
            if (seen < 4.5) low.push(`${text.textContent} ${seen.toFixed(2)}`)
          }
          for (const wire of root.querySelectorAll(".topology-chart-wire")) {
            const seen = ratio(luminance(getComputedStyle(wire).stroke), luminance())
            if (seen < 3) low.push(`wire ${seen.toFixed(2)}`)
          }
          return low
        })
        eq(JSON.stringify(low), "[]")
        const violations = await page.evaluate(async () => {
          const out = []
          for (const node of document.querySelectorAll('[data-pg^="tc-"]')) {
            const result = await window.axe.run(node)
            out.push(...result.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 120)}`)))
          }
          return out
        })
        eq(JSON.stringify(violations), "[]")
      } finally {
        await page.evaluate(() => document.documentElement.classList.remove("dark"))
        await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      }
    })
  }

  await test("ref, className, style and other props reach the root, and a new graph redraws", async () => {
    const out = await page.evaluate(async ({ kitUrl, untilUrl }) => {
      const react = await import("/@id/react")
      const { createElement: h, createRef } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { TopologyChart } = await import(kitUrl)
      const { until } = await import(untilUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const ref = createRef()
      const draw = async (title) => {
        root.render(h(TopologyChart, { ref, label: "Mounted", className: "mine", style: { marginTop: 4 }, id: "topo", graph: { lanes: [{ nodes: [{ id: "a", title }] }] } }))
        const drawn = () => [...host.querySelectorAll(".topology-chart-title")].find((el) => el.textContent === title)
        return (await until(drawn, `"${title}"`)).textContent
      }
      const titles = [await draw("one"), await draw("two")]
      const el = host.firstElementChild
      const seen = { titles, same: ref.current === el, className: el.className, margin: el.style.marginTop, id: el.id, lane: host.querySelector(".topology-chart-lane").hasAttribute("aria-label") }
      root.unmount()
      host.remove()
      return { ...seen, cleared: ref.current === null }
    }, { kitUrl, untilUrl })
    eq(
      JSON.stringify(out),
      JSON.stringify({ titles: ["one", "two"], same: true, className: "topology-chart mine", margin: "4px", id: "topo", lane: false, cleared: true }),
    )
  })

  await test("padding on the root is left out of the figure's width", async () => {
    await mount("tc-padded", { graph: { lanes: [{ nodes: [{ title: "a" }] }] }, style: { inlineSize: "30rem", paddingInline: "2rem" } })
    try {
      near(await widthOf("tc-padded"), 480 - 64, 1)
      eq(await chart("tc-padded").evaluate((el) => el.scrollWidth > el.clientWidth), false)
    } finally {
      await unmount()
    }
  })

  await test("ports, chips and +n run the onOpen of what they open, and name wins over the visible text", async () => {
    const seen = await page.evaluate(async ({ kitUrl, untilUrl }) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { TopologyChart } = await import(kitUrl)
      const { until } = await import(untilUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const opened = []
      const part = (name) => ({ label: name, name: `the ${name}`, href: "#topology-chart", onOpen: (event) => opened.push(`${name} ${event.type}`) })
      const node = { ...part("node"), title: "node", ports: [part("port")], chips: Array.from({ length: 12 }, (_, i) => part(`chip${i}`)) }
      root.render(h(TopologyChart, { label: "Openers", graph: { lanes: [{ nodes: [node] }] } }))
      await until(() => host.querySelector("a"), "the links")
      const links = [...host.querySelectorAll("a")]
      const names = links.map((a) => a.getAttribute("aria-label"))
      for (const a of [links[0], links[1], links[2], links.at(-1)]) a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
      root.unmount()
      host.remove()
      return { opened, names: [names[0], names[1], names[2], names.at(-1).replace(/\d+/, "n")] }
    }, { kitUrl, untilUrl })
    eq(JSON.stringify(seen), JSON.stringify({
      opened: ["node click", "port click", "chip0 click", "node click"],
      names: ["the node", "the port", "the chip0", "n more in node"],
    }))
  })

  await test("the card works inside a modal dialog", async () => {
    const out = await page.evaluate(async ({ kitUrl, untilUrl }) => {
      const react = await import("/@id/react")
      const { createElement: h, use } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { TopologyChart } = await import(kitUrl)
      const { until } = await import(untilUrl)
      const dialog = document.createElement("dialog")
      dialog.style.inlineSize = "30rem"
      document.body.append(dialog)
      dialog.showModal()
      const root = createRoot(dialog)
      const chips = Array.from({ length: 30 }, (_, i) => ({ id: i, label: `vm-${i}` }))
      // Holds the mount back as a slow machine does, so a read that does not
      // wait for the chart finds an empty dialog.
      const slow = new Promise((done) => setTimeout(done, 200))
      const Chart = () => {
        use(slow)
        return h(TopologyChart, { label: "In a dialog", dir: "rtl", graph: { lanes: [{ nodes: [{ id: "n", title: "net", chips, card: h("button", null, "Act") }] }] } })
      }
      root.render(h(Chart))
      const node = await until(() => dialog.querySelector(".topology-chart-node"), "the chart")
      node.focus({ focusVisible: true })
      const button = await until(() => dialog.querySelector(".hover-card:popover-open button"), "the card")
      await Promise.allSettled(button.closest(".hover-card").getAnimations().map((animation) => animation.finished))
      const r = button.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const seen = { reachable: hit === button, dir: getComputedStyle(button).direction }
      root.unmount()
      dialog.close()
      dialog.remove()
      return seen
    }, { kitUrl, untilUrl })
    eq(JSON.stringify(out), JSON.stringify({ reachable: true, dir: "rtl" }))
  })
}

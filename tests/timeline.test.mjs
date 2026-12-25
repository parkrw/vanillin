import { readFileSync } from "node:fs"
import { join } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "timeline")
  await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))

  const steps = (row) =>
    page.locator(`[data-pg="${row}"] .timeline-item`).evaluateAll((els) =>
      els.map((li) => {
        const rect = (el) => {
          if (!el) return null
          const r = el.getBoundingClientRect()
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
        }
        const mark = li.querySelector(".timeline-mark > *")
        const title = li.querySelector(".timeline-title")
        const first = document.createRange()
        first.setStart(title.firstChild, 0)
        first.setEnd(title.firstChild, 1)
        const connector = li.querySelector(".timeline-connector")
        return {
          state: li.dataset.state,
          title: title.textContent,
          markLabel: mark.getAttribute("aria-label"),
          markRole: mark.getAttribute("role"),
          markTone: mark.dataset.status ?? null,
          markClass: mark.getAttribute("class"),
          time: li.querySelector(".timeline-time")?.textContent ?? null,
          timeTag: li.querySelector(".timeline-time")?.tagName ?? null,
          detail: li.querySelector(".timeline-detail")?.textContent ?? null,
          markRect: rect(mark),
          markBox: rect(li.querySelector(".timeline-mark")),
          titleRect: rect(title),
          firstLine: rect(first),
          timeRect: rect(li.querySelector(".timeline-time")),
          detailRect: rect(li.querySelector(".timeline-detail")),
          connectorDisplay: getComputedStyle(connector).display,
          connectorRect: rect(connector),
          connectorBg: getComputedStyle(connector).backgroundColor,
          titleWeight: getComputedStyle(title).fontWeight,
          titleColor: getComputedStyle(title).color,
          itemRect: rect(li),
        }
      }),
    )

  const resolve = (row, prop, value) =>
    page.locator(`[data-pg="${row}"]`).first().evaluate(
      (el, [prop, value]) => {
        const probe = document.createElement("span")
        probe.style.setProperty(prop, value)
        el.appendChild(probe)
        const out = getComputedStyle(probe).getPropertyValue(prop)
        probe.remove()
        return out
      },
      [prop, value],
    )

  await test("the steps read in order, in an ol named by its label", async () => {
    const list = page.getByRole("list", { name: "Deploy", exact: true })
    eq(await list.evaluate((el) => el.tagName), "OL")
    eq(
      JSON.stringify(await list.getByRole("listitem").allTextContents().then((t) => t.length)),
      "4",
    )
    eq(
      JSON.stringify((await steps("tl-default")).map((s) => s.title)),
      JSON.stringify(["Build the image", "Push to the registry", "Roll out to eu-west", "Run health checks"]),
    )
  })

  await test("each state draws its mark and speaks its state word", async () => {
    const all = [...(await steps("tl-default")), ...(await steps("tl-error"))]
    const by = Object.fromEntries(all.map((s) => [s.state, s]))
    eq(
      JSON.stringify(["done", "running", "error", "waiting"].map((k) => [by[k].markLabel, by[k].markRole, by[k].markTone])),
      JSON.stringify([
        ["Done", "img", "success"],
        ["Running", "status", null],
        ["Error", "img", "error"],
        ["Waiting", "img", "neutral"],
      ]),
    )
    eq(by.running.markClass, "spinner", "running turns the spinner")
    eq(all.filter((s) => s.markClass === "spinner").length, 1, "counter-precondition: no other step spins")
    eq(await page.getByRole("status", { name: "Running" }).count() > 0, true, "the spinner is named Running")
  })

  await test("a state it does not know, or none, reads as waiting", async () => {
    const edges = await steps("tl-edges")
    const queued = edges.find((s) => s.title.startsWith("Queued"))
    const unset = edges.find((s) => s.title === "No state at all")
    const inherited = edges.find((s) => s.title.startsWith("A state named"))
    eq(
      JSON.stringify([queued, unset, inherited].map((s) => [s.state, s.markLabel])),
      JSON.stringify([["waiting", "Waiting"], ["waiting", "Waiting"], ["waiting", "Waiting"]]),
    )
  })

  await test("null and false steps are skipped, and an empty list renders nothing", async () => {
    eq((await steps("tl-edges")).length, 5)
    eq(await page.locator('[data-pg="tl-single"] .timeline').count(), 1, "the empty and all-null timelines render no list")
    eq(await page.locator('[data-pg="tl-single"] .timeline-item').count(), 1, "precondition: the single timeline rendered")
  })

  await test("a detail sits under its title, and a step without one shows none", async () => {
    const [build, push] = await steps("tl-default")
    eq(build.detail, "142 MB, layers cached")
    eq(build.detailRect.top >= build.titleRect.bottom - 0.5, true, `detail top ${build.detailRect.top} under title bottom ${build.titleRect.bottom}`)
    eq(push.detail, null)
  })

  await test("at reads through Intl.DateTimeFormat inside a bdi; none, or one it cannot read, shows no time", async () => {
    const expected = await page.evaluate(() =>
      [Date.UTC(2026, 11, 16, 9, 2), Date.UTC(2026, 11, 16, 9, 4)].map((at) =>
        new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(at),
      ),
    )
    const [build, push, , verify] = await steps("tl-default")
    eq(JSON.stringify([build.time, push.time]), JSON.stringify(expected))
    eq(build.timeTag, "BDI")
    eq(verify.time, null, "a step without at")
    const bad = (await steps("tl-edges")).find((s) => s.title === "A time it cannot read")
    eq(bad.time, null, "an unreadable at")
  })

  await test("a server's Timeline hydrates in another zone, then shows the reader's local time; formatAt's text is the server's too", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false } })
    const zone = process.env.TZ
    let Timeline
    try {
      ({ Timeline } = await vite.ssrLoadModule("/ui/timeline/timeline.jsx"))
    } finally {
      await vite.close()
    }
    const props = { items: [{ title: "Deployed", at: 0 }, { title: "Checked" }] }
    process.env.TZ = "UTC"
    let html, formatted
    try {
      html = renderToString(createElement(Timeline, props))
      formatted = renderToString(createElement(Timeline, { ...props, formatAt: (at) => `t+${at}` }))
    } finally {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
    eq(html.includes("Deployed"), true, "precondition: the server wrote the steps")
    eq(formatted.includes(">t+0</bdi>"), true, formatted)
    const context = await page.context().browser().newContext({ timezoneId: "Asia/Tokyo" })
    try {
      const tokyo = await context.newPage()
      await openRoute(tokyo, baseUrl, "separator")
      const out = await tokyo.evaluate(
        async ({ html, props, url }) => {
          const pick = (module) => module.default ?? module
          const [dom, React, { Timeline }] = await Promise.all([import("/@id/react-dom/client").then(pick), import("/@id/react").then(pick), import(url)])
          const host = document.createElement("div")
          host.innerHTML = html
          document.body.append(host)
          const errors = []
          const log = console.error
          console.error = (...args) => errors.push(args.join(" "))
          const root = dom.hydrateRoot(host, React.createElement(Timeline, props), { onRecoverableError: (e) => errors.push(e.message) })
          await new Promise((resolve) => setTimeout(resolve, 100))
          console.error = log
          const read = {
            errors,
            times: [...host.querySelectorAll("li")].map((li) => li.querySelector("bdi.timeline-time")?.textContent ?? null),
            local: new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(0),
          }
          root.unmount()
          host.remove()
          return read
        },
        { html, props, url: `/@fs/${repoRoot.replace(/^\//, "")}ui/timeline/timeline.jsx` },
      )
      eq(JSON.stringify(out.errors), "[]")
      eq(out.local.includes("9:00"), true, `precondition: the browser is in Tokyo (${out.local})`)
      eq(JSON.stringify(out.times), JSON.stringify([out.local, null]))
    } finally {
      await context.close()
    }
  })

  await test("formatAt replaces how a time reads", async () => {
    const [build] = await steps("tl-format")
    eq(build.time, "09:02 UTC")
    eq((await steps("tl-default"))[0].time !== "09:02 UTC", true, "counter-precondition: the default format differs")
  })

  for (const dark of [false, true]) {
    const scheme = dark ? "dark" : "light"
    await test(`${scheme}: a waiting title is muted at normal weight, a done one semibold, and text meets contrast`, async () => {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), dark)
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      const [done, , running, waiting] = await steps("tl-default")
      const muted = await resolve("tl-default", "color", "var(--muted-foreground)")
      eq(JSON.stringify([done.titleWeight, running.titleWeight, waiting.titleWeight]), JSON.stringify(["600", "500", "400"]))
      eq(waiting.titleColor, muted, "waiting is muted")
      eq(running.titleColor !== muted, true, "counter-precondition: running is not")
      const violations = await page.evaluate(async () => {
        const nodes = [...document.querySelectorAll('[data-pg^="tl-"]')]
        const out = []
        for (const node of nodes) {
          const r = await window.axe.run(node, { runOnly: ["color-contrast"] })
          out.push(...r.violations.flatMap((v) => v.nodes.map((n) => n.html)))
        }
        return out
      })
      eq(JSON.stringify(violations), "[]")
    })
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"))
  await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

  await test("a hairline joins each step to the next, and the last draws none", async () => {
    const list = await steps("tl-default")
    const border = await resolve("tl-default", "background-color", "var(--border)")
    const width = await resolve("tl-default", "width", "var(--border-width)")
    for (const [i, s] of list.slice(0, -1).entries()) {
      eq(s.connectorDisplay, "block", `step ${i} draws a connector`)
      eq(s.connectorBg, border, `step ${i} connector is the border color`)
      near(s.connectorRect.width, parseFloat(width), 0.01, `step ${i} connector is a hairline`)
      eq(s.connectorRect.top >= s.markBox.bottom - 0.5, true, `step ${i} starts under its mark`)
      near(s.connectorRect.bottom, list[i + 1].itemRect.top, 0.5, `step ${i} reaches the next step`)
      near(s.connectorRect.left + s.connectorRect.width / 2, s.markBox.left + s.markBox.width / 2, 0.5, `step ${i} runs under the mark's center`)
    }
    eq(list.at(-1).connectorDisplay, "none", "the last step draws none")
    const [single] = await steps("tl-single")
    eq(single.connectorDisplay, "none", "a single step draws none")
  })

  await test("a hairline paints: the pixel under it differs from the page beside it", async () => {
    const [first] = await steps("tl-default")
    const { connectorRect: c } = first
    await page.locator('[data-pg="tl-default"]').scrollIntoViewIfNeeded()
    const [again] = await steps("tl-default")
    const r = again.connectorRect
    const shot = await page.screenshot({ clip: { x: Math.floor(r.left) - 4, y: Math.floor(r.top + r.height / 2), width: 9, height: 1 } })
    const pixels = await page.evaluate(async (b64) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext("2d")
      ctx.drawImage(img, 0, 0)
      return [...ctx.getImageData(0, 0, img.width, img.height).data]
    }, shot.toString("base64"))
    const at = (x) => pixels.slice(x * 4, x * 4 + 3).join(",")
    const row = Array.from({ length: pixels.length / 4 }, (_, x) => at(x))
    eq(c.height > 0, true, "precondition: the connector has height")
    eq(row.some((p) => p !== row[0]), true, `the hairline paints (${row.join(" | ")})`)
  })

  await test("vertical is the default: marks stack down one edge, each centered on its title's first line", async () => {
    eq(await page.locator('[data-pg="tl-default"]').evaluate((el) => el.dataset.orientation), "vertical")
    const list = await steps("tl-default")
    for (const [i, s] of list.entries()) {
      near(s.markRect.left + s.markRect.width / 2, list[0].markRect.left + list[0].markRect.width / 2, 0.5, `mark ${i} on the same axis`)
      near(s.markRect.top + s.markRect.height / 2, s.firstLine.top + s.firstLine.height / 2, 1.5, `mark ${i} centered on its title line`)
      if (i) eq(s.markRect.top > list[i - 1].markRect.top, true, `mark ${i} below the one before`)
      eq(s.markRect.right <= s.titleRect.left, true, `mark ${i} before its title`)
    }
    const [build] = list
    eq(build.timeRect.top < build.titleRect.bottom, true, "counter-precondition: a short title keeps its time on its line")
  })

  await test("a long title wraps and its time takes its own line", async () => {
    const long = (await steps("tl-edges")).find((s) => s.title.startsWith("Migrate"))
    eq(long.titleRect.height > long.firstLine.height * 1.5, true, `the title wraps (${long.titleRect.height} vs one line ${long.firstLine.height})`)
    eq(long.timeRect.top >= long.titleRect.bottom - 0.5, true, "the time sits under the title")
    eq(long.timeRect.left <= long.titleRect.left + 0.5, true, "the time starts at the title's edge")
  })

  await test("horizontal runs the steps across, each title over its time, joined by a horizontal hairline", async () => {
    const list = await steps("tl-horizontal")
    const css = await page.locator('[data-pg="tl-horizontal"]').evaluate((el) => {
      const s = getComputedStyle(el)
      return { display: s.display, flow: s.gridAutoFlow, overflowX: s.overflowX, orientation: el.dataset.orientation }
    })
    eq(JSON.stringify(css), JSON.stringify({ display: "grid", flow: "column", overflowX: "auto", orientation: "horizontal" }))
    for (const [i, s] of list.entries()) {
      near(s.markRect.top + s.markRect.height / 2, list[0].markRect.top + list[0].markRect.height / 2, 0.5, `mark ${i} centered on one row`)
      if (i) eq(s.markRect.left > list[i - 1].markRect.left, true, `mark ${i} after the one before`)
      eq(s.titleRect.top >= s.markRect.bottom, true, `title ${i} under its mark`)
      if (s.timeRect) eq(s.timeRect.top >= s.titleRect.bottom - 0.5, true, `time ${i} under its title`)
    }
    const [first, second] = list
    eq(first.connectorRect.width > first.connectorRect.height, true, "the hairline runs across")
    eq(first.connectorRect.left >= first.markBox.right - 0.5, true, "it starts after the mark")
    near(first.connectorRect.right, second.markRect.left - (second.markRect.left - second.itemRect.left), 0.5, "it reaches the next step")
    eq(list.at(-1).connectorDisplay, "none", "the last step draws none")
  })

  await test("a locale from DirectionProvider reads the time", async () => {
    const at = Date.UTC(2026, 11, 16, 9, 2)
    const [expected, fallback] = await page.evaluate((at) => [
      new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(at),
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(at),
    ], at)
    const time = await page.locator('[data-pg="tl-rtl"] .timeline-time').first().textContent()
    eq(expected !== fallback, true, "precondition: the two locales read differently")
    eq(time, expected)
  })

  const narrow = page.locator('[data-pg="tl-narrow"] .timeline')

  await test("a horizontal list takes a Tab stop that draws the focus ring; a vertical one takes none", async () => {
    const before = await narrow.evaluate((el) => ({ tab: el.tabIndex, over: el.scrollWidth > el.clientWidth, ring: getComputedStyle(el).boxShadow }))
    eq(before.over, true, "precondition: the narrow list overflows")
    eq(before.tab, 0)
    eq(before.ring, "none", "counter-precondition: no ring before focus")
    eq(await page.locator('[data-pg="tl-default"]').evaluate((el) => el.getAttribute("tabindex")), null, "vertical has no Tab stop")
    await page.locator('[data-pg="tl-horizontal"]').focus()
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Deploy, narrow", "Tab reaches the narrow list")
    const ring = await narrow.evaluate((el) => getComputedStyle(el).boxShadow)
    eq(ring !== "none", true, `focus draws the ring (${ring})`)
    await narrow.evaluate((el) => el.blur())
  })

  await test("forced colors: a Tab-focused horizontal list keeps a visible focus outline", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await page.locator('[data-pg="tl-horizontal"]').focus()
      await page.keyboard.press("Tab")
      const s = await page.locator('[data-pg="tl-narrow"] .timeline').evaluate((el) => ({
        focused: el === document.activeElement && el.matches(":focus-visible"),
        outline: getComputedStyle(el).outlineStyle,
      }))
      eq(s.focused, true, "precondition: Tab put :focus-visible on the narrow list")
      eq(s.outline !== "none", true, `forced colors removes the box-shadow ring, so an outline must paint (outline-style ${s.outline})`)
    } finally {
      await page.locator('[data-pg="tl-narrow"] .timeline').evaluate((el) => el.blur())
      await page.emulateMedia({ forcedColors: "none" })
    }
  })

  await test(
    "the arrow keys scroll a Tab-focused horizontal list",
    async () => {
      await narrow.focus()
      await page.keyboard.press("ArrowRight")
      await page.waitForFunction(() => document.querySelector('[data-pg="tl-narrow"] .timeline').scrollLeft > 0)
      await narrow.evaluate((el) => { el.scrollLeft = 0; el.blur() })
    },
    { unsupported: { webkit: "arrow keys scroll the last-clicked box, not a scroller focused by Tab or focus()" } },
  )

  await test("right to left mirrors the track and the steps", async () => {
    const [vertical, horizontal] = await page.locator('[data-pg="tl-rtl"] .timeline').evaluateAll((lists) =>
      lists.map((ol) =>
        [...ol.querySelectorAll(".timeline-item")].map((li) => {
          const m = li.querySelector(".timeline-mark").getBoundingClientRect()
          const t = li.querySelector(".timeline-title").getBoundingClientRect()
          return { mark: { left: m.left, right: m.right }, title: { left: t.left, right: t.right }, dir: getComputedStyle(ol).direction }
        }),
      ),
    )
    eq(vertical[0].dir, "rtl", "precondition: the fixture is right to left")
    eq(vertical.every((s) => s.mark.left >= s.title.right), true, "vertical: each mark sits at the right of its title")
    eq(horizontal[1].mark.left < horizontal[0].mark.left, true, "horizontal: the second step sits left of the first")
    const ltr = await steps("tl-horizontal")
    eq(ltr[1].markRect.left > ltr[0].markRect.left, true, "counter-precondition: left to right runs the other way")
  })

  await test("nothing moves but the spinner", async () => {
    const animated = await page.evaluate(() =>
      [...document.querySelectorAll(".timeline, .timeline *")]
        .filter((el) => getComputedStyle(el).animationName !== "none")
        .map((el) => el.getAttribute("class")),
    )
    eq(JSON.stringify([...new Set(animated)]), JSON.stringify(["spinner"]), "only the spinner declares an animation")
    const spinner = page.locator('[data-pg="tl-default"] .spinner')
    const box = await spinner.evaluate((el) => {
      el.scrollIntoView({ block: "center" })
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    })
    const first = await page.screenshot({ clip: box })
    await page.waitForTimeout(150)
    const second = await page.screenshot({ clip: box })
    eq(first.equals(second), false, "the spinner paints a different frame 150ms later")
    const dot = await page.locator('[data-pg="tl-default"] .status-dot').first().evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    })
    const still = await page.screenshot({ clip: dot })
    await page.waitForTimeout(150)
    eq(still.equals(await page.screenshot({ clip: dot })), true, "counter-precondition: a done mark paints the same frame")
  })
}

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "stat-tile")
  await page.mouse.move(1, 1)
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/stat-tile/stat-tile.jsx`

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const boxes = (id) =>
    pg(id).evaluate((tile) => {
      const style = getComputedStyle(tile)
      const t = tile.getBoundingClientRect()
      const out = {
        start: t.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
        end: t.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
        inset: t.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
      }
      for (const part of tile.querySelectorAll(".stat-tile-side-content, .stat-tile-lines > *")) {
        const r = part.getBoundingClientRect()
        out[part.className.replace("stat-tile-", "").replace("-content", "")] = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
      }
      return out
    })

  await page.evaluate(async (kitUrl) => {
    const react = await import("/@id/react")
    const { createElement: h, useState } = react.createElement ? react : react.default
    const dom = await import("/@id/react-dom/client")
    const createRoot = dom.createRoot ?? dom.default.createRoot
    const { StatTile } = await import(kitUrl)
    const host = document.createElement("div")
    host.style.inlineSize = "18rem"
    document.querySelector("main").prepend(host)
    const root = createRoot(host)
    const settled = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    const written = []
    const clipboard = { refuse: false }
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (clipboard.refuse) throw new DOMException("refused", "NotAllowedError")
          written.push(text)
        },
      },
    })
    window.__stat = {
      h,
      useState,
      StatTile,
      host,
      written,
      clipboard,
      settled,
      draw: async (props, ...children) => {
        root.render(h(StatTile, { "data-pg": "st-drawn", ...props }, ...children))
        await settled()
        return host.firstElementChild
      },
      render: async (node) => {
        root.render(node)
        await settled()
        return host
      },
      end: () => {
        root.unmount()
        host.remove()
        delete navigator.clipboard
        delete window.__stat
      },
    }
  }, kitUrl)

  try {
    await test("stat-tile: reads its icon, label, value and hint in a card, the icon hidden from assistive tech", async () => {
      const got = await pg("st-default").evaluate((el) => ({
        card: el.classList.contains("card"),
        parts: [...el.querySelector(".stat-tile-lines").children].map((c) => c.className).join(" "),
        sides: el.querySelectorAll(".stat-tile-side").length,
        text: el.innerText.split("\n").filter(Boolean).join("|"),
        hidden: el.querySelector(".stat-tile-icon svg").closest("[aria-hidden=true]") !== null,
      }))
      eq(got.card, true)
      eq(got.parts, "stat-tile-top stat-tile-label stat-tile-figure stat-tile-hint")
      eq(got.sides, 0)
      eq(got.text, "Virtual machines|12|9 running")
      eq(got.hidden, true)
    })

    await test("stat-tile: a value of 0 shows, and a tile with no icon or hint draws no empty row for them", async () => {
      const got = await page.evaluate(async () => {
        const { draw } = window.__stat
        const read = (el) => [...el.querySelectorAll("[class^=stat-tile-]")].map((c) => c.className.slice(10)).join(" ") + ": " + el.innerText.split("\n").filter(Boolean).join("|")
        const bare = read(await draw({ label: "Open", value: 0, icon: false, side: null, aside: "", legend: false }))
        return { bare, hinted: read(await draw({ label: "Open", value: 0, hint: 0 })) }
      })
      eq(got.bare, "lines label figure value: Open|0")
      eq(got.hinted, "lines label figure value hint: Open|0|0")
    })

    await test("stat-tile: an opening label is underlined, a plain one is not, and a keyboard focus rings it", async () => {
      const line = (id) => pg(id).locator(".stat-tile-label .truncate-text").evaluate((el) => getComputedStyle(el).textDecorationLine)
      eq(await line("st-link"), "underline")
      eq(await line("st-open"), "underline")
      eq(await line("st-default"), "none")
      const link = pg("st-link").locator("a")
      const ring = (el) => {
        const s = getComputedStyle(el)
        return s.outlineStyle === "none" ? 0 : parseFloat(s.outlineWidth)
      }
      eq(await link.evaluate(ring), 0)
      await link.focus()
      eq((await link.evaluate(ring)) >= 2, true)
      eq(await link.evaluate((el) => el.getBoundingClientRect().height >= 24), true)
      await link.blur()
    })

    await test("stat-tile: an opening label keeps its focus outline under forced colors", async () => {
      await page.emulateMedia({ forcedColors: "active" })
      try {
        for (const label of [pg("st-link").locator("a"), pg("st-open").locator("button")]) {
          await label.focus()
          const { style, width } = await label.evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: parseFloat(getComputedStyle(el).outlineWidth) }))
          eq(style !== "none", true, `outline-style is "${style}"`)
          eq(width >= 2, true, `outline-width is ${width}px`)
          await label.blur()
        }
      } finally {
        await page.emulateMedia({ forcedColors: null })
      }
    })

    await test("stat-tile: the label is a link with href, a button with onOpen alone, and text otherwise", async () => {
      eq(await pg("st-link").getByRole("link", { name: "Networks" }).getAttribute("href"), "#card")
      eq(await pg("st-default").locator("a, button").count(), 0)
      eq(await pg("st-opened").textContent(), "Opened: nothing")
      await pg("st-open").getByRole("button", { name: "Tunnels" }).click()
      await page.waitForFunction(() => document.querySelector('[data-pg="st-opened"]').textContent === "Opened: tunnels")
    })

    await test("stat-tile: with href and onOpen, a plain click runs onOpen and a modified click is left to the browser", async () => {
      const got = await pg("st-both").locator("a").evaluate((link) => {
        const left = {}
        const seen = (event) => {
          left[event.type + (event.metaKey ? " meta" : event.ctrlKey ? " ctrl" : event.shiftKey ? " shift" : event.altKey ? " alt" : "")] = !event.defaultPrevented
          event.preventDefault()
        }
        window.addEventListener("click", seen)
        for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
          link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, [key]: true }))
        }
        const modified = document.querySelector('[data-pg="st-opened"]').textContent
        link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
        window.removeEventListener("click", seen)
        return { left, modified }
      })
      eq(JSON.stringify(got.left), JSON.stringify({ "click meta": true, "click ctrl": true, "click shift": true, "click alt": true, click: false }))
      eq(got.modified, "Opened: tunnels")
      await page.waitForFunction(() => document.querySelector('[data-pg="st-opened"]').textContent === "Opened: volumes")
      eq(await page.evaluate(() => location.hash), "#stat-tile")
    })

    await test("stat-tile: the side sits at the top inline end, and only the line it overlaps gets shorter", async () => {
      const m = await boxes("st-long")
      near(m.side.right, m.end, 1)
      near(m.side.top, m.inset, 1)
      eq(m.label.top < m.side.bottom, true, "precondition: the side overlaps the label")
      eq(m.figure.top >= m.side.bottom, true, "precondition: the side ends above the value")
      eq(m.label.right < m.side.left, true, `label ends ${m.label.right}, side starts ${m.side.left}`)
      near(m.figure.right, m.end, 1)
      near(m.hint.right, m.end, 1)
      const free = await boxes("st-tone")
      near(free.label.right, free.end, 1)
    })

    await test("stat-tile: a side taller than the label shortens the value too, and leaves the hint whole", async () => {
      const id = await page.evaluate(async () => {
        const { draw, h } = window.__stat
        await draw({ label: "Disk", value: "38%", hint: "of 2 TB", side: h("div", { style: { inlineSize: "4rem", blockSize: "3.5rem" } }) })
        return "st-drawn"
      })
      const m = await boxes(id)
      eq(m.side.bottom > m.figure.top && m.side.bottom <= m.hint.top, true, "precondition: the side reaches the value, not the hint")
      eq(m.label.right < m.side.left, true)
      eq(m.figure.right < m.side.left, true)
      near(m.hint.right, m.end, 1)
    })

    await test("stat-tile: lines narrow when the side draws late, and a side that renders nothing takes no room", async () => {
      await page.evaluate(async () => {
        const { draw, h, useState } = window.__stat
        function Late() {
          const [ready, setReady] = useState(false)
          window.__stat.land = () => setReady(true)
          return ready ? h("div", { style: { inlineSize: "5rem", blockSize: "2rem" } }) : null
        }
        await draw({ label: "Disk", value: "38%", side: h(Late) })
      })
      const before = await boxes("st-drawn")
      eq(before.side.width, 0)
      near(before.label.right, before.end, 1)
      await page.evaluate(async () => {
        window.__stat.land()
        await window.__stat.settled()
      })
      const after = await boxes("st-drawn")
      near(after.side.width, 80, 1)
      eq(after.label.right < after.side.left, true)
    })

    await test("stat-tile: lines follow a side that shrinks, grows past them and goes away", async () => {
      await page.evaluate(async () => {
        const { draw, h } = window.__stat
        const box = h("div", { style: { inlineSize: "var(--w)", maxInlineSize: "100%", blockSize: "var(--h)" } })
        await draw({ key: "resize", label: "Disk", value: "38%", hint: "of 2 TB", side: box })
      })
      const at = async (w, h) => {
        await pg("st-drawn").evaluate(async (el, [w, h]) => {
          el.style.setProperty("--w", w)
          el.style.setProperty("--h", h)
          await window.__stat.settled()
        }, [w, h])
        const m = await boxes("st-drawn")
        const full = (line) => Math.abs(line.right - m.end) <= 1 && Math.abs(line.left - m.start) <= 1
        return [m.label, m.figure, m.hint].map((line) => (full(line) ? "full" : line.right < m.side.left ? "short" : "wrong")).join(" ")
      }
      eq(await at("4rem", "6rem"), "short short short")
      eq(await at("4rem", "1rem"), "short full full")
      eq(await at("40rem", "1rem"), "full full full")
      eq(await at("4rem", "3rem"), "short short full")
      eq(await at("0rem", "0rem"), "full full full")
    })

    await test("stat-tile: a side too wide to leave a readable line pushes the lines under it, inside the card", async () => {
      await page.evaluate(() => {
        const { draw, h } = window.__stat
        return draw({ label: "Disk", value: "38%", side: h("div", { style: { inlineSize: "40rem", maxInlineSize: "100%", blockSize: "2rem" } }) })
      })
      const m = await boxes("st-drawn")
      eq(m.side.left >= m.start - 1 && m.side.right <= m.end + 1, true, `side ${m.side.left} to ${m.side.right} in ${m.start} to ${m.end}`)
      eq(m.label.top >= m.side.bottom, true)
      near(m.label.right, m.end, 1)
    })

    await test("stat-tile: a string too long for its line ends in an ellipsis and shows whole on focus; a node renders as given", async () => {
      const value = pg("st-long").locator(".stat-tile-value .truncate")
      const clip = await value.locator(".truncate-text").evaluate((el) => [el.scrollWidth > el.clientWidth, getComputedStyle(el).textOverflow].join(" "))
      eq(clip, "true ellipsis")
      await value.focus()
      await page.waitForFunction(() =>
        [...document.querySelectorAll(".truncate-tooltip")].some((t) => t.matches(":popover-open") && t.textContent === "Waiting for the first snapshot"),
      )
      await value.blur()
      eq(await pg("st-copy-text").locator(".stat-tile-value b").textContent(), "web-01")
      eq(await pg("st-copy-text").locator(".stat-tile-value .truncate").count(), 0)
    })

    await test("stat-tile: tone leads the hint with its status dot, and a hint without one has none", async () => {
      const dot = pg("st-tone").locator(".stat-tile-hint > :first-child")
      eq(await dot.getAttribute("data-status"), "warning")
      eq(await dot.getAttribute("aria-label"), "Warning")
      eq(await pg("st-default").locator(".status-dot").count(), 0)
    })

    await test("stat-tile: a tone with no hint draws no dot, and children that render nothing draw no body", async () => {
      const got = await page.evaluate(async () => {
        const { draw, h } = window.__stat
        const read = (el) => [el.querySelectorAll(".status-dot").length, el.querySelector(".stat-tile-body")?.getBoundingClientRect().height ?? "none"].join()
        return [
          read(await draw({ label: "Open", value: 4, tone: "warning" }, null, false)),
          read(await draw({ label: "Open", value: 4, tone: "warning" }, h(() => null))),
          read(await draw({ label: "Open", value: 4, tone: "warning", hint: "on 2 machines" }, h("p", null, "more"))).replace(/\d+(\.\d+)?$/, (n) => n > 0),
        ].join(" ")
      })
      eq(got, "0,none 0,0 1,true")
    })

    await test("stat-tile: aside follows the icon on its row, the legend ends the value's row, and children follow the hint", async () => {
      const m = await pg("st-parts").evaluate((el) => {
        const r = (s) => el.querySelector(s).getBoundingClientRect()
        const mid = (b) => b.top + b.height / 2
        return {
          aside: r(".stat-tile-aside").left - r(".stat-tile-icon").right,
          asideMid: mid(r(".stat-tile-aside")) - mid(r(".stat-tile-icon")),
          legendMid: mid(r(".stat-tile-legend")) - mid(r(".stat-tile-value")),
          legendEnd: r(".stat-tile-figure").right - r(".stat-tile-legend").right,
          last: el.querySelector(".stat-tile-lines").lastElementChild.querySelector("[role=progressbar]") !== null,
          body: r(".stat-tile-body").top - r(".stat-tile-hint").bottom,
        }
      })
      eq(m.aside > 0, true)
      near(m.asideMid, 0, 1)
      near(m.legendMid, 0, 1)
      near(m.legendEnd, 0, 1)
      eq(m.last, true)
      eq(m.body > 0, true)
    })

    await test("stat-tile: a long value gives way to the legend, which stays in its row", async () => {
      const got = await page.evaluate(async () => {
        const { draw, h } = window.__stat
        const tile = await draw({
          key: "long-legend",
          label: "Snapshot",
          value: "Waiting for the first snapshot",
          legend: h("div", { className: "probe", style: { inlineSize: "6rem", blockSize: "1rem" } }),
        })
        const right = (s) => tile.querySelector(s).getBoundingClientRect().right
        const text = tile.querySelector(".stat-tile-value .truncate-text")
        return { clipped: text.scrollWidth > text.clientWidth, spill: right(".probe") - right(".stat-tile-figure") }
      })
      eq(got.clipped, true, "precondition: the value is too long for the row")
      eq(got.spill <= 1, true, `legend ends ${got.spill}px past the row`)
    })

    await test("stat-tile: a node in any slot never paints over the side", async () => {
      const got = await page.evaluate(async () => {
        const { draw, h } = window.__stat
        const probe = (inlineSize) => h("div", { className: "probe", style: { inlineSize, blockSize: "1rem" } })
        const side = (blockSize) => h("div", { style: { inlineSize: "8.5rem", blockSize } })
        const overlap = (tile) => {
          const p = tile.querySelector(".probe").getBoundingClientRect()
          const s = tile.querySelector(".stat-tile-side-content").getBoundingClientRect()
          const c = tile.getBoundingClientRect()
          return [p.right > s.left + 1 && p.top < s.bottom - 1, p.right > c.right, p.top >= s.bottom - 1].join()
        }
        const icon = h("svg", { viewBox: "0 0 24 24" })
        const tall = (blockSize) => h("div", { style: { inlineSize: "6rem", blockSize } })
        return {
          children: overlap(await draw({ key: "body-side", label: "Disk", value: "38%", side: tall("6rem") }, probe("10rem"))),
          value: overlap(await draw({ key: "value-side", label: "Disk", value: probe("8rem"), side: side("3rem") })),
          label: overlap(await draw({ key: "label-side", label: probe("8rem"), value: 3, side: side("1.5rem") })),
          hint: overlap(await draw({ key: "hint-side", label: "Disk", value: 3, hint: probe("10rem"), side: tall("5rem") })),
          both: overlap(await draw({ key: "node-legend", label: "Disk", value: h("b", { style: { whiteSpace: "nowrap" } }, "4.2 of 10"), legend: probe("5rem"), side: tall("3rem") })),
          aside: overlap(await draw({ key: "aside-side", icon, label: "Members", value: 3, aside: probe("4.5rem"), side: side("2.5rem") })),
          legend: overlap(await draw({ key: "legend-side", label: "Members", value: 3, legend: probe("5rem"), side: side("3rem") })),
          fits: overlap(await draw({ key: "aside-fits", icon, label: "Members", value: 3, aside: probe("2rem"), side: side("2.5rem") })),
        }
      })
      for (const slot of ["children", "value", "label", "hint", "both", "aside", "legend"]) {
        eq(got[slot], "false,false,true", `${slot}: over the side, past the card, under the side`)
      }
      eq(got.fits, "false,false,false", "a short aside stays on the side's row")
    })

    await test("stat-tile: loading keeps the icon and label, draws bars for the value, hint and side, and is busy", async () => {
      const got = await pg("st-loading").evaluate((el) => ({
        busy: el.getAttribute("aria-busy"),
        icon: el.querySelectorAll(".stat-tile-icon svg").length,
        bars: [...el.querySelectorAll(".skeleton")].map((b) => b.parentElement.className),
        painted: [...el.querySelectorAll(".skeleton")].every((b) => {
          const r = b.getBoundingClientRect()
          return r.width > 20 && r.height > 10 && getComputedStyle(b).backgroundColor !== getComputedStyle(el).backgroundColor
        }),
        focusable: [...el.querySelectorAll("a, button, input, [tabindex]")].map((c) => c.textContent),
      }))
      eq(got.busy, "true")
      eq(got.icon, 1)
      eq(got.bars.join(" "), "stat-tile-side-content stat-tile-value stat-tile-hint")
      eq(got.painted, true)
      eq(got.focusable.join(), "CPU")
      eq(await pg("st-default").getAttribute("aria-busy"), null)
      const [tall, loaded] = [await boxes("st-loading"), await boxes("st-default")]
      near(tall.hint.bottom - tall.inset, loaded.hint.bottom - loaded.inset, 1)
    })

    await test("stat-tile: a tile with no label yet draws a bar for it and no unnamed link or button", async () => {
      const got = await page.evaluate(async () => {
        const { draw } = window.__stat
        const count = (el) => [el.querySelectorAll("a, button").length, el.querySelectorAll(".stat-tile-label .skeleton").length].join()
        const loading = count(await draw({ loading: true, href: "#card", copy: true, value: 3 }))
        const bare = count(await draw({ href: "#card", onOpen() {}, value: 3 }))
        return { loading, bare }
      })
      eq(got.loading, "0,1")
      eq(got.bare, "0,0")
    })

    await test("stat-tile: copy writes the value, shows a check for two seconds and announces it", async () => {
      const tile = pg("st-copy")
      const button = tile.getByRole("button", { name: "Copy 203.0.113.10" })
      const glyph = () => button.locator("svg").innerHTML()
      const idle = await glyph()
      const success = () =>
        button.evaluate((el) => {
          const probe = document.createElement("span")
          probe.style.color = "var(--success)"
          el.after(probe)
          const same = getComputedStyle(el).color === getComputedStyle(probe).color
          probe.remove()
          return same
        })
      eq(await success(), false)
      eq(await tile.locator("[role=status]").textContent(), "")
      const shown = button.evaluate(
        (el) =>
          new Promise((done) => {
            let from = 0
            new MutationObserver((_, observer) => {
              if (el.dataset.state === "copied") from = performance.now()
              else {
                observer.disconnect()
                done(performance.now() - from)
              }
            }).observe(el, { attributeFilter: ["data-state"] })
          }),
      )
      await button.click()
      await page.waitForFunction(() => document.querySelector('[data-pg="st-copy"] [role=status]').textContent === "Copied")
      eq(await page.evaluate(() => window.__stat.written.join()), "203.0.113.10")
      eq((await glyph()) !== idle, true)
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      eq(await success(), true)
      const ms = await shown
      eq(ms > 1900 && ms < 4000, true, `check stood ${ms}ms`)
      eq(await glyph(), idle)
      eq(await tile.locator("[role=status]").textContent(), "")
    })

    await test("stat-tile: copy takes the string it is given, copies 0 as text, and draws no button with nothing to copy", async () => {
      const got = await page.evaluate(async () => {
        const { draw, h, written, settled } = window.__stat
        const out = []
        for (const props of [
          { value: h("b", null, "web-01"), copy: "vm-7f3a" },
          { value: 0, copy: true },
          { value: h("b", null, "Up"), copy: true },
          { value: "", copy: true },
          { value: "x" },
        ]) {
          written.length = 0
          const button = (await draw({ key: out.length, label: "Machine", ...props })).querySelector("button")
          button?.click()
          await settled()
          out.push(button ? `${button.getAttribute("aria-label")}=${typeof written[0]} ${written[0]}` : "none")
        }
        return out.join("|")
      })
      eq(got, "Copy vm-7f3a=string vm-7f3a|Copy 0=string 0|none|none|none")
    })

    await test("stat-tile: a refused clipboard write never shows the check", async () => {
      const got = await page.evaluate(async () => {
        const { draw, clipboard, settled } = window.__stat
        const button = (await draw({ key: "refused", label: "Gateway IP", value: "10.0.0.1", copy: true })).querySelector("button")
        const states = []
        const observer = new MutationObserver(() => states.push(button.dataset.state))
        observer.observe(button, { attributeFilter: ["data-state"] })
        clipboard.refuse = true
        button.click()
        await settled()
        await settled()
        const refused = states.join()
        clipboard.refuse = false
        button.click()
        await settled()
        await settled()
        observer.disconnect()
        return { refused, allowed: states.join() }
      })
      eq(got.refused, "")
      eq(got.allowed, "copied")
    })

    await test("stat-tile: its label and copy buttons inside a form do not submit it", async () => {
      const got = await page.evaluate(async () => {
        const { render, h, StatTile, settled } = window.__stat
        let submitted = 0
        let opened = 0
        const onSubmit = (event) => {
          event.preventDefault()
          submitted += 1
        }
        const host = await render(
          h("form", { onSubmit }, h(StatTile, { label: "Gateway", value: "10.0.0.1", copy: true, onOpen: () => (opened += 1) }), h("button", { className: "send" }, "Send")),
        )
        const buttons = [...host.querySelectorAll(".stat-tile button")]
        for (const button of buttons) button.click()
        await settled()
        const own = submitted
        host.querySelector(".send").click()
        return { buttons: buttons.length, own, opened, sent: submitted }
      })
      eq(JSON.stringify(got), JSON.stringify({ buttons: 2, own: 0, opened: 1, sent: 1 }))
    })

    await test("stat-tile: mono sets the value alone in the mono face", async () => {
      const face = (id, part) => pg(id).locator(part).evaluate((el) => getComputedStyle(el).fontFamily)
      const mono = await face("st-copy", ".stat-tile-value")
      eq(mono.includes("mono") || mono.includes("Mono"), true, mono)
      eq((await face("st-copy", ".stat-tile-label")) !== mono, true)
      eq((await face("st-default", ".stat-tile-value")) !== mono, true)
    })

    await test("stat-tile: right to left, the side sits at the left and a mono value keeps its order at the right", async () => {
      const m = await boxes("st-rtl")
      near(m.side.left, m.start, 1)
      eq(m.top.left > m.side.right, true)
      near(m.top.right, m.end, 1)
      const run = await pg("st-rtl").locator(".stat-tile-value .truncate-text").evaluate((el) => {
        const at = (i) => {
          const range = document.createRange()
          range.setStart(el.firstChild, i)
          range.setEnd(el.firstChild, i + 1)
          return range.getBoundingClientRect().left
        }
        return { text: el.textContent, first: at(0), last: at(el.textContent.length - 1), right: el.getBoundingClientRect().right }
      })
      eq(run.text, "10.0.0.0/16")
      eq(run.first < run.last, true, "10.0.0.0 reads before /16")
      near(run.right, m.end, 1)
    })

    await test("stat-tile: takes a caller's class and attributes on the card", async () => {
      const got = await page.evaluate(async () => {
        const el = await window.__stat.draw({ label: "Open", value: 1, className: "mine", id: "open-tile" })
        return [el.className, el.id].join("|")
      })
      eq(got, "card stat-tile mine|open-tile")
    })

    await test("stat-tile: copying it brings no chart along", async () => {
      const { components } = JSON.parse(readFileSync(join(repoRoot, "registry.json"), "utf8"))
      const reached = new Set(["stat-tile"])
      for (const slug of reached) for (const next of components[slug].requires) reached.add(next)
      eq(reached.has("card"), true)
      eq([...reached].filter((slug) => /chart/.test(slug)).join(), "")
    })
  } finally {
    await page.evaluate(() => window.__stat.end())
  }
}

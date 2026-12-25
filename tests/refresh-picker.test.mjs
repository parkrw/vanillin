import { openRoute } from "./route.mjs"

const DEMO_KEYS = ["vanillin-demo:refresh", "vanillin-demo:refresh-slow", "vanillin-demo:refresh-failing"]
const KEY = "rp-test:a"
const OTHER = "rp-test:b"

const clearKeys = (page) =>
  page.evaluate((keys) => keys.forEach((key) => localStorage.removeItem(key)), [...DEMO_KEYS, KEY, OTHER])

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "refresh-picker")
  await clearKeys(page)
  try {
    await onPage({ page, baseUrl, repoRoot, test, eq, near })
    await onClock({ page, baseUrl, repoRoot, test, eq })
  } finally {
    await clearKeys(page)
  }
}

async function onPage({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.reload()
  await openRoute(page, baseUrl, "refresh-picker")

  const root = (pg) => page.locator(`[data-pg="${pg}"] .refresh-picker`)
  const trigger = (pg) => root(pg).getByRole("combobox", { name: "Refresh" })
  const status = (pg) => root(pg).locator(".refresh-picker-status")
  const choose = async (pg, name) => {
    await trigger(pg).click()
    const option = page.locator(".select-content:popover-open").getByRole("option", { name, exact: true })
    await option.click()
    await page.waitForFunction(
      ([sel, want]) => document.querySelector(sel)?.textContent === want,
      [`[data-pg="${pg}"] .select-value`, name],
    )
  }
  const timeText = (at) =>
    page.evaluate((at) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }), at)
  const box = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, width: r.width, height: r.height }
    })

  await test("the picker opens on Manual and offers Manual, 15 seconds, 30 seconds and 1 minute", async () => {
    eq(await trigger("rp-default").textContent(), "Manual")
    await trigger("rp-default").click()
    const options = page.locator(".select-content:popover-open").getByRole("option")
    eq(JSON.stringify(await options.allTextContents()), JSON.stringify(["Manual", "15 seconds", "30 seconds", "1 minute"]))
    await page.keyboard.press("Escape")
  })

  await test("a pick is kept under its own key and survives a reload", async () => {
    eq(await page.evaluate(() => localStorage.getItem("vanillin-demo:refresh")), null, "precondition: nothing held")
    await choose("rp-default", "1 minute")
    eq(await page.evaluate(() => localStorage.getItem("vanillin-demo:refresh")), "60")
    eq(await trigger("rp-slow").textContent(), "Manual", "another key keeps its own pick")
    await page.reload()
    await openRoute(page, baseUrl, "refresh-picker")
    eq(await trigger("rp-default").textContent(), "1 minute")
    eq(await trigger("rp-slow").textContent(), "Manual")
    await choose("rp-default", "Manual")
  })

  await test("a failed read on Manual says when it failed, without retrying, in a polite status", async () => {
    const live = status("rp-failing")
    eq(await live.textContent(), "", "precondition: no failure yet")
    eq(await live.getAttribute("role"), "status", "precondition: the region is mounted before any failure")
    eq((await box(live)).width, 0, "an empty status takes no room")
    await page.locator('[data-pg="rp-fail-toggle"]').check()
    await page.locator('[data-pg="rp-failing-now"]').click()
    await page.waitForFunction(
      (sel) => document.querySelector(sel).textContent !== "",
      '[data-pg="rp-failing"] .refresh-picker-status',
      { timeout: 5000 },
    )
    const text = await live.textContent()
    if (!/^Last read failed at .+\S$/.test(text) || text.includes("retrying")) throw new Error(`got ${JSON.stringify(text)}`)
    eq(await live.getAttribute("aria-live"), "polite")
    eq(await live.getAttribute("aria-atomic"), "true")
    eq(await root("rp-failing").getAttribute("data-state"), "failed")
  })

  await test("the same failure on an interval says it is retrying", async () => {
    const before = await status("rp-failing").textContent()
    await choose("rp-failing", "15 seconds")
    eq(await status("rp-failing").textContent(), `${before}; retrying`)
    await choose("rp-failing", "Manual")
    await page.locator('[data-pg="rp-fail-toggle"]').uncheck()
    await page.locator('[data-pg="rp-failing-now"]').click()
    await page.waitForFunction(
      (sel) => document.querySelector(sel).textContent === "",
      '[data-pg="rp-failing"] .refresh-picker-status',
      { timeout: 5000 },
    )
    eq(await root("rp-failing").getAttribute("data-state"), "idle", "a good read clears the failure")
  })

  await test("the failure line names the failed read's time in the runtime's own format", async () => {
    const at = new Date(2026, 11, 12, 14, 5).getTime()
    eq(await status("rp-failed-manual").textContent(), `Last read failed at ${await timeText(at)}`)
  })

  await test("the failure line paints in the muted foreground beside the trigger, with a 16px icon", async () => {
    const line = status("rp-failed-manual")
    const [color, muted] = await line.evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--muted-foreground)"
      el.parentElement.append(probe)
      const out = [getComputedStyle(el).color, getComputedStyle(probe).color]
      probe.remove()
      return out
    })
    eq(color, muted)
    const [text, button] = [await box(line), await box(trigger("rp-failed-manual"))]
    if (!(text.width > 0)) throw new Error("the failure line paints nothing")
    if (!(text.right <= button.left)) throw new Error(`LTR: line ends at ${text.right}, trigger starts at ${button.left}`)
    const icon = await box(root("rp-failed-manual").locator(".refresh-picker-icon"))
    near(icon.width, 16, 0.5)
    near(icon.height, 16, 0.5)
  })

  await test("under RTL the failure line sits on the trigger's right", async () => {
    eq(await root("rp-rtl").evaluate((el) => getComputedStyle(el).direction), "rtl", "precondition: the row is RTL")
    const [text, button] = [await box(status("rp-rtl")), await box(trigger("rp-rtl"))]
    if (!(text.left >= button.right)) throw new Error(`RTL: line starts at ${text.left}, trigger ends at ${button.right}`)
    const value = root("rp-rtl").locator(".select-value")
    eq(await value.textContent(), "30 seconds")
    const [digits, word] = await value.evaluate((el) => {
      const range = document.createRange()
      const at = (from, to) => {
        range.setStart(el.firstChild, from)
        range.setEnd(el.firstChild, to)
        return range.getBoundingClientRect().left
      }
      return [at(0, 2), at(3, 10)]
    })
    if (!(digits < word)) throw new Error(`"30" paints at ${digits}, "seconds" at ${word}: the label reordered`)
  })

  await test("the failure line names the time in the DirectionProvider's locale", async () => {
    const at = new Date(2026, 11, 12, 14, 5).getTime()
    const [arabic, runtime] = await page.evaluate(
      (at) => ["ar-EG", undefined].map((locale) => new Date(at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })),
      at,
    )
    if (arabic === runtime) throw new Error(`precondition: ar-EG and the runtime both format ${arabic}`)
    eq(await status("rp-rtl").textContent(), `Last read failed at ${arabic}; retrying`)
  })

  await test("a server-rendered held pick hydrates without a mismatch", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    let html
    try {
      const { useRefreshInterval } = await vite.ssrLoadModule("/ui/refresh-picker/refresh-picker.jsx")
      function Held() {
        const [every] = useRefreshInterval(KEY, () => {}, false)
        return createElement("output", null, every)
      }
      html = renderToString(createElement(Held))
    } finally {
      await vite.close()
    }
    eq(html, "<output>manual</output>", "precondition: the server has no storage")
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/refresh-picker/refresh-picker.jsx`
    const out = await page.evaluate(
      async ({ html, url, key }) => {
        const [domMod, reactMod, { useRefreshInterval }] = await Promise.all([
          import("/@id/react-dom/client"),
          import("/@id/react"),
          import(url),
        ])
        const { hydrateRoot } = domMod.default ?? domMod
        const { createElement } = reactMod.default ?? reactMod
        localStorage.setItem(key, "15")
        function Held() {
          const [every] = useRefreshInterval(key, () => {}, false)
          return createElement("output", null, every)
        }
        const host = document.createElement("div")
        host.innerHTML = html
        document.body.append(host)
        const errors = []
        const root = hydrateRoot(host, createElement(Held), { onRecoverableError: (e) => errors.push(e.message) })
        await new Promise((r) => setTimeout(r, 100))
        const text = host.textContent
        root.unmount()
        host.remove()
        localStorage.removeItem(key)
        return { errors, text }
      },
      { html, url, key: KEY },
    )
    eq(JSON.stringify(out.errors), "[]")
    eq(out.text, "15", "the held pick shows once hydrated")
  })
}

async function onClock({ page, baseUrl, repoRoot, test, eq }) {
  const context = await page.context().browser().newContext()
  const clocked = await context.newPage()
  try {
    await clocked.clock.install({ time: new Date(2026, 11, 12, 9, 0, 0) })
    await clocked.goto(`${baseUrl}/#refresh-picker`)
    await clocked.locator('[data-pg="rp-default"] .refresh-picker').waitFor()
    await clocked.clock.pauseAt(new Date(2026, 11, 12, 9, 1, 0))
    await clocked.evaluate(async ([url, key]) => {
      const react = await import("/@id/react")
      const { createElement: h, useState } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom")
      const { flushSync } = dom.flushSync ? dom : dom.default
      const client = await import("/@id/react-dom/client")
      const { createRoot } = client.createRoot ? client : client.default
      const { useRefreshInterval } = await import(url)

      const rp = { reads: 0, shown: "visible", root: null, host: null }
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => rp.shown })
      function Harness() {
        const [reading, setReading] = useState(false)
        const [held, setKey] = useState(key)
        const [every, setEvery] = useRefreshInterval(held, () => rp.reads++, reading)
        Object.assign(rp, { every, setEvery, setReading, setKey })
        return null
      }
      rp.act = (fn) => flushSync(fn)
      rp.mount = () => {
        rp.host = document.createElement("div")
        document.body.append(rp.host)
        rp.root = createRoot(rp.host)
        flushSync(() => rp.root.render(h(Harness)))
      }
      rp.unmount = () => {
        rp.root.unmount()
        rp.host.remove()
      }
      rp.show = (next) => {
        rp.shown = next
        flushSync(() => document.dispatchEvent(new Event("visibilitychange")))
      }
      window.__rp = rp
    }, [`/@fs/${repoRoot.replace(/^\//, "")}ui/refresh-picker/refresh-picker.jsx`, KEY])

    const rp = (fn, arg) => clocked.evaluate(fn, arg)
    const reads = () => rp(() => window.__rp.reads)
    const every = () => rp(() => window.__rp.every)
    const pick = (value) => rp((v) => window.__rp.act(() => window.__rp.setEvery(v)), value)
    const setReading = (on) => rp((v) => window.__rp.act(() => window.__rp.setReading(v)), on)
    const setKey = (key) => rp((v) => window.__rp.act(() => window.__rp.setKey(v)), key)
    const held = () => rp((key) => localStorage.getItem(key), KEY)
    const wait = (seconds) => clocked.clock.runFor(seconds * 1000)
    const fresh = async () => {
      await rp(() => {
        window.__rp.unmount?.()
        window.__rp.reads = 0
        window.__rp.shown = "visible"
      })
      await rp(() => window.__rp.mount())
    }

    await test("Manual reads nothing; a picked interval reads on each tick and holds through a remount", async () => {
      await rp(() => window.__rp.mount())
      eq(await every(), "manual")
      await wait(120)
      eq(await reads(), 0)
      await pick("15")
      await wait(14)
      eq(await reads(), 0)
      await wait(1)
      eq(await reads(), 1)
      await wait(15)
      eq(await reads(), 2)
      await fresh()
      eq(await every(), "15", "read back from storage")
      await wait(15)
      eq(await reads(), 1)
      await pick("manual")
      await wait(60)
      eq(await reads(), 1)
      eq(await held(), "manual")
    })

    await test("each key holds its own pick, and a changed key reads its own", async () => {
      await pick("30")
      await setKey(OTHER)
      eq(await every(), "manual")
      await setKey(KEY)
      eq(await every(), "30")
      await pick("manual")
    })

    await test("an unknown or empty held value opens on Manual", async () => {
      for (const value of ["45", ""]) {
        await rp(([key, v]) => localStorage.setItem(key, v), [KEY, value])
        await fresh()
        eq(await every(), "manual", `held ${JSON.stringify(value)}`)
      }
    })

    await test("storage that throws opens on Manual, and a pick still switches and reads", async () => {
      await rp((key) => localStorage.setItem(key, "15"), KEY)
      await rp(() => {
        window.__rp.saved = [Storage.prototype.getItem, Storage.prototype.setItem]
        const blocked = () => {
          throw new DOMException("blocked", "SecurityError")
        }
        Storage.prototype.getItem = blocked
        Storage.prototype.setItem = blocked
      })
      try {
        await fresh()
        eq(await every(), "manual", "the held 15 is unreadable")
        await pick("30")
        eq(await every(), "30")
        await wait(30)
        eq(await reads(), 1)
      } finally {
        await rp(() => ([Storage.prototype.getItem, Storage.prototype.setItem] = window.__rp.saved))
      }
      eq(await held(), "15", "the throwing write left storage alone")
      await pick("manual")
    })

    await test("a hidden tab waits, and reads once when shown if a tick came due", async () => {
      await fresh()
      await pick("30")
      await rp(() => window.__rp.show("hidden"))
      await wait(95)
      eq(await reads(), 0)
      await rp(() => window.__rp.show("visible"))
      eq(await reads(), 1)
      await rp(() => window.__rp.show("hidden"))
      await wait(10)
      await rp(() => window.__rp.show("visible"))
      eq(await reads(), 1, "no tick came due while hidden")
      await wait(25)
      eq(await reads(), 2)
      await pick("manual")
    })

    await test("a tick during a read short of its deadline is skipped, and a read past it is read past", async () => {
      await fresh()
      await pick("15")
      await wait(15)
      eq(await reads(), 1)
      await setReading(true)
      await wait(15)
      eq(await reads(), 1, "15s into the read, short of 29s")
      await wait(15)
      eq(await reads(), 2, "30s into the read, past 29s")
      await wait(15)
      eq(await reads(), 2, "the new read is 15s old")
      await setReading(false)
      await wait(15)
      eq(await reads(), 3, "a finished read lets the next tick read")
      await pick("manual")
    })

    await test("showing the tab skips a read short of its deadline and reads past one beyond it", async () => {
      await fresh()
      await pick("15")
      await wait(15)
      await setReading(true)
      await rp(() => window.__rp.show("hidden"))
      await wait(15)
      await rp(() => window.__rp.show("visible"))
      eq(await reads(), 1)
      await rp(() => window.__rp.show("hidden"))
      await wait(15)
      await rp(() => window.__rp.show("visible"))
      eq(await reads(), 2)
      await setReading(false)
      await pick("manual")
    })

    await test("an interval changed mid-read applies its own deadline to the read in flight", async () => {
      await fresh()
      await pick("60")
      await wait(60)
      eq(await reads(), 1)
      await setReading(true)
      await wait(10)
      await pick("15")
      await wait(15)
      eq(await reads(), 1, "25s into the read, short of 29s")
      await wait(15)
      eq(await reads(), 2, "40s into the read: past 15s's deadline, short of 1 minute's")
      await setReading(false)
      await pick("manual")
    })

    await test("a read the consumer starts between ticks is dated from its start", async () => {
      await fresh()
      await pick("15")
      await wait(10)
      await setReading(true)
      await wait(5)
      eq(await reads(), 0, "5s into the read, short of 29s")
      await wait(30)
      eq(await reads(), 1, "35s into the read: past 29s")
      await setReading(false)
      await pick("manual")
    })

    await test("a picker unmounted while hidden with a tick due does not read when shown", async () => {
      await fresh()
      await pick("15")
      await rp(() => window.__rp.show("hidden"))
      await wait(15)
      await rp(() => window.__rp.unmount())
      await rp(() => window.__rp.show("visible"))
      eq(await reads(), 0)
      await rp(() => window.__rp.mount())
    })

    await test("an unmounted picker stops reading", async () => {
      await fresh()
      await pick("15")
      await rp(() => window.__rp.unmount())
      await wait(60)
      eq(await reads(), 0)
      await rp(() => {
        window.__rp.unmount = null
      })
    })
  } finally {
    await context.close()
  }
}

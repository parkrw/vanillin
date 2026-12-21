import { openRoute } from "./route.mjs"
import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "tour-callout")

  const pg = (name) => page.locator(`[data-pg="${name}"]`)
  const callout = page.locator(".tour-callout:popover-open")
  const waitShown = (title) =>
    page.waitForFunction(
      (title) => document.querySelector(".tour-callout:popover-open .tour-callout-title")?.textContent === title,
      title
    )
  const waitGone = () => page.waitForFunction(() => !document.querySelector(".tour-callout"))
  const endAll = async () => {
    while (await page.locator(".tour-callout").count()) {
      await page.locator(".tour-callout").first().getByRole("button", { name: /^(Skip|Done)$/ }).first().click()
    }
  }

  const geometry = () =>
    page.evaluate(() => {
      const el = document.querySelector(".tour-callout:popover-open")
      const anchor = document.querySelector("[data-tour-callout-target]")
      const notch = el.querySelector(".tour-callout-notch")
      const box = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width })
      return {
        side: el.dataset.side,
        callout: box(el.getBoundingClientRect()),
        anchor: box(anchor.getBoundingClientRect()),
        notch: box(notch.getBoundingClientRect()),
        radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
      }
    })

  await test("the callout is a dialog named by its step and title, and shows only once the tour starts", async () => {
    eq(await page.locator(".tour-callout").count(), 0, "no callout before the tour starts")
    await pg("tour-start").click()
    await waitShown("Create a project")
    const dialog = page.getByRole("dialog", { name: "Step 1 of 3 Create a project" })
    eq(await dialog.count(), 1, "dialog named by step and title")
    eq(await dialog.evaluate((el) => el.matches(":popover-open")), true, "on the top layer")
  })

  await test("the callout takes no focus, and Tab from its control enters it before the next control", async () => {
    eq(await page.evaluate(() => !!document.activeElement?.closest(".tour-callout")), false, "focus stays out")
    await pg("tour-new").focus()
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.textContent), "Skip", "Tab lands on the callout's Skip")
    await page.keyboard.press("Tab")
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.dataset.pg), "tour-filter", "then leaves to the next control")
  })

  await test("the control wears a ring while its step shows, and sheds it after", async () => {
    eq(await pg("tour-new").evaluate((el) => getComputedStyle(el).outlineStyle), "solid", "New ringed")
    eq(await pg("tour-filter").evaluate((el) => getComputedStyle(el).outlineStyle), "none", "Filter not ringed")
    await callout.getByRole("button", { name: "Next" }).click()
    await waitShown("Narrow the list")
    eq(await pg("tour-new").evaluate((el) => getComputedStyle(el).outlineStyle), "none", "New shed its ring")
    eq(await pg("tour-filter").evaluate((el) => getComputedStyle(el).outlineStyle), "solid", "Filter ringed")
  })

  await test("the callout hangs below its control, flush with its end, its notch on the control's center", async () => {
    await pg("tour-filter").evaluate((el) => el.scrollIntoView({ block: "center" }))
    await page.waitForFunction(() => document.querySelector(".tour-callout:popover-open").dataset.side === "bottom")
    const g = await geometry()
    eq(g.side, "bottom", "data-side")
    near(g.callout.right, g.anchor.right, 1, "end edges flush")
    near(g.callout.top, g.anchor.bottom + 12, 1, "hangs 12px below")
    near((g.notch.left + g.notch.right) / 2, (g.anchor.left + g.anchor.right) / 2, 1, "notch on the control's center")
    eq(g.notch.top < g.callout.top, true, "notch stands out of the top edge")
    eq(g.notch.bottom > g.callout.top, true, "notch meets the callout")
  })

  await test("links: a same-origin plain click goes to onFollow, another origin opens a new tab with no opener", async () => {
    const internal = callout.getByRole("link", { name: "Filter syntax" })
    const external = callout.getByRole("link", { name: "Example dashboards" })
    eq(await internal.getAttribute("target"), null, "same-origin link stays in place")
    eq(await external.getAttribute("target"), "_blank", "new tab")
    eq(await external.getAttribute("rel"), "noopener", "no opener")
    await internal.click()
    await pg("tour-followed").waitFor()
    eq(await pg("tour-followed").textContent(), "Followed #popover", "onFollow got the href")
    eq(new URL(page.url()).hash, "#tour-callout", "no navigation")
  })

  await test("a link whose href resolves to another origin opens a new tab, however it is spelled", async () => {
    const mirror = callout.getByRole("link", { name: "Mirror" })
    eq(await mirror.evaluate((a) => new URL(a.href).origin !== location.origin), true, "precondition: another origin")
    eq(await mirror.getAttribute("target"), "_blank", "new tab")
    eq(await mirror.getAttribute("rel"), "noopener", "no opener")
  })

  await test("a same-origin click with a modifier key is left to the browser, not onFollow", async () => {
    const outcome = await callout.getByRole("link", { name: "Filter syntax" }).evaluate((a) => {
      let prevented = null
      window.addEventListener("click", (e) => { prevented = e.defaultPrevented; e.preventDefault() }, { once: true })
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }))
      return prevented
    })
    eq(outcome, false, "the browser's default stands")
    eq(await pg("tour-followed").textContent(), "Followed #popover", "onFollow not called again")
  })

  await test("a link to another origin that is not http or https opens in place", async () => {
    eq(await callout.getByRole("link", { name: "Email us" }).getAttribute("target"), null, "no new tab for mailto")
  })

  await test("the step's image shows under the body within the callout's width", async () => {
    const img = callout.locator(".tour-callout-image")
    await page.waitForFunction(() => document.querySelector(".tour-callout-image")?.naturalWidth > 0)
    eq(await img.getAttribute("alt"), "A line chart that climbs to the right", "named by alt")
    const r = await img.evaluate((el) => {
      const i = el.getBoundingClientRect()
      const b = el.closest(".tour-callout").querySelector(".tour-callout-body").getBoundingClientRect()
      const c = el.closest(".tour-callout")
      const pad = parseFloat(getComputedStyle(c).paddingLeft) + c.clientLeft
      const cr = c.getBoundingClientRect()
      return { top: i.top, bodyBottom: b.bottom, left: i.left, right: i.right, inner: [cr.left + pad, cr.right - pad] }
    })
    eq(r.top >= r.bodyBottom, true, "under the body")
    eq(r.left >= r.inner[0] - 0.5 && r.right <= r.inner[1] + 0.5, true, "inside the content box")
  })

  await test("Next walks to the last step, which reads Done with no Skip, and Done ends the tour", async () => {
    await callout.getByRole("button", { name: "Next" }).click()
    await waitShown("Take it with you")
    eq(await callout.getByRole("button", { name: "Skip" }).count(), 0, "no Skip on the last step")
    eq(await callout.getByRole("button", { name: "Next" }).count(), 0, "no Next on the last step")
    await callout.getByRole("button", { name: "Done" }).click()
    await waitGone()
    eq(await pg("tour-export").evaluate((el) => el.hasAttribute("data-tour-callout-target")), false, "ring gone")
  })

  await test("Skip ends the tour from its first step, and a keyboard press returns focus to the step's control", async () => {
    await pg("tour-start").click()
    await waitShown("Create a project")
    await callout.getByRole("button", { name: "Skip" }).focus()
    await page.keyboard.press("Enter")
    await waitGone()
    eq(await page.evaluate(() => document.activeElement?.dataset.pg), "tour-new", "focus on the step's control")
  })

  await test("a waiting last step draws neither Next nor Done, and using its control ends the tour", async () => {
    await pg("tour-waiting-start").click()
    await waitShown("Sync your data")
    eq(await callout.getByRole("button", { name: /^(Next|Done)$/ }).count(), 0, "no Next or Done while waiting")
    await pg("tour-sync").click()
    await waitGone()
  })

  await test("a waiting last step still offers Skip, which ends it", async () => {
    await pg("tour-waiting-start").click()
    await waitShown("Sync your data")
    await callout.getByRole("button", { name: "Skip" }).click()
    await waitGone()
  })

  await test("markup in the body shows as text, and a failed image leaves its alt while the next step's image loads", async () => {
    await pg("tour-image-start").click()
    await waitShown("Weekly report")
    eq(await callout.locator(".tour-callout-body").textContent(), "<b>Reports</b> arrive every Monday.", "literal text")
    eq(await callout.locator(".tour-callout-body b").count(), 0, "no element made")
    await callout.locator(".tour-callout-missing").waitFor()
    eq(await callout.locator(".tour-callout-missing").textContent(), "The weekly report", "alt as text")
    eq(await callout.locator("img").count(), 0, "broken image removed")
    await callout.getByRole("button", { name: "Next" }).click()
    await waitShown("Trends")
    await page.waitForFunction(() => document.querySelector(".tour-callout-image")?.naturalWidth > 0)
    eq(await callout.locator(".tour-callout-missing").count(), 0, "no stale fallback")
    await callout.getByRole("button", { name: "Next" }).click()
    await waitShown("Archive")
    await page.waitForFunction(() => !document.querySelector(".tour-callout:popover-open img"))
    eq(await callout.locator(".tour-callout-missing").count(), 0, "a failed image with no alt leaves nothing")
    await callout.getByRole("button", { name: "Done" }).click()
    await waitGone()
  })

  await test("side top hangs above the control, notch pointing down, and drops below when there is no room", async () => {
    await pg("tour-top-anchor").evaluate((el) => el.scrollIntoView({ block: "center" }))
    await pg("tour-top-start").click()
    await waitShown("Share a view")
    let g = await geometry()
    eq(g.side, "top", "above with room")
    near(g.callout.bottom, g.anchor.top - 12, 1, "hangs 12px above")
    eq(g.notch.bottom > g.callout.bottom, true, "notch stands out of the bottom edge")
    await pg("tour-top-anchor").evaluate((el) => el.scrollIntoView({ block: "start" }))
    await page.waitForFunction(() => document.querySelector(".tour-callout:popover-open").dataset.side === "bottom")
    g = await geometry()
    near(g.callout.top, g.anchor.bottom + 12, 1, "dropped below")
    await callout.getByRole("button", { name: "Done" }).click()
    await waitGone()
  })

  await test("the notch stays clear of the rounded corners when the control is narrower than them", async () => {
    await pg("tour-top-anchor").evaluate((el) => {
      el.scrollIntoView({ block: "center" })
      el.style.minWidth = "0"
      el.style.width = "8px"
      el.style.padding = "0"
    })
    await pg("tour-top-start").click()
    await waitShown("Share a view")
    const g = await geometry()
    const center = (g.notch.left + g.notch.right) / 2
    eq(g.anchor.width, 8, "precondition: narrow control")
    eq(Math.abs(center - (g.anchor.left + g.anchor.right) / 2) > 1, true, "control center is too close to the corner")
    eq(g.notch.right <= g.callout.right - g.radius + 0.5, true, "notch clear of the end corner")
    await callout.getByRole("button", { name: "Done" }).click()
    await waitGone()
    await pg("tour-top-anchor").evaluate((el) => el.removeAttribute("style"))
  })

  await test("right to left, the callout lines up with the control's left edge and the notch on its center", async () => {
    await pg("tour-rtl-anchor").evaluate((el) => el.scrollIntoView({ block: "center" }))
    await pg("tour-rtl-start").click()
    await waitShown("خذه معك")
    const g = await geometry()
    eq(g.side, "bottom", "below")
    near(g.callout.left, g.anchor.left, 1, "flush with the control's end, on the left")
    near((g.notch.left + g.notch.right) / 2, (g.anchor.left + g.anchor.right) / 2, 1, "notch on center")
    eq(await callout.evaluate((el) => getComputedStyle(el).direction), "rtl", "precondition: callout is RTL")
    await callout.getByRole("button", { name: "Skip" }).click()
    await waitGone()
  })

  await test("on a phone the callout narrows to the window less its margins", async () => {
    const size = page.viewportSize()
    await page.setViewportSize({ width: 320, height: 740 })
    try {
      await pg("tour-start").scrollIntoViewIfNeeded()
      await pg("tour-start").click()
      await waitShown("Create a project")
      const g = await geometry()
      eq(g.callout.width, 320 - 32, "100vw less 2rem")
      eq(g.callout.left >= 8 && g.callout.right <= 312, true, "inside the window")
    } finally {
      await endAll()
      await page.setViewportSize(size)
    }
  })

  await test("the callout paints the popover surface in both schemes", async () => {
    await pg("tour-start").click()
    await waitShown("Create a project")
    const read = () =>
      callout.evaluate((el) => {
        const probe = document.createElement("span")
        probe.style.color = "var(--popover)"
        el.append(probe)
        const want = getComputedStyle(probe).color
        probe.remove()
        return { bg: getComputedStyle(el).backgroundColor, want }
      })
    const light = await read()
    eq(light.bg, light.want, "light: popover fill")
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    try {
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      const dark = await read()
      eq(dark.bg, dark.want, "dark: popover fill")
      eq(dark.bg !== light.bg, true, "the fill changes with the scheme")
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
      await endAll()
    }
  })

await test("server rendering a step with links leaves the links in the markup", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    try {
      const { TourCallout } = await vite.ssrLoadModule("/ui/tour-callout/tour-callout.jsx")
      const html = renderToString(
        createElement(TourCallout, { anchorRef: { current: null }, title: "Export", links: [{ label: "Docs", href: "/docs" }] }, "Body")
      )
      eq(/href="\/docs"/.test(html), true, "link rendered")
    } finally {
      await vite.close()
    }
  })

  await test("an off-site link keeps its new tab once a server-rendered step hydrates", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement } = await import("react")
    const links = [{ label: "Out", href: "https://example.com/out" }]
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    let html
    try {
      const { TourCallout } = await vite.ssrLoadModule("/ui/tour-callout/tour-callout.jsx")
      html = renderToString(createElement(TourCallout, { anchorRef: { current: null }, title: "Export", links }, "Body"))
    } finally {
      await vite.close()
    }
    eq(/target=/.test(html), false, "precondition: server markup has no target")
    const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/tour-callout/tour-callout.jsx`
    const after = await page.evaluate(async ({ html, links, url }) => {
      const [domMod, reactMod, { TourCallout }] = await Promise.all([
        import("/@id/react-dom/client"),
        import("/@id/react"),
        import(url),
      ])
      const { hydrateRoot } = domMod.default ?? domMod
      const { createElement } = reactMod.default ?? reactMod
      const host = document.createElement("div")
      host.innerHTML = html
      document.body.append(host)
      const root = hydrateRoot(host, createElement(TourCallout, { anchorRef: { current: null }, title: "Export", links }, "Body"))
      await new Promise((r) => setTimeout(r, 100))
      const a = host.querySelector("a")
      const out = { target: a.getAttribute("target"), rel: a.getAttribute("rel") }
      root.unmount()
      host.remove()
      return out
    }, { html, links, url })
    eq(after.target, "_blank", "new tab after hydration")
    eq(after.rel, "noopener", "no opener after hydration")
  })

  await test("inside a modal dialog the callout ends flush with its control once the dialog's entry animation ends", async () => {
    await pg("tour-dialog-open").click()
    await waitShown("Name it")
    await page.waitForFunction(() => {
      const d = document.querySelector("dialog[open]")
      return d && d.getAnimations({ subtree: true }).length === 0
    })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const g = await page.evaluate(() => {
      const c = document.querySelector(".tour-callout:popover-open").getBoundingClientRect()
      const a = document.querySelector('[data-pg="tour-dialog-name"]').getBoundingClientRect()
      return { right: c.right, top: c.top, anchorRight: a.right, anchorBottom: a.bottom }
    })
    near(g.right, g.anchorRight, 1, "end edges flush")
    near(g.top, g.anchorBottom + 12, 1, "hangs 12px below")
    await callout.getByRole("button", { name: "Done" }).click()
    await waitGone()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.querySelector("dialog[open]"))
  })

  await test("inside a modal dialog the callout stacks above it and Tab passes into and out of it", async () => {
    await pg("tour-dialog-open").click()
    await waitShown("Name it")
    const hit = await callout.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    eq(hit, true, "callout paints over the dialog")
    await pg("tour-dialog-name").focus()
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.textContent), "Done", "Tab enters the callout")
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.dataset.pg), "tour-dialog-select", "and leaves it")
  })

  await test("an open listbox paints over the callout", async () => {
    await page.keyboard.press("Enter")
    const listbox = page.locator('[role="listbox"]:popover-open')
    await listbox.waitFor()
    const probe = await page.evaluate(() => {
      const a = document.querySelector('[role="listbox"]:popover-open').getBoundingClientRect()
      const b = document.querySelector(".tour-callout:popover-open").getBoundingClientRect()
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right)
      const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom)
      if (right - left < 2 || bottom - top < 2) return { overlap: false }
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
      return { overlap: true, listbox: !!hit?.closest('[role="listbox"]') }
    })
    eq(probe.overlap, true, "precondition: listbox and callout overlap")
    eq(probe.listbox, true, "listbox on top")
    await page.keyboard.press("Enter")
    await listbox.waitFor({ state: "hidden" })
  })

  await test("Escape from inside the callout still closes the dialog", async () => {
    eq(await page.locator("dialog[open]").count(), 1, "precondition: the dialog is open")
    await callout.getByRole("button", { name: "Done" }).focus()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.querySelector("dialog[open]"))
    eq(await page.locator(".tour-callout").count(), 0, "the callout went with it")
  })

  await openRoute(page, baseUrl, "tour-callout")
  const mount = mounter({ page, repoRoot })

  await test("Skip and Next never submit a form around the callout", async () => {
    await mount(["ui/tour-callout/tour-callout.jsx"], ({ React, h, kit, log }) => () => {
      const anchorRef = React.useRef(null)
      return h("form", { onSubmit: (event) => { event.preventDefault(); log.push("submit") } },
        h("span", { ref: anchorRef }, "Anchor"),
        h(kit.TourCallout, { anchorRef, step: 1, of: 2, title: "Tour", onNext: () => log.push("next"), onSkip: () => log.push("skip") }, "Body"))
    }, async ({ at, log }) => {
      await at(".tour-callout").getByRole("button", { name: "Next" }).click()
      await at(".tour-callout").getByRole("button", { name: "Skip" }).click()
      eq(await log(), '["next","skip"]', "each did its own job alone")
    })
  })
}

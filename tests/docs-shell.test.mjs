import { readFileSync } from "node:fs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  const { categories, docsGroups, registry } = await import(new URL("../site/registry.js", import.meta.url))

  await test("empty hash routes to the home page", async () => {
    await page.goto(`${baseUrl}/`)
    await page.waitForSelector(".pg-home")
    eq(await page.locator(".pg-home h1").innerText(), "Components,\nwired into your repo.")
  })

  await test("sidebar shows all four groups on any docs page", async () => {
    await page.goto(`${baseUrl}/#introduction`)
    await page.waitForSelector(".pg-nav-group")
    const labels = await page.locator(".pg-nav-group > .pg-nav-label").allTextContents()
    eq(labels.join("|"), "Get started|Components|Docs|Demo")
  })

  await test("docs links route to their pages", async () => {
    await page.click('.pg-nav a[href="#installation"]')
    await page.waitForFunction(
      () => document.querySelector(".pg-main > h2")?.textContent === "Installation"
    )
    await page.click('.pg-nav a[href="#theming"]')
    await page.waitForFunction(
      () => document.querySelector(".pg-main > h2")?.textContent === "Theming"
    )
    await page.click('.pg-nav a[href="#schema"]')
    await page.waitForFunction(
      () => document.querySelector(".pg-main > h2")?.textContent === "Schema"
    )
    eq(await page.locator('.pg-nav-link[data-active="true"]').textContent(), "Schema")
  })

  await test("previous and next follow the sidebar from the first page to the last", async () => {
    await page.goto(`${baseUrl}/#introduction`)
    await page.locator('[data-pg="page-next"][href="#installation"]').waitFor()
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('.pg-sidebar .pg-nav-group:not([aria-label="Demo"]) a.pg-nav-link')].map((a) => [a.getAttribute("href"), a.textContent]))
    const at = (slug) => order.findIndex(([href]) => href === `#${slug}`)
    const links = () =>
      page.evaluate(() => ["page-prev", "page-next"].map((name) => {
        const a = document.querySelector(`[data-pg="${name}"]`)
        return a && [a.getAttribute("href"), a.textContent]
      }))
    const expected = (i) => JSON.stringify([order[i - 1] ?? null, order[i + 1] ?? null])

    eq(JSON.stringify(await links()), expected(0), "the first page has only a next link")
    eq((await links())[0], null, "nothing comes before Introduction")

    // Get started into the first component, and the last component into Docs.
    for (const [from, to] of [["configuration", "button"], ["shortcuts", "cli"]]) {
      eq(at(to), at(from) + 1, `precondition: ${to} follows ${from} in the sidebar`)
      await page.goto(`${baseUrl}/#${from}`)
      await page.locator(`[data-pg="page-next"][href="#${to}"]`).click()
      await page.locator(`[data-pg="page-prev"][href="#${from}"]`).waitFor()
      eq(new URL(page.url()).hash, `#${to}`)
      await page.waitForFunction(() => window.scrollY === 0)
      eq(JSON.stringify(await links()), expected(at(to)), `${to}: both neighbors`)
      await page.locator('[data-pg="page-prev"]').click()
      await page.locator(`[data-pg="page-next"][href="#${to}"]`).waitFor()
      eq(new URL(page.url()).hash, `#${from}`)
    }

    await page.goto(`${baseUrl}/#contracts`)
    await page.locator('[data-pg="page-prev"][href="#schema"]').waitFor()
    eq(at("contracts"), order.length - 1, "precondition: contracts is last")
    eq(JSON.stringify(await links()), expected(order.length - 1), "the last page has only a previous link")
    // The shell keeps every category it opened until a reload.
    await page.reload()
  })

  await test("category containing the active route auto-opens", async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.waitForFunction(
      () => document.querySelector(".pg-main > h2")?.textContent === "Button"
    )
    const open = page.locator('.pg-nav-cat[data-open="true"]')
    eq(await open.count(), 1)
    eq((await open.locator(".pg-nav-cat-btn").textContent()).trim(), "Forms")
    eq(await page.locator('.pg-nav-link[data-active="true"]').isVisible(), true)
  })

  await test("category collapses and reopens on click", async () => {
    const formsBtn = page.locator(".pg-nav-cat-btn", { hasText: "Forms" })
    const inputLink = page.locator('.pg-nav a[href="#input"]')
    await formsBtn.click()
    await inputLink.waitFor({ state: "hidden" })
    await formsBtn.click()
    await inputLink.waitFor({ state: "visible" })
  })

  await test("sidebar resizes by dragging the handle", async () => {
    const sidebar = page.locator(".pg-sidebar")
    const before = (await sidebar.boundingBox()).width
    const handle = await page.locator('[data-pg="sidebar-handle"]').boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 80, y)
    await page.mouse.up()
    const after = (await sidebar.boundingBox()).width
    eq(after > before, true, `expected width to grow, ${before} → ${after}`)
    await page.evaluate(() => localStorage.removeItem("pg-sidebar-width"))
  })

  await test("component routes still resolve", async () => {
    await page.goto(`${baseUrl}/#accordion`)
    await page.waitForFunction(
      () => document.querySelector(".pg-main > h2")?.textContent === "Accordion"
    )
    eq(await page.locator('.pg-nav-link[data-active="true"]').textContent(), "Accordion")
  })

  await test("top navbar renders with logo and navigation menu", async () => {
    const logo = page.locator('[data-pg="logo"]')
    eq(await logo.count(), 1)
    eq(await logo.textContent(), "vanillin")
    eq(await page.locator('[data-pg="search-trigger"]').count(), 1)
  })

  await test("topnav triggers are links to their section's first page", async () => {
    const triggers = page.locator(".pg-topnav .navigation-menu-trigger")
    eq((await triggers.allTextContents()).join("|"), "Get started|Components|Docs|Demo")
    const links = await triggers.evaluateAll((els) =>
      els.map((el) => `${el.tagName} ${el.getAttribute("href")}`)
    )
    // Demo's first entry is the video, which has no page, so its trigger opens it.
    eq(links.join("|"), "A #introduction|A #button|A #cli|BUTTON null")
  })

  await test("clicking a topnav trigger navigates without opening its menu", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-home")
    const openPanels = page.locator('.pg-topnav .navigation-menu-content[data-state="open"]')
    // page.click lands inside the 200ms hover delay, so a still-pending open
    // timer would reopen the panel after navigation; wait past it.
    await page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Docs" }).click()
    await page.waitForSelector('.pg-main > h2:text-is("CLI")')
    await page.waitForTimeout(500)
    eq(await openPanels.count(), 0, "menu opened on click")

    // Counter-precondition: hovering a trigger still opens its panel.
    await page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Get started" }).hover()
    await openPanels.waitFor()
    eq(await openPanels.locator('a[href="#installation"]').count(), 1)
    await page.mouse.move(0, 400)
    await page.waitForFunction(
      () => !document.querySelector('.pg-topnav .navigation-menu-content[data-state="open"]')
    )
  })

  await test("Enter on a topnav trigger navigates, and ArrowDown still opens its menu", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-home")
    const openPanels = page.locator('.pg-topnav .navigation-menu-content[data-state="open"]')
    const docs = page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Docs" })
    await docs.focus()
    await page.keyboard.press("Enter")
    await page.waitForSelector('.pg-main > h2:text-is("CLI")')
    eq(await openPanels.count(), 0, "menu opened on Enter")

    // The click Enter fires must not leave this trigger unable to open.
    await page.keyboard.press("ArrowDown")
    await openPanels.waitFor()
    await page.waitForFunction(
      () => document.activeElement?.closest(".navigation-menu-content")?.dataset.state === "open"
    )
    eq(await page.evaluate(() => document.activeElement.getAttribute("href")), "#cli")
    await page.keyboard.press("Escape")
    await openPanels.waitFor({ state: "hidden" })
  })

  await test("a modified click on a topnav trigger opens a tab and leaves the menu shut", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-home")
    const openPanels = page.locator('.pg-topnav .navigation-menu-content[data-state="open"]')
    // Past the 300ms skipDelayDuration since the last suite closed a menu, so
    // the hover cannot open the panel at once and the click's toggle can.
    await page.waitForTimeout(400)
    const popup = page.context().waitForEvent("page")
    await page
      .locator(".pg-topnav .navigation-menu-trigger", { hasText: "Get started" })
      .click({ modifiers: ["ControlOrMeta"] })
    const tab = await popup
    await tab.waitForURL(/#introduction$/)
    eq(new URL(tab.url()).hash, "#introduction")
    await tab.close()
    await page.waitForTimeout(500)
    eq(await page.evaluate(() => location.hash), "#home")
    eq(await openPanels.count(), 0, "menu opened on a modified click")
    await page.mouse.move(0, 400)
  })

  await test("topnav turns opaque once the page scrolls", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-hd-all-grid")
    eq(await page.locator(".pg-topnav").getAttribute("data-scrolled"), "false")
    await page.evaluate(() => window.scrollTo(0, 600))
    await page.waitForFunction(
      () => document.querySelector(".pg-topnav")?.dataset.scrolled === "true"
    )
  })

  await test("the top bar is clear on a one-screen page opened from the palette on a scrolled page", async () => {
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }))
    await page.locator('.pg-topnav[data-scrolled="true"]').waitFor()
    await page.locator(".pg-search-trigger").click()
    await page.locator('[data-pg="cmd-palette"] input').fill("Console demo")
    await page.keyboard.press("Enter")
    await page.waitForSelector(".pg-main--console .ck-console")
    await page.locator('[data-pg="cmd-palette"]').waitFor({ state: "detached" })
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    eq(await page.evaluate(() => window.scrollY), 0, "precondition: at the top")
    eq(await page.locator(".pg-topnav").getAttribute("data-scrolled"), "false")
  })

  await test("breadcrumb shows category for component pages", async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector(".pg-breadcrumb")
    const items = await page.locator(".breadcrumb-item").allTextContents()
    eq(items.length >= 3, true, `expected ≥3 breadcrumb items, got ${items.length}`)
  })

  await test("command palette opens with keyboard shortcut", async () => {
    await page.keyboard.press("Meta+k")
    await page.waitForSelector('[data-pg="cmd-palette"]', { timeout: 2000 })
    eq(await page.locator('[data-pg="cmd-palette"]').count(), 1)
    await page.keyboard.press("Escape")
  })

  await test("page has exactly one h2", async () => {
    await page.goto(`${baseUrl}/#button`)
    // Waiting on a bare `.pg-main > h2` would make the count vacuous, and the
    // earlier `.btn` was worse — the nav and the home page both render buttons,
    // so it resolved against whatever was already mounted and counted headings
    // on the wrong route. Wait for *this* page's heading, then assert it is the
    // only one: a docs page titles itself once.
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
    eq(await page.locator(".pg-main > h2").count(), 1)
  })

  await test("rail lists a docs page's headings in order", async () => {
    await page.goto(`${baseUrl}/#installation`)
    await page.waitForFunction(() => document.querySelector(".pg-main > h2")?.textContent === "Installation")
    await page.waitForSelector('[data-pg="rail"]')
    const headings = await page.locator(".pg-main > h3").allTextContents()
    eq(headings.length > 0, true, "precondition: docs page has top-level h3s")
    eq(await page.locator(".pg-main .pg-section").count(), 0, "precondition: docs page has no pg-section")
    eq((await page.locator(".pg-rail-link").allTextContents()).join("|"), headings.join("|"))
  })

  await test("a docs rail link scrolls to its heading and becomes active", async () => {
    await page.goto(`${baseUrl}/#cli`)
    await page.waitForFunction(() => document.querySelector(".pg-main > h2")?.textContent === "CLI")
    await page.waitForSelector('[data-pg="rail"]')
    await page.locator(".pg-rail-link", { hasText: "diff" }).click()
    const landed = () => {
      const top = document.getElementById("diff").getBoundingClientRect().top
      const nav = document.querySelector(".pg-topnav").getBoundingClientRect().bottom
      const active = document.querySelector('.pg-rail-link[data-active="true"]')?.textContent
      return top >= nav && top < nav + 40 && active === "diff"
    }
    await page.waitForFunction(landed, null, { timeout: 5000 })
    // A smooth scroll that overshoots passes through the landing spot too.
    await page.waitForTimeout(300)
    eq(await page.evaluate(landed), true, "expected diff to rest just below the topnav, its link active")
  })

  await test("a clicked rail link whose heading cannot reach the top stays active until the reader scrolls", async () => {
    await page.goto(`${baseUrl}/#cli`)
    await page.waitForFunction(() => document.querySelector(".pg-main > h2")?.textContent === "CLI")
    await page.waitForSelector('[data-pg="rail"]')
    const active = () => page.locator('.pg-rail-link[data-active="true"]').allTextContents()
    await page.locator(".pg-rail-link", { hasText: "Global flags" }).click()
    await page.waitForFunction(() => {
      const { scrollHeight, clientHeight } = document.documentElement
      return scrollY >= scrollHeight - clientHeight - 1
    })
    const ratio = await page.evaluate(
      () => document.getElementById("global-flags").getBoundingClientRect().top / innerHeight
    )
    eq(ratio > 0.4, true, `precondition: the heading rests below the observed band, at ${ratio} of the viewport`)
    await page.waitForTimeout(300)
    eq((await active()).join("|"), "Global flags")

    await page.mouse.move(640, 360)
    await page.mouse.wheel(0, -120)
    await page.waitForFunction(
      () => document.querySelector('.pg-rail-link[data-active="true"]')?.textContent !== "Global flags",
      null,
      { timeout: 5000 }
    )
    eq((await active()).length, 1, "the observer's heading takes over")
  })

  await test("a rail link clicked while an earlier click still scrolls the other way stays active", async () => {
    await page.goto(`${baseUrl}/#cli`)
    await page.waitForFunction(() => document.querySelector(".pg-main > h2")?.textContent === "CLI")
    await page.waitForSelector('[data-pg="rail"]')
    const end = await page.evaluate(() => {
      const { scrollHeight, clientHeight } = document.documentElement
      window.scrollTo({ top: scrollHeight, behavior: "instant" })
      return scrollHeight - clientHeight
    })
    // The browser carries the first scroll's speed past the second click, away from its heading.
    await page.evaluate(async (end) => {
      const links = [...document.querySelectorAll(".pg-rail-link")]
      links[0].click()
      do await new Promise((resolve) => setTimeout(resolve, 60))
      while (scrollY > end - 20)
      links.at(-1).click()
    }, end)
    await page.waitForFunction((end) => scrollY >= end - 1, end, { timeout: 5000 })
    await page.waitForTimeout(300)
    eq((await page.locator('.pg-rail-link[data-active="true"]').allTextContents()).join("|"), "Global flags")
  })

  await test("a rail click whose scroll is stopped short hands the highlight back", async () => {
    await page.goto(`${baseUrl}/#cli`)
    await page.waitForSelector('.pg-main > h2:text-is("CLI")')
    await page.waitForSelector('[data-pg="rail"]')
    // An instant scroll cancels the smooth one, as a key press does in Chrome.
    const during = await page.evaluate(async () => {
      // The jump's own scroll events arrive after the click, and must not release it.
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })
      await new Promise((resolve) => setTimeout(resolve, 200))
      window.scrollTo({ top: 0, behavior: "instant" })
      ;[...document.querySelectorAll(".pg-rail-link")].at(-1).click()
      do await new Promise((resolve) => setTimeout(resolve, 5))
      while (scrollY < 50)
      window.scrollBy({ top: 20, behavior: "instant" })
      return document.querySelector('.pg-rail-link[data-active="true"]')?.textContent
    })
    eq(during, "Global flags", "precondition: the click lit its link")
    await page.waitForFunction(
      () => document.querySelector('.pg-rail-link[data-active="true"]')?.textContent !== "Global flags",
      null,
      { timeout: 5000 }
    )
    const below = await page.evaluate(
      () => document.getElementById("global-flags").getBoundingClientRect().top > innerHeight
    )
    eq(below, true, "the scroll stopped with the heading still off screen")
  })

  await test("a rail click overridden before it gets closer hands the highlight back", async () => {
    await page.goto(`${baseUrl}/#cli`)
    await page.waitForSelector('.pg-main > h2:text-is("CLI")')
    await page.waitForSelector('[data-pg="rail"]')
    const during = await page.evaluate(async () => {
      const { scrollHeight, clientHeight } = document.documentElement
      window.scrollTo({ top: (scrollHeight - clientHeight) / 2, behavior: "instant" })
      await new Promise((resolve) => setTimeout(resolve, 200))
      ;[...document.querySelectorAll(".pg-rail-link")].at(-1).click()
      await Promise.resolve()
      const lit = document.querySelector('.pg-rail-link[data-active="true"]')?.textContent
      window.scrollTo({ top: 0, behavior: "instant" })
      return lit
    })
    eq(during, "Global flags", "precondition: the click lit its link")
    await page.waitForTimeout(300)
    eq(await page.evaluate(() => scrollY), 0, "precondition: the scroll was overridden")
    await page.waitForFunction(
      () => document.querySelector('.pg-rail-link[data-active="true"]')?.textContent !== "Global flags",
      null,
      { timeout: 5000 }
    )
  })

  await test("a clicked rail link's highlight does not carry over to the next page", async () => {
    // Tall enough that nothing scrolls, so only the route change can release the click.
    await page.setViewportSize({ width: 1280, height: 8000 })
    try {
      await page.goto(`${baseUrl}/#separator`)
      await page.waitForSelector('.pg-main > h2:text-is("Separator")')
      const usage = page.locator(".pg-rail-link", { hasText: /^Usage$/ })
      await usage.click()
      await page.waitForFunction(
        () => document.querySelector('.pg-rail-link[data-active="true"]')?.textContent === "Usage"
      )
      await page.goto(`${baseUrl}/#input`)
      await page.waitForSelector('.pg-main > h2:text-is("Input")')
      eq(await usage.count(), 1, "precondition: the next page has a Usage link too")
      eq(await page.evaluate(() => scrollY), 0, "precondition: nothing scrolled")
      await page.waitForFunction(() => {
        const active = document.querySelector('.pg-rail-link[data-active="true"]')
        return active && active.textContent !== "Usage"
      }, null, { timeout: 5000 })
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("rail present on component pages with TOC entries", async () => {
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector(".pg-section > h3")
    await page.waitForSelector('[data-pg="rail"]')
    const links = await page.locator(".pg-rail-link").allTextContents()
    eq(links.length > 0, true, `expected TOC links, got ${links.length}`)
    eq(links.includes("Usage"), true, `expected "Usage" in TOC, got: ${links.join(", ")}`)
  })

  await test("rail absent on home page", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-home")
    eq(await page.locator('[data-pg="rail"]').count(), 0)
  })

  await test("the home index lists the components registry.json ships, under their categories, and no other page", async () => {
    const { components } = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"))
    const shown = await page.evaluate(() =>
      [...document.querySelectorAll(".pg-hd-all-cat")].map((cat) => ({
        label: cat.querySelector("h3").textContent,
        links: [...cat.querySelectorAll("a")].map((a) => `${a.getAttribute("href")} ${a.textContent}`),
      }))
    )
    const expected = categories
      .map((c) => ({
        label: c.label,
        links: Object.entries(c.entries).filter(([slug]) => slug in components).map(([slug, { title }]) => `#${slug} ${title}`),
      }))
      .filter((c) => c.links.length)
    eq(JSON.stringify(shown), JSON.stringify(expected))
    const total = expected.reduce((n, c) => n + c.links.length, 0)
    eq(total, Object.keys(components).length, "every shipped component sits in a category")
    eq(total < Object.keys(registry).length, true, "precondition: the site has pages that are not components")
    eq(await page.locator(".pg-hd-all h2").textContent(), `All ${total} components`)
  })

  await test("every home index link names a route that has a page, and one opens it", async () => {
    const slugs = await page.locator(".pg-hd-all a").evaluateAll((links) => links.map((a) => a.hash.slice(1)))
    const unresolved = slugs.filter((slug) => typeof registry[slug]?.page !== "object")
    eq(unresolved.join(", "), "", "links without a page")

    await page.locator('.pg-hd-all a[href="#tabs"]').click()
    await page.waitForSelector('.pg-main > h2:text-is("Tabs")')
    eq(await page.locator(".pg-hd-all").count(), 0, "home index gone after the click")
    await page.goto(`${baseUrl}/#home`)
    await page.waitForSelector(".pg-hd-all-grid")
  })

  await test("closed hover cards stay display:none, so nothing shadows the topnav", async () => {
    // A closed card whose own display beats the UA's closed-popover
    // display:none sits over the viewport's top-left corner and swallows the
    // nav menu's hovers.
    await page.waitForSelector(".pg-sl .hover-card", { state: "attached" })
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".hover-card")].every(
        (el) => el.matches(":popover-open") || getComputedStyle(el).display === "none"
      )
    )
    // Counter-precondition: the trigger itself is what the pointer reaches.
    const reachable = await page.evaluate(() => {
      const t = document.querySelector(".pg-topnav .navigation-menu-trigger")
      const r = t.getBoundingClientRect()
      return t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
    eq(reachable, true, "topnav trigger not hit-testable at its own centre")
  })

  await test("the shell does not scroll sideways on a docs page from 390px up", async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
    try {
      for (const width of [390, 720, 721, 768, 769, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(150)
        const shell = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          menu: getComputedStyle(document.querySelector(".pg-topnav-menu")).display !== "none",
          search: document.querySelector('[data-pg="search-trigger"]').getBoundingClientRect().width > 0,
          hint: getComputedStyle(document.querySelector(".pg-search-kbd")).display !== "none",
        }))
        eq(shell.scroll, 0, `${width}: sideways scroll`)
        eq(shell.search, true, `${width}: search shown`)
        // The shortcut hint goes at 48rem, the menu triggers at 45rem; search still reaches every page.
        eq(shell.hint, width > 768, `${width}: shortcut hint shown`)
        eq(shell.menu, width > 720, `${width}: menu triggers shown`)
      }
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("no Get started or Docs page scrolls sideways on a phone", async () => {
    try {
      for (const width of [320, 390, 720]) {
        await page.setViewportSize({ width, height: 900 })
        for (const [slug, { title }] of docsGroups.slice(0, 2).flatMap(({ entries }) => Object.entries(entries))) {
          await page.goto(`${baseUrl}/#${slug}`)
          await page.waitForSelector(`.pg-main > h2:text-is("${title}")`)
          await page.waitForTimeout(150)
          const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          eq(scroll, 0, `#${slug} at ${width}: sideways scroll`)
        }
      }
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("the Introduction card counts the components registry.json ships", async () => {
    const { components } = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"))
    await page.goto(`${baseUrl}/#introduction`)
    await page.waitForSelector('.pg-main > h2:text-is("Introduction")')
    eq(await page.locator(".pg-main .card-description").first().textContent(), `${Object.keys(components).length} components, zero deps`)
  })

  await test("the Components menu's counts add up to the components registry.json ships", async () => {
    const { components } = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"))
    await page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Components" }).focus()
    await page.keyboard.press("ArrowDown")
    const links = page.locator('.pg-topnav .navigation-menu-content[data-state="open"] .pg-menu-link')
    await links.first().waitFor()
    const counts = await links.evaluateAll((els) => els.map((el) => Number(el.querySelector(".pg-menu-link-count").textContent)))
    eq(counts.reduce((sum, count) => sum + count, 0), Object.keys(components).length, "components counted")
    await page.keyboard.press("Escape")
  })

  await test("the Agents page shows the rules block the README carries", async () => {
    await page.goto(`${baseUrl}/#agents`)
    await page.waitForSelector('.pg-main > h2:text-is("Agents")')
    const rules = await page.locator('.pg-main code[data-language="markdown"]').textContent()
    eq(rules.startsWith("## UI components (vanillin)"), true, "precondition: the block is the rules")
    const block = page.locator(".pg-main .pg-code-pre", { has: page.locator('code[data-language="markdown"]') })
    eq(await block.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "the rules wrap inside their block")
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
    eq(readme.includes(`\n${rules}\n`), true, "README holds the same block")
  })

  await test("on a phone the sidebar is a sheet behind a menu button, and its links open their page at the top", async () => {
    const shown = () =>
      page.evaluate(() => ({
        sidebar: document.querySelector(".pg-sidebar").getClientRects().length > 0,
        trigger: document.querySelector('[data-pg="nav-trigger"]') !== null,
      }))
    const sheet = page.locator('[data-pg="nav-sheet"]')
    await page.goto("about:blank")
    // Loaded first, so the page is tall enough to take a wrongly restored offset.
    await page.goto(`${baseUrl}/#theming`)
    await page.waitForSelector('.pg-main > h2:text-is("Theming")')
    await page.goto(`${baseUrl}/#introduction`)
    await page.waitForSelector('.pg-main > h2:text-is("Introduction")')
    try {
      await page.setViewportSize({ width: 721, height: 900 })
      await page.waitForTimeout(100)
      eq(JSON.stringify(await shown()), JSON.stringify({ sidebar: true, trigger: false }), "721")
      await page.setViewportSize({ width: 720, height: 900 })
      await page.locator('[data-pg="nav-trigger"]').waitFor()
      eq(JSON.stringify(await shown()), JSON.stringify({ sidebar: false, trigger: true }), "720")

      await page.setViewportSize({ width: 390, height: 900 })
      await page.evaluate(() => window.scrollTo({ top: 800, behavior: "instant" }))
      eq(await page.evaluate(() => scrollY), 800, "precondition: scrolled down")
      await page.locator('[data-pg="nav-trigger"]').click()
      eq(await sheet.locator('.pg-nav-link[data-active="true"]').textContent(), "Introduction")
      await sheet.locator('a[href="#theming"]').click()
      await page.waitForSelector('.pg-main > h2:text-is("Theming")')
      await sheet.waitFor({ state: "detached" })
      await page.waitForTimeout(100)
      eq(await page.evaluate(() => scrollY), 0, "the new page opens at the top")
      eq(await page.evaluate(() => document.activeElement.dataset.pg), "nav-trigger", "focus returns to the button")

      await page.locator('[data-pg="nav-trigger"]').click()
      await sheet.waitFor()
      await page.setViewportSize({ width: 721, height: 900 })
      await sheet.waitFor({ state: "detached" })
      eq(await page.evaluate(() => document.body.style.position), "", "widening past the breakpoint with the sheet open unlocks the page")
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("a page opened from the command palette starts at the top", async () => {
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#theming`)
    await page.waitForSelector('.pg-main > h2:text-is("Theming")')
    await page.goto(`${baseUrl}/#introduction`)
    await page.waitForSelector('.pg-main > h2:text-is("Introduction")')
    await page.evaluate(() => window.scrollTo({ top: 800, behavior: "instant" }))
    eq(await page.evaluate(() => scrollY), 800, "precondition: scrolled down")
    await page.locator('[data-pg="search-trigger"]').click()
    await page.locator('[data-pg="cmd-palette-input"]').fill("Theming")
    await page.keyboard.press("Enter")
    await page.waitForSelector('.pg-main > h2:text-is("Theming")')
    await page.locator('[data-pg="cmd-palette"]').waitFor({ state: "detached" })
    await page.waitForTimeout(100)
    eq(await page.evaluate(() => scrollY), 0)
  })

  await test("the command palette fills its dialog edge to edge", async () => {
    await page.goto("about:blank")
    await openRoute(page, baseUrl, "button")
    const palette = page.locator('[data-pg="cmd-palette"]')
    await page.locator('[data-pg="search-trigger"]').click()
    await palette.waitFor()
    try {
      eq(await palette.evaluate((el) => getComputedStyle(el).padding), "0px")
    } finally {
      await page.keyboard.press("Escape")
      await palette.waitFor({ state: "detached" })
    }
  })

  await test("the navigation sheet keeps its width and slide on a page that loads dialog styles after it", async () => {
    const sheet = page.locator('[data-pg="nav-sheet"]')
    await page.goto("about:blank")
    await page.setViewportSize({ width: 390, height: 900 })
    try {
      await openRoute(page, baseUrl, "alert-dialog")
      await page.locator('[data-pg="nav-trigger"]').click()
      await sheet.waitFor()
      const look = await sheet.evaluate((el) => {
        const { width, animationName, padding } = getComputedStyle(el)
        return [width, animationName, padding].join(" ")
      })
      eq(look, "320px pg-nav-sheet-in 0px")
    } finally {
      await page.keyboard.press("Escape")
      await sheet.waitFor({ state: "detached" })
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("on a phone the navigation sheet leaves the palette and the kit's own sheets as they were", async () => {
    const look = (el) => {
      const { width, animationName, padding } = getComputedStyle(el)
      return [width, animationName, padding].join(" ")
    }
    const palette = page.locator('[data-pg="cmd-palette"]')
    await page.goto("about:blank")
    await page.setViewportSize({ width: 390, height: 900 })
    try {
      await openRoute(page, baseUrl, "button")
      await page.locator('[data-pg="nav-trigger"]').waitFor()
      await page.locator('[data-pg="search-trigger"]').click()
      await palette.waitFor()
      eq((await palette.evaluate(look)).split(" ").at(-1), "0px", "palette padding")
      await page.keyboard.press("Escape")
      await palette.waitFor({ state: "detached" })

      // Drawer's stylesheet brings its own copy of dialog.css, which outranks a sheet.css loaded before it.
      await openRoute(page, baseUrl, "drawer")
      await openRoute(page, baseUrl, "sheet")
      await page.locator('button:has-text("Open right")').click()
      const sheet = page.locator('.sheet[data-state="open"]')
      await sheet.waitFor()
      eq(await sheet.evaluate(look), "320px sheet-in-right 24px")
    } finally {
      await page.goto("about:blank")
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("the content box stays within 40rem at the phone breakpoint", async () => {
    await openRoute(page, baseUrl, "input")
    try {
      await page.setViewportSize({ width: 720, height: 900 })
      await page.waitForTimeout(150)
      const content = await page.locator(".pg-main").evaluate((el) => {
        const cs = getComputedStyle(el)
        return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      })
      eq(content <= 640, true, `content box is ${content}px`)
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  // CI's Linux fonts set the same words wider than macOS's do, so a bar that
  // fits only on narrow metrics passes here and scrolls sideways there.
  // Letter-spacing widens every face alike, so this fails on any platform.
  await test("the shell does not scroll sideways from 390px up when its text runs wider", async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
    await page.addStyleTag({ content: "* { letter-spacing: 0.06em !important; }" })
    try {
      for (const width of [390, 720, 721, 768, 769, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(150)
        const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        eq(scroll, 0, `${width}: sideways scroll with wide text`)
      }
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("rail TOC tracks scroll position", async () => {
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector(".pg-section > h3")
    await page.waitForSelector('[data-pg="rail"]')
    const lastLink = page.locator(".pg-rail-link").last()
    const lastText = await lastLink.textContent()
    await page.evaluate((text) => {
      const links = document.querySelectorAll(".pg-rail-link")
      for (const link of links) {
        if (link.textContent === text) {
          const id = link.getAttribute("href").slice(1)
          document.getElementById(id)?.scrollIntoView({ behavior: "instant" })
          break
        }
      }
    }, lastText)
    await page.waitForFunction(
      (text) => document.querySelector('.pg-rail-link[data-active="true"]')?.textContent === text,
      lastText,
      { timeout: 5000 }
    )
  })

  await test("repeated heading text gets a suffixed id, and its rail link scrolls to it", async () => {
    await page.goto(`${baseUrl}/#use-form`)
    await page.waitForSelector('.pg-main > h2:text-is("useForm")')
    await page.waitForFunction(
      () => [...document.querySelectorAll(".pg-rail-link")].filter((a) => a.textContent === "useFieldArray").length === 2
    )
    const all = await page.evaluate(() =>
      [...document.querySelectorAll(".pg-section > h3")].map((h) => ({ id: h.id, text: h.textContent.trim() }))
    )
    const repeated = all.filter((h) => h.text === "useFieldArray")
    eq(repeated.length, 2, "precondition: #use-form has two useFieldArray headings")
    eq(new Set(all.map((h) => h.id)).size, all.length, `duplicate ids: ${all.map((h) => h.id).join(" ")}`)
    eq(repeated.map((h) => h.id).join(" "), "usefieldarray usefieldarray-2")

    const links = page.locator(".pg-rail-link", { hasText: "useFieldArray" })
    eq(await links.count(), 2)
    eq(await links.nth(1).getAttribute("href"), `#${repeated[1].id}`)

    const tops = () =>
      page.evaluate(
        (ids) => ids.map((id) => document.getElementById(id).getBoundingClientRect().top),
        repeated.map((h) => h.id)
      )
    await page.evaluate(() => window.scrollTo(0, 0))
    const [, secondBefore] = await tops()
    const viewport = await page.evaluate(() => window.innerHeight)
    eq(secondBefore > viewport, true, `precondition: second section already in view, top ${secondBefore}`)

    await links.nth(1).click()
    await page.waitForFunction(
      (id) => {
        const top = document.getElementById(id).getBoundingClientRect().top
        return top >= 0 && top < window.innerHeight / 3
      },
      repeated[1].id,
      { timeout: 5000 }
    )
    const [first] = await tops()
    eq(first < 0, true, `expected the first useFieldArray section scrolled past, top ${first}`)

    // A shared id lights both links and leaves the second section unobserved.
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll(".pg-rail-link")].filter((a) => a.textContent === "useFieldArray")[1]
          ?.dataset.active === "true"
    )
    eq(await links.nth(0).getAttribute("data-active"), "false", "the first useFieldArray link is not active")
  })

  await test("a heading whose id repeats an earlier heading's is renamed on the next derive", async () => {
    await page.goto(`${baseUrl}/#use-form`)
    await page.waitForSelector('.pg-main > h2:text-is("useForm")')
    const ids = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".pg-section > h3")]
          .filter((h) => h.textContent.trim() === "useFieldArray")
          .map((h) => h.id)
          .join(" ")
      )
    await page.waitForFunction(
      () => document.querySelector('.pg-section > h3[id="usefieldarray-2"]') !== null
    )
    eq(await ids(), "usefieldarray usefieldarray-2", "precondition: derived ids")

    await page.evaluate(() => {
      const [, second] = [...document.querySelectorAll(".pg-section > h3")].filter(
        (h) => h.textContent.trim() === "useFieldArray"
      )
      second.id = "usefieldarray"
    })
    eq(await ids(), "usefieldarray usefieldarray", "precondition: the second heading now repeats the first id")

    // An id change is an attribute mutation, which the derive's observer ignores; a child change re-runs it.
    await page.evaluate(() => {
      const probe = document.querySelector(".pg-main").appendChild(document.createElement("div"))
      probe.remove()
    })
    await page.waitForFunction(
      () => document.querySelector('.pg-section > h3[id="usefieldarray-2"]') !== null
    )
    eq(await ids(), "usefieldarray usefieldarray-2")
  })

  await test("unique heading text keeps its plain slug", async () => {
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector('.pg-main > h2:text-is("Checkbox")')
    await page.waitForSelector('[data-pg="rail"]')
    const all = await page.evaluate(() =>
      [...document.querySelectorAll(".pg-section > h3")].map((h) => ({ id: h.id, text: h.textContent.trim() }))
    )
    eq(new Set(all.map((h) => h.text)).size, all.length, "precondition: #checkbox heading texts are unique")
    for (const { id, text } of all) {
      const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
      eq(id, slug, `"${text}"`)
    }
  })

  await test("rail resizes by dragging the handle", async () => {
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector(".pg-section > h3")
    await page.waitForSelector('[data-pg="rail"]')
    const rail = page.locator('[data-pg="rail"]')
    const before = (await rail.boundingBox()).width
    const handle = await page.locator('[data-pg="rail-handle"]').boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 60, y)
    await page.mouse.up()
    const after = (await rail.boundingBox()).width
    eq(after > before, true, `expected rail to grow, ${before} → ${after}`)
    await page.evaluate(() => localStorage.removeItem("pg-rail-width"))
  })

  await test("content column clears both side menus by the gutter", async () => {
    const gutters = async () => page.evaluate(() => {
      const main = document.querySelector(".pg-main")
      const cs = getComputedStyle(main)
      const box = main.getBoundingClientRect()
      const sidebar = document.querySelector(".pg-sidebar").getBoundingClientRect()
      // The rail stays in the DOM below 72rem — CSS hides it, so read display.
      const el = document.querySelector(".pg-rail")
      const rail = el && getComputedStyle(el).display !== "none" ? el : null
      return {
        left: box.left + parseFloat(cs.paddingLeft) - sidebar.right,
        right: rail ? rail.getBoundingClientRect().left - (box.right - parseFloat(cs.paddingRight)) : null,
      }
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector('[data-pg="rail"]')
    const wide = await gutters()
    eq(wide.left >= 80, true, `expected >=80px before the sidebar, got ${wide.left}`)
    eq(wide.right >= 80, true, `expected >=80px before the rail, got ${wide.right}`)

    // Below 72rem the rail is gone and the gutter steps down, but the column
    // must still clear the sidebar rather than butting against it.
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto(`${baseUrl}/#checkbox`)
    await page.waitForSelector(".pg-section > h3")
    const narrow = await gutters()
    eq(narrow.right, null, "expected the rail to be dropped below 72rem")
    eq(narrow.left >= 40, true, `expected >=40px before the sidebar, got ${narrow.left}`)

    await page.setViewportSize({ width: 1280, height: 720 })
  })

  await test("flow text and blocks end on the same right edge of the column", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    try {
      await openRoute(page, baseUrl, "data-table")
      const edges = await page.evaluate(() => {
        const main = document.querySelector(".pg-main")
        const right = (el) => Math.round(el.getBoundingClientRect().right)
        // A paragraph long enough to wrap, or its box says nothing about its measure.
        const prose = [...document.querySelectorAll(".pg-section > p")].find((p) => p.getClientRects().length && p.offsetHeight > 2 * parseFloat(getComputedStyle(p).lineHeight))
        return {
          column: Math.round(main.getBoundingClientRect().right - parseFloat(getComputedStyle(main).paddingRight)),
          prose: right(prose),
          preview: right(document.querySelector(".pg-section > .pg-preview")),
        }
      })
      eq(edges.preview, edges.column, "preview reaches the column edge")
      eq(edges.prose, edges.column, "wrapped paragraph reaches the column edge")
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("an API table shows all four columns without scrolling sideways", async () => {
    await openRoute(page, baseUrl, "button")
    const table = await page.locator(".pg-api-ref .table-container").first().evaluate((el) => ({
      hidden: el.scrollWidth - el.clientWidth,
      // The union type is wider than its cell on one line, so it only fits wrapped.
      typeLines: Math.round(el.querySelector(".pg-api-type").getClientRects().length),
    }))
    eq(table.typeLines > 1, true, "the variant union wraps")
    eq(table.hidden, 0, "no column is scrolled out of view")
  })

  await test("a table demo fills its preview", async () => {
    await openRoute(page, baseUrl, "data-table")
    const widths = await page.evaluate(() => {
      const measure = (content) => {
        const cs = getComputedStyle(content)
        return {
          justify: cs.justifyContent,
          inner: Math.round(content.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
          table: Math.round(content.querySelector(".table-container").getBoundingClientRect().width),
        }
      }
      const section = [...document.querySelectorAll(".pg-section")].find((s) => s.querySelector("h3")?.textContent === "Column visibility")
      return {
        ltr: measure(section.querySelector(".pg-preview-content")),
        // DirectionProvider puts a display: contents box between the preview and the demo.
        rtl: measure(document.querySelector('[data-pg="dt-row-actions-rtl"]').closest(".pg-preview-content")),
      }
    })
    for (const [dir, { justify, inner, table }] of Object.entries(widths)) {
      eq(justify, "center", `${dir}: the preview still centers its children`)
      eq(table, inner, `${dir}: table container spans the preview`)
    }
  })

  await test("a docs heading sits closer to what it introduces than to what precedes it", async () => {
    await page.goto(`${baseUrl}/#installation`)
    await page.waitForSelector('.pg-main > h2:text-is("Installation")')
    const gaps = await page.evaluate(() => {
      const h3 = document.querySelectorAll(".pg-main > h3")[1]
      const box = (el) => el.getBoundingClientRect()
      return {
        above: Math.round(box(h3).top - box(h3.previousElementSibling).bottom),
        below: Math.round(box(h3.nextElementSibling).top - box(h3).bottom),
      }
    })
    eq(gaps.above, 32, "section gap above the heading")
    eq(gaps.below, 12, "tight gap below the heading")
  })

  await test("a link in flow text takes the site accent and keeps its underline", async () => {
    // A goto to the current URL reloads in WebKit, after the wait below has matched the old document.
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#installation`)
    await page.waitForSelector('.pg-main > h2:text-is("Installation")')
    const link = await page.locator(".pg-main > p a").first().evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--pg-accent)"
      document.body.append(probe)
      const accent = getComputedStyle(probe).color
      probe.remove()
      const cs = getComputedStyle(el)
      return { accent, color: cs.color, underline: cs.textDecorationLine }
    })
    eq(link.color, link.accent)
    eq(link.underline, "underline")
  })

  await test("stacked previews keep a gap between their frames", async () => {
    await openRoute(page, baseUrl, "password-input")
    const gap = await page.evaluate(() => {
      const second = document.querySelector(".pg-preview + .pg-preview")
      return Math.round(second.getBoundingClientRect().top - second.previousElementSibling.getBoundingClientRect().bottom)
    })
    eq(gap, 12)
  })

  await test("the form-fields page does not scroll sideways on a phone", async () => {
    await openRoute(page, baseUrl, "form-fields")
    try {
      await page.setViewportSize({ width: 390, height: 900 })
      await page.waitForTimeout(150)
      const source = await page.locator('[data-pg="ff-source-hand"]').evaluate((el) => el.scrollWidth - el.clientWidth)
      eq(source > 0, true, "the hand-wired source is wider than the phone column")
      eq(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "sideways scroll")
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("every site entry declares an icon that the dev server serves", async () => {
    for (const entry of ["/", "/console.html", "/order.html"]) {
      const html = await (await page.request.get(`${baseUrl}${entry}`)).text()
      const href = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1]
      eq(typeof href, "string", `${entry} declares an icon`)
      const icon = await page.request.get(new URL(href, `${baseUrl}${entry}`).href)
      eq(icon.status(), 200, `${entry} icon ${href} status`)
      eq(icon.headers()["content-type"]?.startsWith("image/svg+xml"), true, `${entry} icon is an SVG`)
    }
  })

  const inFreshContext = async (fn) => {
    const context = await page.context().browser().newContext()
    try {
      await fn(await context.newPage())
    } finally {
      await context.close()
    }
  }

  await test("a page that fails to load leaves a retry panel inside the working shell", async () => {
    await inFreshContext(async (fresh) => {
      const failed = /\/pages\/kbd\.jsx/
      await fresh.route(failed, (route) => route.abort())
      await openRoute(fresh, baseUrl, "button")
      const panel = fresh.locator(".pg-main .error-boundary")
      eq(await panel.count(), 0, "no panel while pages load")

      await fresh.evaluate(() => { location.hash = "kbd" })
      await panel.waitFor()
      eq(await panel.getAttribute("role"), "alert")
      eq(await fresh.locator('[data-pg="logo"]').isVisible(), true, "the top bar still renders")
      eq(await fresh.locator('.pg-nav-link[data-active="true"]').textContent(), "Kbd")

      await fresh.click('.pg-nav a[href="#installation"]')
      await fresh.waitForSelector('.pg-main > h2:text-is("Installation")')
      eq(await panel.count(), 0, "leaving the failed page clears the panel")

      // React.lazy keeps the rejected import, so only a new document can load the page.
      await fresh.unroute(failed)
      await fresh.evaluate(() => { location.hash = "kbd" })
      await panel.waitFor()
      await panel.locator(".error-boundary-retry").click()
      await fresh.waitForSelector('.pg-main > h2:text-is("Kbd")')
      eq(await panel.count(), 0, "Try again reloads the page")
    })
  })

  await test("a fault in the shell itself leaves a retry panel, never an empty root", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      eq(await fresh.locator(".error-boundary").count(), 0, "the shell renders without the fault")

      await fresh.addInitScript(() => {
        const matchMedia = window.matchMedia.bind(window)
        // The top bar reads this query as it renders, outside the page's own boundary.
        window.matchMedia = (query) => {
          const list = matchMedia(query)
          if (query === "(max-width: 45rem)")
            Object.defineProperty(list, "matches", { get() { throw new Error("denied") } })
          return list
        }
      })
      await fresh.reload()
      await fresh.locator("#root > .error-boundary").waitFor()
      eq(await fresh.locator(".pg-topnav").count(), 0, "the shell is what failed")
      eq(await fresh.locator("#root .error-boundary-retry").isVisible(), true)
    })
  })

  await test("a stale chunk reloads the page once per build, then leaves recovery to the retry panel", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      const failChunk = () =>
        fresh.evaluate(() => {
          window.__staleDocument = true
          setTimeout(() => window.dispatchEvent(new Event("vite:preloadError")))
        })

      const reloaded = fresh.waitForEvent("load")
      await failChunk()
      await reloaded
      eq(await fresh.evaluate(() => window.__staleDocument), undefined, "the first failure loads a new document")

      await failChunk()
      await fresh.waitForTimeout(500)
      eq(await fresh.evaluate(() => window.__staleDocument), true, "a second failure on the same build reloads nothing")

      await fresh.evaluate(() => sessionStorage.setItem("pg-chunk-reload", "an-older-build"))
      const reloadedAgain = fresh.waitForEvent("load")
      await failChunk()
      await reloadedAgain
      eq(await fresh.evaluate(() => window.__staleDocument), undefined, "a failure on a newer build reloads again")
    })
  })

  await test("a chunk that fails slowly on every load still reloads the page only once", async () => {
    await inFreshContext(async (fresh) => {
      await fresh.addInitScript(() => {
        addEventListener("load", () =>
          setTimeout(() => window.dispatchEvent(new Event("vite:preloadError")), 11_000))
      })
      let loads = 0
      fresh.on("load", () => loads++)
      await openRoute(fresh, baseUrl, "button")
      await fresh.waitForTimeout(30_000)
      eq(loads, 2, "the first load plus one reload")
    })
  })

  await test("a chunk that fails while offline keeps the shell on screen", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      const logo = fresh.locator('[data-pg="logo"]')
      eq(await logo.isVisible(), true, "the shell renders while online")
      await fresh.context().setOffline(true)
      await fresh.evaluate(() => {
        setTimeout(() => window.dispatchEvent(new Event("vite:preloadError")))
      })
      await fresh.waitForTimeout(1000)
      eq(await logo.isVisible(), true, "the shell survives an offline chunk failure")
    })
  })

  const dragHandle = async (target, name, dx, { release = true } = {}) => {
    const handle = await target.locator(`[data-pg="${name}"]`).boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await target.mouse.move(x, y)
    await target.mouse.down()
    await target.mouse.move(x + dx, y, { steps: 3 })
    if (release) await target.mouse.up()
  }
  const widthOf = async (target, selector) => (await target.locator(selector).boundingBox()).width
  const RAILS = [
    { name: "sidebar-handle", panel: ".pg-sidebar", key: "pg-sidebar-width", min: 180, max: 400, initial: 230, grow: 1 },
    { name: "rail-handle", panel: '[data-pg="rail"]', key: "pg-rail-width", min: 160, max: 360, initial: 220, grow: -1 },
  ]
  const isDark = (target) => target.evaluate(() => document.documentElement.classList.contains("dark"))

  await test("a docs page renders with storage blocked, and its rails and dark mode still work", async () => {
    await inFreshContext(async (fresh) => {
      await fresh.addInitScript(() => {
        for (const name of ["localStorage", "sessionStorage"])
          Object.defineProperty(window, name, {
            get() {
              throw new DOMException("denied", "SecurityError")
            },
          })
      })
      await openRoute(fresh, baseUrl, "button")
      eq(await fresh.locator(".error-boundary").count(), 0, "no error panel")
      await fresh.locator('[data-pg="rail"]').waitFor()
      for (const { name, panel, initial, grow } of RAILS) {
        eq(await widthOf(fresh, panel), initial, `${name}: starts at its default`)
        await dragHandle(fresh, name, grow * 50)
        near(await widthOf(fresh, panel), initial + 50, 1, `${name}: follows the drag`)
      }
      const before = await isDark(fresh)
      await fresh.click(".pg-theme-toggle")
      eq(await isDark(fresh), !before, "the mode toggle still switches")
    })
  })

  await test("a canceled drag lets go of the rail", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      await fresh.locator('[data-pg="rail"]').waitFor()
      await fresh.evaluate(() =>
        window.addEventListener("pointerdown", (event) => { window.__pointerId = event.pointerId }, true))
      for (const { name, panel, initial, grow } of RAILS) {
        await dragHandle(fresh, name, grow * 40, { release: false })
        near(await widthOf(fresh, panel), initial + 40, 1, `${name}: precondition: the drag is live`)
        await fresh.evaluate(() =>
          window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: window.__pointerId })))
        const held = await widthOf(fresh, panel)
        await fresh.mouse.move(640, 400)
        eq(await widthOf(fresh, panel), held, `${name}: a move after the cancel resizes nothing`)
        eq(await fresh.evaluate(() => document.body.style.cursor), "", `${name}: the cursor is handed back`)
        await fresh.mouse.up()
      }
    })
  })

  await test("each rail resizes by keyboard, shows its focus and keeps its width through a reload", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      for (const { name, panel, key, min, max, initial, grow } of RAILS) {
        const handle = fresh.locator(`[data-pg="${name}"]`)
        await handle.waitFor()
        eq(await widthOf(fresh, panel), initial, `${name}: starts at its default`)
        eq(await fresh.evaluate((k) => localStorage.getItem(k), key), null, `${name}: an untouched width is not stored`)
        eq(await handle.evaluate((el) => getComputedStyle(el).touchAction), "none", `${name}: a touch drag is not a pan`)

        const [wider, narrower] = grow > 0 ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"]
        await handle.focus()
        await fresh.keyboard.press("Home")
        eq(await widthOf(fresh, panel), min, `${name}: Home`)
        await fresh.keyboard.press(wider)
        eq(await widthOf(fresh, panel), min + 10, `${name}: ${wider}`)
        await fresh.keyboard.press(narrower)
        eq(await widthOf(fresh, panel), min, `${name}: ${narrower}`)
        await fresh.keyboard.press("End")
        eq(await widthOf(fresh, panel), max, `${name}: End`)
        await fresh.keyboard.press(narrower)

        const ring = await handle.evaluate((el) => {
          const { outlineStyle, outlineWidth, backgroundColor } = getComputedStyle(el)
          return { outlineStyle, outlineWidth, backgroundColor }
        })
        eq(`${ring.outlineStyle} ${ring.outlineWidth}`, "solid 2px", `${name}: focus ring`)
        eq(ring.backgroundColor === "rgba(0, 0, 0, 0)", false, `${name}: the focused strip is filled`)

        await fresh.reload()
        await handle.waitFor()
        eq(await widthOf(fresh, panel), max - 10, `${name}: width after a reload`)
      }

      for (const bound of ["min", "max"]) {
        await fresh.evaluate(([rails, b]) => rails.forEach((r) => localStorage.setItem(r.key, r[b])), [RAILS, bound])
        await fresh.reload()
        await fresh.locator('[data-pg="rail"]').waitFor()
        for (const rail of RAILS) eq(await widthOf(fresh, rail.panel), rail[bound], `${rail.name}: a stored ${bound} holds`)
      }

      for (const bad of ["9999", "10", "wide", ""]) {
        await fresh.evaluate(([keys, value]) => keys.forEach((k) => localStorage.setItem(k, value)), [RAILS.map((r) => r.key), bad])
        await fresh.reload()
        await fresh.locator('[data-pg="rail"]').waitFor()
        for (const { name, panel, initial } of RAILS)
          eq(await widthOf(fresh, panel), initial, `${name}: a stored ${JSON.stringify(bad)} reads as the default`)
      }
    })
  })

  const recordFirstRender = (target) =>
    target.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!document.querySelector("#root > *")) return
        observer.disconnect()
        window.__darkAtFirstRender = document.documentElement.classList.contains("dark")
      }).observe(document, { childList: true, subtree: true })
    })
  const firstRenderDark = async (target) => {
    await target.waitForFunction(() => window.__darkAtFirstRender !== undefined)
    return target.evaluate(() => window.__darkAtFirstRender)
  }

  await test("a chosen mode holds from the first render after a reload, on the standalone pages too", async () => {
    await inFreshContext(async (fresh) => {
      await recordFirstRender(fresh)
      for (const [system, chosen] of [["light", true], ["dark", false]]) {
        await fresh.emulateMedia({ colorScheme: system })
        await openRoute(fresh, baseUrl, "button")
        await fresh.evaluate(() => localStorage.removeItem("pg-dark"))
        await fresh.reload()
        await openRoute(fresh, baseUrl, "button")
        eq(await firstRenderDark(fresh), !chosen, `precondition: ${system} system, nothing chosen`)
        await fresh.click(".pg-theme-toggle")
        eq(await isDark(fresh), chosen, "the toggle switched")

        await fresh.reload()
        await openRoute(fresh, baseUrl, "button")
        eq(await firstRenderDark(fresh), chosen, `${system} system: the choice after a reload`)
        for (const entry of ["console.html", "order.html"]) {
          await fresh.goto(`${baseUrl}/${entry}`)
          eq(await firstRenderDark(fresh), chosen, `${system} system: ${entry}`)
        }
      }
    })
  })

  await test("with no choice stored, or an unknown one, the site follows the system scheme", async () => {
    await inFreshContext(async (fresh) => {
      await recordFirstRender(fresh)
      await openRoute(fresh, baseUrl, "button")
      for (const stored of [null, "maybe", ""]) {
        for (const system of ["dark", "light"]) {
          await fresh.emulateMedia({ colorScheme: system })
          await fresh.evaluate((value) =>
            value === null ? localStorage.removeItem("pg-dark") : localStorage.setItem("pg-dark", value), stored)
          await fresh.reload()
          await openRoute(fresh, baseUrl, "button")
          eq(await firstRenderDark(fresh), system === "dark", `${JSON.stringify(stored)} stored, ${system} system`)
          eq(await fresh.evaluate(() => localStorage.getItem("pg-dark")), stored, "loading stores no choice")
        }
      }
    })
  })

  await test("the document title names the page", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      for (const [route, title] of [
        ["button", "Button · vanillin"],
        ["cli", "CLI · vanillin"],
        ["console", "Console demo · vanillin"],
        ["home", "vanillin"],
        ["order", "Order demo · vanillin"],
        ["video", "vanillin"],
        ["no-such-page", "vanillin"],
        ["constructor", "vanillin"],
      ]) {
        await fresh.evaluate((hash) => { location.hash = hash }, route)
        await fresh.waitForFunction((expected) => document.title === expected, title, { timeout: 5000 })
          .catch(async () => eq(await fresh.title(), title, `#${route}`))
      }
    })
  })

  await test("the console and order demos render without previous and next links", async () => {
    await inFreshContext(async (fresh) => {
      await openRoute(fresh, baseUrl, "button")
      const links = fresh.locator('[data-pg="page-prev"], [data-pg="page-next"]')
      eq(await links.count(), 2, "precondition: a docs page has both")
      for (const [route, demo] of [["console", ".pg-main--console .ck-console"], ["order", '.pg-main--order [data-pg="order"]']]) {
        await fresh.evaluate((hash) => { location.hash = hash }, route)
        await fresh.locator(demo).first().waitFor()
        eq(await links.count(), 0, `#${route}`)
      }
    })
  })
}

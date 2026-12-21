import { readFileSync } from "node:fs"

const SECTIONS = [".pg-sb", ".pg-ss", ".pg-sd", ".pg-sl"]

export default async function run({ page, baseUrl, test, eq, near }) {
  const { categories } = await import(new URL("../site/registry.js", import.meta.url))
  const { components } = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"))
  const total = Object.keys(components).length
  const indexed = categories.filter((c) => Object.keys(c.entries).some((slug) => slug in components))

  const openHome = async (width = 1440) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${baseUrl}/#home`)
    for (const section of SECTIONS) await page.locator(section).waitFor()
  }
  const openSearch = async () => {
    const field = page.locator('.pg-sb-stage .data-table-search-field[data-state="open"] input')
    if ((await field.count()) === 0) await page.locator(".pg-sb-stage").getByRole("button", { name: "Search services" }).click()
    await field.waitFor()
    return field
  }
  const settleFrames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

  await test("the hero, the agents section, the four showcases and the index run down the page in that order", async () => {
    await openHome()
    const headings = await page.evaluate(() =>
      [".pg-hd-circuit-hero h1", ".pg-ha h2", ".pg-sb h2", ".pg-ss h2", ".pg-sd h2", ".pg-sl h2", ".pg-hd-all h2"].map((selector) => {
        const el = document.querySelector(selector)
        return { text: el.innerText.replace(/\n/g, " "), top: el.getBoundingClientRect().top }
      }),
    )
    eq(
      headings.map((h) => h.text).join(" | "),
      `Components, wired into your repo. | Your agent can read every line | Plug in a part | Make it yours before you install it | One dataset. Every way to look at it. | Press a key | All ${total} components`,
    )
    for (let i = 1; i < headings.length; i++) {
      eq(headings[i].top > headings[i - 1].top, true, `"${headings[i].text}" at ${headings[i].top} sits below "${headings[i - 1].text}" at ${headings[i - 1].top}`)
    }
  })

  await test("one toaster serves the page, and a toast lands in it", async () => {
    eq(await page.locator(".toaster").count(), 1, "toasters")
    await page.locator(".pg-sl-key--live", { hasText: "Toast" }).click()
    await page.locator(".toaster .toast").first().waitFor()
    eq(await page.locator(".toast").count(), await page.locator(".toaster .toast").count(), "every toast sits in the one toaster")
  })

  await test("a launcher key does nothing while its section is off screen, and opens its layer once it is in view", async () => {
    await openHome()
    await page.evaluate(() => window.scrollTo(0, 0))
    await settleFrames()
    const below = await page.evaluate(() => document.querySelector(".pg-sl").getBoundingClientRect().top - innerHeight)
    eq(below > 0, true, `precondition: the launcher starts ${below}px below the fold`)
    await page.keyboard.press("k")
    await page.waitForTimeout(300)
    eq(await page.locator("dialog[open]").count(), 0, "dialogs open after k in the hero")

    await page.locator(".pg-sl-keyboard").scrollIntoViewIfNeeded()
    await settleFrames()
    await page.keyboard.press("k")
    const command = page.locator("dialog[open]", { has: page.getByPlaceholder("Type a command or search…") })
    await command.waitFor()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.querySelector("dialog[open]"))
  })

  await test("#home-1 no longer renders the hero", async () => {
    await page.goto(`${baseUrl}/#home-1`)
    await page.waitForFunction(() => document.querySelector("main.pg-main")?.textContent.includes("Not built yet."))
    eq(await page.locator(".pg-hd-circuit-hero").count(), 0)
  })

  await test("with the CPU slowed 4x where the engine can, the index heading holds its place while the sections load", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("about:blank")
    // Samples every frame from the first one, so the skeletons' first paint is
    // on record however fast the chunks arrive.
    const sampler = await page.addInitScript(() => {
      window.__indexTops = []
      const sample = () => {
        const heading = document.querySelector(".pg-hd-all h2")
        const skeletons = document.querySelectorAll(".pg-hd-skeleton").length
        if (heading) window.__indexTops.push({ top: heading.getBoundingClientRect().top + scrollY, skeletons })
        if (!(heading && skeletons === 0)) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    // Cached chunks arrive inside React's fallback throttle and the skeletons
    // never paint, so hold each section back, one after another, to put every
    // in-between state on screen. A section paints 300-360ms after its chunk on
    // Linux WebKit (React's 300ms reveal throttle plus the render), so a 400ms
    // step let the data and launcher reveals land in one commit.
    const held = /\/pages\/home\/showcase-(board|studio|data|launcher)\.jsx/
    const holdMs = { board: 400, studio: 1200, data: 2000, launcher: 2800 }
    const hold = async (route) => {
      await new Promise((resolve) => setTimeout(resolve, holdMs[route.request().url().match(held)[1]]))
      await route.continue()
    }
    let cdp = null
    try {
      // Only Chromium can slow its CPU. Elsewhere the held chunks still put
      // every in-between state on screen, at full speed.
      if (page.context().browser().browserType().name() === "chromium") {
        cdp = await page.context().newCDPSession(page)
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
      }
      await page.route(held, hold)
      await page.goto(`${baseUrl}/#home`)
      for (const section of SECTIONS) await page.locator(section).waitFor({ timeout: 30000 })
      await page.waitForTimeout(800)
      const { samples, settled } = await page.evaluate(() => ({
        samples: window.__indexTops,
        settled: document.querySelector(".pg-hd-all h2").getBoundingClientRect().top + scrollY,
      }))
      const withSkeletons = samples.filter((s) => s.skeletons > 0)
      eq(withSkeletons.length > 0, true, "precondition: a frame painted the skeletons")
      eq(withSkeletons[0].skeletons, 4, "skeletons in the first frame")
      eq(new Set(withSkeletons.map((s) => s.skeletons)).size, 4, "frames with 4, 3, 2 and 1 skeletons")
      const first = withSkeletons[0].top
      const worst = Math.max(...samples.map((s) => Math.abs(s.top - first)), Math.abs(settled - first))
      eq(worst < 8, true, `index heading moved up to ${worst.toFixed(1)}px from ${first.toFixed(1)}`)
    } finally {
      await cdp?.send("Emulation.setCPUThrottlingRate", { rate: 1 })
      await cdp?.detach()
      await page.unroute(held, hold)
      await sampler.dispose()
    }
  })

  await test("the index puts each category on one row at 1440 and stacks it at 390", async () => {
    await openHome()
    const wide = await page.evaluate(() => {
      const label = document.querySelector(".pg-hd-all-label").getBoundingClientRect()
      const list = document.querySelector(".pg-hd-all-cat ul").getBoundingClientRect()
      return { height: document.querySelector(".pg-hd-all").getBoundingClientRect().height, labelLeft: label.left, labelTop: label.top, listLeft: list.left, listTop: list.top }
    })
    eq(wide.height < 650, true, `index height ${wide.height}`)
    eq(wide.listLeft > wide.labelLeft + 100, true, `first list at ${wide.listLeft}, label at ${wide.labelLeft}`)
    eq(Math.abs(wide.listTop - wide.labelTop) < 1, true, `label top ${wide.labelTop}, first list top ${wide.listTop}`)

    // The category wrapper is display: contents; each heading must still be
    // followed by its own list.
    const tree = (await page.locator(".pg-hd-all-grid").ariaSnapshot()).split("\n").filter((line) => line.startsWith("- "))
    eq(
      tree.join("\n"),
      indexed.flatMap((c) => [`- heading "${c.label}" [level=3]`, "- list:"]).join("\n"),
    )

    await page.setViewportSize({ width: 390, height: 900 })
    await page.waitForTimeout(150)
    const narrow = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      past: [...document.querySelectorAll(".pg-hd-all a")].filter((a) => a.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((a) => a.textContent),
      misplaced: [...document.querySelectorAll(".pg-hd-all-cat")]
        .filter((cat) => cat.querySelector("h3").getBoundingClientRect().bottom > cat.querySelector("a").getBoundingClientRect().top)
        .map((cat) => cat.querySelector("h3").textContent),
    }))
    eq(narrow.past.join(", "), "", `links past the ${narrow.viewport}px viewport`)
    eq(narrow.misplaced.join(", "), "", "labels not above their first link")
  })

  await test("the board's table shows one No results row for a search that matches nothing, and its rows return", async () => {
    await openHome()
    const search = await openSearch()
    const rowCount = () => page.locator(".pg-sb-stage tbody tr").count()
    const before = await rowCount()
    eq(before > 1, true, "precondition: rows shown")
    await search.fill("zzzz")
    await page.locator(".pg-sb-stage tbody tr", { hasText: "No results." }).waitFor()
    eq(await rowCount(), 1, "rows for no match")
    await search.fill("")
    await page.waitForFunction((count) => document.querySelectorAll(".pg-sb-stage tbody tr").length === count, before)
  })

  await test("the board's table puts aria-sort on its primary sort column only", async () => {
    await openHome()
    const sort = page.locator(".pg-sb-stage .data-table-sort-btn")
    await sort.nth(0).click()
    await sort.nth(1).click({ modifiers: ["Shift"] })
    await page.locator('.pg-sb-stage .data-table-sort-btn[aria-label*="sort 2"]').waitFor()
    const marks = await page
      .locator(".pg-sb-stage .table-head")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-sort")))
    eq(JSON.stringify(marks), JSON.stringify([null, "ascending", null, null, null, null]))
  })

  await test("the board's table paints search matches in its body and pages twelve rows five at a time", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    eq(await stage.locator(".data-table-page-size").textContent(), "1 / 3 · 5 rows", "pages before a search")
    await (await openSearch()).fill("us-west")
    await page.waitForFunction(() => document.querySelectorAll(".pg-sb-stage tbody tr[data-id]").length === 3)
    eq(await stage.locator(".data-table-page-size").textContent(), "1 / 1 · 5 rows", "pages after a search")
    const painted = await page.evaluate(() => [...CSS.highlights.get("vanillin-table-search")].map((r) => r.toString()))
    eq(JSON.stringify(painted), JSON.stringify(["us-west", "us-west", "us-west"]))
    await (await openSearch()).fill("")
    await page.waitForFunction(() => document.querySelectorAll(".pg-sb-stage tbody tr[data-id]").length === 5)
  })

  await test("the board's table opens a row's details from its chevron and from its right-click menu", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    eq(await stage.locator("tr.pg-sb-dt-detail").count(), 0, "precondition: no details open")
    const rows = stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)")
    await rows.nth(0).locator(".pg-sb-dt-expand").click()
    await stage.locator("tr.pg-sb-dt-detail").first().waitFor()
    await rows.nth(1).click({ button: "right" })
    const menu = page.locator('[role="menu"]:popover-open')
    await menu.getByRole("menuitem").first().waitFor()
    const items = await menu.getByRole("menuitem").allTextContents()
    eq(`${items[0]} … ${items.at(-1)}`, "Show details … Remove", "context menu items")
    await menu.getByRole("menuitem", { name: "Show details" }).click()
    await page.waitForFunction(() => document.querySelectorAll(".pg-sb-stage tr.pg-sb-dt-detail").length === 2)
  })

  await test("right-clicking the board table's No results row opens no menu", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    await (await openSearch()).fill("zzzz")
    const empty = stage.locator("tbody tr", { hasText: "No results." })
    await empty.waitFor()
    await stage.locator("tbody tr[data-id]").first().waitFor({ state: "detached" })
    await stage.locator("tbody tr").first().evaluate((tr) => tr.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })))
    await stage.locator("tbody tr").first().evaluate(async (tr) => {
      const init = { bubbles: true, cancelable: true, pointerId: 8, pointerType: "touch", isPrimary: true, clientX: 10, clientY: 10 }
      tr.dispatchEvent(new PointerEvent("pointerdown", init))
      await new Promise((resolve) => setTimeout(resolve, 800))
      window.dispatchEvent(new PointerEvent("pointerup", init))
    })
    await settleFrames()
    eq(await page.locator('[role="menu"]:popover-open').count(), 0, "open menus")
    await (await openSearch()).fill("")
    await page.waitForFunction(() => document.querySelectorAll(".pg-sb-stage tbody tr[data-id]:not(.pg-sb-dt-detail)").length === 5)
  })

  await test("Expand opens this page's rows and keeps rows opened on another page", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    const rows = stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)")
    await rows.first().waitFor()
    const first = await rows.first().getAttribute("data-id")
    if (await stage.locator(`tr.pg-sb-dt-detail[data-id="${first}"]`).count() === 0) await rows.first().locator(".pg-sb-dt-expand").click()
    await stage.getByRole("button", { name: "Next page" }).click()
    await page.waitForFunction((id) => !document.querySelector(`.pg-sb-stage tbody tr[data-id="${id}"]`), first)
    await stage.getByRole("button", { name: "Expand" }).click()
    await page.waitForFunction(() => document.querySelectorAll(".pg-sb-stage tr.pg-sb-dt-detail").length === document.querySelectorAll(".pg-sb-stage tbody tr[data-id]:not(.pg-sb-dt-detail)").length)
    await stage.getByRole("button", { name: "Previous page" }).click()
    await stage.locator(`tr.pg-sb-dt-detail[data-id="${first}"]`).waitFor()
  })

  await test("the board table's row actions mark and remove a row, Columns hides a column, the Status filter narrows rows and Collapse closes details", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    const rows = stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)")
    await rows.first().waitFor()
    const id = await rows.first().getAttribute("data-id")
    const badge = () => stage.locator(`tbody tr[data-id="${id}"]:not(.pg-sb-dt-detail) .badge`).textContent()
    const status = await badge()
    const menu = page.locator('[role="menu"]:popover-open')
    await stage.getByRole("button", { name: `Actions for ${id}` }).click()
    await menu.getByRole("menuitem", { name: status === "Healthy" ? "Mark degraded" : "Mark healthy" }).click()
    await page.waitForFunction(([id, was]) => document.querySelector(`.pg-sb-stage tbody tr[data-id="${id}"] .badge`)?.textContent !== was, [id, status])
    eq(await badge(), status === "Healthy" ? "Degraded" : "Healthy", "status after Mark")
    await stage.getByRole("button", { name: `Actions for ${id}` }).click()
    await menu.getByRole("menuitem", { name: "Remove" }).click()
    await stage.locator(`tbody tr[data-id="${id}"]`).first().waitFor({ state: "detached" })

    await stage.getByRole("button", { name: "Expand" }).click()
    await stage.locator("tr.pg-sb-dt-detail").first().waitFor()
    await stage.getByRole("button", { name: "Columns" }).click()
    await menu.getByRole("menuitemcheckbox", { name: "Region" }).click()
    await page.keyboard.press("Escape")
    await stage.locator("th", { hasText: "Region" }).waitFor({ state: "detached" })
    const heads = await stage.locator("thead th").count()
    eq(await stage.locator("tr.pg-sb-dt-detail td").first().getAttribute("colspan"), String(heads), "detail colSpan after hiding Region")
    await stage.getByRole("button", { name: "Columns" }).click()
    await menu.getByRole("menuitemcheckbox", { name: "Region" }).click()
    await page.keyboard.press("Escape")
    await stage.locator("th", { hasText: "Region" }).waitFor()

    await stage.getByRole("button", { name: "Collapse" }).click()
    await stage.locator("tr.pg-sb-dt-detail").first().waitFor({ state: "detached" })

    await stage.getByRole("button", { name: /^Filter by Status/ }).click()
    await page.getByRole("option", { name: /Degraded/ }).click()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => [...document.querySelectorAll(".pg-sb-stage tbody .badge")].every((b) => b.textContent === "Degraded"))
    eq((await rows.count()) > 0, true, "rows after filtering to Degraded")
    const filter = stage.locator(".data-table-facet-trigger")
    eq(await filter.getAttribute("aria-label"), "Filter by Status: Degraded", "the icon's name says what is picked")
    eq(await filter.locator(".data-table-facet-dot").isVisible(), true, "and a dot marks it")
    await stage.getByRole("button", { name: /^Filter by Status/ }).click()
    await page.getByRole("option", { name: /Degraded/ }).click()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => [...document.querySelectorAll(".pg-sb-stage tbody .badge")].some((b) => b.textContent !== "Degraded"))
  })

  await test("the board's table keeps its icons on one row and its pager on one line at every width, and the open search covers neither edge nor icon", async () => {
    const measure = () =>
      page.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height } }
        const table = document.querySelector(".pg-sb-dt")
        const input = table.querySelector(".data-table-search-field input")
        const text = document.createElement("canvas").getContext("2d")
        if (input) text.font = getComputedStyle(input).font
        const pad = input && getComputedStyle(input)
        return {
          toolbar: box(table.querySelector(".data-table-toolbar")),
          icons: [...table.querySelectorAll(".data-table-toolbar .data-table-tool")].map(box),
          field: input && box(table.querySelector(".data-table-search-field")),
          placeholder: input && text.measureText(input.placeholder).width,
          room: input && input.getBoundingClientRect().width - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) - 2 * parseFloat(pad.borderLeftWidth),
          pager: box(table.querySelector(".data-table-pagination")),
          nav: [...table.querySelectorAll(".data-table-page-nav button")].map(box),
          navWidths: [...table.querySelectorAll(".data-table-page-nav button")].map((el) => el.scrollWidth - el.clientWidth),
        }
      })
    try {
      for (const width of [320, 390, 768, 1440]) {
        await openHome(width)
        await page.locator('.pg-sb-chip[aria-controls]', { hasText: "<DataTable />" }).click()
        await page.locator(".pg-sb-dt").waitFor()
        const closed = await measure()
        eq(closed.field, null, `${width}: precondition: the search is closed`)
        eq(closed.icons.length, 4, `${width}: icons`)
        eq(new Set(closed.icons.map((b) => Math.round(b.top))).size, 1, `${width}: one row of icons`)
        eq(closed.icons.every((b) => b.left >= closed.toolbar.left - 0.5 && b.right <= closed.toolbar.right + 0.5), true, `${width}: icons inside the toolbar`)
        near(closed.icons.at(-1).right, closed.toolbar.right, 0.6, `${width}: aligned to the inline end`)
        eq(new Set(closed.nav.map((b) => Math.round(b.top + b.height / 2))).size, 1, `${width}: one line of page controls`)
        eq(closed.pager.height <= 49, true, `${width}: the pager is ${closed.pager.height}px tall, its padding included`)
        eq(closed.nav.at(-1).right <= closed.pager.right + 0.5 && closed.nav[0].left >= closed.pager.left, true, `${width}: controls inside the pager`)
        eq(closed.navWidths.every((over) => over <= 0), true, `${width}: no control is cut`)

        await openSearch()
        await page.waitForTimeout(450)
        const open = await measure()
        eq(JSON.stringify(open.icons), JSON.stringify(closed.icons), `${width}: icons hold still`)
        eq(open.field.left >= open.toolbar.left - 0.5 && open.field.right <= open.toolbar.right + 0.5, true, `${width}: field inside the toolbar`)
        eq(open.placeholder <= open.room, true, `${width}: placeholder ${open.placeholder}px in ${open.room}px`)
        const beside = Math.abs(open.field.top - open.icons[0].top) < 1
        eq(beside, width !== 320, `${width}: field ${beside ? "beside" : "under"} the icons`)
        if (beside) eq(open.field.right < open.icons[1].left, true, `${width}: field ends before the filter icon`)
        else {
          eq(open.field.top >= open.icons[0].bottom, true, `${width}: field under the icons`)
          near(open.field.right - open.field.left, open.toolbar.right - open.toolbar.left, 0.6, `${width}: field fills its row`)
          eq(open.field.bottom <= open.toolbar.bottom, true, `${width}: the toolbar grew to hold it`)
        }
        await page.keyboard.press("Escape")
        await page.locator(".pg-sb-stage .data-table-search-field").waitFor({ state: "detached" })
      }
    } finally {
      await openHome()
    }
  })

  for (const reducedMotion of ["reduce", "no-preference"]) {
    await test(`the press that closes an empty cramped search still reaches the row under it (motion: ${reducedMotion})`, async () => {
      await page.emulateMedia({ reducedMotion })
      try {
        await openHome(320)
        const stage = page.locator(".pg-sb-stage")
        await openSearch()
        await stage.locator(".data-table-search[data-cramped]").waitFor()
        const expand = stage.getByRole("button", { name: /^Details for/ }).first()
        await expand.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }))
        await settleFrames()
        const before = await expand.getAttribute("aria-expanded")
        const box = await expand.boundingBox()
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.mouse.down()
        await page.waitForTimeout(400)
        await page.mouse.up()
        await settleFrames()
        eq(await expand.getAttribute("aria-expanded"), before === "true" ? "false" : "true", "the pressed row toggled")
        await stage.locator(".data-table-search-field").waitFor({ state: "detached" })
        await expand.click()
      } finally {
        await page.emulateMedia({ reducedMotion: null })
        await openHome()
      }
    })
  }

  await test("a tap outside an empty cramped search closes it, and a tap on a row control still lands", async () => {
    const context = await page.context().browser().newContext({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 844 } })
    try {
      const phone = await context.newPage()
      await phone.goto(`${baseUrl}/#home`)
      const stage = phone.locator(".pg-sb-stage")
      const field = stage.locator(".data-table-search-field")
      const open = async () => {
        await stage.getByRole("button", { name: "Search services" }).tap()
        await stage.locator(".data-table-search[data-cramped] input:focus").waitFor()
        await phone.waitForTimeout(450)
      }
      await open()
      await stage.locator(".pg-sb-stage-head p").tap()
      await field.waitFor({ state: "detached", timeout: 3000 })
      eq(await phone.evaluate(() => document.activeElement.tagName), "BODY", "the tap took focus")

      await open()
      const expand = stage.getByRole("button", { name: /^Details for/ }).first()
      await expand.tap()
      await field.waitFor({ state: "detached", timeout: 3000 })
      eq(await expand.getAttribute("aria-expanded"), "true", "the tapped row opened")
    } finally {
      await context.close()
    }
  })

  await test("a cramped open search shows no tooltip over its hidden icon", async () => {
    await openHome(320)
    try {
      const stage = page.locator(".pg-sb-stage")
      await openSearch()
      await stage.locator(".data-table-search[data-cramped]").waitFor()
      const anchor = stage.locator(".data-table-search > .data-table-tool-anchor")
      eq(await anchor.locator("button").evaluate((el) => getComputedStyle(el).visibility), "hidden", "precondition: the icon is hidden")
      const at = await anchor.evaluate((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" })
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
      await page.mouse.move(0, 0)
      await settleFrames()
      await page.mouse.move(at.x, at.y)
      await page.waitForTimeout(300)
      eq(await stage.locator(".data-table-search .tooltip:popover-open:visible").count(), 0, "tooltips over the hidden icon")
    } finally {
      await page.mouse.move(0, 0)
      await openHome()
    }
  })

  await test("the board's table picks its rows per page from the pager's menu", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    const place = stage.locator(".data-table-page-size")
    const menu = page.locator('[role="menu"]:popover-open')
    const pick = async (size) => {
      await place.click()
      await menu.getByRole("menuitemradio", { name: String(size), exact: true }).click()
      await menu.waitFor({ state: "hidden" })
    }
    eq((await place.textContent()).endsWith("· 5 rows"), true, "precondition: five rows a page")
    await pick(10)
    eq(await stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)").count(), 10)
    eq(/^1 \/ 2 · 10 rows$/.test(await place.textContent()), true, await place.textContent())
    await pick(5)
    eq(await stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)").count(), 5)
  })

  await test("the board table's hint names the right gesture for the pointer", async () => {
    await openHome()
    const hint = page.locator(".pg-sb-dt .data-table-selection-count")
    eq(await hint.textContent(), "Right-click a row for its actions.")
    const context = await page.context().browser().newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
    try {
      const phone = await context.newPage()
      await phone.goto(`${baseUrl}/#home`)
      const touchHint = phone.locator(".pg-sb-dt .data-table-selection-count")
      await touchHint.waitFor()
      eq(await phone.evaluate(() => matchMedia("(pointer: coarse)").matches), true, "precondition: a coarse pointer")
      eq(await touchHint.textContent(), "Press and hold a row for its actions.")
    } finally {
      await context.close()
    }
  })

  await test("a touch long-press on a board table row opens that row's menu", async () => {
    await openHome()
    const stage = page.locator(".pg-sb-stage")
    const rows = stage.locator("tbody tr[data-id]:not(.pg-sb-dt-detail)")
    await rows.nth(1).waitFor()
    const menu = page.locator('[role="menu"]:popover-open')
    await rows.nth(0).click({ button: "right" })
    await menu.getByRole("menuitem").first().waitFor()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.querySelector('[role="menu"]:popover-open'))
    const id = await rows.nth(1).getAttribute("data-id")
    await rows.nth(1).locator("td").nth(1).evaluate(async (td) => {
      const r = td.getBoundingClientRect()
      const init = { bubbles: true, cancelable: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: r.x + 5, clientY: r.y + 5 }
      td.dispatchEvent(new PointerEvent("pointerdown", init))
      await new Promise((resolve) => setTimeout(resolve, 800))
      window.dispatchEvent(new PointerEvent("pointerup", init))
    })
    await page.waitForFunction(() => document.querySelector('[role="menu"]:popover-open'))
    const label = await page.evaluate(() => document.querySelector('[role="menu"]:popover-open .dropdown-menu-label')?.textContent ?? null)
    eq(label, id, "the menu names the long-pressed row")
  })

  await test("dragging the board table's Region edge widens that column", async () => {
    await openHome()
    const head = page.locator(".pg-sb-stage th", { hasText: "Region" })
    const resizer = head.locator(".data-table-resizer")
    await resizer.hover()
    const before = (await head.boundingBox()).width
    const edge = await resizer.boundingBox()
    await page.mouse.move(edge.x + 2, edge.y + 5)
    await page.mouse.down()
    await page.mouse.move(edge.x + 42, edge.y + 5, { steps: 4 })
    await page.mouse.up()
    eq(Math.round((await head.boundingBox()).width - before), 40, "width gained")
  })

  await test("board chips: arrows move the selection, focus and stage, and the narrow row scrolls to the chip", async () => {
    await openHome()
    const left = page.locator('.pg-sb-chips[data-side="left"]')
    const selected = left.locator('[role="tab"][aria-selected="true"]')
    for (const side of ["left", "right"]) {
      eq(await page.locator(`.pg-sb-chips[data-side="${side}"] [role="tab"][tabindex="0"]`).count(), 1, `${side} tab stops`)
    }
    eq(await left.getAttribute("aria-orientation"), "vertical", "1440 orientation")
    eq(await selected.textContent(), "<DataTable />", "precondition: first chip selected")

    await selected.focus()
    await page.keyboard.press("ArrowDown")
    await page.waitForFunction(() => document.querySelector(".pg-sb-stage h3")?.textContent === "Composer")
    eq(await selected.textContent(), "<Composer />", "selected after ArrowDown")
    eq(await page.evaluate(() => document.activeElement.textContent), "<Composer />", "focused after ArrowDown")

    await page.setViewportSize({ width: 390, height: 900 })
    await page.waitForFunction(() => document.querySelector('.pg-sb-chips[data-side="left"]').getAttribute("aria-orientation") === "horizontal")
    const lastChip = left.locator('[role="tab"]').last()
    // WebKit scrolls a focused element into view at its next rendering update,
    // not inside focus(), so a read can wait up to `frames` frames for the chip.
    const inRow = (frames = 0) =>
      lastChip.evaluate(async (chip, frames) => {
        const read = () => {
          const row = chip.parentElement.getBoundingClientRect()
          const box = chip.getBoundingClientRect()
          return { scrolls: chip.parentElement.scrollWidth > chip.parentElement.clientWidth, inside: box.left >= row.left - 1 && box.right <= row.right + 1 }
        }
        let state = read()
        for (let i = 0; i < frames && !state.inside; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          state = read()
        }
        return state
      }, frames)
    const before = await inRow()
    eq(before.scrolls, true, "precondition: the narrow row scrolls")
    eq(before.inside, false, "precondition: the last chip starts out of view")
    await selected.focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight")
    await page.waitForFunction(() => document.querySelector(".pg-sb-stage h3")?.textContent === "Resizable")
    eq(await lastChip.getAttribute("aria-selected"), "true", "last chip selected")
    eq((await inRow(30)).inside, true, "last chip scrolled into the row")
  })

  await test("a hover moves the chips' tab stop with the selection, so Tab lands without swapping the stage", async () => {
    await openHome()
    await page.locator('.pg-sb-chip', { hasText: "<Slider />" }).hover()
    await page.waitForFunction(() => document.querySelector(".pg-sb-stage h3")?.textContent === "Slider")
    const stops = await page.evaluate(() =>
      [...document.querySelectorAll(".pg-sb-chips")].map((list) => `${list.dataset.side} ${list.querySelector('[tabindex="0"]').textContent}`).join(" | "),
    )
    eq(stops, "left <DataTable /> | right <Slider />")
    await page.locator('.pg-sb-stage [role="slider"]').last().focus()
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.textContent), "<Slider />", "focus after Tab out of the stage")
    eq(await page.locator(".pg-sb-stage h3").textContent(), "Slider", "stage after Tab")
  })

  await test("an open menu keeps its typeahead letters, and a keydown with no key throws nothing", async () => {
    await openHome()
    await page.locator(".pg-sl-keyboard").scrollIntoViewIfNeeded()
    await settleFrames()
    const errors = []
    const onError = (err) => errors.push(err.message)
    page.on("pageerror", onError)
    try {
      await page.evaluate(() => document.body.dispatchEvent(new Event("keydown", { bubbles: true })))
      await page.locator(".pg-sl-pointer button", { hasText: "Dropdown Menu" }).click()
      await page.waitForFunction(() => document.activeElement?.closest('[role="menu"]'))
      await page.keyboard.press("s")
      await page.waitForTimeout(300)
      eq(await page.locator("dialog[open]").count(), 0, "dialogs open after s in the menu")
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => !document.activeElement?.closest('[role="menu"]'))
    } finally {
      page.off("pageerror", onError)
    }
    eq(errors.join(" | "), "", "page errors")
  })

  const stage = page.locator(".pg-sb-stage")
  const chips = page.locator('.pg-sb-chips [role="tab"]')
  const pick = (tag) => chips.filter({ hasText: tag }).click()

  await test("every board chip mounts its demo on the stage", async () => {
    await openHome()
    const count = await chips.count()
    eq(count > 1, true, "precondition: chips shown")
    for (const i of [...Array(count).keys(), 0]) {
      await chips.nth(i).click()
      await page.waitForFunction(
        (i) =>
          document.querySelectorAll('.pg-sb-chips [role="tab"]')[i].getAttribute("aria-selected") === "true" &&
          document.querySelector(".pg-sb-stage-body")?.firstElementChild?.getBoundingClientRect().height > 0,
        i,
      )
    }
  })

  await test("the board's wizard cancels, holds an unnamed server, and creates a named one", async () => {
    await pick("<Wizard />")
    await stage.getByRole("button", { name: "Cancel" }).click()
    await stage.getByText("Canceled.").waitFor()
    const name = stage.locator("#pg-sb-wizard-name")
    await name.fill("")
    await stage.locator('button[aria-disabled="true"]', { hasText: "Continue" }).waitFor()
    await stage.locator(".wizard-reason", { hasText: "Name the server first." }).waitFor()
    await name.fill("db-9")
    const next = stage.locator("button:not([aria-disabled])", { hasText: "Continue" })
    await next.click()
    await stage.locator("#pg-sb-wizard-cpus").waitFor()
    await next.click()
    await stage.getByText("db-9 with 2 vCPUs.").waitFor()
    await stage.getByRole("button", { name: "Create" }).click()
    await stage.getByText("Created db-9.").waitFor()
  })

  await test("the board's tour steps to its last callout, closes, and starts again", async () => {
    await pick("<TourCallout />")
    const callout = (title) => page.locator('[role="dialog"]', { hasText: title })
    const start = stage.getByRole("button", { name: "Start tour" })
    await callout("Create a project").waitFor()
    eq(await start.isDisabled(), true, "precondition: Start tour is off while the tour runs")
    await callout("Create a project").getByRole("button", { name: "Next" }).click()
    await callout("Narrow the list").getByRole("button", { name: "Next" }).click()
    await callout("Take it with you").getByRole("button", { name: "Done" }).click()
    await callout("Take it with you").waitFor({ state: "detached" })
    await start.click()
    await callout("Create a project").waitFor()
  })

  await test("the board's field list grows to four rows, refuses a fifth, and shrinks", async () => {
    await pick("<FieldList />")
    const rows = stage.locator('input[aria-label^="DNS server"]')
    const add = stage.locator("button", { hasText: "Add DNS server" })
    await add.waitFor()
    eq(await rows.count(), 2, "precondition: two rows")
    await add.click()
    await add.click()
    await stage.locator('button[aria-disabled="true"]', { hasText: "Add DNS server" }).waitFor()
    eq(await rows.count(), 4, "rows at max")
    await stage.getByRole("button", { name: "Remove DNS server 4" }).click()
    await stage.locator("button:not([aria-disabled])", { hasText: "Add DNS server" }).waitFor()
    eq(await rows.count(), 3, "rows after a removal")
  })

  await test("the board's composer sends its text to a bubble", async () => {
    await pick("<Composer />")
    await stage.locator('[role="textbox"]').click()
    await page.keyboard.type("Ship it")
    await stage.getByRole("button", { name: "Send" }).click()
    await stage.locator(".pg-sb-col > :not(.composer)", { hasText: "Ship it" }).waitFor()
    await pick("<DataTable />")
    await stage.locator(".pg-sb-dt").waitFor()
  })

  await test("light: the accent's small text reaches 4.5:1 on its background", async () => {
    await openHome()
    eq(await page.evaluate(() => document.documentElement.classList.contains("dark")), false, "precondition: light scheme")
    const low = await page.evaluate(() => {
      const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
      const rgba = (c) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = c
        ctx.fillRect(0, 0, 1, 1)
        const d = ctx.getImageData(0, 0, 1, 1).data
        return [d[0], d[1], d[2], d[3]]
      }
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const backdrop = (el) => {
        for (let p = el; p; p = p.parentElement) {
          const c = rgba(getComputedStyle(p).backgroundColor)
          if (c[3] === 255) return c
        }
        return [255, 255, 255, 255]
      }
      const targets = [...document.querySelectorAll(".pg-hd-all-label, .pg-sl-key--live:nth-of-type(even) kbd, .pg-sb-stage-foot .pg-hd-pill-prompt")]
      return {
        count: targets.length,
        low: targets
          .map((el) => {
            const [a, b] = [lum(rgba(getComputedStyle(el).color)), lum(backdrop(el))].sort((x, y) => y - x)
            return { text: el.textContent, ratio: (a + 0.05) / (b + 0.05) }
          })
          .filter((t) => t.ratio < 4.5)
          .map((t) => `${t.text} ${t.ratio.toFixed(2)}`),
      }
    })
    eq(low.count > 8, true, `precondition: probed ${low.count} elements`)
    eq(low.low.join(", "), "", "below 4.5:1")
  })

  await test("switching the region re-folds all nine data views, and All regions brings them back", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await openHome()
      await page.locator(".pg-sd").scrollIntoViewIfNeeded()
      // Each view's text and its shapes' geometry, read until two reads 300ms apart agree.
      const views = async () => {
        const read = () =>
          page.evaluate(() =>
            [...document.querySelectorAll(".pg-sd-kpi, .pg-sd-view")].map((view) => {
              const shapes = [...view.querySelectorAll("svg path, svg rect, svg circle")]
                .map((el) => ["d", "x", "y", "width", "height", "r"].map((a) => el.getAttribute(a) ?? "").join(","))
                .join(";")
              return `${view.innerText}|${shapes}`
            }),
          )
        let last = await read()
        for (let i = 0; i < 20; i++) {
          await page.waitForTimeout(300)
          const next = await read()
          if (next.join("\n") === last.join("\n")) return next
          last = next
        }
        return last
      }
      const region = (label) => page.locator('.pg-sd-head [role="radiogroup"][aria-label="Region"]').getByText(label, { exact: true }).click()

      const all = await views()
      eq(all.length, 9, "views")
      const others = await page.locator('.pg-sd-head [role="radiogroup"][aria-label="Region"] [role="radio"]').allTextContents()
      // A single view can match All regions by coincidence (Americas' quota
      // attainment is 96%, the same as the whole), so each view must change
      // under some region, and the revenue KPI under every one.
      const changed = new Set()
      for (const label of others.filter((t) => t !== "All regions")) {
        await region(label)
        const one = await views()
        one.forEach((v, i) => v !== all[i] && changed.add(i))
        eq(one[0] !== all[0], true, `${label}: revenue KPI re-folds`)
      }
      eq(all.map((_, i) => i).filter((i) => !changed.has(i)).join(","), "", "views no region changed")
      await region("All regions")
      eq((await views()).join("\n"), all.join("\n"), "All regions restores every view")
    } finally {
      await page.emulateMedia({ reducedMotion: null })
    }
  })

  await test("the agents section's button opens the Agents page", async () => {
    await openHome()
    eq(await page.locator(".pg-ha-grid li").count(), 4, "points")
    await page.locator('.pg-ha a[href="#agents"]').click()
    await page.waitForSelector('.pg-main > h2:text-is("Agents")')
  })

  await page.setViewportSize({ width: 1280, height: 720 })
}

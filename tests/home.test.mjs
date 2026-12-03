const SECTIONS = [".pg-sb", ".pg-ss", ".pg-sd", ".pg-sl"]

export default async function run({ page, baseUrl, test, eq }) {
  const { categories } = await import(new URL("../site/registry.js", import.meta.url))
  const total = categories.reduce((n, c) => n + Object.keys(c.entries).length, 0)

  const openHome = async (width = 1440) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${baseUrl}/#home`)
    for (const section of SECTIONS) await page.locator(section).waitFor()
  }
  const settleFrames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

  await test("the hero, the four sections and the index run down the page in that order", async () => {
    await openHome()
    const headings = await page.evaluate(() =>
      [".pg-hd-circuit-hero h1", ".pg-sb h2", ".pg-ss h2", ".pg-sd h2", ".pg-sl h2", ".pg-hd-all h2"].map((selector) => {
        const el = document.querySelector(selector)
        return { text: el.innerText.replace(/\n/g, " "), top: el.getBoundingClientRect().top }
      }),
    )
    eq(
      headings.map((h) => h.text).join(" | "),
      `Components, wired into your repo. | Plug in a part | Make it yours before you install it | One dataset. Every way to look at it. | Press a key | All ${total} components`,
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

  await test("with the CPU slowed 4x, the index heading holds its place while the sections load", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("about:blank")
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Page.enable")
    // Samples every frame from the first one, so the skeletons' first paint is
    // on record however fast the chunks arrive.
    const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__indexTops = []
        const sample = () => {
          const heading = document.querySelector(".pg-hd-all h2")
          if (heading) window.__indexTops.push({ top: heading.getBoundingClientRect().top + scrollY, skeletons: document.querySelectorAll(".pg-hd-skeleton").length })
          if (window.__indexTops.length < 5000) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)`,
    })
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
    // Cached chunks arrive inside React's fallback throttle and the skeletons
    // never paint, so hold each section back, one after another, to put every
    // in-between state on screen.
    const held = /\/pages\/home\/showcase-(board|studio|data|launcher)\.jsx/
    const holdMs = { board: 400, studio: 800, data: 1200, launcher: 1600 }
    const hold = async (route) => {
      await new Promise((resolve) => setTimeout(resolve, holdMs[route.request().url().match(held)[1]]))
      await route.continue()
    }
    await page.route(held, hold)
    try {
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
      await page.unroute(held, hold)
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 })
      await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier })
      await cdp.detach()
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
      categories.flatMap((c) => [`- heading "${c.label}" [level=3]`, "- list:"]).join("\n"),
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

  await test("board chips: arrows move the selection, focus and stage, and the narrow row scrolls to the chip", async () => {
    await openHome()
    const left = page.locator('.pg-sb-chips[data-side="left"]')
    const selected = left.locator('[role="tab"][aria-selected="true"]')
    for (const side of ["left", "right"]) {
      eq(await page.locator(`.pg-sb-chips[data-side="${side}"] [role="tab"][tabindex="0"]`).count(), 1, `${side} tab stops`)
    }
    eq(await left.getAttribute("aria-orientation"), "vertical", "1440 orientation")
    eq(await selected.textContent(), "<Calendar />", "precondition: first chip selected")

    await selected.focus()
    await page.keyboard.press("ArrowDown")
    await page.waitForFunction(() => document.querySelector(".pg-sb-stage h3")?.textContent === "Candlestick")
    eq(await selected.textContent(), "<CandlestickChart />", "selected after ArrowDown")
    eq(await page.evaluate(() => document.activeElement.textContent), "<CandlestickChart />", "focused after ArrowDown")

    await page.setViewportSize({ width: 390, height: 900 })
    await page.waitForFunction(() => document.querySelector('.pg-sb-chips[data-side="left"]').getAttribute("aria-orientation") === "horizontal")
    const lastChip = left.locator('[role="tab"]').last()
    const inRow = () =>
      lastChip.evaluate((chip) => {
        const row = chip.parentElement.getBoundingClientRect()
        const box = chip.getBoundingClientRect()
        return { scrolls: chip.parentElement.scrollWidth > chip.parentElement.clientWidth, inside: box.left >= row.left - 1 && box.right <= row.right + 1 }
      })
    const before = await inRow()
    eq(before.scrolls, true, "precondition: the narrow row scrolls")
    eq(before.inside, false, "precondition: the last chip starts out of view")
    await selected.focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight")
    await page.waitForFunction(() => document.querySelector(".pg-sb-stage h3")?.textContent === "Carousel")
    eq(await lastChip.getAttribute("aria-selected"), "true", "last chip selected")
    eq((await inRow()).inside, true, "last chip scrolled into the row")
  })

  await page.setViewportSize({ width: 1280, height: 720 })
}

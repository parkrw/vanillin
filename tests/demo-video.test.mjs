import { readFileSync } from "node:fs"

const RELEASE_URL = "https://github.com/parkrw/vanillin/releases/download/demo-v12/vanillin-demo-v12.mp4"

export default async function run({ page, baseUrl, test, eq }) {
  // A checkout has no demo.mp4 and a developer may have fetched one, so every
  // request for it is answered here: a three-second clip, or a 404.
  const clip = readFileSync(new URL("./fixtures/demo-clip.mp4", import.meta.url))
  let serve = "clip"
  const requested = []
  const answer = (route) => {
    requested.push(new URL(route.request().url()).pathname)
    if (serve === "missing") return route.fulfill({ status: 404, body: "" })
    // What vite's dev server answers for a file it does not have.
    if (serve === "page") return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" })
    // WebKit plays media only from a server that honours byte ranges.
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "")
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Number(range[2]) : clip.length - 1
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/mp4",
        "accept-ranges": "bytes",
        ...(range ? { "content-range": `bytes ${start}-${end}/${clip.length}` } : {}),
      },
      body: clip.subarray(start, end + 1),
    })
  }
  const pageErrors = []
  const onPageError = (err) => pageErrors.push(err.message)
  page.on("pageerror", onPageError)
  await page.route("**/demo.mp4", answer)
  try {
    await suite({ page, baseUrl, test, eq, requested, pageErrors, setServe: (next) => { serve = next } })
  } finally {
    await page.unroute("**/demo.mp4", answer)
    page.off("pageerror", onPageError)
    // These tests end with the pointer on the Demo trigger. The cursor stays
    // put across the next suite's navigation, and Chrome hovers whatever loads
    // under it, so Demo's panel would open over that suite's sidebar.
    await page.mouse.move(0, page.viewportSize().height - 1)
  }
}

async function suite({ page, baseUrl, test, eq, requested, pageErrors, setServe }) {
  await page.setViewportSize({ width: 1280, height: 720 })
  const dialog = page.locator('[data-pg="demo-dialog"]')
  const video = page.locator(".pg-demo-video")
  const playing = () =>
    page.waitForFunction(() => {
      const el = document.querySelector(".pg-demo-video")
      return el && !el.paused && el.currentTime > 0.2
    }, null, { timeout: 5000 })

  await test("the hero's Watch the demo button opens the video in a dialog and plays it with sound", async () => {
    await page.goto(`${baseUrl}/#home`)
    const button = page.locator('[data-pg="demo-hero"]')
    await button.waitFor()
    eq(await dialog.count(), 0, "precondition: no dialog before the click")
    eq(requested.length, 0, "precondition: the video is not fetched before the click")
    await button.click()
    await playing()
    eq(await dialog.evaluate((el) => el.matches(":modal")), true, "dialog is modal")
    eq(await video.evaluate((el) => new URL(el.currentSrc).pathname), "/demo.mp4")
    eq(await video.evaluate((el) => el.muted), false, "sound is on")
    eq(await page.locator(".pg-demo-missing").count(), 0, "no fallback while the video loads")
    eq(requested[0], "/demo.mp4")
  })

  await test("Escape closes the dialog and takes the player out of the page", async () => {
    eq(await video.count(), 1, "precondition: the player is showing")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.locator("video").count(), 0, "no video element left to keep playing")
  })

  await test("opened with focus on nothing, as a click leaves it in Safari, closing puts focus on the button that opened it", async () => {
    await page.goto(`${baseUrl}/#home`)
    const button = page.locator('[data-pg="demo-hero"]')
    await button.waitFor()
    // A scripted click opens the dialog and, like Safari's, focuses nothing.
    await page.evaluate(() => document.activeElement?.blur())
    eq(await page.evaluate(() => document.activeElement === document.body), true, "precondition: nothing holds focus before the open")
    await button.evaluate((el) => el.click())
    await video.waitFor()
    eq(await page.evaluate(() => document.activeElement?.closest('[data-pg="demo-dialog"]') !== null), true, "precondition: focus moved into the dialog")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "demo-hero")
  })

  await test("Demo is the navbar's fourth menu, level with the other three, and a click on it opens the video from a docs page", async () => {
    await page.goto(`${baseUrl}/#button`)
    const items = page.locator(".pg-topnav .navigation-menu-list > li")
    await items.first().waitFor()
    eq((await items.allInnerTexts()).map((text) => text.trim()).join("|"), "Get started|Components|Docs|Demo")
    const boxes = await page.locator(".pg-topnav .navigation-menu-list > li > :first-child").evaluateAll((els) =>
      els.map((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return `y${rect.y} h${rect.height} ${style.fontSize}/${style.fontWeight}`
      })
    )
    eq(boxes[3], boxes[2], "Demo's box and type against Docs'")
    eq(await page.locator('[data-pg="demo-nav"]').evaluate((el) => el.classList.contains("navigation-menu-trigger")), true, "a menu trigger like the others")
    eq(await dialog.count(), 0, "precondition: no dialog before the click")
    await page.locator('[data-pg="demo-nav"]').click()
    await playing()
    await dialog.locator(".dialog-close").click()
    await dialog.waitFor({ state: "detached" })
    eq(await page.locator("video").count(), 0, "the close button takes the player out too")
  })

  await test("the arrow keys reach Demo from Docs, and Enter opens the video", async () => {
    const docsTrigger = page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Docs" })
    await docsTrigger.focus()
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "demo-nav")
    eq(await dialog.count(), 0, "precondition: no dialog before Enter")
    await page.keyboard.press("Enter")
    await playing()
    // A press on the backdrop, outside the dialog's box.
    await page.mouse.click(5, 5)
    await dialog.waitFor({ state: "detached" })
    eq(await page.locator("video").count(), 0, "a backdrop press takes the player out too")
  })

  await test("clicking Demo while a menu panel is open closes the panel", async () => {
    const docsTrigger = page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Docs" })
    await docsTrigger.focus()
    await page.keyboard.press("ArrowDown")
    await page.locator('.pg-topnav .navigation-menu-trigger[data-state="open"]').waitFor()
    await page.locator('[data-pg="demo-nav"]').click()
    await video.waitFor()
    eq(await page.locator('.pg-topnav .navigation-menu-trigger[data-state="open"]').count(), 0, "no panel left open under the dialog")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  })

  await test("a Shift-click on Demo, which has no page to open in a new window, opens the video too", async () => {
    eq(await dialog.count(), 0, "precondition: no dialog before the click")
    await page.locator('[data-pg="demo-nav"]').click({ modifiers: ["Shift"] })
    await playing()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  })

  await test("ArrowDown on Demo opens its panel on the video item, and Enter there opens the video and hands focus back to Demo", async () => {
    // The last test left the pointer on Demo, and Chrome on Linux hovers it
    // once the dialog is gone. ArrowDown moves focus only as it opens a panel,
    // so start from a closed one.
    await page.mouse.move(0, page.viewportSize().height - 1)
    await page.waitForFunction(() => !document.querySelector('.pg-topnav .navigation-menu-trigger[data-state="open"], .pg-topnav .navigation-menu-content[data-state="open"]'))
    await page.locator('[data-pg="demo-nav"]').focus()
    await page.keyboard.press("ArrowDown")
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-pg") === "demo-menu-video")
    await page.keyboard.press("Enter")
    await playing()
    eq(await page.locator('.pg-topnav .navigation-menu-content[data-state="open"]').count(), 0, "the panel closed")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "demo-nav")
  })

  await test("hovering Demo opens its panel: the video, then the console and order demos, which the Docs panel no longer lists", async () => {
    await page.goto(`${baseUrl}/#cli`)
    const openPanel = page.locator('.pg-topnav .navigation-menu-content[data-state="open"]')
    await page.locator(".pg-topnav .navigation-menu-trigger", { hasText: "Docs" }).hover()
    await openPanel.waitFor()
    eq((await openPanel.locator(".pg-menu-link-title").allTextContents()).join("|"), "CLI|Theming|Schema|Component contracts")
    await page.locator('[data-pg="demo-nav"]').hover()
    await page.waitForFunction(() => document.querySelector('[data-pg="demo-nav"]').dataset.state === "open")
    await page.waitForFunction(() => document.querySelector('.pg-topnav .navigation-menu-content[data-state="open"] .pg-menu-link-title')?.textContent === "Demo video")
    const items = await openPanel.locator(".pg-menu-link").evaluateAll((els) =>
      els.map((el) => `${el.querySelector(".pg-menu-link-title").textContent}: ${el.querySelector(".pg-menu-link-desc").textContent} ${el.getAttribute("href")}`)
    )
    eq(items[0], "Demo video: Programmatic media generation with Claude Code. null")
    eq(items.slice(1).map((item) => item.split(":")[0] + " " + item.split(" ").at(-1)).join("|"), "Console demo #console|Order demo #order")
    // The panel slides over from Docs', and WebKit can move it between two reads.
    await openPanel.evaluate(async (panel) => {
      for (let last = NaN, x, i = 0; i < 30 && (x = panel.getBoundingClientRect().x) !== last; last = x, i++) await new Promise((resolve) => setTimeout(resolve, 100))
    })
    const looks = await openPanel.locator(".pg-menu-link").evaluateAll((els) =>
      els.map((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        const title = getComputedStyle(el.querySelector(".pg-menu-link-title"))
        const desc = getComputedStyle(el.querySelector(".pg-menu-link-desc"))
        return `x${rect.x} w${rect.width} pad ${style.padding} ${style.textAlign} ${title.fontFamily} ${title.fontSize} ${title.color} ${desc.fontSize}/${desc.lineHeight} ${desc.color}`
      })
    )
    eq(looks[0], looks[1], "the video button's box and type against the console link's")
  })

  await test("the panel's Demo video item opens the video, and closing it returns focus to the Demo trigger", async () => {
    await page.locator('[data-pg="demo-menu-video"]').click()
    await playing()
    eq(await page.locator('.pg-topnav .navigation-menu-content[data-state="open"]').count(), 0, "the panel closed")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "demo-nav")
  })

  await test("the sidebar's Demo group opens the video and links the console and order demos", async () => {
    const group = page.locator('.pg-nav-group[aria-label="Demo"]')
    eq(await group.locator("a").evaluateAll((els) => els.map((el) => el.getAttribute("href")).join("|")), "#console|#order")
    const docsGroup = page.locator('.pg-nav-group[aria-label="Docs"]')
    eq(await docsGroup.locator('a[href="#console"], a[href="#order"]').count(), 0, "the Docs group no longer lists them")
    const looks = await group.locator(".pg-nav-link").evaluateAll((els) =>
      els.map((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return `x${rect.x} w${rect.width} h${rect.height} pad ${style.padding} ${style.textAlign} ${style.fontFamily} ${style.fontSize}/${style.fontWeight}/${style.lineHeight} ${style.color}`
      })
    )
    eq(looks.length, 3, "precondition: the video button and two links")
    eq(looks[0], looks[1], "the video button's box and type against the console link's")
    await group.locator('[data-pg="demo-sidebar-video"]').click()
    await playing()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "demo-sidebar-video")
  })

  await test("on a phone the navigation sheet opens the video, then returns focus to its menu button", async () => {
    try {
      await page.setViewportSize({ width: 390, height: 900 })
      await page.locator('[data-pg="nav-trigger"]').click()
      const sheet = page.locator('[data-pg="nav-sheet"]')
      await sheet.locator('[data-pg="demo-sidebar-video"]').click()
      await playing()
      await sheet.waitFor({ state: "detached" })
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
      eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "nav-trigger")
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("the command palette lists the Demo group, and its Demo video entry opens the video, then returns focus to the search button", async () => {
    await page.locator('[data-pg="search-trigger"]').click()
    const demoGroup = page.locator('[data-pg="cmd-palette"] .command-group', { has: page.locator(".command-group-heading", { hasText: /^Demo$/ }) })
    await demoGroup.waitFor()
    eq(
      (await demoGroup.locator(".command-item").evaluateAll((els) => els.map((el) => `${el.textContent}${el.hasAttribute("data-disabled") ? " (disabled)" : ""}`))).join("|"),
      "Demo video|Console demo|Order demo"
    )
    await page.locator('[data-pg="cmd-palette-input"]').fill("Demo video")
    await page.keyboard.press("Enter")
    await playing()
    // The palette leaves once its exit animation ends, which can be after the video starts.
    await page.locator('[data-pg="cmd-palette"]').waitFor({ state: "detached" })
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.evaluate(() => document.activeElement?.getAttribute("data-pg")), "search-trigger")
  })

  for (const [served, what] of [["missing", "a 404"], ["page", "an HTML page"]]) {
    await test(`a video request answered by ${what} is replaced by a link to the release, and the next open tries again`, async () => {
      setServe(served)
      await page.locator('[data-pg="demo-nav"]').click()
      const link = page.locator(".pg-demo-missing a")
      await link.waitFor()
      eq(await link.getAttribute("href"), RELEASE_URL)
      eq(await video.count(), 0, "the dead player is gone")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })

      setServe("clip")
      await page.locator('[data-pg="demo-nav"]').click()
      await playing()
      eq(await page.locator(".pg-demo-missing").count(), 0, "no fallback once the video loads")
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "detached" })
    })
  }

  await test("a refused or failed play() leaves no uncaught error on the page", async () => {
    eq(pageErrors.join(" | "), "")
  })
}

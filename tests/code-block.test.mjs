export default async function run({ page, baseUrl, test, eq, near }) {
  const studio = ".pg-ss-controls .pg-code-block"

  // A docs page or the theme panel loads the sheet by hand, so only a new document that has opened neither shows
  // whether CodeBlock brings its own.
  const openHome = async (target) => {
    await target.goto("about:blank")
    await target.goto(`${baseUrl}/#home`)
    await target.locator(studio).first().waitFor()
    eq(await target.locator(".pg-theme-panel .pg-code-block").count(), 0, "precondition: the theme panel never opened")
  }

  const withTouch = async (width, fn) => {
    const context = await page.context().browser().newContext({ hasTouch: true, viewport: { width, height: 800 } })
    try {
      const phone = await context.newPage()
      await fn(phone)
    } finally {
      await context.close()
    }
  }

  const corner = (target) =>
    target.locator(studio).first().evaluate((block) => {
      const button = block.querySelector(".pg-code-copy")
      const outer = block.getBoundingClientRect()
      const inner = button.getBoundingClientRect()
      const direction = getComputedStyle(block).direction
      return {
        direction,
        border: getComputedStyle(block).borderTopWidth,
        position: getComputedStyle(button).position,
        top: inner.top - outer.top,
        end: direction === "rtl" ? inner.left - outer.left : outer.right - inner.right,
      }
    })

  // Scrolled code is clipped at the pre's own edges, so only the part of each line inside them can meet the button.
  const textUnderButton = (block) =>
    block.evaluate((el) => {
      const button = el.querySelector(".pg-code-copy").getBoundingClientRect()
      const pre = el.querySelector("pre")
      const range = document.createRange()
      range.selectNodeContents(pre.querySelector("code"))
      return [0, pre.scrollWidth].flatMap((left) => {
        pre.scrollLeft = left
        const clip = pre.getBoundingClientRect()
        return [...range.getClientRects()].filter(
          (line) =>
            Math.min(line.right, clip.right) > button.left &&
            Math.max(line.left, clip.left) < button.right &&
            line.bottom > button.top &&
            line.top < button.bottom,
        )
      }).length
    })

  await test("on a first visit to the home page the code block has its frame, and the copy button sits in its top end corner", async () => {
    await openHome(page)
    const ltr = await corner(page)
    eq(ltr.direction, "ltr", "precondition: left to right")
    eq(ltr.border, "1px")
    eq(ltr.position, "absolute")
    near(ltr.top, 9, 0.5, "from the top")
    near(ltr.end, 9, 0.5, "from the end")
    await page.evaluate(() => (document.documentElement.dir = "rtl"))
    const rtl = await corner(page)
    eq(rtl.direction, "rtl", "precondition: the block reads right to left")
    near(rtl.top, 9, 0.5, "from the top in RTL")
    near(rtl.end, 9, 0.5, "from the end in RTL")
  })

  await test("with a mouse the copy button shows on hover, and pressing it copies the block's text", async () => {
    await openHome(page)
    eq(await page.evaluate(() => matchMedia("(hover: hover)").matches), true, "precondition: a hovering pointer")
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => {
        window.__copied = text
      }
    })
    const block = page.locator(studio).first()
    const button = block.locator(".pg-code-copy")
    await page.mouse.move(0, 0)
    await block.scrollIntoViewIfNeeded()
    const opacity = (want) =>
      page.waitForFunction(([css, want]) => getComputedStyle(document.querySelector(css)).opacity === want, [`${studio} .pg-code-copy`, want], { timeout: 5000 })
    await opacity("0")
    await block.hover()
    await opacity("1")
    await button.click()
    await block.getByRole("button", { name: "Copied" }).waitFor({ timeout: 5000 })
    eq(await page.evaluate(() => window.__copied), await block.locator("code").textContent())
  })

  await test("without hover the copy button shows unfocused, and no code runs under it at 320", async () => {
    await withTouch(320, async (phone) => {
      await openHome(phone)
      eq(await phone.evaluate(() => matchMedia("(hover: none)").matches), true, "precondition: no hover")
      const blocks = phone.locator(studio)
      eq(await blocks.count(), 2, "the studio's config and command")
      for (const block of await blocks.all()) {
        const button = block.locator(".pg-code-copy")
        eq(await button.evaluate((el) => el === document.activeElement), false, "precondition: unfocused")
        eq(await button.evaluate((el) => getComputedStyle(el).opacity), "1")
        eq(await textUnderButton(block), 0, "studio lines under the button")
        await phone.evaluate(() => (document.documentElement.dir = "rtl"))
        eq(await block.evaluate((el) => getComputedStyle(el).direction), "rtl", "precondition: the block reads right to left")
        eq(await textUnderButton(block), 0, "studio lines under the button in RTL")
        await phone.evaluate(() => (document.documentElement.dir = "ltr"))
      }

      await phone.locator('[data-pg="theme-trigger"]').click()
      const config = phone.locator(".pg-theme-panel .pg-code-block").first()
      await config.waitFor()
      eq(await textUnderButton(config), 0, "theme panel lines under the button")
      await phone.keyboard.press("Escape")

      await phone.goto(`${baseUrl}/#installation`)
      await phone.waitForSelector('.pg-main > h2:text-is("Installation")')
      const long = phone.locator(".pg-main .pg-code-block").first()
      eq(await long.locator("pre").evaluate((el) => el.scrollWidth > el.clientWidth), true, "precondition: the command is wider than its block")
      eq(await textUnderButton(long), 0, "scrolled lines under the button")
    })
  })

  await test("a refused copy says so on the button, which then offers to copy again, and raises no page error", async () => {
    await openHome(page)
    const errors = []
    const note = (error) => errors.push(error.message)
    page.on("pageerror", note)
    try {
      await page.evaluate(() => {
        navigator.clipboard.writeText = async () => {
          window.__asked = true
          throw new DOMException("Write permission denied.", "NotAllowedError")
        }
      })
      const block = page.locator(studio).first()
      await block.hover()
      await block.getByRole("button", { name: "Copy code" }).click()
      await block.getByRole("button", { name: "Copy failed" }).waitFor({ timeout: 5000 })
      eq(await page.evaluate(() => window.__asked), true, "precondition: the clipboard refused")
      await block.getByRole("button", { name: "Copy code" }).waitFor({ timeout: 5000 })
      await block.locator(".pg-code-copy").click()
      await block.getByRole("button", { name: "Copy failed" }).waitFor({ timeout: 5000 })
      await page.evaluate(() => {
        navigator.clipboard.writeText = async () => {}
      })
      await block.locator(".pg-code-copy").click()
      await block.getByRole("button", { name: "Copied" }).waitFor({ timeout: 5000 })
      eq(errors.join("; "), "")
    } finally {
      page.off("pageerror", note)
    }
  })

  await test("without the async clipboard, as on a plain HTTP page, the button still copies the block's text", async () => {
    await openHome(page)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
      document.addEventListener("copy", () => {
        window.__copied = document.activeElement.value
      })
    })
    eq(await page.evaluate(() => navigator.clipboard), undefined, "precondition: no async clipboard")
    const block = page.locator(studio).first()
    await block.hover()
    await block.locator(".pg-code-copy").click()
    await block.getByRole("button", { name: "Copied" }).waitFor({ timeout: 5000 })
    eq(await page.evaluate(() => window.__copied), await block.locator("code").textContent())
  })

  await test("no component's install line runs under the copy button at 320", async () => {
    await withTouch(320, async (phone) => {
      await phone.goto(`${baseUrl}/#attachment-viewer`)
      const install = phone.locator(".pg-install-block")
      await install.waitFor()
      eq(await install.locator("code").textContent(), "npx --no van add attachment-viewer")
      eq(await textUnderButton(install), 0, "install line under the button")
      await phone.evaluate(() => (document.documentElement.dir = "rtl"))
      eq(await install.evaluate((el) => getComputedStyle(el).direction), "rtl", "precondition: the block reads right to left")
      eq(await textUnderButton(install), 0, "install line under the button in RTL")
    })
  })

  await test("without the async clipboard, a code block in the theme sheet still copies its text", async () => {
    await openHome(page)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
      document.addEventListener("copy", () => {
        window.__copied = document.activeElement.value
      })
    })
    eq(await page.evaluate(() => navigator.clipboard), undefined, "precondition: no async clipboard")
    await page.locator('[data-pg="theme-trigger"]').click()
    try {
      const block = page.locator(".pg-theme-panel .pg-code-block").first()
      await block.waitFor()
      eq(await page.locator("dialog.pg-theme-panel").evaluate((el) => el.matches(":modal")), true, "precondition: the sheet is modal")
      await block.hover()
      await block.locator(".pg-code-copy").click()
      await block.getByRole("button", { name: /^(Copied|Copy failed)$/ }).waitFor({ timeout: 5000 })
      eq(await block.locator(".pg-code-copy").getAttribute("aria-label"), "Copied")
      eq(await page.evaluate(() => window.__copied), await block.locator("code").textContent())
    } finally {
      await page.keyboard.press("Escape")
    }
  })
}

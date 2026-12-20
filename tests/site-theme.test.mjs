export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"
  const { validate } = await import(new URL("../scripts/config-schema.mjs", import.meta.url))

  // The store reads storage and the scheme once, at load; a same-hash goto would not reload it.
  const load = async (scheme = "light") => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
  }

  const read = () =>
    page.evaluate(async (key) => {
      const root = document.documentElement
      const button = [...document.querySelectorAll(".pg-main .btn")].find((el) => el.className.trim() === "btn" && !el.disabled)
      // The fill transitions to a new brand; read it once it has arrived.
      await Promise.allSettled(button.getAnimations().map((animation) => animation.finished))
      const style = getComputedStyle(button)
      return {
        fill: style.backgroundColor,
        corner: style.borderTopLeftRadius,
        scale: getComputedStyle(root).getPropertyValue("--density-scale").trim(),
        primary: root.style.getPropertyValue("--primary"),
        radius: root.style.getPropertyValue("--radius"),
        density: root.getAttribute("data-density"),
        stored: localStorage.getItem(key),
      }
    }, KEY)

  const forget = async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.evaluate((key) => localStorage.removeItem(key), KEY)
  }

  const panel = page.locator(".pg-theme-panel")
  const reset = page.locator('[data-pg="theme-reset"]')
  const openPanel = async () => {
    await page.locator('[data-pg="theme-trigger"]').click()
    await panel.locator(".pg-ss-swatch").first().waitFor()
  }

  try {
    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: the panel repaints a docs page by brand, radius and density, a reload keeps it, and reset undoes it`, async () => {
        await forget()
        await load(scheme)
        const base = await read()
        eq(JSON.stringify([base.primary, base.radius, base.density, base.stored]), '["","",null,null]', "precondition: an untouched root and no stored theme")
        eq(base.scale, "1", "precondition: density scale")

        await openPanel()
        eq(await reset.getAttribute("aria-disabled"), "true", "reset reads as disabled on the default theme")
        await panel.locator('.pg-ss-swatch[aria-label="Violet"]').click()
        await panel.locator('[role="slider"]').focus()
        await page.keyboard.press("End")
        await panel.locator('[role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()

        const themed = await read()
        eq(themed.fill !== base.fill, true, `button fill ${base.fill} -> ${themed.fill}`)
        eq(themed.radius, "20px", "root --radius")
        eq(themed.corner !== base.corner, true, `button corner ${base.corner} -> ${themed.corner}`)
        eq(themed.scale, "1.25", "density scale")
        eq(themed.density, "spacious", "root data-density")
        const spill = await panel.evaluate((el) => ({
          panel: el.scrollWidth - el.clientWidth,
          config: Math.max(...[...el.querySelectorAll(".pg-code-pre")].map((pre) => pre.scrollWidth - pre.clientWidth)),
        }))
        eq(JSON.stringify(spill), '{"panel":0,"config":0}', "nothing in the panel scrolls sideways at the widest settings")

        const config = JSON.parse(await panel.locator(".pg-ss-file + .pg-code-block pre").textContent())
        eq(validate(config).errors.join("; "), "", "van.config.json errors")
        eq(JSON.stringify([config.theme.radius, config.theme.density, "brand" in config.theme]), '["1.25rem","spacious",true]', "config follows the panel")

        await load(scheme)
        const kept = await read()
        eq(JSON.stringify([kept.fill, kept.corner, kept.scale]), JSON.stringify([themed.fill, themed.corner, themed.scale]), "a reload keeps the theme")

        await openPanel()
        await reset.click()
        eq(JSON.stringify(await read()), JSON.stringify(base), "reset restores the untouched page")
      })
    }

    await test("a stored theme with unlisted values loads as defaults, or clamps", async () => {
      await forget()
      await load()
      const base = await read()
      const cases = [
        ['{"brand":"x;--primary:red","radius":999,"density":"<b>"}', "20px"],
        ['{"brand":"violet","radius":"12","density":"compact"}', ""],
        ["{{", ""],
        ['"violet"', ""],
        ["null", ""],
      ]
      for (const [stored, radius] of cases) {
        await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, stored])
        await load()
        const loaded = await read()
        eq(loaded.radius, radius, `${stored}: root --radius`)
        if (stored.includes('"violet","radius"')) {
          eq(loaded.fill !== base.fill, true, `${stored}: a listed brand does load`)
          eq(loaded.density, "compact", `${stored}: a listed density does load`)
        } else {
          eq(loaded.primary, "", `${stored}: root --primary`)
          eq(loaded.density, null, `${stored}: root data-density`)
          eq(loaded.fill, base.fill, `${stored}: button fill`)
        }
      }
    })

    await test("a theme still applies when storage refuses the write", async () => {
      await forget()
      await load()
      const base = await read()
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException("full", "QuotaExceededError")
        }
      })
      await openPanel()
      await panel.locator('.pg-ss-swatch[aria-label="Violet"]').click()
      const themed = await read()
      eq(themed.stored, null, "precondition: nothing was stored")
      eq(themed.fill !== base.fill, true, `button fill ${base.fill} -> ${themed.fill}`)
    })

    await test("a panel that fails to load leaves a retry inside the popover and the site on screen", async () => {
      await forget()
      const chunk = /\/theme-panel\.jsx/
      await page.route(chunk, (route) => route.abort())
      try {
        await load()
        await page.locator('[data-pg="theme-trigger"]').click()
        await page.locator(".error-boundary").waitFor()
        eq(await panel.locator(".error-boundary").count(), 1, "the retry sits in the popover")
        eq(await page.locator('.pg-main > h2:text-is("Button")').isVisible(), true, "the page still renders")
      } finally {
        await page.unroute(chunk)
      }
      const reloaded = page.waitForEvent("load")
      await panel.locator(".error-boundary-retry").click()
      await reloaded
      await openPanel()
      eq(await panel.locator(".error-boundary").count(), 0, "Try again loads the panel")
    })

    await test("the keyboard resets without losing its place, and Escape returns to the trigger", async () => {
      await forget()
      await load()
      await openPanel()
      await panel.locator('.pg-ss-swatch[aria-label="Violet"]').press("Enter")
      eq((await read()).density === null && (await read()).primary !== "", true, "precondition: the brand is set")
      await reset.press("Enter")
      eq((await read()).primary, "", "reset ran")
      eq(await reset.evaluate((el) => el === document.activeElement), true, "focus stays on Reset")
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "hidden" })
      eq(await page.locator('[data-pg="theme-trigger"]').evaluate((el) => el === document.activeElement), true, "focus returns to the trigger")
    })

    await test("the home studio's stage keeps its own theme under a site theme", async () => {
      const stage = async () => {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#home`)
        const create = page.locator(".pg-ss-actions .btn").last()
        await create.waitFor()
        return create.evaluate((el) => {
          const style = getComputedStyle(el)
          return [style.backgroundColor, style.borderTopLeftRadius, style.height, style.paddingInlineStart].join(" ")
        })
      }
      await forget()
      const before = await stage()
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"violet","radius":20,"density":"spacious"}'), KEY)
      const after = await stage()
      eq(await page.evaluate(() => document.documentElement.getAttribute("data-density")), "spacious", "precondition: the site is themed")
      eq(after, before, "Create button")
    })

    await test("in a short window the open panel scrolls inside the viewport", async () => {
      await forget()
      await page.setViewportSize({ width: 1280, height: 400 })
      await load()
      await openPanel()
      const box = await panel.boundingBox()
      eq(box.y >= 0 && box.y + box.height <= 400, true, `panel at ${box.y}, ${box.height} tall`)
      await reset.scrollIntoViewIfNeeded()
      const last = await reset.boundingBox()
      eq(last.y + last.height <= box.y + box.height, true, "Reset can be scrolled to")
      await page.setViewportSize({ width: 1280, height: 720 })
    })

    await test("on a page that loads no code block of its own, the panel's config keeps its frame", async () => {
      await forget()
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/#home`)
      await openPanel()
      eq(await panel.locator(".pg-code-copy").first().evaluate((el) => getComputedStyle(el).position), "absolute", "copy button sits in the block's corner")
    })

    await test("at 390px the theme button and its open panel stay inside the viewport", async () => {
      await forget()
      await page.setViewportSize({ width: 390, height: 900 })
      await load()
      const within = (box) => box.x >= 0 && box.x + box.width <= 390
      const trigger = await page.locator('[data-pg="theme-trigger"]').boundingBox()
      eq(within(trigger), true, `trigger at ${trigger.x}, ${trigger.width} wide`)
      eq(trigger.width, trigger.height, "the trigger keeps its square")
      await openPanel()
      const open = await panel.boundingBox()
      eq(within(open), true, `panel at ${open.x}, ${open.width} wide`)
      eq(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "sideways scroll")
    })
  } finally {
    // Every suite shares this page and origin: a theme left in storage would restyle all that follow.
    await forget()
    await page.goto("about:blank")
    await page.setViewportSize({ width: 1280, height: 720 })
  }
}

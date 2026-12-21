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
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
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
          panel: Math.max(...[el, el.querySelector(".pg-theme-body")].map((box) => box.scrollWidth - box.clientWidth)),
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
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--primary") !== "")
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
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--primary") !== "")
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

    await test("every brand's config builds, with the light colour the site paints", async () => {
      const { generate } = await import(new URL("../scripts/build-theme.mjs", import.meta.url))
      await forget()
      await load()
      await openPanel()
      const { BRANDS } = await import(new URL("../site/theme.js", import.meta.url))
      const failed = []
      for (const swatch of await panel.locator(".pg-ss-swatch").all()) {
        await swatch.click()
        await page.waitForFunction((el) => el.getAttribute("aria-pressed") === "true", await swatch.elementHandle())
        const config = JSON.parse(await panel.locator(".pg-ss-file + .pg-code-block pre").textContent())
        const name = await swatch.getAttribute("aria-label")
        try {
          const css = generate(config)
          const { brand, light } = BRANDS.find((b) => b.name === name)
          if (brand && !css.includes(`--primary: light-dark(${light},`)) failed.push(`${name}: the site paints ${light}`)
        } catch (error) {
          failed.push(`${name}: ${error.message}`)
        }
      }
      eq(failed.join("; "), "", "configs van build rejects")
    })

    await test("the site paints the corners its config builds", async () => {
      const { generate } = await import(new URL("../scripts/build-theme.mjs", import.meta.url))
      await forget()
      await load()
      const sheet = await page.addStyleTag({ content: generate({ theme: { radius: "1.25rem" } }) })
      const built = (await read()).corner
      await sheet.evaluate((el) => el.remove())
      await openPanel()
      await panel.locator('[role="slider"]').focus()
      await page.keyboard.press("End")
      eq((await read()).corner, built, "button corner at radius 20")
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "detached" })

      await page.goto(`${baseUrl}/#home`)
      await page.locator('.pg-ss-controls [role="slider"]').focus()
      await page.keyboard.press("End")
      const stage = await page.locator(".pg-ss-actions .btn").last().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)
      eq(stage, built, "the home studio's button corner at radius 20")
    })

    await test("every brand's button text reaches 4.5:1", async () => {
      const { contrastRatio } = await import(new URL("../scripts/build-theme.mjs", import.meta.url))
      const { BRANDS } = await import(new URL("../site/theme.js", import.meta.url))
      const low = BRANDS.flatMap((b) => [
        [`${b.name} light`, contrastRatio(b.fgLight, b.light)],
        [`${b.name} dark`, contrastRatio(b.fgDark, b.dark)],
      ]).filter(([, ratio]) => ratio < 4.5)
      eq(low.map(([name, ratio]) => `${name} ${ratio.toFixed(2)}`).join("; "), "", "brands under 4.5:1")
    })

    await test("in a short window Reset keeps the height it has in a tall one", async () => {
      await forget()
      const heightAt = async (windowHeight) => {
        await page.setViewportSize({ width: 1280, height: windowHeight })
        await load()
        await openPanel()
        return reset.evaluate((el) => el.offsetHeight)
      }
      try {
        const tall = await heightAt(1000)
        eq(tall, 32, "precondition: Reset is a small button in a tall window")
        eq(await heightAt(400), tall, "Reset height in a 400px window")
      } finally {
        await page.setViewportSize({ width: 1280, height: 720 })
      }
    })

    await test("the studio skeleton is as tall as the studio at 1440", async () => {
      await forget()
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto("about:blank")
      const chunk = /\/pages\/home\/showcase-studio\.jsx/
      let release
      const gate = new Promise((resolve) => { release = resolve })
      const hold = async (route) => { await gate; await route.continue() }
      await page.route(chunk, hold)
      try {
        await page.goto(`${baseUrl}/#home`)
        const skeleton = page.locator('.pg-hd-skeleton[data-section="studio"]')
        await skeleton.waitFor()
        const held = await skeleton.evaluate((el) => el.getBoundingClientRect().height)
        release()
        await page.locator(".pg-ss-card").first().waitFor()
        const height = await page.locator(".pg-ss").evaluate((el) => el.getBoundingClientRect().height)
        eq(Math.abs(height - held) < 2, true, `skeleton ${held}px, studio ${height}px`)
      } finally {
        release()
        await page.unroute(chunk, hold)
        await page.setViewportSize({ width: 1280, height: 720 })
      }
    })

    await test("the theme button opens a full-height sheet that slides in from the right edge, its header in view at any scroll", async () => {
      await forget()
      await load()
      const rect = () => panel.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })
      try {
        for (const [width, height] of [[390, 844], [800, 900], [1440, 900]]) {
          await page.setViewportSize({ width, height })
          eq(await panel.count(), 0, `${width}: precondition: no sheet before the click`)
          // Holds the slide long enough to measure it.
          await page.evaluate(() => document.documentElement.style.setProperty("--motion-scale", "25"))
          await page.locator('[data-pg="theme-trigger"]').click()
          await panel.waitFor({ state: "attached" })
          const [slidingLeft] = await rect()
          await page.evaluate(() => document.documentElement.style.removeProperty("--motion-scale"))
          await panel.evaluate((el) => el.getAnimations().forEach((animation) => animation.finish()))
          await reset.waitFor()
          const [left, top, right, bottom] = await rect()
          eq(slidingLeft > left, true, `${width}: starts at ${slidingLeft}, rests at ${left}`)
          eq(JSON.stringify([top, right, bottom]), JSON.stringify([0, width, height]), `${width}: top, right and bottom edges`)
          eq(left >= 48, true, `${width}: the page shows beside the sheet, which starts at ${left}`)
          await reset.scrollIntoViewIfNeeded()
          eq(await panel.locator(".pg-theme-body").evaluate((el) => el.scrollTop > 0), true, `${width}: precondition: scrolled`)
          const close = await panel.locator(".dialog-close").boundingBox()
          eq(close.y >= 0 && close.y + close.height <= height, true, `${width}: Close stays on screen, at ${close.y}`)
          eq(await panel.evaluate((el) => getComputedStyle(el, "::backdrop").backgroundColor), "rgba(0, 0, 0, 0)", `${width}: the page behind is undimmed`)
          await page.evaluate(() => document.documentElement.style.setProperty("--motion-scale", "25"))
          await panel.locator(".dialog-close").click()
          await page.waitForFunction((rest) => document.querySelector(".pg-theme-panel")?.getBoundingClientRect().left > rest + 1, left)
          await page.evaluate(() => document.documentElement.style.removeProperty("--motion-scale"))
          await panel.evaluate((el) => el.getAnimations().forEach((animation) => animation.finish()))
          await panel.waitFor({ state: "detached" })
        }
      } finally {
        await page.setViewportSize({ width: 1280, height: 720 })
      }
    })

    await test("the sheet keeps its edge on a page that loads the kit's sheet styles", async () => {
      await forget()
      for (const [slug, title] of [["button", "Button"], ["sheet", "Sheet"]]) {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#${slug}`)
        await page.waitForSelector(`.pg-main > h2:text-is("${title}")`)
        await openPanel()
        eq(await panel.evaluate((el) => getComputedStyle(el).borderLeftStyle), "solid", `#${slug}: left border`)
      }
    })

    await test("on a scrolled page the top bar keeps its backing while the sheet is open", async () => {
      await forget()
      await load()
      const bar = page.locator(".pg-topnav")
      eq(await bar.getAttribute("data-scrolled"), "false", "precondition: clear at the top")
      await page.evaluate(() => window.scrollTo(0, 600))
      await page.locator('.pg-topnav[data-scrolled="true"]').waitFor()
      await openPanel()
      await page.waitForFunction(() => window.scrollY === 0)
      // The scroll event the lock causes arrives with the next frame.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await bar.getAttribute("data-scrolled"), "true", "with the sheet open")
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "detached" })
      await page.waitForFunction(() => window.scrollY === 600)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.locator('.pg-topnav[data-scrolled="false"]').waitFor()
    })

    await test("at 769px the shortcut hint never paints past the search pill however wide its text runs", async () => {
      await forget()
      await page.setViewportSize({ width: 769, height: 900 })
      try {
        await load()
        eq(await page.evaluate(() => getComputedStyle(document.querySelector(".pg-search-kbd")).display), "block", "precondition: the 48rem rule leaves the hint on")
        await page.addStyleTag({ content: "* { letter-spacing: 0.3em !important; }" })
        const hint = page.locator(".pg-search-kbd")
        // macOS shows the shorter ⌘K.
        await hint.evaluate((el) => { el.textContent = "Ctrl+K" })
        const inner = await hint.boundingBox()
        const pill = await page.locator(".pg-search-trigger").boundingBox()
        eq(inner === null || (inner.x >= pill.x && inner.x + inner.width <= pill.x + pill.width), true, `hint ${inner?.x}+${inner?.width}, pill ${pill.x}+${pill.width}`)
      } finally {
        await page.setViewportSize({ width: 1280, height: 720 })
      }
    })

    await test("an edit in a stale tab keeps the brand another tab saved since", async () => {
      const context = await page.context().browser().newContext()
      try {
        const open = async () => {
          const tab = await context.newPage()
          await tab.goto(`${baseUrl}/#button`)
          await tab.waitForSelector('.pg-main > h2:text-is("Button")')
          return tab
        }
        const openTheme = async (tab) => {
          await tab.locator('[data-pg="theme-trigger"]').click()
          await tab.locator(".pg-theme-panel .pg-ss-swatch").first().waitFor()
        }
        const stored = (tab) => tab.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY)

        const first = await open()
        const second = await open()
        await openTheme(second)
        await second.locator('.pg-theme-panel .pg-ss-swatch[aria-label="Violet"]').click()
        await second.waitForFunction(() => document.documentElement.style.getPropertyValue("--primary") !== "")
        eq((await stored(second)).brand, "violet", "precondition: the second tab saved its brand")

        await first.waitForFunction(() => document.documentElement.style.getPropertyValue("--primary") !== "")
        await openTheme(first)
        await first.locator('.pg-theme-panel [role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()
        const { brand, density } = await stored(first)
        eq(JSON.stringify([brand, density]), '["violet","spacious"]', "stored theme")
      } finally {
        await context.close()
      }
    })

    await test("the studio's van.config.json wraps instead of scrolling sideways", async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      try {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#home`)
        const pre = page.locator(".pg-ss-controls .pg-ss-file + .pg-code-block pre")
        await pre.waitFor()
        eq(await pre.evaluate((el) => el.scrollWidth - el.clientWidth), 0, "studio config sideways scroll")
      } finally {
        await page.setViewportSize({ width: 1280, height: 720 })
      }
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

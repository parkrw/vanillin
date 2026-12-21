export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"
  const { THEME_PRESETS, validate } = await import(new URL("../scripts/config-schema.mjs", import.meta.url))

  // The store reads the link, storage and the scheme once, at load.
  const open = async (scheme = "light", search = "") => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/${search}#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
  }
  const forget = async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.evaluate((key) => localStorage.removeItem(key), KEY)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
  }
  const read = () =>
    page.evaluate(async () => {
      const root = document.documentElement
      const button = [...document.querySelectorAll(".pg-main .btn")].find((el) => el.className.trim() === "btn" && !el.disabled)
      await Promise.allSettled(button.getAnimations().map((animation) => animation.finished))
      return {
        corner: getComputedStyle(button).borderTopLeftRadius,
        scale: getComputedStyle(root).getPropertyValue("--density-scale").trim(),
        radius: root.style.getPropertyValue("--radius"),
        density: root.getAttribute("data-density"),
        preset: root.getAttribute("data-preset"),
      }
    })

  const panel = page.locator(".pg-theme-panel")
  const chip = (name) => panel.locator(`[data-pg="theme-preset-${name}"]`)
  // A chip updates the page inside a view transition, a frame or more after the click.
  const choose = async (name) => {
    await chip(name).click()
    await page.waitForFunction((want) => (document.documentElement.getAttribute("data-preset") ?? "default") === want, name)
  }
  const openPanel = async () => {
    await page.locator('[data-pg="theme-trigger"]').click()
    await chip("default").waitFor()
  }
  const shown = () =>
    panel.evaluate((el) => [
      [...el.querySelectorAll('[data-pg^="theme-preset-"][aria-pressed="true"]')].map((chip) => chip.dataset.pg.replace("theme-preset-", "")).join(),
      el.querySelector('[data-pg="theme-preset-note"]')?.textContent ?? null,
    ])
  const locked = () =>
    panel.evaluate((el) => [
      el.querySelector('[role="slider"]').getAttribute("aria-disabled") === "true",
      [...el.querySelectorAll('[role="radiogroup"][aria-label="Density"] [role="radio"]')].every((radio) => radio.disabled),
    ])

  try {
    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: sharp squares a button over a set radius and density, and default hands both back`, async () => {
        await forget()
        await open(scheme)
        eq((await read()).preset, null, "precondition: no preset on an untouched root")

        await openPanel()
        const chips = await panel.locator('[data-pg^="theme-preset-"]').evaluateAll((els) => els.map((el) => el.dataset.pg.replace("theme-preset-", "")))
        eq(chips.join(), Object.keys(THEME_PRESETS).join(), "a chip per kit preset")

        await panel.locator('[role="slider"]').focus()
        await page.keyboard.press("End")
        await panel.locator('[role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()
        const set = await read()
        eq(JSON.stringify([set.radius, set.density, set.scale]), '["20px","spacious","1.25"]', "precondition: radius and density are set")
        eq(JSON.stringify(await locked()), "[false,false]", "precondition: the controls are live")
        eq(JSON.stringify(await shown()), '["default",null]', "precondition: default is the pressed chip and no note shows")

        await choose("sharp")
        const sharp = await read()
        eq(sharp.corner, "0px", "button corner under sharp")
        eq(JSON.stringify([sharp.preset, sharp.radius, sharp.density, sharp.scale]), '["sharp","",null,"0.75"]', "the preset governs radius and density")
        eq(JSON.stringify(await locked()), "[true,true]", "radius and density are disabled")
        eq(JSON.stringify(await shown()), '["sharp","This preset sets radius, density, shadow, text size, control size, and focus ring."]', "sharp is the only pressed chip and the note shows")

        const config = JSON.parse(await panel.locator(".pg-ss-file + .pg-code-block pre").textContent())
        eq(validate(config).errors.join("; "), "", "van.config.json errors")
        eq(JSON.stringify(config.theme), '{"preset":"sharp"}', "config")

        await choose("default")
        eq(JSON.stringify(await read()), JSON.stringify(set), "default hands radius and density back")
        eq(JSON.stringify(await shown()), '["default",null]', "default is pressed again and the note is gone")
      })
    }

    await test("a reload and a share link restore the preset, and an unlisted preset name is ignored", async () => {
      await forget()
      await open()
      const base = await read()
      await openPanel()
      await choose("soft")
      const soft = await read()
      eq(soft.corner !== base.corner, true, `button corner ${base.corner} -> ${soft.corner}`)
      const link = await panel.locator('[data-pg="theme-share"]').inputValue()
      eq(link, `${baseUrl}/?theme=ink-10-comfortable-soft#button`, "share link")

      await open()
      eq(JSON.stringify(await read()), JSON.stringify(soft), "a reload keeps the preset")

      await forget()
      await page.goto("about:blank")
      await page.goto(link)
      await page.waitForSelector('.pg-main > h2:text-is("Button")')
      eq(JSON.stringify(await read()), JSON.stringify(soft), "the link restores the preset")

      await forget()
      await open("light", "?theme=ink-10-comfortable-evil")
      eq(JSON.stringify(await read()), JSON.stringify(base), "an unlisted preset in a link")

      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"ink","radius":10,"density":"comfortable","preset":"<b>"}'), KEY)
      await open()
      eq(JSON.stringify(await read()), JSON.stringify(base), "an unlisted preset in storage")
    })

    await test("rounded and soft keep radius and density live beside the preset, and compact governs density alone", async () => {
      await forget()
      await open()
      await openPanel()
      await panel.locator('[role="slider"]').focus()
      await page.keyboard.press("End")
      await panel.locator('[role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()
      const config = async () => JSON.parse(await panel.locator(".pg-ss-file + .pg-code-block pre").textContent())
      const got = {}
      for (const name of ["rounded", "soft", "compact"]) {
        await choose(name)
        const { corner, radius, density, scale } = await read()
        const theme = await config()
        eq(validate(theme).errors.join("; "), "", `${name}: van.config.json errors`)
        got[name] = { corner, radius, density, scale, locked: await locked(), note: (await shown())[1], config: theme.theme }
      }
      eq(JSON.stringify(got.rounded), '{"corner":"52px","radius":"20px","density":"spacious","scale":"1.25","locked":[false,false],"note":"This preset sets shadow.","config":{"preset":"rounded","radius":"1.25rem","density":"spacious"}}', "rounded scales its corners off the set radius and keeps Roomy")
      eq(JSON.stringify(got.soft), '{"corner":"52px","radius":"20px","density":"spacious","scale":"1.25","locked":[false,false],"note":"This preset sets shadow.","config":{"preset":"soft","radius":"1.25rem","density":"spacious"}}', "soft keeps radius and density")
      eq(JSON.stringify(got.compact), '{"corner":"20px","radius":"20px","density":null,"scale":"0.75","locked":[false,true],"note":"This preset sets density, shadow, and control size.","config":{"preset":"compact","radius":"1.25rem"}}', "compact governs density and leaves the radius live")
    })

    await test("a site preset leaves the studio stage to the studio's own config", async () => {
      const stage = () =>
        page.evaluate(() => {
          const el = document.querySelector(".pg-ss-stage")
          const create = [...el.querySelectorAll(".pg-ss-actions .btn")].at(-1)
          return { scale: getComputedStyle(el).getPropertyValue("--control-scale").trim(), height: create.getBoundingClientRect().height }
        })
      const home = async () => {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#home`)
        await page.locator(".pg-ss-stage .pg-ss-actions .btn").last().waitFor()
      }
      await forget()
      await home()
      const base = await stage()
      eq(base.scale, "1", "precondition: no preset, stage control scale")
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"ink","radius":10,"density":"comfortable","preset":"sharp"}'), KEY)
      await home()
      eq(await page.evaluate(() => document.documentElement.getAttribute("data-preset")), "sharp", "precondition: the site runs sharp")
      eq(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--control-scale").trim()), "0.889", "precondition: the root takes sharp's control scale")
      const config = JSON.parse(await page.locator(".pg-ss-file + .pg-code-block pre").textContent())
      eq("preset" in config.theme, false, "precondition: the studio's config carries no preset")
      const got = await stage()
      eq(got.scale, base.scale, "stage --control-scale")
      eq(got.height, base.height, "stage Create button height")
    })

    await test("Reset is live under a preset alone, and clears it", async () => {
      await forget()
      await open()
      const base = await read()
      await openPanel()
      const reset = page.locator('[data-pg="theme-reset"]')
      eq(await reset.getAttribute("aria-disabled"), "true", "precondition: Reset is off on an untouched theme")
      await choose("sharp")
      eq(await reset.getAttribute("aria-disabled"), null, "Reset is live under a preset alone")
      await reset.click()
      eq(JSON.stringify(await read()), JSON.stringify(base), "Reset clears the preset")
      eq(JSON.stringify(await locked()), "[false,false]", "the controls are live again")
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "nothing is stored")
    })
  } finally {
    // Every suite shares this page and origin: a theme left in storage would restyle all that follow.
    await forget()
    await page.goto("about:blank")
  }
}

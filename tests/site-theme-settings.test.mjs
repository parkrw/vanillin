export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"
  const { validate } = await import(new URL("../scripts/config-schema.mjs", import.meta.url))
  const { SETTINGS } = await import(new URL("../site/theme.js", import.meta.url))
  const VARS = ["--shadow-strength", "--text-scale", "--control-scale", "--border-width", "--ring-width", "--weight-normal", "--weight-medium", "--weight-semibold", "--disabled-opacity"]
  const MOVES = { shadow: ["strong", "shadow"], text: ["large", "size"], control: ["dense", "height"], border: ["thick", "border"], ring: ["thick", "ring"], weight: ["heavy", "weight"], disabled: ["faint", "opacity"] }
  const ALL = "violet-20-spacious-shadow.strong-text.large-control.dense-border.thick-ring.thick-weight.heavy-disabled.faint"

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
  // A keypress first makes the programmatic focus that follows match :focus-visible.
  const read = async () => {
    await page.keyboard.press("Shift")
    return page.evaluate(async (vars) => {
      const root = document.documentElement
      const buttons = [...document.querySelectorAll(".pg-main .btn")]
      const plain = buttons.find((el) => el.className.trim() === "btn" && !el.disabled)
      const outline = buttons.find((el) => el.className.trim() === "btn btn--outline" && !el.disabled)
      const off = buttons.find((el) => el.disabled)
      const settle = (el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
      await settle(plain)
      const style = getComputedStyle(plain)
      const got = {
        shadow: style.boxShadow,
        size: style.fontSize,
        height: style.height,
        weight: style.fontWeight,
        border: getComputedStyle(outline).borderTopWidth,
        opacity: getComputedStyle(off).opacity,
      }
      plain.focus()
      await settle(plain)
      got.ring = getComputedStyle(plain).boxShadow
      plain.blur()
      await settle(plain)
      got.inline = vars.filter((name) => root.style.getPropertyValue(name) !== "")
      got.style = root.getAttribute("style") ?? ""
      got.preset = root.getAttribute("data-preset")
      return got
    }, VARS)
  }
  const looks = ({ shadow, size, height, weight, border, opacity, ring }) => JSON.stringify({ shadow, size, height, weight, border, opacity, ring })

  const panel = page.locator(".pg-theme-panel")
  const more = panel.locator('[data-pg="theme-more"]')
  const group = (key) => panel.locator(`[role="radiogroup"][aria-label="${SETTINGS[key].label}"]`)
  const radio = (key, id) => group(key).locator('[role="radio"]', { hasText: new RegExp(`^${id}$`) })
  const openPanel = async () => {
    await page.locator('[data-pg="theme-trigger"]').click()
    await more.waitFor()
  }
  const expand = async () => {
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click()
    await group("disabled").waitFor()
    // A click while the content still grows can press one option and release on another.
    await panel.locator(".collapsible-content:has(.pg-theme-settings)").evaluate((el) => Promise.allSettled(el.getAnimations().map((animation) => animation.finished)))
  }
  const choose = async (key, id) => {
    await radio(key, id).click()
    await group(key).locator('[aria-checked="true"]', { hasText: new RegExp(`^${id}$`) }).waitFor()
  }
  // read() focuses a button on the page, which would dismiss the open panel.
  const inPanel = async (fn) => {
    await openPanel()
    await expand()
    const out = await fn()
    await page.keyboard.press("Escape")
    await panel.waitFor({ state: "hidden" })
    return out
  }
  const preset = async (name) => {
    await panel.locator(`[data-pg="theme-preset-${name}"]`).click()
    await page.waitForFunction((want) => (document.documentElement.getAttribute("data-preset") ?? "default") === want, name)
  }
  const config = async () => JSON.parse(await panel.locator(".pg-ss-file + .pg-code-block pre").textContent())
  const locked = () =>
    Promise.all(Object.keys(SETTINGS).map(async (key) => [key, await group(key).locator('[role="radio"]').evaluateAll((els) => els.every((el) => el.disabled))]))
      .then((pairs) => pairs.filter(([, off]) => off).map(([key]) => key).join())

  try {
    await test("an untouched site writes none of the settings, and More settings opens closed each time", async () => {
      await forget()
      await open()
      const base = await read()
      eq(JSON.stringify([base.inline, base.style]), '[[],""]', "root inline style")
      await openPanel()
      eq(await more.getAttribute("aria-expanded"), "false", "More settings is closed on open")
      eq(Object.keys((await config()).theme).filter((key) => key in SETTINGS).join(), "", "no setting in the config")
      await expand()
      eq(JSON.stringify(Object.fromEntries(await Promise.all(Object.keys(SETTINGS).map(async (key) => [key, await group(key).locator('[aria-checked="true"]').textContent()])))), JSON.stringify(Object.fromEntries(Object.entries(SETTINGS).map(([key, setting]) => [key, setting.initial]))), "each setting shows its default")
      await page.keyboard.press("Escape")
      await panel.waitFor({ state: "hidden" })
      await openPanel()
      eq(await more.getAttribute("aria-expanded"), "false", "More settings is closed when the panel opens again")
    })

    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: each setting restyles a button off its default, and its default takes the variables off the root`, async () => {
        await forget()
        await open(scheme)
        const base = await read()
        for (const [key, [id, property]] of Object.entries(MOVES)) {
          const theme = await inPanel(async () => {
            await choose(key, id)
            return (await config()).theme
          })
          const moved = await read()
          eq(moved[property] !== base[property], true, `${key}.${id}: ${property} ${base[property]} -> ${moved[property]}`)
          eq(moved.inline.length > 0, true, `${key}.${id}: its variable is on the root`)
          eq(validate({ theme }).errors.join("; "), "", `${key}.${id}: van.config.json errors`)
          eq(Object.keys(theme).filter((name) => name in SETTINGS).join(), key, `${key}.${id}: settings in the config`)
          await inPanel(() => choose(key, SETTINGS[key].initial))
          const back = await read()
          eq(looks(back), looks(base), `${key}: the default restores the button`)
          eq(JSON.stringify(back.inline), "[]", `${key}: no setting variable left on the root`)
        }
      })
    }

    await test("a reload and the share link restore all seven settings, and Reset clears them", async () => {
      await forget()
      await open()
      const base = await read()
      const link = await inPanel(async () => {
        for (const [key, [id]] of Object.entries(MOVES)) await choose(key, id)
        return panel.locator('[data-pg="theme-share"]').inputValue()
      })
      const set = await read()
      eq(set.inline.length, VARS.length, "every setting variable is on the root")
      eq(link, `${baseUrl}/?theme=ink-10-comfortable-shadow.strong-text.large-control.dense-border.thick-ring.thick-weight.heavy-disabled.faint#button`, "share link")

      await open()
      eq(looks(await read()), looks(set), "a reload keeps the settings")

      await forget()
      await page.goto("about:blank")
      await page.goto(link)
      await page.waitForSelector('.pg-main > h2:text-is("Button")')
      eq(looks(await read()), looks(set), "the link restores the settings")

      await inPanel(() => panel.locator('[data-pg="theme-reset"]').click())
      const reset = await read()
      eq(looks(reset), looks(base), "Reset restores the button")
      eq(JSON.stringify([reset.inline, reset.style]), '[[],""]', "Reset clears the root")
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "Reset clears the stored theme")
    })

    await test("a preset governs only the settings it sets, and default hands the kept values back", async () => {
      await forget()
      await open()
      await inPanel(async () => {
        for (const [key, [id]] of Object.entries(MOVES)) await choose(key, id)
      })
      const set = await read()
      const note = () => panel.locator('[data-pg="theme-preset-note"]').textContent()
      const under = (name) =>
        inPanel(async () => {
          await preset(name)
          return { locked: await locked(), config: (await config()).theme, note: name === "default" ? null : await note() }
        })

      const sharpPanel = await under("sharp")
      const sharp = await read()
      eq(sharpPanel.locked, "shadow,text,control,ring", "sharp disables shadow, text, control and ring")
      eq(sharp.inline.join(), "--border-width,--weight-normal,--weight-medium,--weight-semibold,--disabled-opacity", "sharp: root inline variables")
      eq(JSON.stringify([sharp.border, sharp.weight, sharp.opacity]), JSON.stringify([set.border, set.weight, set.opacity]), "border, weight and disabled still apply under sharp")
      eq(validate({ theme: sharpPanel.config }).errors.join("; "), "", "sharp: van.config.json errors")
      eq(Object.keys(sharpPanel.config).join(), "preset,border,weight,disabled", "sharp: config keys")
      eq(sharpPanel.note, "This preset sets radius, density, shadow, text size, control size, and focus ring.", "sharp: the readout names what is locked")

      const roundedPanel = await under("rounded")
      const rounded = await read()
      eq(roundedPanel.locked, "shadow", "rounded disables only shadow")
      eq(rounded.inline.includes("--shadow-strength"), false, "rounded: no shadow strength on the root")
      eq(rounded.inline.length, VARS.length - 1, "rounded: every other setting is on the root")
      eq(validate({ theme: roundedPanel.config }).errors.join("; "), "", "rounded: van.config.json errors")
      eq(Object.keys(roundedPanel.config).join(), "preset,radius,density,text,control,border,ring,weight,disabled", "rounded: config keys")
      eq(roundedPanel.note, "This preset sets shadow.", "rounded: readout")

      const defaultPanel = await under("default")
      eq(looks(await read()), looks(set), "default hands every kept value back")
      eq(defaultPanel.locked, "", "nothing is disabled under default")
    })

    await test("records and links made before the settings load as they did, and hostile link parts never reach the root", async () => {
      await forget()
      await open("light", "?theme=violet-20-spacious")
      const plain = await read()
      eq(JSON.stringify([plain.inline, plain.preset, plain.style.includes("--radius: 20px")]), "[[],null,true]", "violet-20-spacious")

      await forget()
      await open("light", "?theme=violet-20-spacious-sharp")
      const sharp = await read()
      eq(JSON.stringify([sharp.inline, sharp.preset]), '[[],"sharp"]', "violet-20-spacious-sharp")

      await forget()
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"violet","radius":20,"density":"spacious","preset":"default"}'), KEY)
      await open()
      eq(looks(await read()), looks(plain), "a record stored before the settings")

      const hostile = ["violet-20-spacious-border.thick", "border.bogus", "nope.x", "constructor.constructor", "__proto__.polluted", "toString.x", "weight.heavy", "weight.light", "shadow.strong.x", "text.<b>"].join("-")
      await forget()
      await open("light", `?theme=${encodeURIComponent(hostile)}`)
      const got = await read()
      eq(got.inline.join(), "--border-width,--weight-normal,--weight-medium,--weight-semibold", "only the known parts apply")
      eq(/constructor|function|proto|polluted|bogus|<|>/.test(got.style), false, `root style is "${got.style}"`)
      const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY)
      eq(JSON.stringify([stored.border, stored.weight, stored.shadow, stored.preset]), '["thick","light","default","default"]', "an unknown option is ignored, the last repeat wins")
      eq(await page.evaluate(() => ({}).polluted), undefined, "no prototype pollution")
    })

    await test("with Large text the page never scrolls sideways, and the expanded panel scrolls inside itself to Reset", async () => {
      await forget()
      await open("light", "?theme=ink-10-comfortable-text.large")
      eq((await read()).inline.join(), "--text-scale", "precondition: Large text is on the root")
      for (const [route, width] of [["home", 390], ["home", 800], ["button", 390], ["button", 800]]) {
        await page.setViewportSize({ width, height: 900 })
        await page.evaluate((hash) => { location.hash = hash }, route)
        await page.locator(route === "home" ? ".pg-ss-stage" : '.pg-main > h2:text-is("Button")').waitFor()
        const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        eq(spill, 0, `#${route} at ${width}px: sideways scroll`)
        const trigger = await page.locator('[data-pg="theme-trigger"]').boundingBox()
        eq(trigger.x >= 0 && trigger.x + trigger.width <= width, true, `${width}px: trigger at ${trigger.x}, ${trigger.width} wide`)
      }
      await page.setViewportSize({ width: 390, height: 500 })
      await openPanel()
      await expand()
      const box = await panel.boundingBox()
      eq(box.y >= 0 && box.y + box.height <= 500 && box.x >= 0 && box.x + box.width <= 390, true, `panel at ${box.x}, ${box.y}, ${box.width} x ${box.height}`)
      eq(await panel.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth), true, "the panel scrolls down, not sideways")
      const reset = panel.locator('[data-pg="theme-reset"]')
      await reset.scrollIntoViewIfNeeded()
      const last = await reset.boundingBox()
      eq(last.y >= box.y && last.y + last.height <= box.y + box.height, true, "Reset can be scrolled to")
    })

    await test("the home studio's stage keeps the kit's settings under a site that sets all seven", async () => {
      const stage = async (search = "") => {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/${search}#home`)
        const create = page.locator(".pg-ss-stage .pg-ss-actions .btn").last()
        await create.waitFor()
        await page.keyboard.press("Shift")
        return create.evaluate(async (el) => {
          const settle = () => Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
          await settle()
          const style = getComputedStyle(el)
          const got = [style.boxShadow, style.fontSize, style.height, style.fontWeight, style.borderTopWidth]
          el.focus()
          await settle()
          got.push(getComputedStyle(el).boxShadow)
          el.blur()
          return got.join(" | ")
        })
      }
      await forget()
      const before = await stage()
      const after = await stage(`?theme=${ALL}`)
      eq(await page.evaluate(() => document.documentElement.style.getPropertyValue("--text-scale")), "1.125", "precondition: the site runs Large text")
      eq(after, before, "Create button")
    })
    await test("More settings leaves room for the focus ring on its outer options", async () => {
      await forget()
      await open()
      const room = await inPanel(() =>
        panel.locator(".collapsible-content:has(.pg-theme-settings)").evaluate((content) => {
          const clip = content.getBoundingClientRect()
          const row = [...content.querySelectorAll('[role="radiogroup"]')].at(-1)
          const first = row.firstElementChild.getBoundingClientRect()
          const last = row.lastElementChild.getBoundingClientRect()
          const ring = parseFloat(getComputedStyle(content).getPropertyValue("--ring-width"))
          return [first.left - clip.left, clip.right - last.right, clip.bottom - first.bottom].map((gap) => gap >= ring - 0.5)
        }),
      )
      eq(JSON.stringify(room), "[true,true,true]", "room for the ring at the left, right and bottom")
    })

    await test("the studio stage keeps the kit's inherited font weight and size under a Heavy, Large site", async () => {
      const text = async (search = "") => {
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/${search}#home`)
        await page.locator(".pg-ss-stage .alert-description").first().waitFor()
        return page.evaluate(() =>
          [".alert-description", ".calendar-day-button"].map((selector) => {
            const style = getComputedStyle(document.querySelector(`.pg-ss-stage ${selector}`))
            return `${selector} ${style.fontWeight} ${style.fontSize}`
          }).join(),
        )
      }
      await forget()
      const before = await text()
      const after = await text("?theme=ink-10-comfortable-weight.heavy-text.large")
      eq(await page.evaluate(() => document.documentElement.style.getPropertyValue("--weight-normal")), "500", "precondition: the site runs Heavy")
      eq(after, before, "stage text weight and size")
    })
    await test("every More settings option stays inside the panel with all seven settings moved", async () => {
      await forget()
      await open("light", `?theme=${ALL.replace("violet-20-spacious", "ink-10-comfortable")}`)
      const cut = await inPanel(() =>
        panel.locator(".collapsible-content:has(.pg-theme-settings)").evaluate((content) => {
          content.scrollLeft = 0
          const edge = content.getBoundingClientRect().right
          return [...content.querySelectorAll('[role="radio"]')]
            .filter((el) => el.getBoundingClientRect().right > edge + 0.5)
            .map((el) => `${el.parentElement.getAttribute("aria-label")}: ${el.textContent}`)
        }),
      )
      eq(cut.join(", "), "", "options cut off by the panel")
    })
    await test("the home studio's Density control stays clear of the stage under a site that sets all seven", async () => {
      await forget()
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/?theme=${ALL}#home`)
      const last = page.locator('.pg-ss-controls [role="radiogroup"][aria-label="Density"] [role="radio"]').last()
      await last.waitFor()
      const item = await last.boundingBox()
      const stage = await page.locator(".pg-ss-stage").boundingBox()
      eq(stage.x > item.x, true, "precondition: the stage sits beside the controls")
      eq(item.x + item.width <= stage.x, true, `Roomy ends at ${item.x + item.width}, the stage starts at ${stage.x}`)
    })
  } finally {
    // Every suite shares this page and origin: a theme left in storage would restyle all that follow.
    await forget()
    await page.goto("about:blank")
    await page.setViewportSize({ width: 1280, height: 720 })
  }
}

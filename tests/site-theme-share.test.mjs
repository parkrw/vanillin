export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"

  // The store reads the link and storage once, at load.
  const open = async (search = "") => {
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
    page.evaluate(async (key) => {
      const root = document.documentElement
      const button = [...document.querySelectorAll(".pg-main .btn")].find((el) => el.className.trim() === "btn" && !el.disabled)
      await Promise.allSettled(button.getAnimations().map((animation) => animation.finished))
      return {
        fill: getComputedStyle(button).backgroundColor,
        primary: root.style.getPropertyValue("--primary"),
        radius: root.style.getPropertyValue("--radius"),
        density: root.getAttribute("data-density"),
        style: root.getAttribute("style") ?? "",
        stored: localStorage.getItem(key),
        address: location.search + location.hash,
      }
    }, KEY)

  const panel = page.locator(".pg-theme-panel")
  const field = panel.locator('[data-pg="theme-share"]')
  const copy = panel.locator('[data-pg="theme-copy"]')
  const openPanel = async () => {
    await page.locator('[data-pg="theme-trigger"]').click()
    await field.waitFor()
  }
  // The headless clipboard may refuse a write; the stub records what Copy link sends, or refuses it.
  const stubClipboard = (refuse) =>
    page.evaluate((refuse) => {
      window.__copied = null
      navigator.clipboard.writeText = (text) => {
        if (refuse) return Promise.reject(new DOMException("denied", "NotAllowedError"))
        window.__copied = text
        return Promise.resolve()
      }
    }, refuse)

  try {
    await test("a shared link paints the sender's theme, leaves the address bar clean and survives a reload", async () => {
      await forget()
      await open()
      const base = await read()
      eq(JSON.stringify([base.primary, base.radius, base.density, base.stored]), '["","",null,null]', "precondition: an untouched root and no stored theme")

      await open("?theme=violet-20-spacious")
      const themed = await read()
      eq(themed.fill !== base.fill, true, `button fill ${base.fill} -> ${themed.fill}`)
      eq(JSON.stringify([themed.radius, themed.density, themed.address]), '["20px","spacious","#button"]', "radius, density and the cleaned address")
      eq(themed.stored, '{"brand":"violet","radius":20,"density":"spacious","preset":"default","shadow":"default","text":"comfortable","control":"comfortable","border":"thin","ring":"default","weight":"regular","disabled":"default"}', "the shared theme is stored")

      await open()
      eq((await read()).fill, themed.fill, "a reload without the parameter keeps the theme")
    })

    await test("a link's unlisted parts fall back one by one, and none of its text reaches the root", async () => {
      const cases = [
        ["<script>-999-x", { violet: false, radius: "20px", density: null }],
        ["violet", { violet: true, radius: "", density: null }],
        ["x-y-compact", { violet: false, radius: "", density: "compact" }],
      ]
      for (const [param, want] of cases) {
        await forget()
        await open(`?theme=${encodeURIComponent(param)}`)
        const got = await read()
        eq(JSON.stringify({ violet: got.primary.includes("295"), radius: got.radius, density: got.density }), JSON.stringify(want), `?theme=${param}`)
        eq(/[<>]|script/.test(got.style), false, `?theme=${param}: root style is "${got.style}"`)
        eq(got.address, "#button", `?theme=${param}: address`)
      }
    })

    await test("an empty ?theme= keeps the visitor's stored theme", async () => {
      await forget()
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"violet","radius":20,"density":"spacious"}'), KEY)
      await open("?theme=")
      const got = await read()
      eq(JSON.stringify([got.primary.includes("295"), got.radius, got.address]), '[true,"20px","#button"]', "stored theme and cleaned address")
      eq(got.stored, '{"brand":"violet","radius":20,"density":"spacious"}', "storage is untouched")
    })

    await test("a link replaces a different stored theme", async () => {
      await forget()
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"teal","radius":0,"density":"compact"}'), KEY)
      await open()
      const before = await read()
      eq(JSON.stringify([before.primary.includes("175"), before.radius, before.density]), '[true,"0px","compact"]', "precondition: the stored teal theme paints")

      await open("?theme=violet-20-spacious")
      const got = await read()
      eq(JSON.stringify([got.primary.includes("295"), got.radius, got.density]), '[true,"20px","spacious"]', "the link's theme paints")
      eq(got.stored, '{"brand":"violet","radius":20,"density":"spacious","preset":"default","shadow":"default","text":"comfortable","control":"comfortable","border":"thin","ring":"default","weight":"regular","disabled":"default"}', "the link's theme is stored")
    })

    await test("Copy link copies a link that reproduces the theme from empty storage, follows the page, and carries nothing for the default theme", async () => {
      await forget()
      await open()
      await openPanel()
      await stubClipboard(false)
      await copy.click()
      await page.waitForFunction(() => window.__copied !== null)
      eq(await page.evaluate(() => window.__copied), `${baseUrl}/#button`, "default theme: copied link")

      await panel.locator('.pg-ss-swatch[aria-label="Violet"]').click()
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--primary") !== "")
      await panel.locator('[role="slider"]').focus()
      await page.keyboard.press("End")
      await panel.locator('[role="radiogroup"][aria-label="Density"]').getByText("Roomy", { exact: true }).click()
      await copy.click()
      await page.waitForFunction(() => window.__copied?.includes("theme="))
      const shared = await page.evaluate(() => window.__copied)
      await panel.locator('[data-pg="theme-copy"]:text-is("Copied")').waitFor()
      eq(shared, `${baseUrl}/?theme=violet-20-spacious#button`, "themed: link")
      const themed = await read()

      await page.evaluate(() => { location.hash = "badge" })
      await page.waitForSelector('.pg-main > h2:text-is("Badge")')
      eq(await field.inputValue(), `${baseUrl}/?theme=violet-20-spacious#badge`, "the link follows the route")
      eq(await copy.textContent(), "Copy link", "the button claims no copy of the new link")

      await forget()
      await page.goto("about:blank")
      await page.goto(shared)
      await page.waitForSelector('.pg-main > h2:text-is("Button")')
      const opened = await read()
      eq(JSON.stringify([opened.fill, opened.radius, opened.density]), JSON.stringify([themed.fill, themed.radius, themed.density]), "the link reproduces the theme")
    })

    await test("a refused clipboard write leaves the whole link selected in the focused field", async () => {
      await forget()
      await open()
      await openPanel()
      await stubClipboard(true)
      await copy.click()
      await page.waitForFunction(() => document.activeElement?.dataset.pg === "theme-share")
      const got = await field.evaluate((el) => ({ value: el.value, start: el.selectionStart, end: el.selectionEnd }))
      eq(JSON.stringify([got.start, got.end]), JSON.stringify([0, got.value.length]), "the whole link is selected")
      eq(got.value, `${baseUrl}/#button`, "the field holds the link")
      eq(await copy.textContent(), "Copy link", "the button claims no copy")
    })
  } finally {
    // Every suite shares this page and origin: a theme left in storage would restyle all that follow.
    await forget()
    await page.goto("about:blank")
  }
}

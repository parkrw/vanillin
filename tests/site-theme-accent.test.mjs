import { readFileSync } from "node:fs"

export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"
  const { contrastRatio } = await import(new URL("../scripts/build-theme.mjs", import.meta.url))
  const { BRANDS } = await import(new URL("../site/theme.js", import.meta.url))
  const css = readFileSync(new URL("../site/site.css", import.meta.url), "utf8")
  const SITE = {
    light: css.match(/:root \{\s*--pg-accent: ([^;]+);/)[1],
    dark: css.match(/\.dark \{\s*--pg-accent: ([^;]+);/)[1],
  }
  const BACKGROUND = { light: "oklch(1 0 0)", dark: "oklch(0.145 0 0)" }

  // Computed colours come back as oklch() for a plain value and oklab() for a color-mix.
  const lch = (color) => {
    const [, space, l, x, y] = color.match(/^(oklch|oklab)\(([\d.]+) ([-\d.]+) ([-\d.]+)/)
    if (space === "oklch") return { l: +l, c: +x, h: +y }
    return { l: +l, c: Math.hypot(+x, +y), h: ((Math.atan2(+y, +x) * 180) / Math.PI + 360) % 360 }
  }
  const hueOff = (a, b) => Math.abs(((a - b + 540) % 360) - 180)

  const load = async (scheme) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#button`)
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
  }
  const forget = async () => {
    await page.goto(`${baseUrl}/#button`)
    await page.evaluate((key) => localStorage.removeItem(key), KEY)
  }
  const read = () =>
    page.evaluate(async () => {
      const logo = document.querySelector(".pg-logo")
      const nav = document.querySelector('.pg-nav-link[data-active="true"]')
      await Promise.allSettled([logo, nav].flatMap((el) => el.getAnimations().map((animation) => animation.finished)))
      return {
        inline: document.documentElement.style.getPropertyValue("--pg-accent"),
        logo: getComputedStyle(logo).color,
        nav: getComputedStyle(nav).color,
        page: getComputedStyle(document.body).backgroundColor,
      }
    })
  const teal = (scheme) =>
    page.evaluate((value) => {
      const probe = document.createElement("span")
      probe.style.color = value
      document.body.append(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    }, SITE[scheme])

  const panel = page.locator(".pg-theme-panel")
  const openPanel = async () => {
    await page.locator('[data-pg="theme-trigger"]').click()
    await panel.locator(".pg-ss-swatch").first().waitFor()
  }
  const pick = async (name) => {
    const swatch = panel.locator(`.pg-ss-swatch[aria-label="${name}"]`)
    await swatch.click()
    await page.waitForFunction((el) => el.getAttribute("aria-pressed") === "true", await swatch.elementHandle())
  }

  try {
    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: an untouched site and Ink keep the teal logo with no inline accent`, async () => {
        await forget()
        await load(scheme)
        const untouched = await read()
        eq(untouched.inline, "", "untouched: root --pg-accent")
        eq(untouched.logo, await teal(scheme), "untouched: logo colour")
        await openPanel()
        await pick("Violet")
        eq((await read()).inline !== "", true, "precondition: Violet sets the accent")
        await pick("Ink")
        const ink = await read()
        eq(ink.inline, "", "Ink: root --pg-accent")
        eq(ink.logo, await teal(scheme), "Ink: logo colour")
      })

      await test(`${scheme}: every other brand paints the logo and the active nav link in its hue at 4.5:1`, async () => {
        await forget()
        await load(scheme)
        await openPanel()
        const failed = []
        for (const brand of BRANDS.filter((b) => b.id !== "ink")) {
          await pick(brand.name)
          const seen = await read()
          const want = lch(scheme === "light" ? brand.accentLight : brand.accentDark)
          eq(lch(seen.page).l, lch(BACKGROUND[scheme]).l, `${brand.name}: precondition: page background`)
          for (const part of ["logo", "nav"]) {
            const got = lch(seen[part])
            const ratio = contrastRatio(got, BACKGROUND[scheme])
            if (hueOff(got.h, want.h) > 1) failed.push(`${brand.name} ${part} hue ${got.h.toFixed(1)}, want ${want.h}`)
            if (ratio < 4.5) failed.push(`${brand.name} ${part} ${ratio.toFixed(2)}:1`)
          }
        }
        eq(failed.join("; "), "", "accents off hue or under 4.5:1")
      })
    }

    await test("every brand's accent pair reaches 4.5:1 on the page in both schemes", async () => {
      const low = BRANDS.flatMap((b) => [
        [`${b.name} light`, contrastRatio(b.accentLight, BACKGROUND.light)],
        [`${b.name} dark`, contrastRatio(b.accentDark, BACKGROUND.dark)],
      ]).filter(([, ratio]) => ratio < 4.5)
      eq(low.map(([name, ratio]) => `${name} ${ratio.toFixed(2)}`).join("; "), "", "accents under 4.5:1")
    })

    await test("Teal's accent pair is the site's own", async () => {
      const { accentLight, accentDark } = BRANDS.find((b) => b.id === "teal")
      eq(JSON.stringify([accentLight, accentDark]), JSON.stringify([SITE.light, SITE.dark]))
    })

    await test("Reset removes the accent and the logo returns to teal", async () => {
      await forget()
      await load("light")
      await openPanel()
      await pick("Rose")
      eq((await read()).inline !== "", true, "precondition: Rose sets the accent")
      await page.locator('[data-pg="theme-reset"]').click()
      const reset = await read()
      eq(reset.inline, "", "root --pg-accent")
      eq(reset.logo, await teal("light"), "logo colour")
    })

    await test("a theme saved in another tab brings its accent", async () => {
      await forget()
      await load("light")
      await page.evaluate((key) => {
        localStorage.setItem(key, '{"brand":"blue","radius":10,"density":"comfortable","preset":"default"}')
        window.dispatchEvent(new StorageEvent("storage", { key }))
      }, KEY)
      const blue = BRANDS.find((b) => b.id === "blue")
      eq((await read()).inline, `light-dark(${blue.accentLight}, ${blue.accentDark})`, "root --pg-accent")
    })

    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: Orange keeps the home page's two accents apart`, async () => {
        const oklab = (color) => {
          const { l, c, h } = lch(color)
          return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
        }
        await forget()
        await page.evaluate((key) => localStorage.setItem(key, '{"brand":"orange","radius":10,"density":"comfortable","preset":"default"}'), KEY)
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#home`)
        await page.locator(".pg-hd").waitFor()
        eq(await page.evaluate(() => document.documentElement.style.getPropertyValue("--pg-accent") !== ""), true, "precondition: the root has the Orange accent")
        const [a1, a2] = await page.evaluate(() =>
          ["var(--pg-hd-a1)", "var(--pg-hd-a2)"].map((value) => {
            const probe = document.createElement("span")
            probe.style.color = value
            document.querySelector(".pg-hd").append(probe)
            const color = getComputedStyle(probe).color
            probe.remove()
            return color
          }),
        )
        const distance = Math.hypot(...oklab(a1).map((v, i) => v - oklab(a2)[i]))
        eq(distance >= 0.05, true, `a1 ${a1} vs a2 ${a2}: ΔE ${distance.toFixed(3)}`)
      })
    }

    await test("the home studio's stage sets no accent of its own and inherits the site's", async () => {
      await forget()
      await page.evaluate((key) => localStorage.setItem(key, '{"brand":"violet","radius":10,"density":"comfortable"}'), KEY)
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/#home`)
      const stage = page.locator(".pg-ss-stage")
      await stage.waitFor()
      eq(await page.evaluate(() => document.documentElement.style.getPropertyValue("--pg-accent") !== ""), true, "precondition: the root has the accent")
      eq(await stage.evaluate((el) => el.style.getPropertyValue("--pg-accent")), "", "stage inline --pg-accent")
      const [own, root] = await stage.evaluate((el) => [el, document.documentElement].map((node) => getComputedStyle(node).getPropertyValue("--pg-accent").trim()))
      eq(own, root, "stage computed --pg-accent")
    })
  } finally {
    await page.evaluate((key) => localStorage.removeItem(key), KEY).catch(() => {})
    await page.emulateMedia({ colorScheme: "light" })
  }
}

import { readFileSync } from "node:fs"

export default async function run({ page, baseUrl, test, eq }) {
  const KEY = "pg-theme"
  const { contrastRatio } = await import(new URL("../scripts/build-theme.mjs", import.meta.url))
  const { BRANDS, SETTINGS } = await import(new URL("../site/theme.js", import.meta.url))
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
    await page.waitForSelector('.pg-main > h2:text-is("Button")')
  }
  const read = () =>
    page.evaluate(async () => {
      const logo = document.querySelector(".pg-logo")
      const nav = document.querySelector('.pg-nav-link[data-active="true"]')
      await Promise.allSettled([logo, nav].flatMap((el) => el.getAnimations().map((animation) => animation.finished)))
      return {
        inline: document.documentElement.style.getPropertyValue("--pg-accent"),
        partner: document.documentElement.style.getPropertyValue("--pg-accent-2"),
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
        eq(ink.partner, "", "Ink: root --pg-accent-2")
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
      eq(reset.partner, "", "root --pg-accent-2")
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

    const TODAY_A2 = { light: "oklch(0.64 0.17 45)", dark: "oklch(0.75 0.16 50)" }
    const SURFACES = { light: ["oklch(1 0 0)", "oklch(0.97 0 0)"], dark: ["oklch(0.145 0 0)", "oklch(0.18 0 0)"] }
    const oklab = (color) => {
      const { l, c, h } = lch(color)
      return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
    }
    const apart = (a, b) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]))
    const home = async (scheme, brand, others = {}) => {
      await forget()
      if (brand) await page.evaluate(([key, theme]) => localStorage.setItem(key, JSON.stringify(theme)), [KEY, { brand, radius: 10, density: "comfortable", preset: "default", ...others }])
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/#home`)
      await page.locator(".pg-hd").waitFor()
      return page.evaluate(([a1, a2]) => {
        const paint = (value) => {
          const probe = document.createElement("span")
          probe.style.color = value
          document.querySelector(".pg-hd").append(probe)
          const color = getComputedStyle(probe).color
          probe.remove()
          return color
        }
        return {
          partner: document.documentElement.style.getPropertyValue("--pg-accent-2"),
          shadow: document.documentElement.style.getPropertyValue("--shadow-strength"),
          logo: getComputedStyle(document.querySelector(".pg-logo")).color,
          chart1: paint("var(--chart-1)"),
          chart2: paint("var(--chart-2)"),
          up: paint("var(--live-value-up)"),
          down: paint("var(--live-value-down)"),
          today: [paint(a1), paint(a2)],
        }
      }, [SITE[scheme], TODAY_A2[scheme]])
    }

    await test("every brand's partner stands apart from its accent, and its ink reaches 4.5:1 on the page and the home surface", async () => {
      const failed = []
      for (const b of BRANDS) {
        for (const [scheme, accent, partner, ink] of [["light", b.accentLight, b.partnerLight, b.partnerInkLight], ["dark", b.accentDark, b.partnerDark, b.partnerInkDark]]) {
          const distance = apart(accent, partner)
          if (distance < 0.1) failed.push(`${b.name} ${scheme} accent and partner ${distance.toFixed(3)} apart`)
          for (const surface of SURFACES[scheme]) {
            const ratio = contrastRatio(ink, surface)
            if (ratio < 4.5) failed.push(`${b.name} ${scheme} partner ink ${ratio.toFixed(2)}:1 on ${surface}`)
          }
        }
      }
      eq(failed.join("; "), "", "partners too close or under 4.5:1")
    })

    for (const scheme of ["light", "dark"]) {
      await test(`${scheme}: Orange paints the home charts and the live up and down values in two colors`, async () => {
        const seen = await home(scheme, "orange")
        eq(seen.partner !== "", true, "precondition: the root has Orange's partner")
        eq(apart(seen.chart1, seen.chart2) >= 0.1, true, `--chart-1 ${seen.chart1} vs --chart-2 ${seen.chart2}`)
        eq(apart(seen.up, seen.down) >= 0.1, true, `up ${seen.up} vs down ${seen.down}`)
      })

      await test(`${scheme}: untouched and under Ink the home charts keep today's teal and orange`, async () => {
        for (const brand of [null, "ink"]) {
          const seen = await home(scheme, brand)
          const label = brand ?? "untouched"
          eq(seen.partner, "", `${label}: root --pg-accent-2`)
          eq(JSON.stringify([seen.chart1, seen.chart2]), JSON.stringify(seen.today), `${label}: --chart-1 and --chart-2`)
        }
      })
    }

    await test("the logo and the home charts still follow the brand with every other setting changed", async () => {
      const others = Object.fromEntries(Object.entries(SETTINGS).map(([key, { initial, options }]) => [key, Object.keys(options).find((id) => id !== initial)]))
      const seen = await home("dark", "orange", others)
      const rose = await home("dark", "rose", others)
      const { accentDark, partnerDark } = BRANDS.find((b) => b.id === "orange")
      eq(seen.shadow !== "", true, "precondition: a non-brand setting is on the root")
      eq(JSON.stringify([seen.logo, seen.chart1, seen.chart2]), JSON.stringify([accentDark, accentDark, partnerDark]), "Orange: logo, --chart-1, --chart-2")
      eq(rose.logo !== seen.logo, true, "Rose changes the logo")
    })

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

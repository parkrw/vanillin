/**
 * theme.shadow: the shadow ramp follows --shadow-color and --shadow-strength,
 * and at the kit's defaults paints exactly the flat values it replaced.
 */

import { readFileSync } from "node:fs"
import { resolve } from "node:path"

/** The literals the ramp replaced, light and dark alike. */
const BEFORE = {
  "--shadow-sm": "0 1px 2px 0 rgb(0 0 0 / 0.05)",
  "--shadow-md": "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  "--shadow-lg": "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
}

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  const { generate } = await import(resolve(repoRoot, "scripts/build-theme.mjs"))

  await page.goto(`${baseUrl}#card`)
  await page.waitForSelector(".card")

  /*
   * Computed box-shadow of `target` (a selector, or a value painted on a
   * probe), every colour re-serialised as sRGB channels and alpha at the 8
   * bits a frame paints: Chrome keeps a legacy rgb() alpha in 8 bits (0.05
   * reads back 0.0509804) and an oklch() alpha exact. Root custom properties
   * in `rootVars` are set first and removed after.
   */
  const paint = (target, rootVars = {}) =>
    page.evaluate(
      ({ target, rootVars }) => {
        const root = document.documentElement
        for (const [k, v] of Object.entries(rootVars)) root.style.setProperty(k, v)
        let el = target.startsWith(".") ? document.querySelector(target) : null
        const probe = !el
        if (probe) {
          el = document.createElement("div")
          el.style.boxShadow = target
          document.body.appendChild(el)
        }
        const shadow = getComputedStyle(el).boxShadow
        const srgb = shadow.replace(/(?:rgba?|oklch|oklab|lab|lch|color)\([^)]*\)/g, (c) => {
          const swatch = document.createElement("div")
          swatch.style.color = `color-mix(in srgb, ${c} 100%, transparent)`
          document.body.appendChild(swatch)
          const [r, g, b, a = 1] = getComputedStyle(swatch).color.match(/[\d.]+/g).map(Number)
          swatch.remove()
          return `srgb8(${[r, g, b, a].map((n) => Math.round(n * 255)).join(" ")})`
        })
        if (probe) el.remove()
        for (const k of Object.keys(rootVars)) root.style.removeProperty(k)
        return srgb
      },
      { target, rootVars },
    )

  /** Each layer's alpha, out of 255. */
  const alphas = (shadow) => [...shadow.matchAll(/srgb8\(\d+ \d+ \d+ (\d+)\)/g)].map((m) => +m[1])

  for (const scheme of ["light", "dark"]) {
    await test(`${scheme}: every rung paints what the flat value did`, async () => {
      await page.evaluate((s) => document.documentElement.classList.toggle("dark", s === "dark"), scheme)
      for (const [rung, before] of Object.entries(BEFORE)) {
        eq(await paint(`var(${rung})`), await paint(before), `${scheme} ${rung}`)
      }
    })
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"))

  await test("the fallback for engines without relative colour paints the defaults", async () => {
    const globals = readFileSync(resolve(repoRoot, "styles/globals.css"), "utf-8")
    const block = globals.match(/@supports not \((color: oklch\(from [^\n]*)\) \{([\s\S]*?)\n\}/)
    eq(block !== null, true, "globals.css has the relative-colour fallback")
    eq(block[1].includes("calc(alpha *"), true, "the condition tests calc() over alpha, as the ramp uses")
    const fallback = Object.fromEntries([...block[2].matchAll(/(--shadow-\w+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]))
    eq(Object.keys(fallback).sort().join(), Object.keys(BEFORE).sort().join(), "every rung restated")
    for (const [rung, value] of Object.entries(fallback)) {
      eq(await paint(value), await paint(`var(${rung})`), `${rung} fallback vs ramp`)
    }
    const applied = await page.evaluate((cond) => CSS.supports(`(${cond})`), block[1])
    eq(applied, true, "this engine takes the derived ramp, not the fallback")
  })

  await test("the card reads --shadow-sm", async () => {
    eq(await paint(".card"), await paint(BEFORE["--shadow-sm"]), "card at default")
    const off = await page.evaluate(() => {
      const card = document.querySelector(".card")
      card.style.setProperty("--shadow-sm", "none")
      const v = getComputedStyle(card).boxShadow
      card.style.removeProperty("--shadow-sm")
      return v
    })
    eq(off, "none", "card with --shadow-sm: none")
  })

  await test("--shadow-strength scales every layer's opacity", async () => {
    eq(alphas(await paint(".card")).join(), "13", "strength 1: 0.05")
    eq(alphas(await paint(".card", { "--shadow-strength": "2" })).join(), "26", "strength 2: 0.1")
    eq(alphas(await paint(".card", { "--shadow-strength": "0" })).join(), "0", "strength 0")
    eq(alphas(await paint("var(--shadow-lg)", { "--shadow-strength": "2" })).join(), "51,51", "lg, both layers: 0.2")
  })

  await test("--shadow-color tints the shadow without changing its opacity", async () => {
    const tinted = await paint(".card", { "--shadow-color": "oklch(0.5 0.2 265)" })
    eq(alphas(tinted).join(), "13", "opacity kept")
    eq(/srgb8\(0 0 0 /.test(tinted), false, `no longer black: ${tinted}`)
  })

  await test("generated van.css drives the shadow through the cascade", async () => {
    const inject = (css) =>
      page.evaluate((text) => {
        const style = document.createElement("style")
        style.id = "theme-shadow-under-test"
        style.textContent = text
        document.head.appendChild(style)
      }, css)
    const eject = () => page.evaluate(() => document.getElementById("theme-shadow-under-test")?.remove())

    await inject(generate({ theme: { shadow: "none" } }, { root: repoRoot }))
    eq(alphas(await paint(".card")).join(), "0", "preset none")
    await eject()

    await inject(generate({ theme: { shadow: { strength: 2, color: "oklch(0.4 0.15 30)" } } }, { root: repoRoot }))
    const strong = await paint(".card")
    eq(alphas(strong).join(), "26", "strength 2")
    eq(/srgb8\(0 0 0 /.test(strong), false, `tinted: ${strong}`)
    await eject()

    eq(alphas(await paint(".card")).join(), "13", "back to default once removed")
  })
}

/**
 * theme.preset: each named look, generated to van.css and loaded after the
 * kit's stylesheets, moves control height, corners, card padding, component
 * text size, focus ring width and shadow strength to its translated values.
 */

import { resolve } from "node:path"
import { openRoute } from "./route.mjs"

const BTN = "main .btn:not(.btn--sm):not(.btn--lg):not(.btn--icon)"

const EXPECTED = {
  default: { h: 36, control: "8px", item: "6px", surface: "14px", overlay: "8px", pad: "24px", text: "14px", ring: "3px", shadow: "0.05" },
  compact: { h: 32, control: "10px", item: "8px", surface: "14px", overlay: "10px", pad: "18px", text: "14px", ring: "3px", shadow: "0.03" },
  rounded: { h: 36, control: "26px", item: "14px", surface: "18px", overlay: "18px", pad: "24px", text: "14px", ring: "3px", shadow: "0.03" },
  sharp: { h: 32, control: "0px", item: "0px", surface: "0px", overlay: "0px", pad: "18px", text: "11.998px", ring: "2px", shadow: "0.03" },
  dense: { h: 28, control: "8px", item: "8px", surface: "10px", overlay: "10px", pad: "18px", text: "11.998px", ring: "2px", shadow: "0.03" },
  soft: { h: 36, control: "26px", item: "18px", surface: "26px", overlay: "22px", pad: "24px", text: "14px", ring: "3px", shadow: "0.09" },
}

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  const { generate } = await import(resolve(repoRoot, "scripts/build-theme.mjs"))
  const { THEME_PRESETS } = await import(resolve(repoRoot, "scripts/config-schema.mjs"))
  const css = (theme) => generate({ theme }, { root: repoRoot })

  /** Opens `route` with `sheet` appended to the head (and `.dark` on the root), runs `fn`, then takes both off. */
  const on = async (route, sheet, dark, fn) => {
    await openRoute(page, baseUrl, route)
    await page.evaluate(
      ({ sheet, dark }) => {
        const s = document.createElement("style")
        s.id = "preset-under-test"
        s.textContent = sheet
        document.head.append(s)
        document.documentElement.classList.toggle("dark", dark)
      },
      { sheet, dark },
    )
    try {
      return await fn()
    } finally {
      await page.evaluate(() => {
        document.getElementById("preset-under-test")?.remove()
        document.documentElement.classList.remove("dark")
      })
    }
  }

  /** The measurements the presets move, plus a field's border and an input group's inner button height, which they leave. */
  const look = async (sheet, { dark = false } = {}) => {
    const btn = await on("button", sheet, dark, () =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel)
        return {
          h: el.getBoundingClientRect().height,
          control: getComputedStyle(el).borderTopLeftRadius,
          ring: getComputedStyle(document.documentElement).getPropertyValue("--ring-width"),
        }
      }, BTN),
    )
    const field = await on("input", sheet, dark, () =>
      page.evaluate(() => {
        const el = document.querySelector("main .input")
        const s = getComputedStyle(el)
        return { h: el.getBoundingClientRect().height, r: s.borderTopLeftRadius, border: `${s.borderTopWidth} ${s.borderTopStyle}` }
      }),
    )
    const card = await on("card", sheet, dark, () =>
      page.evaluate(() => {
        const s = getComputedStyle(document.querySelector("main .card"))
        return {
          surface: s.borderTopLeftRadius,
          pad: s.paddingTop,
          shadow: s.boxShadow.match(/\/ ([\d.]+)\)/)?.[1] ?? s.boxShadow,
          text: getComputedStyle(document.querySelector("main .card-description")).fontSize,
        }
      }),
    )
    const overlay = await on("popover", sheet, dark, async () => {
      await page.locator('[data-pg="popover-trigger"]').click()
      await page.waitForSelector(".popover:popover-open")
      const r = await page.evaluate(() => getComputedStyle(document.querySelector(".popover:popover-open")).borderTopLeftRadius)
      await page.keyboard.press("Escape")
      return r
    })
    const inner = await on("input-group", sheet, dark, () =>
      page.evaluate(() => {
        const el = document.querySelector("main .input-group-btn")
        return { h: el.getBoundingClientRect().height, r: getComputedStyle(el).borderTopLeftRadius }
      }),
    )
    return {
      h: btn.h,
      control: btn.control,
      item: inner.r,
      surface: card.surface,
      overlay,
      pad: card.pad,
      text: card.text,
      ring: btn.ring,
      shadow: card.shadow,
      field,
      innerH: inner.h,
    }
  }

  const translated = (got) => {
    const { field, innerH, ...rest } = got
    return rest
  }

  await test("the expected table names every preset", async () => {
    eq(Object.keys(EXPECTED).join(), Object.keys(THEME_PRESETS).join(), "presets")
  })

  await test("with no preset loaded, and with the default preset, the kit's pages measure the kit's own look", async () => {
    const none = await look("")
    eq(JSON.stringify(translated(none)), JSON.stringify(EXPECTED.default), "no stylesheet")
    eq(JSON.stringify(await look(css({ preset: "default" }))), JSON.stringify(none), "default preset")
  })

  await test("a page slow to render is measured once it is the one shown", async () => {
    await openRoute(page, baseUrl, "input-group")
    // WebKit runs this ahead of the app's own listener, so the app hears of
    // each new hash late and the page being left is still shown when the goto
    // resolves. Chrome runs the app's first, and nothing is held back there.
    await page.evaluate(() => {
      window.__late = 0
      const later = (event) => {
        if (!event.isTrusted) return
        event.stopImmediatePropagation()
        window.__late++
        setTimeout(() => window.dispatchEvent(new HashChangeEvent("hashchange")), 200)
      }
      window.addEventListener("hashchange", later, true)
    })
    try {
      eq(JSON.stringify(translated(await look(""))), JSON.stringify(EXPECTED.default))
      eq(await page.evaluate(() => window.__late), 5, "precondition: every change of page passed the listener")
    } finally {
      await page.goto("about:blank")
    }
  })

  for (const name of Object.keys(EXPECTED).filter((n) => n !== "default")) {
    await test(`${name}: a button, field, card, popover and an input group's inner button take the preset's height, corners, padding, text size, ring width and shadow`, async () => {
      const got = await look(css({ preset: name }))
      eq(JSON.stringify(translated(got)), JSON.stringify(EXPECTED[name]), name)
      eq(got.field.h, got.h, `${name}: a field is as tall as a button`)
      eq(got.field.r, got.control, `${name}: a field takes the control corner`)
      eq(got.field.border, "1px solid", `${name}: a field keeps its border`)
      eq(got.innerH, 24, `${name}: an input group's inner button holds 24px`)
    })
  }

  await test("a preset's values leave the page with its stylesheet", async () => {
    eq((await look(css({ preset: "soft" }))).control, "26px", "precondition: soft makes a pill")
    eq((await look("")).control, EXPECTED.default.control, "after the stylesheet is gone")
  })

  await test("dark mode keeps each preset's geometry", async () => {
    for (const name of ["sharp", "soft"]) {
      const light = await look(css({ preset: name }))
      const dark = await look(css({ preset: name }), { dark: true })
      eq(JSON.stringify(dark), JSON.stringify(light), name)
    }
  })

  await test("a radius kind set beside a preset wins on the page and the preset's other corners stay", async () => {
    const got = await look(css({ preset: "rounded", radius: { control: "4px" } }))
    eq(got.control, "4px", "button")
    eq(got.field.r, "4px", "field")
    eq(got.surface, EXPECTED.rounded.surface, "card")
    eq(got.overlay, EXPECTED.rounded.overlay, "popover")
  })
}

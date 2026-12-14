/**
 * theme.ring: --ring-width and --ring-offset, set on the root where theme.ring
 * lands, size the components' box-shadow focus rings. Each is two layers: an
 * offset gap in --background, then the ring itself, spread offset + width.
 */

import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  /**
   * Focuses `selector` on `route` (unless `focus` is false) with `vars` set
   * on the root, and returns its box-shadow as layers of
   * { color: [r, g, b, a] at 8-bit sRGB, lengths, inset }, plus the
   * --background and `colorVar` colours in the same form.
   */
  const ring = async (route, selector, { vars = {}, focus = true, colorVar = "--ring" } = {}) => {
    await openRoute(page, baseUrl, route)
    await page.waitForSelector(selector)
    return page.evaluate(
      ({ selector, vars, focus, colorVar }) => {
        const root = document.documentElement
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
        const rgba = (css) => {
          ctx.clearRect(0, 0, 1, 1)
          ctx.fillStyle = css
          ctx.fillRect(0, 0, 1, 1)
          return [...ctx.getImageData(0, 0, 1, 1).data]
        }
        const resolve = (prop) => {
          const probe = document.createElement("div")
          probe.style.color = `var(${prop})`
          document.body.append(probe)
          const c = getComputedStyle(probe).color
          probe.remove()
          return rgba(c)
        }
        const el = document.querySelector(selector)
        if (focus) el.focus()
        for (const a of el.getAnimations()) a.finish()
        const shadow = getComputedStyle(el).boxShadow
        const layers = []
        if (shadow !== "none") {
          let depth = 0, cur = ""
          for (const ch of shadow + ",") {
            if (ch === "(") depth++
            if (ch === ")") depth--
            if (ch === "," && depth === 0) {
              const color = cur.match(/^\s*([a-z-]+\([^)]*\))/)[1]
              const rest = cur.slice(cur.indexOf(color) + color.length).trim().split(/\s+/)
              layers.push({ color: rgba(color), lengths: rest.filter((t) => t !== "inset"), inset: rest.includes("inset") })
              cur = ""
            } else cur += ch
          }
        }
        const out = { focusVisible: el.matches(":focus-visible"), layers, background: resolve("--background"), ringColor: resolve(colorVar) }
        el.blur()
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        return out
      },
      { selector, vars, focus, colorVar },
    )
  }
  const spreads = (r) => r.layers.map((l) => l.lengths.join(" ")).join(", ")
  const rgba = (c) => c.join(" ")

  await test("at the default the focused button carries one 3px ring and an offset layer that paints nothing", async () => {
    const r = await ring("button", ".btn")
    eq(r.focusVisible, true, "precondition: :focus-visible")
    eq(spreads(r), "0px 0px 0px 0px, 0px 0px 0px 3px", "layers")
    eq(r.layers[0].inset, false, "offset layer is outset, so a zero spread sits wholly under the box")
    eq(rgba(r.layers[1].color), rgba(r.ringColor), "ring colour is --ring")
  })

  await test("an unfocused button has no ring layer", async () => {
    const r = await ring("button", ".btn", { focus: false })
    eq(r.focusVisible, false, "precondition: not focused")
    eq(r.layers.some((l) => l.lengths[3] !== "0px"), false, `no spread in ${JSON.stringify(spreads(r))}`)
  })

  await test("--ring-width 2px gives the focused button a 2px ring", async () => {
    const r = await ring("button", ".btn", { vars: { "--ring-width": "2px" } })
    eq(spreads(r), "0px 0px 0px 0px, 0px 0px 0px 2px", "layers")
  })

  await test("--ring-offset 2px opens a 2px gap in --background inside a ring spread offset + width", async () => {
    const r = await ring("button", ".btn", { vars: { "--ring-offset": "2px", "--ring-width": "2px" } })
    eq(spreads(r), "0px 0px 0px 2px, 0px 0px 0px 4px", "layers")
    eq(rgba(r.layers[0].color), rgba(r.background), "gap is --background")
    eq(rgba(r.layers[1].color), rgba(r.ringColor), "ring is --ring")
  })

  await test("the destructive button and the invalid input's ring follow --ring-width", async () => {
    const btn = await ring("button", ".btn--destructive", { vars: { "--ring-width": "2px" }, colorVar: "--destructive" })
    eq(spreads(btn), "0px 0px 0px 0px, 0px 0px 0px 2px", "destructive button")
    eq(rgba(btn.layers[1].color), rgba(btn.ringColor), "destructive button ring is --destructive")
    const input = await ring("input", '.input[aria-invalid="true"]', { vars: { "--ring-width": "2px" }, colorVar: "--destructive" })
    eq(input.focusVisible, true, "precondition: :focus-visible")
    eq(spreads(input), "0px 0px 0px 0px, 0px 0px 0px 2px", "invalid input")
    // 40% alpha is stored in 8 bits, so un-premultiplying the channel can
    // land one step off --destructive's.
    for (const i of [0, 1, 2]) near(input.layers[1].color[i], input.ringColor[i], 1, `invalid ring channel ${i} is --destructive`)
    near(input.layers[1].color[3], 0.4 * 255, 1, "invalid ring alpha is 40%")
  })
}

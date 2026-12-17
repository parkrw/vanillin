import { readFileSync } from "node:fs"
import { join } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "skip-link")
  await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
  // Transitions off, so a style read right after focus or blur is the settled value.
  await page.emulateMedia({ reducedMotion: "reduce" })

  const frame = (pg) => page.locator(`[data-pg="${pg}"]`)
  const link = (pg, n = 0) => frame(pg).locator(".skip-link").nth(n)
  const blur = () => page.evaluate(() => document.activeElement?.blur())

  const state = (pg, n = 0) =>
    link(pg, n).evaluate((el) => {
      const r = el.getBoundingClientRect()
      const f = el.parentElement.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      const s = getComputedStyle(el)
      return {
        opacity: s.opacity,
        pointerEvents: s.pointerEvents,
        zIndex: s.zIndex,
        onTop: hit === el || el.contains(hit),
        start: el.closest("[dir]")?.dir === "rtl" ? f.right - r.right : r.left - f.left,
        top: r.top - f.top,
      }
    })

  const pixels = async (box) => {
    const png = (await page.screenshot({ clip: box })).toString("base64")
    return page.evaluate(async (png) => {
      const img = new Image()
      img.src = `data:image/png;base64,${png}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext("2d")
      ctx.drawImage(img, 0, 0)
      return [...ctx.getImageData(0, 0, img.width, img.height).data]
    }, png)
  }

  await test("hidden until focused, then painted on the inline-start edge above the chrome", async () => {
    await frame("skip-link-default").scrollIntoViewIfNeeded()
    await blur()
    const hidden = await state("skip-link-default")
    eq(hidden.opacity, "0", "hidden: opacity")
    eq(hidden.pointerEvents, "none", "hidden: pointer-events")
    eq(hidden.onTop, false, "hidden: the chrome under it takes the hit")

    await link("skip-link-default").focus()
    const shown = await state("skip-link-default")
    const box = await link("skip-link-default").evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    eq(shown.opacity, "1", "focused: opacity")
    eq(shown.onTop, true, "focused: the link takes the hit over the chrome")
    eq(shown.zIndex, "10000", "focused: one above --layer-toast")
    near(shown.start, 8, 1, "focused: inset from the inline-start edge")
    near(shown.top, 8, 1, "focused: inset from the top edge")

    const on = await pixels(box)
    await blur()
    const off = await pixels(box)
    let changed = 0
    for (let i = 0; i < on.length; i += 4)
      if (Math.abs(on[i] - off[i]) + Math.abs(on[i + 1] - off[i + 1]) + Math.abs(on[i + 2] - off[i + 2]) > 60) changed++
    eq(changed > on.length / 4 / 20, true, `focus repaints the link's box (${changed} pixels changed)`)
  })

  await test("RTL: the focused link sits on the right edge", async () => {
    await frame("skip-link-rtl").scrollIntoViewIfNeeded()
    await link("skip-link-rtl").focus()
    const rtl = await link("skip-link-rtl").evaluate((el) => {
      const r = el.getBoundingClientRect()
      const f = el.parentElement.getBoundingClientRect()
      return { right: f.right - r.right, left: r.left - f.left }
    })
    near(rtl.right, 8, 1, "inset from the right edge")
    eq(rtl.left > 8, true, `clear of the left edge (${rtl.left}px)`)
    await blur()
  })

  await test("activating moves focus to a target with no tabindex, which takes tabindex=-1", async () => {
    const target = page.locator("#skip-link-demo-main")
    eq(await target.getAttribute("tabindex"), null, "precondition: the target has no tabindex")
    const hash = await page.evaluate(() => location.hash)
    await link("skip-link-default").focus()
    await page.keyboard.press("Enter")
    eq(await page.evaluate(() => document.activeElement.id), "skip-link-demo-main")
    eq(await target.getAttribute("tabindex"), "-1")
    eq(await page.evaluate(() => location.hash), hash, "the route stays put")
    eq((await state("skip-link-default")).opacity, "0", "the link hides again once focus leaves")
    await blur()
  })

  await test("a target that already takes focus keeps its tab stop", async () => {
    const search = page.locator("#skip-link-demo-search")
    eq(await search.getAttribute("tabindex"), null, "precondition: no tabindex on the field")
    await link("skip-link-several", 1).focus()
    await page.keyboard.press("Enter")
    eq(await page.evaluate(() => document.activeElement.id), "skip-link-demo-search")
    eq(await search.getAttribute("tabindex"), null, "no tabindex added")
    await blur()
  })

  await test("a missing target is a no-op that throws nothing", async () => {
    const errors = []
    const onError = (err) => errors.push(err.message)
    page.on("pageerror", onError)
    const target = page.locator("#skip-link-demo-content")
    await target.evaluate((el) => (el.id = "skip-link-demo-gone"))
    const hash = await page.evaluate(() => location.hash)
    try {
      await link("skip-link-several", 0).focus()
      await page.keyboard.press("Enter")
      eq(await page.evaluate(() => document.activeElement.textContent), "Skip to main content", "focus stays on the link")
      eq(await page.evaluate(() => location.hash), hash, "the route stays put")
      eq(await page.evaluate(() => document.getElementById("skip-link-demo-gone").getAttribute("tabindex")), null)
    } finally {
      await page.locator("#skip-link-demo-gone").evaluate((el) => (el.id = "skip-link-demo-content"))
      page.off("pageerror", onError)
      await blur()
    }
    eq(errors.join(" | "), "")
  })

  await test("a target that cannot take focus is left without a tabindex", async () => {
    const target = page.locator("#skip-link-demo-main-rtl")
    eq(await target.getAttribute("tabindex"), null, "precondition: no tabindex")
    await target.evaluate((el) => (el.style.display = "none"))
    try {
      await link("skip-link-rtl").focus()
      await page.keyboard.press("Enter")
      eq(await page.evaluate(() => document.activeElement.classList.contains("skip-link")), true, "focus stays on the link")
      eq(await target.getAttribute("tabindex"), null)
    } finally {
      await target.evaluate((el) => (el.style.display = ""))
      await blur()
    }
    await link("skip-link-rtl").focus()
    await page.keyboard.press("Enter")
    eq(await page.evaluate(() => document.activeElement.id), "skip-link-demo-main-rtl", "counter: shown again, it takes focus")
    await blur()
  })

  await test("an unfocusable target keeps the tabindex it already had", async () => {
    const target = page.locator("#skip-link-demo-main-rtl")
    await target.evaluate((el) => {
      el.setAttribute("tabindex", "0")
      el.style.display = "none"
    })
    try {
      await link("skip-link-rtl").focus()
      await page.keyboard.press("Enter")
      eq(await page.evaluate(() => document.activeElement.classList.contains("skip-link")), true, "precondition: focus stays on the link")
      eq(await target.getAttribute("tabindex"), "0")
    } finally {
      await target.evaluate((el) => {
        el.style.display = ""
        el.removeAttribute("tabindex")
      })
      await blur()
    }
  })

  await test("a click whose default is already prevented does not skip", async () => {
    await link("skip-link-default").evaluate((el) => el.addEventListener("click", (event) => event.preventDefault(), { once: true }))
    await link("skip-link-default").focus()
    await page.keyboard.press("Enter")
    eq(await page.evaluate(() => document.activeElement.classList.contains("skip-link")), true, "focus stays on the link")
    await page.keyboard.press("Enter")
    eq(await page.evaluate(() => document.activeElement.id), "skip-link-demo-main", "counter: the next press skips")
    await blur()
  })

  await test("the focused link's text meets contrast in both schemes", async () => {
    const check = async (dark) => {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), dark)
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      await link("skip-link-default").focus()
      const color = await link("skip-link-default").evaluate((el) => getComputedStyle(el).color)
      const violations = await page.evaluate(async () => {
        const r = await window.axe.run(document.querySelector('[data-pg="skip-link-default"] .skip-link'), {
          runOnly: ["color-contrast"],
        })
        return [...r.violations, ...r.incomplete].flatMap((v) => v.nodes.map((n) => n.failureSummary ?? v.id))
      })
      await blur()
      return { color, violations }
    }
    const light = await check(false)
    const dark = await check(true)
    await page.evaluate(() => document.documentElement.classList.remove("dark"))
    eq(light.color === dark.color, false, `precondition: the schemes paint different text (${light.color})`)
    eq(light.violations.join(" | "), "", "light")
    eq(dark.violations.join(" | "), "", "dark")
  })

  await test("the reveal transitions on --motion-fast and holds still under reduced motion", async () => {
    const duration = () => link("skip-link-default").evaluate((el) => getComputedStyle(el).transitionDuration)
    eq(await duration(), "0s", "reduced motion")
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const fast = await link("skip-link-default").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.transitionDuration = "var(--motion-fast)"
      el.parentElement.appendChild(probe)
      const value = getComputedStyle(probe).transitionDuration
      probe.remove()
      return value
    })
    eq(fast === "0s", false, `precondition: --motion-fast is a real duration (${fast})`)
    eq(await duration(), `${fast}, ${fast}`, "no preference")
    await page.emulateMedia({ reducedMotion: "reduce" })
  })
}

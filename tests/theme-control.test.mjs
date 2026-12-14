/**
 * theme.control.scale: --control-scale, set on the root where theme.control
 * lands, multiplies the --control-height-* steps every control height is drawn
 * from. Density scales padding through --space-*, never height.
 */

export default async function run({ page, baseUrl, test, eq, near }) {
  // The outgoing page stays in main, hidden, until the lazy page for `route`
  // commits, so a selector alone can match the page being left.
  // A goto to the current URL does nothing in Chrome and reloads the page in WebKit.
  const open = async (route) => {
    if (!page.url().endsWith(`/#${route}`)) await page.goto(`${baseUrl}/#${route}`)
    await page.waitForFunction((route) => {
      const sections = [...document.querySelectorAll("main .pg-section")]
      return (
        document.querySelector(`.pg-nav-link[href="#${route}"]`)?.dataset.active === "true" &&
        sections.length > 0 &&
        sections.every((section) => section.getClientRects().length)
      )
    }, route)
  }
  /**
   * Opens `route` with `vars` on the root and returns, for each selector in
   * `selectors`, the first match's box height and width and its computed
   * inline padding.
   */
  const boxes = async (route, selectors, { vars = {}, dark = false } = {}) => {
    await open(route)
    for (const s of selectors) await page.waitForSelector(s, { state: "attached" })
    return page.evaluate(
      ({ selectors, vars, dark }) => {
        const root = document.documentElement
        root.classList.toggle("dark", dark)
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
        const out = {}
        for (const s of selectors) {
          const el = document.querySelector(s)
          const r = el.getBoundingClientRect()
          out[s] = { h: r.height, w: r.width, pad: getComputedStyle(el).paddingInlineStart }
        }
        for (const k of Object.keys(vars)) root.style.removeProperty(k)
        root.classList.remove("dark")
        return out
      },
      { selectors, vars, dark },
    )
  }
  const dense = { "--control-scale": "0.778" }
  const buttons = [".btn:not(.btn--sm):not(.btn--lg):not(.btn--icon)", ".btn--sm", ".btn--lg", ".btn--icon"]

  await test("at the default a button is 36px, small 32px, large 40px, an icon button 36px square and an input 36px", async () => {
    const b = await boxes("button", buttons)
    eq(b[buttons[0]].h, 36, "button")
    eq(b[".btn--sm"].h, 32, "small button")
    eq(b[".btn--lg"].h, 40, "large button")
    eq(`${b[".btn--icon"].w}x${b[".btn--icon"].h}`, "36x36", "icon button")
    eq((await boxes("input", [".input"]))[".input"].h, 36, "input")
  })

  await test("--control-scale 0.778 makes a button and an input 28px, a small button 24.9px and an icon button 28px square", async () => {
    const b = await boxes("button", buttons, { vars: dense })
    near(b[buttons[0]].h, 28, 0.01, "button")
    near(b[".btn--sm"].h, 24.89, 0.01, "small button")
    near(b[".btn--lg"].h, 31.11, 0.01, "large button")
    near(b[".btn--icon"].w, 28, 0.01, "icon button width")
    near(b[".btn--icon"].h, 28, 0.01, "icon button height")
    near((await boxes("input", [".input"], { vars: dense }))[".input"].h, 28, 0.01, "input")
  })

  await test("an input group's field scales and its inner buttons stop at 24px", async () => {
    const selectors = [".input-group-input", ".input-group-btn", ".input-group-btn--icon-xs"]
    const before = await boxes("input-group", selectors)
    const after = await boxes("input-group", selectors, { vars: dense })
    eq(before[".input-group-btn"].h, 24, "precondition: the inner button is 24px")
    eq(before[".input-group-input"].h, 36, "precondition: the field is 36px")
    near(after[".input-group-input"].h, 28, 0.01, "field")
    eq(after[".input-group-btn"].h, 24, "inner button")
    eq(`${after[".input-group-btn--icon-xs"].w}x${after[".input-group-btn--icon-xs"].h}`, "24x24", "inner icon button")
  })

  await test("an avatar and an empty-state icon keep their size at any control scale", async () => {
    const before = await boxes("avatar", [".avatar"])
    const after = await boxes("avatar", [".avatar"], { vars: { "--control-scale": "0.75" } })
    eq(before[".avatar"].h, 40, "precondition: the avatar is 40px")
    eq(after[".avatar"].h, 40, "avatar")
    const icon = ".empty-media--icon"
    const e = await boxes("empty", [icon], { vars: { "--control-scale": "0.75" } })
    eq(`${e[icon].w}x${e[icon].h}`, "48x48", "empty-state icon tile")
    const counter = await boxes("button", [".btn--sm"], { vars: { "--control-scale": "0.75" } })
    eq(counter[".btn--sm"].h, 24, "counter-precondition: the same scale moves a control")
  })

  await test("density moves a control's padding and not its height; the control scale moves its height and not its padding", async () => {
    const s = buttons[0]
    const base = await boxes("button", [s])
    const density = await boxes("button", [s], { vars: { "--density-scale": "0.75" } })
    const control = await boxes("button", [s], { vars: { "--control-scale": "0.75" } })
    eq(base[s].pad, "16px", "precondition: default padding")
    eq(density[s].pad, "12px", "density padding")
    eq(density[s].h, 36, "density height")
    eq(control[s].pad, "16px", "control-scale padding")
    eq(control[s].h, 27, "control-scale height")
  })

  await test("light and dark schemes give the same scaled heights", async () => {
    const selectors = [buttons[0], ".btn--outline"]
    const light = await boxes("button", selectors, { vars: dense })
    const dark = await boxes("button", selectors, { vars: dense, dark: true })
    eq(JSON.stringify(dark), JSON.stringify(light), "dark vs light")
    near(light[buttons[0]].h, 28, 0.01, "precondition: the scale applied")
  })

  /**
   * Opens `route`, sets `--control-scale` on the root, waits out the height
   * transitions some controls run, and returns `fn`'s result in the page.
   */
  const settled = async (route, scale, fn) => {
    await open(route)
    await page.evaluate((s) => document.documentElement.style.setProperty("--control-scale", s), scale)
    await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
    const out = await page.evaluate(fn)
    await page.evaluate(() => document.documentElement.style.removeProperty("--control-scale"))
    return out
  }

  await test("--control-scale on a subtree leaves its controls alone; a step set there moves them", async () => {
    await open("button")
    const r = await page.evaluate((sel) => {
      const btn = document.querySelector(`main ${sel}`)
      const host = btn.parentElement
      host.style.setProperty("--control-scale", "0.75")
      const scale = btn.getBoundingClientRect().height
      host.style.removeProperty("--control-scale")
      host.style.setProperty("--control-height-md", "30px")
      const step = btn.getBoundingClientRect().height
      host.style.removeProperty("--control-height-md")
      return { scale, step }
    }, buttons[0])
    eq(r.scale, 36, "button under a subtree scale")
    eq(r.step, 30, "button under a subtree step")
  })

  await test("a sidebar row's action and badge stay centered on the row as it scales", async () => {
    for (const [scale, height] of [["1", 32], ["0.778", 24.89], ["1.25", 40]]) {
      const r = await settled("sidebar", scale, () =>
        [".sidebar-menu-action", ".sidebar-menu-badge"].map((sel) => {
          const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length && getComputedStyle(e).opacity !== "0")
          const a = el.getBoundingClientRect()
          const b = el.closest(".sidebar-menu-item").querySelector(":scope > .sidebar-menu-button").getBoundingClientRect()
          return { offset: a.top + a.height / 2 - (b.top + b.height / 2), row: b.height }
        }),
      )
      for (const [i, part] of ["action", "badge"].entries()) {
        near(r[i].row, height, 0.01, `precondition: the row is ${height}px at ${scale}`)
        near(r[i].offset, 0, 0.05, `${part} off center at ${scale}`)
      }
    }
  })

  await test("a data-table row action scales and stays centered on its cell's line", async () => {
    const r = await settled("data-table", "0.778", () => {
      const el = [...document.querySelectorAll(".data-table-actions-trigger")].find((e) => e.getClientRects().length)
      const cell = el.closest("td")
      const cs = getComputedStyle(cell)
      const a = el.getBoundingClientRect()
      const c = cell.getBoundingClientRect()
      const top = c.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop)
      const bottom = c.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom)
      return { h: a.height, offset: a.top + a.height / 2 - (top + bottom) / 2 }
    })
    near(r.h, 24.89, 0.01, "trigger height")
    // WebKit sets the line of a middle-aligned cell half a pixel lower than Chrome.
    near(r.offset, 0, 0.5, "trigger off center")
  })

  await test("calendar days and their nav buttons follow the small step", async () => {
    const read = () =>
      [".calendar-day-button", ".calendar-nav-button"].map((sel) => {
        const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length)
        return el.getBoundingClientRect().height
      })
    const [day, nav] = await settled("calendar", "1", read)
    eq(day, 32, "precondition: a day is 32px")
    eq(nav, 32, "precondition: a nav button is 32px")
    const scaled = await settled("calendar", "0.778", read)
    near(scaled[0], 24.89, 0.01, "day")
    near(scaled[1], 24.89, 0.01, "nav button")
  })

  await test("at the smallest scale, controls inside a density region stay at least the 24px floor", async () => {
    await page.goto(`${baseUrl}/#density`)
    await page.waitForSelector('[data-density="compact"] button')
    const r = await page.evaluate(() => {
      const root = document.documentElement
      root.style.setProperty("--control-scale", "0.75")
      const controls = [
        ...document.querySelectorAll(
          '[data-density] :is(button, [role="button"], [role="switch"], [role="checkbox"], [role="radio"], input:not([type="hidden"]), select, textarea)',
        ),
      ].filter((el) => el.getClientRects().length)
      const small = controls
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width < 24 || rect.height < 24)
        .map(({ el, rect }) => `${el.tagName.toLowerCase()}.${el.className} ${rect.width}x${rect.height}`)
      const out = {
        count: controls.length,
        floor: getComputedStyle(controls[0]).minHeight,
        input: document.querySelector('[data-density="compact"] .input').getBoundingClientRect().height,
        small,
      }
      root.style.removeProperty("--control-scale")
      return out
    })
    eq(r.count > 3, true, `precondition: found ${r.count} controls`)
    eq(r.floor, "24px", "precondition: the floor rule applies")
    eq(r.input, 27, "precondition: an input is at 0.75")
    eq(r.small.join(", "), "", "controls under 24px")
  })
  /**
   * Opens `route`, applies `scale` and the options, waits out transitions, and
   * returns every rendered interactive element in main, inline links aside, as
   * { k: tag.classes, w, h }.
   */
  const targets = async (route, scale, { density = false, rtl = false, dark = false } = {}) => {
    await open(route)
    await page.evaluate(
      ({ scale, density, rtl, dark }) => {
        const root = document.documentElement
        root.style.setProperty("--control-scale", scale)
        root.classList.toggle("dark", dark)
        if (rtl) root.setAttribute("dir", "rtl")
        if (density) document.querySelector("main").setAttribute("data-density", "compact")
      },
      { scale, density, rtl, dark },
    )
    await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
    return page.evaluate(() => {
      const sel = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], input:not([type="hidden"]), select'
      const out = [...document.querySelector("main").querySelectorAll(sel)]
        .filter((el) => el.getClientRects().length && !(el.tagName === "A" && getComputedStyle(el).display === "inline"))
        .map((el) => {
          const r = el.getBoundingClientRect()
          return { k: `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`, w: r.width, h: r.height }
        })
      const root = document.documentElement
      root.style.removeProperty("--control-scale")
      root.classList.remove("dark")
      root.removeAttribute("dir")
      document.querySelector("main").removeAttribute("data-density")
      return out
    })
  }
  const floorRoutes = ["input-group", "combobox", "copy-field", "attachment", "sidebar", "tabs"]

  await test("below scale 1, no interactive part of an input group, combobox, copy field, attachment, sidebar or tabs drops under 24px", async () => {
    const passes = [
      ["0.75", {}],
      ["0.778", { dark: true }],
      ["0.75", { density: true }],
      ["0.75", { rtl: true }],
    ]
    const small = []
    for (const route of floorRoutes) {
      const base = await targets(route, "1")
      eq(base.length > 0, true, `precondition: ${route} renders controls`)
      for (const [scale, opts] of passes) {
        const got = await targets(route, scale, opts)
        eq(got.map((t) => t.k).join(), base.map((t) => t.k).join(), `${route} at ${scale} renders the same controls`)
        got.forEach((t, i) => {
          const was = base[i]
          if ((was.h >= 24 && t.h < 23.99) || (was.w >= 24 && t.w < 23.99)) {
            small.push(`${route} ${scale} ${JSON.stringify(opts)} ${t.k} ${was.w}x${was.h} -> ${t.w}x${t.h}`)
          }
        })
      }
    }
    eq(small.join("\n"), "", "controls under 24px")
  })

  await test("at 0.75 the inner icon buttons stay square at 24px, tab triggers and sidebar sub-buttons are 24px tall, and a chip's body still shrinks", async () => {
    const read = async (route, scale, sel) => {
      await open(route)
      await page.evaluate((s) => document.documentElement.style.setProperty("--control-scale", s), scale)
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
      const box = await page.evaluate((s) => {
        const r = [...document.querySelectorAll(`main ${s}`)].find((e) => e.getClientRects().length).getBoundingClientRect()
        return `${r.width}x${r.height}`
      }, sel)
      await page.evaluate(() => document.documentElement.style.removeProperty("--control-scale"))
      return box
    }
    const h = (box) => Number(box.split("x")[1])
    const cases = [
      ["copy-field", ".copy-field-btn", "28x28", "24x24"],
      ["combobox", ".combobox-trigger", "24x24", "24x24"],
      ["sidebar", ".sidebar-trigger", "28x28", "24x24"],
      ["input-group", ".input-group-btn--icon-xs", "24x24", "24x24"],
    ]
    for (const [route, sel, at1, at075] of cases) {
      eq(await read(route, "1", sel), at1, `precondition: ${sel} at 1`)
      eq(await read(route, "0.75", sel), at075, `${sel} at 0.75`)
    }
    for (const [route, sel, at1] of [["tabs", ".tabs-trigger", 29], ["sidebar", ".sidebar-menu-sub-button", 28], ["tabs", ".tabs-list", 36]]) {
      eq(h(await read(route, "1", sel)), at1, `precondition: ${sel} at 1`)
    }
    eq(h(await read("tabs", "0.75", ".tabs-trigger")), 24, "tab trigger at 0.75")
    eq(h(await read("sidebar", "0.75", ".sidebar-menu-sub-button")), 24, "sidebar sub-button at 0.75")
    eq(h(await read("tabs", "1.25", ".tabs-list")), 45, "tab list at 1.25")
    eq(h(await read("badge", "1", ".badge--chip")), 24, "precondition: a chip is 24px at 1")
    eq(h(await read("badge", "0.75", ".badge--chip")), 18, "counter-check: a chip's body shrinks at 0.75")
  })

  await test("a chip's remove button keeps a 24px circle clear of every other target at 0.75 and at 1", async () => {
    for (const route of ["badge", "combobox"]) {
      for (const scale of ["1", "0.75"]) {
        await open("button")
        await open(route)
        if (route === "combobox") {
          await page.locator('[data-pg="cbx-multi-input"]').click()
          await page.waitForSelector('[data-pg="cbx-multi-content"]:popover-open')
          await page.locator('[data-pg="cbx-item-js"]').click()
          await page.locator('[data-pg="cbx-item-ts"]').click()
          await page.keyboard.press("Escape")
          await page.waitForSelector('[data-pg="cbx-multi-content"]:not(:popover-open)', { state: "attached" })
          await page.waitForFunction(() => document.querySelector('[data-pg="cbx-multi-state"]').textContent === "js, ts")
        }
        await page.evaluate((s) => document.documentElement.style.setProperty("--control-scale", s), scale)
        await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
        const r = await page.evaluate(() => {
          const sel = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], input:not([type="hidden"]), select'
          const all = [...document.querySelector("main").querySelectorAll(sel)].filter(
            (el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden",
          )
          const rect = (el) => {
            const b = el.getBoundingClientRect()
            return { l: b.left, r: b.right, t: b.top, b: b.bottom, cx: b.left + b.width / 2, cy: b.top + b.height / 2, w: b.width, h: b.height }
          }
          const removes = all.filter((el) => el.matches(".badge-chip-remove")).map(rect)
          const others = all.filter((el) => !el.matches(".badge-chip-remove")).map(rect)
          const hits = []
          for (const c of removes) {
            for (const o of others) {
              const dx = Math.max(o.l - c.cx, 0, c.cx - o.r)
              const dy = Math.max(o.t - c.cy, 0, c.cy - o.b)
              if (Math.hypot(dx, dy) < 12) hits.push(`target ${o.w}x${o.h} at ${o.l},${o.t} near remove at ${c.l},${c.t}`)
            }
            for (const o of removes) {
              if (o !== c && Math.hypot(o.cx - c.cx, o.cy - c.cy) < 24) hits.push(`remove at ${o.l},${o.t} near remove at ${c.l},${c.t}`)
            }
          }
          document.documentElement.style.removeProperty("--control-scale")
          return { count: removes.length, size: removes[0] && `${removes[0].w}x${removes[0].h}`, hits }
        })
        eq(r.count > 0, true, `precondition: ${route} renders chips`)
        eq(r.size, "14x14", `precondition: ${route} chip remove is undersized`)
        eq(r.hits.join(", "), "", `${route} at ${scale}: inside a remove button's 24px circle`)
      }
    }
  })
}

import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#radio-group`)
  await page.waitForSelector(".radio-group")

  const group = page.locator('[role="radiogroup"]').first()

  await test("radiogroup role and default selection", async () => {
    eq(await group.getAttribute("role"), "radiogroup")
    const comfortable = group.locator('#rg-comfortable')
    eq(await comfortable.getAttribute("aria-checked"), "true")
    eq(await comfortable.getAttribute("data-state"), "checked")
    const def = group.locator('#rg-default')
    eq(await def.getAttribute("aria-checked"), "false")
    eq(await def.getAttribute("data-state"), "unchecked")
  })

  await test("clicking a radio selects it and deselects others", async () => {
    const def = group.locator('#rg-default')
    const comfortable = group.locator('#rg-comfortable')
    eq(await comfortable.getAttribute("data-state"), "checked")
    await def.click()
    eq(await def.getAttribute("aria-checked"), "true")
    eq(await def.getAttribute("data-state"), "checked")
    eq(await comfortable.getAttribute("aria-checked"), "false")
    eq(await comfortable.getAttribute("data-state"), "unchecked")
  })

  await test("arrow keys rove focus and select", async () => {
    const def = group.locator('#rg-default')
    await def.focus()
    await page.keyboard.press("ArrowDown")
    eq(await page.evaluate(() => document.activeElement.id), "rg-comfortable")
    eq(await group.locator('#rg-comfortable').getAttribute("aria-checked"), "true")
  })

  await test("roving tabindex: selected has 0, others -1", async () => {
    const comfortable = group.locator('#rg-comfortable')
    const compact = group.locator('#rg-compact')
    eq(await comfortable.evaluate((el) => el.tabIndex), 0)
    eq(await compact.evaluate((el) => el.tabIndex), -1)
  })

  await test("disabled item is not focusable via arrow keys", async () => {
    const disabledGroup = page.locator('.pg-section:has(h3:has-text("Disabled")) [role="radiogroup"]')
    const active = disabledGroup.locator('#rg-active')
    const disabled = disabledGroup.locator('#rg-disabled')
    eq(await disabled.isDisabled(), true)
    await active.focus()
    await page.keyboard.press("ArrowDown")
    eq(await page.evaluate(() => document.activeElement.id), "rg-active", "wraps past disabled")
  })

  await test("controlled mode reflects selection in text", async () => {
    const controlledSection = page.locator('.pg-section:has(h3:has-text("Controlled"))')
    const status = controlledSection.locator("p")
    eq((await status.textContent()).includes("comfortable"), true)
    await controlledSection.locator('#rgc-default').click()
    eq((await status.textContent()).includes("default"), true)
  })

  await test("tabbing into a group with no value leaves it unchecked; arrows and Space select", async () => {
    const none = page.locator('[data-pg="rg-none"]')
    const monthly = none.locator("#rg-monthly")
    const yearly = none.locator("#rg-yearly")
    const checked = () => none.locator('[role="radio"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-checked")).join(","))
    eq(await checked(), "false,false", "precondition: nothing checked")
    await monthly.focus()
    eq(await checked(), "false,false", "programmatic focus leaves it unchecked")
    await page.keyboard.press("Shift+Tab")
    eq(await monthly.evaluate((el) => el === document.activeElement), false, "Shift+Tab left the group")
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.id), "rg-monthly", "Tab lands on the first item")
    eq(await checked(), "false,false", "Tab leaves it unchecked")
    await page.keyboard.press("ArrowDown")
    eq(await page.evaluate(() => document.activeElement.id), "rg-yearly")
    eq(await checked(), "false,true", "ArrowDown selects the item it moves to")
    await monthly.focus()
    eq(await checked(), "false,true", "focus after a keyboard selection still selects nothing")
    await page.keyboard.press(" ")
    eq(await checked(), "true,false", "Space selects the focused item")
    await page.keyboard.press("End")
    eq(await checked(), "false,true", "End selects the last item")
    await page.keyboard.press("Home")
    eq(await checked(), "true,false", "Home selects the first item")
    await yearly.click()
    eq(await checked(), "false,true", "a click selects")
  })

  await test("a keydown stopped inside the group leaves focus selecting nothing", async () => {
    const none = page.locator('[data-pg="rg-none"]')
    const monthly = none.locator("#rg-monthly")
    const yearly = none.locator("#rg-yearly")
    const checked = () => none.locator('[role="radio"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-checked")).join(","))
    await yearly.click()
    await yearly.focus()
    eq(await checked(), "false,true", "precondition: Yearly checked")
    await yearly.evaluate((el) => el.addEventListener("keydown", (event) => event.stopPropagation(), { once: true }))
    await page.keyboard.press("a")
    await monthly.focus()
    eq(await checked(), "false,true", "focus after a stopped keydown selects nothing")
  })

  const segmented = page.locator('[data-pg="rg-segmented"]')
  const segmentedItems = segmented.locator('[role="radio"]')
  const segmentedRtl = page.locator('[data-pg="rg-segmented-rtl"]')
  const rtlItems = segmentedRtl.locator('[role="radio"]')

  const settled = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

  // Resolved beside the group, not inside it: an extra child would change which
  // item is :last-child.
  const tokenFill = (host, value) =>
    host.evaluate((el, value) => {
      const probe = document.createElement("span")
      probe.style.backgroundColor = value
      probe.style.forcedColorAdjust = "none"
      el.parentElement.append(probe)
      const fill = getComputedStyle(probe).backgroundColor
      probe.remove()
      return fill
    }, value)

  const fills = (items) => items.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))

  const boxes = (items) =>
    items.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        return {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
          topLeft: s.borderTopLeftRadius,
          topRight: s.borderTopRightRadius,
          bottomLeft: s.borderBottomLeftRadius,
          bottomRight: s.borderBottomRightRadius,
        }
      })
    )

  const hitAt = (x, y) =>
    page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="radio"]')?.textContent ?? null, [x, y])

  await test("segmented items show their children as labels, without the dot", async () => {
    eq(await page.locator('.pg-section:has(h3:text-is("Default")) .radio-group-indicator').count(), 3, "default items keep the dot")
    eq(await segmented.locator(".radio-group-indicator").count(), 0, "segmented items have no dot")
    eq((await segmentedItems.allTextContents()).join("|"), "Day|Week|Month|Year")
    eq(await segmented.getAttribute("role"), "radiogroup")
    eq(await segmentedItems.nth(1).getAttribute("aria-checked"), "true")
  })

  await test("segmented: the checked item takes the primary fill, the rest the page background", async () => {
    const [day, week] = await fills(segmentedItems)
    eq(week, await tokenFill(segmented, "var(--primary)"), "checked fill")
    eq(day, await tokenFill(segmented, "var(--background)"), "unchecked fill")
    eq(day !== week, true, "checked and unchecked differ")
  })

  await test("segmented items join into one row with shared edges and square inner corners", async () => {
    const b = await boxes(segmentedItems)
    for (const box of b) {
      near(box.height, 36, 0.5, "button height")
      eq(box.width > 36, true, `item wider than the dot, got ${box.width}`)
    }
    for (let i = 1; i < b.length; i++) {
      near(b[i].top, b[0].top, 0.5, `item ${i} on the first item's row`)
      near(b[i].left, b[i - 1].right - 1, 0.5, `item ${i} overlaps the previous item's edge`)
    }
    const last = b.length - 1
    eq(b[0].topLeft !== "0px" && b[0].bottomLeft !== "0px", true, "first item's outer corners rounded")
    eq(`${b[0].topRight} ${b[0].bottomRight}`, "0px 0px", "first item's inner corners square")
    eq(`${b[1].topLeft} ${b[1].topRight} ${b[1].bottomLeft} ${b[1].bottomRight}`, "0px 0px 0px 0px", "middle item square")
    eq(`${b[last].topLeft} ${b[last].bottomLeft}`, "0px 0px", "last item's inner corners square")
    eq(b[last].topRight !== "0px" && b[last].bottomRight !== "0px", true, "last item's outer corners rounded")
  })

  await test("segmented: the checked item's edge sits above its neighbours'", async () => {
    await segmentedItems.nth(0).click()
    await page.mouse.move(0, 0)
    try {
      const b = await boxes(segmentedItems)
      const y = (b[0].top + b[0].bottom) / 2
      eq(await hitAt(b[1].left + 0.5, y), "Day", "Day|Week: the checked Day is on top")
      eq(await hitAt(b[2].left + 0.5, y), "Month", "Week|Month: neither checked, the later item is on top")
    } finally {
      await segmentedItems.nth(1).click()
    }
  })

  await test("segmented: raised items stay below a layer at the same z-index outside the group", async () => {
    await segmented.scrollIntoViewIfNeeded()
    const hits = await segmented.evaluate((group) => {
      const r = group.getBoundingClientRect()
      const layer = document.createElement("div")
      layer.id = "rg-segmented-layer"
      Object.assign(layer.style, {
        position: "fixed",
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        zIndex: "1",
      })
      group.before(layer)
      const at = (item) => {
        const b = item.getBoundingClientRect()
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
        return hit?.id || hit?.textContent || null
      }
      const items = group.querySelectorAll('[role="radio"]')
      const result = { day: at(items[0]), week: at(items[1]), checked: items[1].getAttribute("aria-checked") }
      layer.remove()
      return result
    })
    eq(hits.checked, "true", "Week is the checked item")
    eq(hits.day, "rg-segmented-layer", "layer covers an unchecked item")
    eq(hits.week, "rg-segmented-layer", "layer covers the checked item too")
  })

  await test("segmented: arrow keys move and select, skipping the disabled item", async () => {
    await segmentedItems.nth(1).focus()
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement.textContent), "Month")
    eq(await segmentedItems.nth(2).getAttribute("aria-checked"), "true")
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement.textContent), "Day", "wraps past the disabled Year")
    eq(await segmentedItems.nth(0).getAttribute("aria-checked"), "true")
    await segmentedItems.nth(0).click()
    eq(await segmentedItems.nth(0).getAttribute("aria-checked"), "true", "clicking the checked item keeps it checked")
    await segmentedItems.nth(1).click()
  })

  await test("segmented: hover paints an enabled item, not a disabled one", async () => {
    const background = await tokenFill(segmented, "var(--background)")
    const b = await boxes(segmentedItems)
    try {
      await page.mouse.move((b[0].left + b[0].right) / 2, (b[0].top + b[0].bottom) / 2)
      await settled()
      eq((await fills(segmentedItems))[0], await tokenFill(segmented, "var(--accent)"), "hovered Day")
      await page.mouse.move((b[3].left + b[3].right) / 2, (b[3].top + b[3].bottom) / 2)
      await settled()
      const [day, , , year] = await fills(segmentedItems)
      eq(day, background, "Day back to rest")
      eq(year, background, "disabled Year unchanged under the pointer")
      const primary = await tokenFill(segmented, "var(--primary)")
      const primaryHover = await tokenFill(segmented, "var(--primary-hover)")
      eq(primary !== primaryHover, true, "hover token differs from the fill")
      await page.mouse.move((b[1].left + b[1].right) / 2, (b[1].top + b[1].bottom) / 2)
      await settled()
      eq((await fills(segmentedItems))[1], primaryHover, "hovered checked Week")
    } finally {
      await page.mouse.move(0, 0)
    }
  })

  await test("segmented: a focused item's edge sits above a checked neighbour's", async () => {
    // A focused item is unchecked when a controlled parent refuses the change;
    // data-state is swapped by hand to stage that.
    await segmentedItems.nth(0).focus()
    await page.keyboard.press("ArrowRight")
    const week = segmentedItems.nth(1)
    const month = segmentedItems.nth(2)
    eq(await week.evaluate((el) => el.matches(":focus-visible")), true, "Week focused from the keyboard")
    try {
      await week.evaluate((el) => (el.dataset.state = "unchecked"))
      await month.evaluate((el) => (el.dataset.state = "checked"))
      const b = await boxes(segmentedItems)
      const y = (b[0].top + b[0].bottom) / 2
      eq(await hitAt(b[2].left + 0.5, y), "Week", "focused Week over the checked Month")
      await week.evaluate((el) => el.blur())
      eq(await hitAt(b[2].left + 0.5, y), "Month", "blurred, the checked Month is back on top")
    } finally {
      await week.evaluate((el) => (el.dataset.state = "checked"))
      await month.evaluate((el) => (el.dataset.state = "unchecked"))
    }
  })

  await test("segmented: aria-invalid keeps the destructive border, checked or not", async () => {
    const borders = () => segmentedItems.evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopColor))
    const input = await tokenFill(segmented, "var(--input)")
    const destructive = await tokenFill(segmented, "var(--destructive)")
    const [dayBefore] = await borders()
    eq(dayBefore, input, "unchecked border before")
    try {
      await segmentedItems.evaluateAll((els) => els.forEach((el) => el.setAttribute("aria-invalid", "true")))
      await settled()
      const [day, week] = await borders()
      eq(day, destructive, "invalid unchecked Day")
      eq(week, destructive, "invalid checked Week")
    } finally {
      await segmentedItems.evaluateAll((els) => els.forEach((el) => el.removeAttribute("aria-invalid")))
      await settled()
    }
  })

  await test("segmented: an icon in an item is sized to 1rem", async () => {
    const size = await segmentedItems.nth(0).evaluate((el) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
      el.prepend(svg)
      const r = svg.getBoundingClientRect()
      svg.remove()
      return { width: r.width, height: r.height }
    })
    eq(`${size.width}x${size.height}`, "16x16")
  })

  await test("segmented rtl: the row runs right to left and arrows follow it", async () => {
    const b = await boxes(rtlItems)
    eq(b[0].left > b[1].left && b[1].left > b[2].left, true, "first item at the right")
    near(b[1].right, b[0].left + 1, 0.5, "second item overlaps the first's edge")
    eq(b[0].topRight !== "0px" && b[0].bottomRight !== "0px", true, "first item's outer corners, on the right, rounded")
    eq(`${b[0].topLeft} ${b[0].bottomLeft}`, "0px 0px", "first item's inner corners square")
    await rtlItems.nth(0).focus()
    await page.keyboard.press("ArrowLeft")
    eq(await rtlItems.nth(1).getAttribute("aria-checked"), "true", "ArrowLeft moves to the next item")
    await rtlItems.nth(0).click()
  })

  await test("segmented dark: unchecked items lift to the input background, checked stays primary", async () => {
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    try {
      await settled()
      const [day, week] = await fills(segmentedItems)
      const lifted = await tokenFill(segmented, "var(--input-background)")
      eq(lifted !== (await tokenFill(segmented, "var(--background)")), true, "dark input background differs from the page")
      eq(day, lifted, "unchecked fill")
      eq(week, await tokenFill(segmented, "var(--primary)"), "checked fill")
      eq(day !== week, true)
      const accent = await tokenFill(segmented, "var(--accent)")
      eq(accent !== lifted, true, "dark hover token differs from the lifted fill")
      const b = await boxes(segmentedItems)
      await page.mouse.move((b[0].left + b[0].right) / 2, (b[0].top + b[0].bottom) / 2)
      await settled()
      eq((await fills(segmentedItems))[0], accent, "hovered Day in dark")
    } finally {
      await page.mouse.move(0, 0)
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
      await settled()
    }
  })

  await test("segmented forced colours: the checked item keeps a distinct fill", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await settled()
      const highlight = await tokenFill(segmented, "Highlight")
      const highlightText = await tokenFill(segmented, "HighlightText")
      const [day, week] = await fills(segmentedItems)
      eq(week, highlight, "checked takes Highlight")
      eq(day !== week, true, "unchecked differs from checked")
      const b = await boxes(segmentedItems)
      await page.mouse.move((b[1].left + b[1].right) / 2, (b[1].top + b[1].bottom) / 2)
      await settled()
      eq((await fills(segmentedItems))[1], highlight, "hovered checked keeps Highlight")
      eq(await segmentedItems.nth(1).evaluate((el) => getComputedStyle(el).color), highlightText, "hovered checked label")
    } finally {
      await page.mouse.move(0, 0)
      await page.emulateMedia({ forcedColors: null })
    }
  })

  await openRoute(page, baseUrl, "radio-group")
  const mount = mounter({ page, repoRoot })

  await test("a named group submits its checked, enabled item and nothing else", async () => {
    await mount(["ui/radio-group/radio-group.jsx"], ({ h, kit }) => () => {
      const group = (name, defaultValue, props) =>
        h(kit.RadioGroup, { name, defaultValue, ...props },
          h(kit.RadioGroupItem, { value: "a", id: name && `${name}-a` }),
          h(kit.RadioGroupItem, { value: "b" }),
          h(kit.RadioGroupItem, { value: "c", disabled: true }))
      return h("div", null,
        h("form", { id: "sent" },
          group("plan", "a"),
          group("none"),
          group("empty", ""),
          group("unlisted", "z"),
          group("barred", "c"),
          h("fieldset", { disabled: true }, group("fenced", "a")),
          group(undefined, "a")),
        group("outside", "b", { form: "sent" }))
    }, async ({ at }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      eq(await sent(), '[["plan","a"],["outside","b"]]')
      await at("#plan-a").focus()
      await page.keyboard.press("ArrowDown")
      eq(await sent(), '[["plan","b"],["outside","b"]]', "an arrow key's pick")
    })
  })

  await test("segmented: a name leaves the row's joined corners as they were", async () => {
    await mount(["ui/radio-group/radio-group.jsx"], ({ h, kit }) => () =>
      h("form", null, [undefined, "range"].map((name) =>
        h(kit.RadioGroup, { key: String(name), name, variant: "segmented", defaultValue: "c" },
          ["a", "b", "c"].map((value) => h(kit.RadioGroupItem, { key: value, value }, value))))),
    async ({ at }) => {
      eq(await at("form").evaluate((form) => new FormData(form).get("range")), "c", "precondition: the second row submits")
      const [plain, named] = await at("[role=radiogroup]").evaluateAll((groups) => groups.map((group) =>
        JSON.stringify([...group.children].map((el) => {
          const style = getComputedStyle(el)
          return [el.getBoundingClientRect().width, style.borderStartStartRadius, style.borderStartEndRadius, style.marginInlineStart]
        }))))
      eq(named, plain)
      const [, , last] = JSON.parse(named)
      eq(last[1] === "0px" && last[2] !== "0px", true, `only the row's end is round: ${last}`)
    })
  })

  await test("a form reset returns an uncontrolled group to its default, unless it is canceled or the value is owned", async () => {
    await mount(["ui/radio-group/radio-group.jsx"], ({ React, h, kit, probe }) => () => {
      const [owned, setOwned] = React.useState("a")
      probe.cancel = true
      const group = (name, props) => h(kit.RadioGroup, { name, ...props },
        ["a", "b"].map((value) => h(kit.RadioGroupItem, { key: value, value, id: `${name}-${value}` })))
      return h("div", null,
        h("form", { id: "sent", onReset: (event) => probe.cancel && event.preventDefault() },
          group("plan", { defaultValue: "a" }),
          group("owned", { value: owned, onValueChange: setOwned }),
          h("button", { type: "reset" }, "Reset")),
        group("outside", { form: "sent" }))
    }, async ({ at }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      for (const id of ["plan", "owned", "outside"]) await at(`#${id}-b`).press("Space")
      eq(await sent(), '[["plan","b"],["owned","b"],["outside","b"]]', "precondition: every control moved")
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["plan","b"],["owned","b"],["outside","b"]]', "a canceled reset changes nothing")
      await page.evaluate(() => (window.__probe.cancel = false))
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["plan","a"],["owned","b"]]', "defaults return; an owned value stays its owner's")
      eq(await at("#plan-a").getAttribute("aria-checked"), "true", "the group shows it too")
      eq(await at("#plan-a").getAttribute("tabindex"), "0", "and Tab lands on it")
    })
  })

  await test("a reset to no selection still reports a string, and an untouched group reports nothing", async () => {
    await mount(["ui/radio-group/radio-group.jsx"], ({ h, kit, log }) => () =>
      h("form", null, ["plan", "still"].map((name) =>
        h(kit.RadioGroup, { key: name, name, onValueChange: (value) => log.push([name, value]) },
          h(kit.RadioGroupItem, { value: "", id: `${name}-none` }),
          h(kit.RadioGroupItem, { value: "a", id: `${name}-a` }))),
        h("button", { type: "reset" }, "Reset")),
    async ({ at, log }) => {
      await at("#plan-a").click()
      eq(await log(), '[["plan","a"]]', "precondition: the pick reports")
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await log(), '[["plan","a"],["plan",""]]')
      eq(await at('[aria-checked="true"]').count(), 0, "nothing is checked, an empty-string item included")
    })
  })
}

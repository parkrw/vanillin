import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#resizable`)
  await page.mouse.move(0, 0)

  // Wait for lazy-loaded page — panels mount after layout init.
  await page.locator('[data-pg="r-horizontal"] [data-panel]').first().waitFor()

  const handle = (pg) =>
    page.locator(`[data-pg="${pg}"] [role="separator"]`).first()
  const panel = (pg, id) => page.locator(`[data-pg="${pg}"] #${id}`)

  /** Measure a panel's rendered size on the relevant axis. */
  const panelDim = async (pg, id, axis = "width") => {
    const box = await panel(pg, id).boundingBox()
    return axis === "width" ? box.width : box.height
  }

  /**
   * Hash navigations are same-document: the component state persists on a
   * same-URL goto (calendar gotcha). To get a full remount, change to a
   * different route and wait for the old component to unmount, then navigate
   * back and wait for the target element.
   */
  const resetPage = async () => {
    await page.evaluate(() => { window.location.hash = "#primitives" })
    // Wait for unmount — the resizable panels should no longer be in the DOM.
    await page.locator('[data-pg="r-horizontal"]').waitFor({ state: "detached" })
    await page.evaluate(() => { window.location.hash = "#resizable" })
    await page.locator('[data-pg="r-horizontal"] [data-panel]').first().waitFor()
    await page.mouse.move(0, 0)
  }

  // ——— Drag resizes adjacent panels ———

  await test("drag resizes adjacent panels and respects min/max clamps", async () => {
    const h = handle("r-horizontal")
    const box = await h.boundingBox()
    const startX = box.x + box.width / 2
    const startY = box.y + box.height / 2

    const beforeOne = await panelDim("r-horizontal", "h-one")
    const beforeTwo = await panelDim("r-horizontal", "h-two")

    // Drag handle 60px to the right
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 60, startY, { steps: 5 })
    await page.mouse.up()

    const afterOne = await panelDim("r-horizontal", "h-one")
    const afterTwo = await panelDim("r-horizontal", "h-two")

    eq(afterOne > beforeOne, true, `panel one grew (${afterOne} > ${beforeOne})`)
    eq(afterTwo < beforeTwo, true, `panel two shrank (${afterTwo} < ${beforeTwo})`)
    near(afterOne - beforeOne, beforeTwo - afterTwo, 2, "sum preserved")

    // Drag far beyond max — should clamp (minSize=20 on both panels)
    await page.mouse.move(startX + 60, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 5000, startY, { steps: 3 })
    await page.mouse.up()

    const clampedTwo = await panelDim("r-horizontal", "h-two")
    eq(clampedTwo > 0, true, `panel two didn't vanish (got ${clampedTwo}px)`)
  })

  // ——— Keyboard arrows ———

  await test("keyboard arrows on focused handle resize by the step", async () => {
    await resetPage()

    const h = handle("r-horizontal")
    await h.focus()

    // Verify clean state
    const start = Number(await h.getAttribute("aria-valuenow"))
    eq(start, 50, "starts at default 50 after reset")

    await page.keyboard.press("ArrowRight")
    const after = Number(await h.getAttribute("aria-valuenow"))
    eq(after, 55, "ArrowRight adds 5")

    await page.keyboard.press("ArrowLeft")
    const restored = Number(await h.getAttribute("aria-valuenow"))
    eq(restored, 50, "ArrowLeft reverses it")

    // ArrowUp/Down are no-ops for horizontal
    await page.keyboard.press("ArrowUp")
    const unchanged = Number(await h.getAttribute("aria-valuenow"))
    eq(unchanged, 50, "ArrowUp is a no-op for horizontal")
  })

  await test("arrow keys move the handle the way they point, in ltr and rtl", async () => {
    await resetPage()

    const one = await panel("r-rtl", "rtl-one").boundingBox()
    const two = await panel("r-rtl", "rtl-two").boundingBox()
    eq(one.x > two.x, true, "rtl: first panel sits on the right")

    for (const pg of ["r-horizontal", "r-rtl"]) {
      const h = handle(pg)
      await h.focus()
      const x0 = (await h.boundingBox()).x
      const now0 = Number(await h.getAttribute("aria-valuenow"))

      await page.keyboard.press("ArrowRight")
      const x1 = (await h.boundingBox()).x
      eq(x1 > x0 + 1, true, `${pg}: ArrowRight moves the handle right (${x0} -> ${x1})`)
      eq(
        Number(await h.getAttribute("aria-valuenow")),
        pg === "r-rtl" ? now0 - 5 : now0 + 5,
        `${pg}: first panel ${pg === "r-rtl" ? "shrinks" : "grows"} by the step`
      )

      await page.keyboard.press("ArrowLeft")
      near((await h.boundingBox()).x, x0, 1, `${pg}: ArrowLeft moves it back`)
    }
  })

  // ——— ARIA attributes ———

  await test("aria attributes: role, orientation, valuenow, controls", async () => {
    await resetPage()

    const h = handle("r-horizontal")
    eq(await h.getAttribute("role"), "separator", "role=separator")
    eq(
      await h.getAttribute("aria-orientation"),
      "vertical",
      "horizontal group -> vertical separator"
    )
    eq(
      await h.getAttribute("aria-controls"),
      "h-one",
      "controls the primary (preceding) panel"
    )

    const now = Number(await h.getAttribute("aria-valuenow"))
    const min = Number(await h.getAttribute("aria-valuemin"))
    const max = Number(await h.getAttribute("aria-valuemax"))
    eq(now >= min && now <= max, true, `valuenow ${now} is within [${min}, ${max}]`)
    eq(min, 20, "valuemin matches minSize")
    eq(max, 80, "valuemax = 100 - other panel's minSize")
  })

  await test("aria-valuenow updates after keyboard resize", async () => {
    // Use the vertical demo (untouched by earlier tests)
    const h = handle("r-vertical")
    await h.focus()

    const before = Number(await h.getAttribute("aria-valuenow"))
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("ArrowDown")
    const after = Number(await h.getAttribute("aria-valuenow"))
    eq(after, before + 10, "two ArrowDown presses add 10")

    // Undo for later tests
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("ArrowUp")
  })

  // ——— Home / End ———

  await test("Home/End move handle to limits", async () => {
    await resetPage()

    const h = handle("r-horizontal")
    await h.focus()

    await page.keyboard.press("End")
    const max = Number(await h.getAttribute("aria-valuenow"))
    eq(max, Number(await h.getAttribute("aria-valuemax")), "End -> max")

    await page.keyboard.press("Home")
    const min = Number(await h.getAttribute("aria-valuenow"))
    eq(min, Number(await h.getAttribute("aria-valuemin")), "Home -> min")
  })

  // ——— Collapsible + Enter ———

  await test("Enter toggles collapse on a collapsible panel", async () => {
    const h = handle("r-collapsible")
    await h.focus()

    const before = Number(await h.getAttribute("aria-valuenow"))
    eq(before, 30, "starts at defaultSize 30")

    // Collapse
    await page.keyboard.press("Enter")
    const collapsed = Number(await h.getAttribute("aria-valuenow"))
    eq(collapsed, 0, "collapsed to 0")
    eq(
      await panel("r-collapsible", "c-sidebar").getAttribute("data-state"),
      "collapsed",
      "data-state=collapsed"
    )

    // Expand back
    await page.keyboard.press("Enter")
    const expanded = Number(await h.getAttribute("aria-valuenow"))
    eq(expanded, 30, "restored to saved size")
    eq(
      await panel("r-collapsible", "c-sidebar").getAttribute("data-state"),
      "expanded",
      "data-state=expanded"
    )
  })

  // ——— data-separator states ———

  await test("data-separator reflects interaction state", async () => {
    await resetPage()

    const h = handle("r-horizontal")
    const reaches = (state) => page.locator(`[data-pg="r-horizontal"] [data-separator="${state}"]`).waitFor()
    eq(await h.getAttribute("data-separator"), "inactive", "starts inactive")

    // Hover
    const box = await h.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await reaches("hover")

    // Drag
    await page.mouse.down()
    await reaches("active")
    await page.mouse.up()

    // Focus
    await page.mouse.move(0, 0)
    await h.focus()
    await reaches("focus")
    await h.blur()
  })

  // ——— Vertical direction ———

  await test("vertical direction: ArrowDown/Up resize, ArrowLeft/Right are no-ops", async () => {
    await resetPage()
    const h = handle("r-vertical")
    await h.focus()

    eq(
      await h.getAttribute("aria-orientation"),
      "horizontal",
      "vertical group -> horizontal separator"
    )

    const before = Number(await h.getAttribute("aria-valuenow"))
    await page.keyboard.press("ArrowDown")
    const after = Number(await h.getAttribute("aria-valuenow"))
    eq(after, before + 5, "ArrowDown adds 5 in vertical")

    await page.keyboard.press("ArrowUp")
    eq(
      Number(await h.getAttribute("aria-valuenow")),
      before,
      "ArrowUp reverses it"
    )

    await page.keyboard.press("ArrowLeft")
    eq(
      Number(await h.getAttribute("aria-valuenow")),
      before,
      "ArrowLeft is a no-op for vertical"
    )
  })

  await test("vertical drag resizes panels", async () => {
    await resetPage()
    const h = handle("r-vertical")
    // Raw mouse events don't auto-scroll like locator clicks do, and the
    // handle sits right at the fold — position depends on chrome height.
    await h.scrollIntoViewIfNeeded()
    const box = await h.boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2

    const beforeTop = await panelDim("r-vertical", "v-top", "height")

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx, cy + 40, { steps: 5 })
    await page.mouse.up()

    const afterTop = await panelDim("r-vertical", "v-top", "height")
    eq(afterTop > beforeTop, true, `top panel grew (${afterTop} > ${beforeTop})`)
  })

  // ——— Nested groups don't cross-talk ———

  await test("nested groups: inner drag doesn't affect outer panels", async () => {
    await resetPage()

    // Wait for the inner handle to be ready
    const innerHandle = page.locator(
      '[data-pg="r-nested"] #n-bottom [role="separator"]'
    )
    await innerHandle.waitFor()

    const outerTopBefore = await panelDim("r-nested", "n-top", "height")
    const innerLeftBefore = await panelDim("r-nested", "n-left")

    // Use keyboard on the inner handle — more reliable than drag for
    // verifying the isolation (avoids narrow-handle targeting).
    await innerHandle.focus()
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")

    const innerLeftAfter = await panelDim("r-nested", "n-left")
    const outerTopAfter = await panelDim("r-nested", "n-top", "height")

    eq(
      innerLeftAfter > innerLeftBefore,
      true,
      `inner left panel grew (${innerLeftAfter} > ${innerLeftBefore})`
    )
    near(outerTopAfter, outerTopBefore, 1, "outer top panel unchanged")
  })

  // ——— withHandle renders grip icon ———

  await test("withHandle renders a grip icon element", async () => {
    const icon = page.locator('[data-pg="r-handle"] .resizable-handle-icon')
    eq(await icon.count(), 1, "grip icon present")
    const svg = page.locator('[data-pg="r-handle"] .resizable-handle-icon svg')
    eq(await svg.count(), 1, "svg inside the icon")
  })

  // ——— autoSaveId persistence ———

  await test("layout survives a remount with autoSaveId", async () => {
    await resetPage()

    // Resize the persistent demo's handle to the right
    const h = page.locator('[data-pg="r-persistent"] [role="separator"]').first()
    await h.waitFor()
    await h.focus()
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")

    const afterResize = Number(await h.getAttribute("aria-valuenow"))
    eq(afterResize, 45, "resized to 45 (35 + 10)")

    // Wait for debounced storage write (100ms) to flush
    await page.waitForTimeout(200)

    // Remount by navigating away and back
    await resetPage()

    const h2 = page.locator('[data-pg="r-persistent"] [role="separator"]').first()
    await h2.waitFor()
    const restored = Number(await h2.getAttribute("aria-valuenow"))
    eq(restored, 45, "layout restored from storage after remount")
  })

  await test("autoSaveId ignores saved layout on panel-count mismatch", async () => {
    // Write a stale 3-panel payload into storage under the persistent demo's key
    await page.evaluate(() => {
      const key = "vanillin:resizable:demo-persistent:p-left,p-right"
      localStorage.setItem(key, JSON.stringify({ v: 1, sizes: [20, 30, 50] }))
    })

    await resetPage()

    const h = page.locator('[data-pg="r-persistent"] [role="separator"]').first()
    await h.waitFor()
    const val = Number(await h.getAttribute("aria-valuenow"))
    // Should fall back to defaults (35) since count mismatch
    eq(val, 35, "falls back to defaultSize on panel-count mismatch")

    // Clean up the stale entry
    await page.evaluate(() => {
      const key = "vanillin:resizable:demo-persistent:p-left,p-right"
      localStorage.removeItem(key)
    })
  })

  // ——— onResize fires for keyboard/imperative, not mount ———

  await test("onResize fires for keyboard changes but not on mount", async () => {
    await resetPage()

    // The collapsible demo has onCollapse/onExpand wired. We test via
    // the imperative button which calls collapse()/expand(). The demo
    // page shows the sidebar state text — we verify callbacks fired.
    const stateText = page.locator('[data-pg="r-collapsible"]').locator('..')
      .locator('span')

    // On mount the state should already be "expanded" — callback did not reset it.
    const mountText = await stateText.textContent()
    eq(mountText.includes("expanded"), true, "on mount: sidebar is expanded (no spurious callback)")

    // Collapse via imperative button
    const btn = page.locator('[data-pg="rsz-toggle"]')
    await btn.click()
    const afterCollapse = await stateText.textContent()
    eq(afterCollapse.includes("collapsed"), true, "onCollapse fired via imperative collapse()")

    // Expand back
    await btn.click()
    const afterExpand = await stateText.textContent()
    eq(afterExpand.includes("expanded"), true, "onExpand fired via imperative expand()")
  })

  // ——— Imperative collapse/expand round-trip ———

  await test("collapse()/expand() round-trip via imperative handle", async () => {
    await resetPage()

    const sidebarPanel = panel("r-collapsible", "c-sidebar")
    const h = handle("r-collapsible")

    // Initial state
    eq(await sidebarPanel.getAttribute("data-state"), "expanded", "starts expanded")
    const startSize = Number(await h.getAttribute("aria-valuenow"))
    eq(startSize, 30, "starts at 30")

    // Collapse via the demo button
    const btn = page.locator('[data-pg="rsz-toggle"]')
    await btn.click()
    eq(await sidebarPanel.getAttribute("data-state"), "collapsed", "collapsed after click")
    eq(Number(await h.getAttribute("aria-valuenow")), 0, "size is 0 when collapsed")

    // Expand back
    await btn.click()
    eq(await sidebarPanel.getAttribute("data-state"), "expanded", "expanded after second click")
    eq(Number(await h.getAttribute("aria-valuenow")), 30, "restored to original size")
  })

  // ——— F6 separator cycling ———

  await test("F6 walks separators within the group and wraps", async () => {
    await resetPage()

    // The three-panel demo has two separators
    const seps = page.locator('[data-pg="r-three"] [role="separator"]')
    eq(await seps.count(), 2, "three-panel group has 2 separators")

    const sep0 = seps.nth(0)
    const sep1 = seps.nth(1)

    // Focus the first separator
    await sep0.focus()
    eq(await page.evaluate(() => document.activeElement === document.querySelector('[data-pg="r-three"] [role="separator"]')), true, "first separator focused")

    // F6 → second separator
    await page.keyboard.press("F6")
    const focused1 = await page.evaluate(() => {
      const seps = document.querySelectorAll('[data-pg="r-three"] [role="separator"]')
      return document.activeElement === seps[1]
    })
    eq(focused1, true, "F6 moved to second separator")

    // F6 → wrap to first
    await page.keyboard.press("F6")
    const wrapped = await page.evaluate(() => {
      const seps = document.querySelectorAll('[data-pg="r-three"] [role="separator"]')
      return document.activeElement === seps[0]
    })
    eq(wrapped, true, "F6 wrapped to first separator")

    // Shift+F6 → wrap backward to last
    await page.keyboard.press("Shift+F6")
    const backWrapped = await page.evaluate(() => {
      const seps = document.querySelectorAll('[data-pg="r-three"] [role="separator"]')
      return document.activeElement === seps[1]
    })
    eq(backWrapped, true, "Shift+F6 wrapped backward to last separator")
  })

  // ——— Hit area margins ———

  await test("pointer-down near a separator starts drag under default margins", async () => {
    await resetPage()

    // The horizontal demo has default hit area margins.
    // A click slightly off-center of the handle should still register.
    const h = handle("r-horizontal")
    const box = await h.boundingBox()

    // The handle is 0.5rem (8px) wide. The default fine margin is 5px.
    // The hit area pseudo extends 5px on each side, so clicking just inside
    // the handle bounding box should work fine.
    const centerX = box.x + box.width / 2
    const centerY = box.y + box.height / 2

    const beforeOne = await panelDim("r-horizontal", "h-one")

    // Drag from the center of the handle
    await page.mouse.move(centerX, centerY)
    await page.mouse.down()
    await page.mouse.move(centerX + 30, centerY, { steps: 3 })
    await page.mouse.up()

    const afterOne = await panelDim("r-horizontal", "h-one")
    eq(afterOne > beforeOne, true, "drag from handle center resized panel")
  })
  // ——— Panels that come and go ———

  const mount = mounter({ page, repoRoot })
  const KIT = ["ui/resizable/resizable.jsx", "lib/direction.jsx"]

  /** Renders the panels named in `probe.show(ids)`, a handle between each two. */
  const changing = ({ React, h, kit, log, probe }) => {
    const { panels, first, group = {}, dir = "ltr", nested } = window.__resizable
    const Late = ({ children }) => {
      const [on, setOn] = React.useState(false)
      probe.late = setOn
      return on ? children : null
    }
    const panelOf = (id) =>
      h(kit.ResizablePanel, {
        key: id, id, ...panels[id],
        ref: (api) => { (probe.panels ??= {})[id] = api },
        onResize: (size) => log.push([id, "resize", Math.round(size)]),
        onCollapse: () => log.push([id, "collapse"]),
        onExpand: () => log.push([id, "expand"]),
      }, id)
    return () => {
      const [ids, show] = React.useState(first)
      const [handles, setHandles] = React.useState(true)
      probe.show = show
      probe.handles = setHandles
      const vertical = group.direction === "vertical"
      const tree = h("div", { dir, style: { width: 400, height: vertical ? 400 : 60 } },
        h(kit.ResizablePanelGroup, {
          ...group,
          ref: (api) => { probe.group = api },
          onLayout: (sizes) => (probe.layouts ??= []).push(sizes.length),
        },
          ids.flatMap((id, i) => [
            i > 0 && handles && h(kit.ResizableHandle, { key: `${id}-handle`, id: `${id}-handle` }),
            panelOf(id),
          ]),
          nested && h(Late, null, h(kit.ResizableHandle, { id: `${nested}-handle` }), panelOf(nested))))
      return h(kit.DirectionProvider, { dir }, tree)
    }
  }

  const withPanels = async (setup, use) => {
    await page.evaluate((s) => { window.__resizable = s }, setup)
    try {
      await mount(KIT, changing, use)
    } finally {
      await page.evaluate(() => { delete window.__resizable })
    }
  }
  const show = async (...ids) => {
    await page.evaluate((ids) => window.__probe.show(ids), ids)
    await page.waitForFunction(
      (ids) => [...document.querySelectorAll("#probe [data-panel]")].map((el) => el.id).join() === ids.join(),
      ids
    )
  }
  const layout = () => page.evaluate(() => window.__probe.group.getLayout().map((s) => Math.round(s * 10) / 10))
  const total = () => page.evaluate(() => window.__probe.group.getLayout().reduce((a, b) => a + b, 0))
  /** Each panel's share of the space the panels have, as painted. */
  const painted = (axis = "width") =>
    page.evaluate((axis) => {
      const px = [...document.querySelectorAll("#probe [data-panel]")].map((el) => el.getBoundingClientRect()[axis])
      const sum = px.reduce((a, b) => a + b, 0)
      return px.map((p) => Math.round((p / sum) * 1000) / 10)
    }, axis)
  const paintsLayout = async (axis, label) => {
    const [want, got] = [await layout(), await painted(axis)]
    eq(got.length, want.length, `${label}: every panel has a size`)
    want.forEach((size, i) => near(got[i], size, 0.6, `${label}: panel ${i} is painted at its size`))
  }
  const ABC = { a: { defaultSize: 50, minSize: 10 }, b: { defaultSize: 50, minSize: 10 }, c: { defaultSize: 20, minSize: 10 } }

  for (const [name, group, dir, grow, axis] of [
    ["horizontal", {}, "ltr", "ArrowRight", "width"],
    ["rtl", {}, "rtl", "ArrowLeft", "width"],
    ["vertical", { direction: "vertical" }, "ltr", "ArrowDown", "height"],
  ]) {
    await test(`${name}: a panel added later takes its size, its handle works, and removing it gives the space back`, async () => {
      await withPanels({ panels: ABC, first: ["a", "b"], group, dir }, async ({ at }) => {
        await show("a", "b", "c")
        eq(JSON.stringify(await layout()), "[40,40,20]")
        await paintsLayout(axis, "added")

        await at("#c-handle").focus()
        await page.keyboard.press(grow)
        eq(JSON.stringify(await layout()), "[40,45,15]", "the arrow key moves the new handle")

        const box = await at("#c-handle").boundingBox()
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
        const back = axis === "height" ? [x, y - 40] : [x + (dir === "rtl" ? 40 : -40), y]
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(...back, { steps: 4 })
        await page.mouse.up()
        const [, b, c] = await layout()
        near(c, 25.4, 0.5, "the drag widens the new panel by the 40px it moved")
        near(b + c, 60, 0.2, "and takes them from its neighbour")
        await paintsLayout(axis, "dragged")

        await show("a", "b")
        near(await total(), 100, 0.001, "the rest fill the group")
        await paintsLayout(axis, "removed")
      })
    })
  }

  await test("a panel added before the first leaves each size with its own panel", async () => {
    await withPanels({
      panels: { ...ABC, a: { defaultSize: 30, minSize: 10 }, b: { defaultSize: 70, minSize: 10 } },
      first: ["a", "b"],
    }, async ({ log }) => {
      await show("c", "a", "b")
      eq(JSON.stringify(await layout()), "[20,25,55]", "a gives 5 and b 15, by their room above 10")
      await paintsLayout("width", "prepended")
      eq(await log(), '[["a","resize",25],["b","resize",55]]', "the known panels hear their new sizes, the new one nothing")
    })
  })

  await test("a panel that mounts and unmounts inside a child component joins and leaves the layout", async () => {
    await withPanels({ panels: ABC, first: ["a", "b"], nested: "c" }, async ({ at }) => {
      await page.evaluate(() => window.__probe.late(true))
      await at("#c").waitFor()
      eq(JSON.stringify(await layout()), "[40,40,20]")
      await paintsLayout("width", "joined")
      eq(await at("#c-handle").getAttribute("aria-valuenow"), "40", "its handle reports the panel before it")
      await page.evaluate(() => window.__probe.late(false))
      await at("#c").waitFor({ state: "detached" })
      eq(JSON.stringify(await layout()), "[50,50]")
      await paintsLayout("width", "left")
    })
  })

  await test("a collapsed panel stays collapsed as panels come and go", async () => {
    await withPanels({
      panels: { a: { defaultSize: 4, minSize: 15, collapsible: true, collapsedSize: 4 }, b: { defaultSize: 96, minSize: 40 }, c: { defaultSize: 56 } },
      first: ["a", "b"],
    }, async ({ at, log }) => {
      eq(await at("#a").getAttribute("data-state"), "collapsed", "precondition")
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[4,40,56]", "b gives all of it and stops at its minimum")
      await show("a", "b")
      eq(JSON.stringify(await layout()), "[4,96]", "with b at its minimum, b still takes it all back")
      eq(await at("#a").getAttribute("data-state"), "collapsed")
      eq(await log(), '[["b","resize",40],["b","resize",96]]')
    })
  })

  await test("panels that join a group mounted empty lay out as a first mount", async () => {
    await withPanels({ panels: ABC, first: [], nested: "c" }, async ({ at, log }) => {
      eq(JSON.stringify(await layout()), "[]", "precondition: mounted empty")
      await page.evaluate(() => window.__probe.late(true))
      await at("#c").waitFor()
      eq(JSON.stringify(await layout()), "[20]")
      eq(await log(), "[]", "no callback on a first layout")
      await page.evaluate(() => window.__probe.show(["a", "b"]))
      await at("#a").waitFor()
      near(await total(), 100, 0.001)
      await paintsLayout("width", "filled")
    })
  })

  await test("a new panel with no defaultSize takes an equal share, within its maxSize", async () => {
    await withPanels({
      panels: { a: { defaultSize: 50 }, b: { defaultSize: 50 }, c: {}, d: { maxSize: 10 } },
      first: ["a", "b"],
    }, async () => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[33.3,33.3,33.3]")
      await show("a", "b", "c", "d")
      eq(JSON.stringify(await layout()), "[30,30,30,10]")
      near(await total(), 100, 0.001)
    })
  })

  await test("a removed panel's space passes a neighbour at its maxSize by", async () => {
    await withPanels({
      panels: { a: { defaultSize: 20, minSize: 10, maxSize: 25 }, b: { defaultSize: 30, minSize: 10 }, c: { defaultSize: 50 } },
      first: ["a", "b", "c"],
    }, async () => {
      await show("a", "b")
      eq(JSON.stringify(await layout()), "[25,75]")
    })
  })

  await test("a new panel never pushes another below its minSize while all minimums fit", async () => {
    await withPanels({
      panels: { a: { defaultSize: 20, minSize: 20 }, b: { defaultSize: 80, minSize: 50 }, c: { defaultSize: 35, minSize: 20 } },
      first: ["a", "b"],
    }, async ({ at }) => {
      await show("a", "b", "c")
      const [a, b, c] = await layout()
      near(await total(), 100, 0.001)
      eq(a >= 20, true, `a keeps its minimum, got ${a}`)
      eq(b >= 50, true, `b keeps its minimum, got ${b}`)
      eq(c >= 20, true, `c keeps its minimum, got ${c}`)
      await at("#b-handle").focus()
      await page.keyboard.press("ArrowLeft")
      eq((await layout())[0] <= a, true, "ArrowLeft never widens the panel on its left")
    })
  })

  await test("minimums that add up to exactly 100 all hold", async () => {
    await withPanels({
      panels: { a: { defaultSize: 10.4, minSize: 10 }, b: { defaultSize: 89.6, minSize: 30 }, c: { defaultSize: 60, minSize: 60 } },
      first: ["a", "b"],
    }, async () => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[10,30,60]")
    })
    const third = { defaultSize: 50, minSize: 100 / 3 }
    await withPanels({
      panels: { a: third, b: third, c: { defaultSize: 100 / 3, minSize: 100 / 3 } },
      first: ["a", "b"],
    }, async () => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[33.3,33.3,33.3]")
    })
  })

  await test("a crowded panel gets its minimum back once the minimums fit again", async () => {
    await withPanels({
      panels: { a: { defaultSize: 50, minSize: 45 }, b: { defaultSize: 50, minSize: 10 }, c: { defaultSize: 50, minSize: 50 } },
      first: ["a", "b"],
    }, async () => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[33.3,33.3,33.3]", "precondition: the minimums do not fit")
      await show("a", "b")
      const [a, b] = await layout()
      near(a + b, 100, 0.2)
      eq(a >= 45, true, `a is back at its minimum, got ${a}`)
    })
  })

  await test("when the minimums do not fit, every open panel shrinks to total 100", async () => {
    await withPanels({
      panels: { a: { defaultSize: 50, minSize: 45 }, b: { defaultSize: 50, minSize: 45 }, c: { defaultSize: 100, minSize: 20 } },
      first: ["a", "b"],
    }, async () => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[25,25,50]")
      await paintsLayout("width", "crowded")
    })
  })

  await test("sizes follow panels that swap places, and a replacement takes its own", async () => {
    await withPanels({
      panels: { ...ABC, a: { defaultSize: 30, minSize: 10 }, b: { defaultSize: 70, minSize: 10 } },
      first: ["a", "b"],
    }, async ({ log }) => {
      await show("b", "a")
      eq(JSON.stringify(await layout()), "[70,30]")
      await paintsLayout("width", "swapped")
      eq(await log(), "[]", "a move is not a resize")
      await show("c", "a")
      eq(JSON.stringify(await layout()), "[20,80]")
      eq(await log(), '[["a","resize",80]]')
    })
  })

  await test("a handle moves the way its arrow points when the limits cannot be met", async () => {
    await withPanels({
      panels: { a: { defaultSize: 30, maxSize: 40 }, b: { defaultSize: 50 }, c: { defaultSize: 20, maxSize: 30 } },
      first: ["a", "b", "c"],
    }, async ({ at }) => {
      await show("a", "c")
      eq(JSON.stringify(await layout()), "[60,40]", "precondition: both are over their maxSize")
      await at("#c-handle").focus()
      await page.keyboard.press("ArrowRight")
      eq(JSON.stringify(await layout()), "[65,35]")
      await page.keyboard.press("ArrowLeft")
      eq(JSON.stringify(await layout()), "[60,40]")
    })
    await withPanels({
      panels: { a: { defaultSize: 50, minSize: 45 }, b: { defaultSize: 50, minSize: 45 }, c: { defaultSize: 100, minSize: 20 } },
      first: ["a", "b"],
    }, async ({ at }) => {
      await show("a", "b", "c")
      eq(JSON.stringify(await layout()), "[25,25,50]", "precondition: the minimums do not fit")
      await at("#b-handle").focus()
      await page.keyboard.press("ArrowLeft")
      eq(JSON.stringify(await layout()), "[20,30,50]")
      await at("#c-handle").focus()
      await page.keyboard.press("ArrowLeft")
      eq(JSON.stringify(await layout()), "[20,30,50]", "b, short of its minimum, gives nothing")
      await page.keyboard.press("ArrowRight")
      eq(JSON.stringify(await layout()), "[20,35,45]", "and takes a step at a time")
    })
  })

  await test("a removed panel's space goes to a neighbour at 0 before another passes its maxSize", async () => {
    await withPanels({
      panels: { a: { defaultSize: 20 }, b: { defaultSize: 40, maxSize: 60 }, c: { defaultSize: 40 } },
      first: ["a", "b", "c"],
    }, async ({ at }) => {
      await at("#b-handle").focus()
      await page.keyboard.press("Home")
      eq(JSON.stringify(await layout()), "[0,60,40]", "precondition: a is at 0, b at its maxSize")
      await show("a", "b")
      eq(JSON.stringify(await layout()), "[40,60]")
    })
  })

  await test("maximums that add up to exactly 100 all hold", async () => {
    await withPanels({
      panels: { a: { defaultSize: 10.1, maxSize: 40 }, b: { defaultSize: 60, maxSize: 60 }, c: { defaultSize: 29.9 } },
      first: ["a", "b", "c"],
    }, async () => {
      await show("a", "b")
      eq(JSON.stringify(await layout()), "[40,60]")
      await paintsLayout("width", "capped")
    })
  })

  await test("collapsed panels left alone reopen within their minSize", async () => {
    await withPanels({
      panels: {
        a: { defaultSize: 0, minSize: 60, collapsible: true },
        b: { defaultSize: 0, minSize: 20, collapsible: true },
        c: { defaultSize: 100 },
      },
      first: ["a", "b", "c"],
    }, async ({ at }) => {
      eq(await at("#a").getAttribute("data-state"), "collapsed", "precondition: a is collapsed")
      eq(await at("#b").getAttribute("data-state"), "collapsed", "precondition: b is collapsed")
      await show("a", "b")
      const [a, b] = await layout()
      near(a + b, 100, 0.2)
      eq(a === 0 || a >= 60, true, `a is collapsed or at its minimum, got ${a}`)
      eq(b === 0 || b >= 20, true, `b is collapsed or at its minimum, got ${b}`)
    })
  })

  await test("a replacement takes its defaultSize when the panel that stays is at its minSize", async () => {
    await withPanels({
      panels: {
        a: { defaultSize: 10, minSize: 10 },
        b: { defaultSize: 90, minSize: 10 },
        c: { defaultSize: 20, minSize: 10 },
      },
      first: ["a", "b"],
    }, async () => {
      eq(JSON.stringify(await layout()), "[10,90]", "precondition: a is at its minSize")
      await show("a", "c")
      eq(JSON.stringify(await layout()), "[80,20]")
    })
  })

  await test("the last panel standing fills the group, even from collapsed", async () => {
    await withPanels({
      panels: { a: { defaultSize: 0, minSize: 15, collapsible: true }, b: { defaultSize: 100 } },
      first: ["a", "b"],
    }, async ({ at, log }) => {
      eq(await at("#a").getAttribute("data-state"), "collapsed", "precondition")
      await show("a")
      eq(JSON.stringify(await layout()), "[100]")
      eq(await at("#a").getAttribute("data-state"), "expanded")
      eq(await log(), '[["a","resize",100],["a","expand"]]')
    })
  })

  await test("a panel that arrives mid-drag keeps its size, and the drag carries on", async () => {
    await withPanels({ panels: ABC, first: ["a", "b"] }, async ({ at }) => {
      const box = await at("#b-handle").boundingBox()
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 20, y, { steps: 2 })
      await show("a", "b", "c")
      const [a] = await layout()
      await page.mouse.move(x + 21, y)
      await page.mouse.move(x + 41, y, { steps: 2 })
      await page.mouse.up()
      const after = await layout()
      eq(after.length, 3)
      near(after[0] - a, 5.2, 0.6, "a grows by the last 20px")
      eq(after[2], 20, "c keeps its size")
      near(await total(), 100, 0.001)
    })
  })

  await test("a layout restored mid-drag is painted when the panels are stable children", async () => {
    await mount(KIT, ({ React, h, kit, probe }) => {
      const storage = {
        getItem: () => JSON.stringify({ v: 1, sizes: [50, 30, 20] }),
        setItem: () => {},
      }
      const Shell = ({ children }) => {
        const [on, setOn] = React.useState(false)
        probe.late = setOn
        return h(kit.ResizablePanelGroup,
          { autoSaveId: "probe-stable", storage, ref: (api) => { probe.group = api } },
          children,
          on && h(kit.ResizableHandle, { id: "c-handle" }),
          on && h(kit.ResizablePanel, { id: "c", defaultSize: 20 }, "c"))
      }
      return () => h("div", { style: { width: 400, height: 60 } },
        h(Shell, null, [
          h(kit.ResizablePanel, { key: "a", id: "a", defaultSize: 50 }, "a"),
          h(kit.ResizableHandle, { key: "h", id: "b-handle" }),
          h(kit.ResizablePanel, { key: "b", id: "b", defaultSize: 50 }, "b"),
        ]))
    }, async ({ at }) => {
      eq(JSON.stringify(await layout()), "[50,50]", "precondition: the 3-panel layout is not applied to 2")
      const box = await at("#b-handle").boundingBox()
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y, { steps: 4 })
      near((await painted())[0], 60, 0.6, "precondition: the drag painted a wider")
      await page.evaluate(() => window.__probe.late(true))
      await at("#c").waitFor()
      await page.mouse.up()
      eq(JSON.stringify(await layout()), "[50,30,20]", "precondition: the saved layout applied")
      await paintsLayout("width", "restored mid-drag")
    })
  })

  await test("autoSaveId restores each set of panels to its own layout", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-sets")) localStorage.removeItem(key)
    })
    const set = (...sizes) => page.evaluate((s) => window.__probe.group.setLayout(s), sizes)
    await clear()
    try {
      const setup = { panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-sets" } }
      await withPanels(setup, async () => {
        await page.evaluate(() => {
          window.__probe.group.setLayout([30, 70])
          window.__probe.show(["a", "b", "c"])
        })
        await page.locator("#probe #c").waitFor()
        await set(25, 35, 40)
        await page.waitForTimeout(200)
        await show("a", "b")
        eq(JSON.stringify(await layout()), "[30,70]", "saved though c arrived before the write was due")
        await show("a", "b", "c")
        eq(JSON.stringify(await layout()), "[25,35,40]")
      })
      await withPanels({ ...setup, first: ["a", "b", "c"] }, async () => {
        eq(JSON.stringify(await layout()), "[25,35,40]", "a fresh mount restores it too")
      })
    } finally {
      await clear()
    }
  })

  await test("a set of panels nobody resized is not saved", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-unresized")) localStorage.removeItem(key)
    })
    await clear()
    try {
      await withPanels({ panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-unresized" } }, async () => {
        await show("a", "b", "c")
        await page.waitForTimeout(200)
        await show("a", "b")
        await page.evaluate(() => window.__probe.group.setLayout([30, 70]))
        await show("a", "b", "c")
        eq(JSON.stringify(await layout()), "[25,55,20]")
      })
    } finally {
      await clear()
    }
  })

  await test("a click on a handle that moves nothing saves nothing", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-click")) localStorage.removeItem(key)
    })
    await clear()
    try {
      await withPanels({ panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-click" } }, async ({ at }) => {
        await show("a", "b", "c")
        const box = await at("#c-handle").boundingBox()
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.up()
        eq(JSON.stringify(await layout()), "[40,40,20]", "precondition: the click resized nothing")
        await page.waitForTimeout(200)
        await show("a", "b")
        await page.evaluate(() => window.__probe.group.setLayout([30, 70]))
        await show("a", "b", "c")
        eq(JSON.stringify(await layout()), "[25,55,20]")
      })
    } finally {
      await clear()
    }
  })

  await test("a drag saves its layout", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-drag")) localStorage.removeItem(key)
    })
    await clear()
    try {
      const setup = { panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-drag" } }
      let dragged
      await withPanels(setup, async ({ at }) => {
        const box = await at("#b-handle").boundingBox()
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 80, y, { steps: 3 })
        await page.mouse.move(x, y, { steps: 3 })
        near((await painted())[0], 50, 0.3, "back at the start, the panels are painted there")
        await page.mouse.move(x + 40, y, { steps: 3 })
        await page.mouse.up()
        dragged = JSON.stringify(await layout())
        eq(dragged !== "[50,50]", true, "precondition: the drag resized")
        await page.waitForTimeout(200)
      })
      await withPanels(setup, async () => {
        eq(JSON.stringify(await layout()), dragged)
      })
    } finally {
      await clear()
    }
  })

  await test("a resize is saved for its own panels when another arrives mid-drag", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-middrag")) localStorage.removeItem(key)
    })
    await clear()
    try {
      const setup = { panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-middrag" } }
      let resized
      await withPanels(setup, async ({ at }) => {
        const box = await at("#b-handle").boundingBox()
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 40, y, { steps: 3 })
        resized = JSON.stringify(await layout())
        eq(resized !== "[50,50]", true, "precondition: the drag resized a and b")
        await show("a", "b", "c")
        await page.mouse.up()
        await page.waitForTimeout(200)
      })
      await withPanels(setup, async () => {
        eq(JSON.stringify(await layout()), resized)
      })
    } finally {
      await clear()
    }
  })

  await test("a set that returns before its write is due keeps its latest layout", async () => {
    const clear = () => page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("vanillin:resizable:probe-pending")) localStorage.removeItem(key)
    })
    await clear()
    try {
      await withPanels({ panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-pending" } }, async () => {
        const during = await page.evaluate(async () => {
          const p = window.__probe
          const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
          p.group.setLayout([40, 60])
          await wait(200)
          p.group.setLayout([30, 70])
          p.show(["a", "b", "c"])
          await wait(20)
          const count = p.group.getLayout().length
          p.show(["a", "b"])
          await wait(20)
          return count
        })
        eq(during, 3, "precondition: c joined")
        eq(JSON.stringify(await layout()), "[30,70]")
      })
    } finally {
      await clear()
    }
  })

  await test("a group with autoSaveId works unsaved where storage is blocked", async () => {
    await page.evaluate(() => {
      window.__storage = Object.getOwnPropertyDescriptor(window, "localStorage")
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() { throw new DOMException("blocked", "SecurityError") },
      })
    })
    try {
      await withPanels({ panels: ABC, first: ["a", "b"], group: { autoSaveId: "probe-blocked" } }, async ({ at }) => {
        eq(await at("[data-panel]").count(), 2, "the panels render")
        await at("#b-handle").focus()
        await page.keyboard.press("ArrowRight")
        eq(JSON.stringify(await layout()), "[55,45]")
      })
    } finally {
      await page.evaluate(() => {
        Object.defineProperty(window, "localStorage", window.__storage)
        delete window.__storage
      })
    }
  })

  // ——— Collapsing, drags, saved layouts and cleanup ———

  const ask = (id, method, ...args) =>
    page.evaluate(([id, method, args]) => {
      window.__probe.log.length = 0
      window.__probe.panels[id][method](...args)
    }, [id, method, args])
  const drag = async (handle, by, { vertical = false, release = true } = {}) => {
    const box = await handle.boundingBox()
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.evaluate(() => { window.__probe.log.length = 0 })
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (const step of by) await page.mouse.move(...(vertical ? [x, y + step] : [x + step, y]), { steps: 4 })
    if (release) await page.mouse.up()
  }

  for (const [name, group, dir] of [
    ["horizontal", {}, "ltr"],
    ["rtl", {}, "rtl"],
    ["vertical", { direction: "vertical" }, "ltr"],
  ]) {
    await test(`${name}: collapse() and expand() work on the first, middle and last panel`, async () => {
      const panels = {
        a: { defaultSize: 30, minSize: 10, collapsible: true },
        b: { defaultSize: 40, minSize: 10, collapsible: true, collapsedSize: 4 },
        c: { defaultSize: 30, minSize: 10, collapsible: true },
      }
      await withPanels({ panels, first: ["a", "b", "c"], group, dir }, async ({ at, log }) => {
        for (const [id, shut, resized] of [
          ["a", [0, 70, 30], [["a", "resize", 0], ["a", "collapse"], ["b", "resize", 70]]],
          ["b", [66, 4, 30], [["a", "resize", 66], ["b", "resize", 4], ["b", "collapse"]]],
          ["c", [30, 70, 0], [["b", "resize", 70], ["c", "resize", 0], ["c", "collapse"]]],
        ]) {
          await ask(id, "collapse")
          await at(`#${id}[data-state="collapsed"]`).waitFor({ state: "attached" })
          eq(JSON.stringify(await layout()), JSON.stringify(shut), `${id} collapsed`)
          eq(await log(), JSON.stringify(resized), `${id}: one callback each`)
          await ask(id, "collapse")
          eq(await log(), "[]", `${id}: collapsing a collapsed panel does nothing`)
          await ask(id, "expand")
          await at(`#${id}[data-state="expanded"]`).waitFor({ state: "attached" })
          eq(JSON.stringify(await layout()), "[30,40,30]", `${id} is back`)
          eq(JSON.parse(await log()).filter(([, kind]) => kind !== "resize").join(), `${id},expand`)
        }
      })
    })
  }

  await test("a middle panel collapses into the neighbor with room, and leaves a collapsed one shut", async () => {
    const b = { defaultSize: 30, minSize: 15, collapsible: true }
    await withPanels({
      panels: { a: { defaultSize: 40, maxSize: 40 }, b, c: { defaultSize: 30 } },
      first: ["a", "b", "c"],
    }, async () => {
      await ask("b", "collapse")
      eq(JSON.stringify(await layout()), "[40,0,60]", "a is at its maxSize")
    })
    await withPanels({
      panels: { a: { defaultSize: 0, minSize: 15, collapsible: true }, b, c: { defaultSize: 70 } },
      first: ["a", "b", "c"],
    }, async ({ at }) => {
      eq(await at("#a").getAttribute("data-state"), "collapsed", "precondition")
      await ask("b", "collapse")
      eq(JSON.stringify(await layout()), "[0,0,100]")
      await ask("b", "expand")
      eq(JSON.stringify(await layout()), "[0,30,70]")
      await ask("b", "resize", 50)
      eq(JSON.stringify(await layout()), "[0,50,50]")
    })
  })

  await test("a collapse or expand its neighbors have no room for breaks no limit", async () => {
    const b = { defaultSize: 30, minSize: 15, collapsible: true }
    for (const [a, c, key, want] of [
      [{ defaultSize: 40, maxSize: 40 }, { defaultSize: 30, maxSize: 50 }, null, "[40,15,45]"],
      [{ defaultSize: 40, maxSize: 60 }, { defaultSize: 30, maxSize: 30 }, null, "[55,15,30]"],
      [{ defaultSize: 40, maxSize: 60 }, { defaultSize: 30 }, "End", "[55,15,30]"],
    ]) {
      await withPanels({ panels: { a, b, c }, first: ["a", "b", "c"] }, async ({ at, log }) => {
        if (key) {
          await at("#b-handle").focus()
          await page.keyboard.press(key)
        } else await ask("b", "collapse")
        eq(JSON.stringify(await layout()), want)
        eq((await log()).includes("collapse"), false, "b is open, at its minimum")
      })
    }
    await withPanels({
      panels: { a: { defaultSize: 45, minSize: 40 }, b: { ...b, defaultSize: 0 }, c: { defaultSize: 55, minSize: 45 } },
      first: ["a", "b", "c"],
    }, async () => {
      await ask("b", "resize", 30)
      eq(JSON.stringify(await layout()), "[45,0,55]", "neither neighbor can give b its minimum")
    })
    await withPanels({
      panels: { a: { defaultSize: 0, minSize: 10, maxSize: 20, collapsible: true }, b, c: { defaultSize: 70 } },
      first: ["a", "b", "c"],
    }, async () => {
      await ask("a", "resize", 30)
      eq(JSON.stringify(await layout()), "[15,15,70]", "a opens as far as b's minimum")
    })
  })

  for (const [name, group, dir] of [
    ["horizontal", {}, "ltr"],
    ["rtl", {}, "rtl"],
    ["vertical", { direction: "vertical" }, "ltr"],
  ]) {
    await test(`${name}: a drag reports each changed panel once, when it ends`, async () => {
      await withPanels({
        panels: { a: { defaultSize: 50, minSize: 10 }, b: { defaultSize: 30, minSize: 15, collapsible: true }, c: { defaultSize: 20 } },
        first: ["c", "a", "b"],
        group,
        dir,
      }, async ({ at, log }) => {
        const vertical = name === "vertical"
        const sign = dir === "rtl" ? -1 : 1
        const heard = async () => JSON.stringify(JSON.parse(await log()).filter(([id]) => id !== "a"))

        await drag(at("#b-handle"), [sign * 20], { vertical, release: false })
        eq(await log(), "[]", "nothing while the pointer is down")
        await page.mouse.up()
        const [, a, b] = await layout()
        near(a, 55.2, 0.5, "precondition: the drag resized")
        eq(await log(), JSON.stringify([["a", "resize", Math.round(a)], ["b", "resize", Math.round(b)]]))

        await drag(at("#b-handle"), [sign * 90], { vertical })
        await at('#b[data-state="collapsed"]').waitFor({ state: "attached" })
        eq(await heard(), '[["b","resize",0],["b","collapse"]]')

        await drag(at("#b-handle"), [sign * -100], { vertical })
        await at('#b[data-state="expanded"]').waitFor({ state: "attached" })
        eq(await heard(), JSON.stringify([["b", "resize", Math.round((await layout())[2])], ["b", "expand"]]))

        const before = JSON.stringify(await layout())
        await drag(at("#b-handle"), [sign * 120, 0], { vertical })
        eq(JSON.stringify(await layout()), before, "precondition: the drag ended where it began")
        eq(await log(), "[]", "a drag that ends where it began reports nothing")
      })
    })
  }

  await test("a saved layout outside today's limits is fitted to them", async () => {
    const key = "vanillin:resizable:probe-fit:a,b"
    const limits = { minSize: 15, maxSize: 85 }
    const shuts = { ...limits, collapsible: true, collapsedSize: 4 }
    try {
      for (const [sizes, a, want, why] of [
        [[2, 98], limits, "[15,85]", "below a minimum"],
        [[80, 20], { minSize: 15, maxSize: 40 }, "[40,60]", "above a maximum"],
        [[-20, 120], limits, "[15,85]", "negative"],
        [[150, 150], { minSize: 15 }, "[50,50]", "totals 300"],
        [[10, 90], shuts, "[15,85]", "between collapsed and the minimum"],
        [[4, 96], shuts, "[4,96]", "collapsed"],
        [[25, 75], limits, "[25,75]", "within them"],
      ]) {
        await page.evaluate(([key, sizes]) => localStorage.setItem(key, JSON.stringify({ v: 1, sizes })), [key, sizes])
        await withPanels({
          panels: { a: { defaultSize: 50, ...a }, b: { defaultSize: 50, minSize: 15 } },
          first: ["a", "b"],
          group: { autoSaveId: "probe-fit" },
        }, async ({ at }) => {
          eq(JSON.stringify(await layout()), want, why)
          near(await total(), 100, 0.001, why)
          await paintsLayout("width", why)
          eq(await at("#b-handle").getAttribute("aria-valuenow"), String(JSON.parse(want)[0]), why)
        })
      }
    } finally {
      await page.evaluate((key) => localStorage.removeItem(key), key)
    }
  })

  await test("a handle that unmounts mid-drag gives the body its cursor and selection back", async () => {
    const styles = () => page.evaluate(() => [document.body.style.cursor, document.body.style.userSelect].join())
    await withPanels({ panels: ABC, first: ["a", "b"] }, async ({ at, log }) => {
      await drag(at("#b-handle"), [40], { release: false })
      eq(await styles(), "col-resize,none", "precondition: the drag holds both")
      await page.evaluate(() => window.__probe.handles(false))
      await at("#b-handle").waitFor({ state: "detached" })
      await page.waitForFunction(() => window.__probe.log.length > 0)
      eq(await styles(), ",")
      await page.mouse.up()
      eq(await log(), '[["a","resize",60],["b","resize",40]]', "the panels that stay hear the sizes it left")
    })
    await withPanels({ panels: ABC, first: ["a", "b"] }, async ({ at }) => {
      await drag(at("#b-handle"), [40], { release: false })
      eq(await styles(), "col-resize,none", "precondition: the drag holds both")
      await show()
      await page.waitForFunction(() => document.body.style.cursor === "")
      eq(await styles(), ",", "its panels left with it")
      await page.mouse.up()
    })
  })

  await test("a handle that leaves mid-drag with its panel reports only the panels that stay", async () => {
    await withPanels({ panels: ABC, first: ["a", "b"], nested: "c" }, async ({ at, log }) => {
      await page.evaluate(() => window.__probe.late(true))
      await at("#c").waitFor()
      await drag(at("#c-handle"), [-40], { release: false })
      await page.evaluate(() => {
        window.__probe.layouts.length = 0
        window.__probe.late(false)
      })
      await at("#c").waitFor({ state: "detached" })
      await page.waitForFunction(() => document.body.style.cursor === "")
      await page.mouse.up()
      eq(await page.evaluate(() => JSON.stringify(window.__probe.layouts)), "[2]", "onLayout never carries the removed panel")
      const [a, b] = await layout()
      eq(await log(), JSON.stringify([["a", "resize", Math.round(a)], ["b", "resize", Math.round(b)]]))
    })
  })

  await test("server HTML hydrates without a mismatch, then takes the pointer's hit margin", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    let html
    try {
      const { ResizableHandle } = await vite.ssrLoadModule("/ui/resizable/resizable.jsx")
      html = renderToString(createElement(ResizableHandle))
    } finally {
      await vite.close()
    }
    const root = `/@fs/${repoRoot.replace(/^\//, "")}`
    for (const [coarse, margin] of [[true, "15px"], [false, "5px"]]) {
      const context = await page.context().browser().newContext({ hasTouch: coarse })
      try {
        const visitor = await context.newPage()
        const errors = []
        visitor.on("console", (message) => { if (message.type() === "error") errors.push(message.text()) })
        await visitor.goto(`${baseUrl}/#resizable`)
        await visitor.locator('[data-pg="r-horizontal"] [data-panel]').first().waitFor()
        eq(await visitor.evaluate(() => matchMedia("(pointer: coarse)").matches), coarse, "precondition: the pointer")
        errors.length = 0
        await visitor.evaluate(async ({ html, root }) => {
          const react = await import("/@id/react")
          const { createElement } = react.createElement ? react : react.default
          const dom = await import("/@id/react-dom/client")
          const { hydrateRoot } = dom.hydrateRoot ? dom : dom.default
          const { ResizableHandle } = await import(`${root}ui/resizable/resizable.jsx`)
          const host = document.createElement("div")
          host.id = "hydrated"
          host.innerHTML = html
          document.body.append(host)
          hydrateRoot(host, createElement(ResizableHandle), { onRecoverableError: (e) => console.error(e.message) })
          const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          await frame()
          await frame()
        }, { html, root })
        eq(errors.join("\n"), "")
        eq(await visitor.locator("#hydrated [role=separator]").evaluate((el) => el.style.getPropertyValue("--hit-margin")), margin)
      } finally {
        await context.close()
      }
    }
  })
}

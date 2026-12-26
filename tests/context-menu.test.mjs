import { readFileSync } from "node:fs"
import { join } from "node:path"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#context-menu`)

  const trigger = page.locator('[data-pg="context-trigger"]')

  const waitOpen = () => page.waitForSelector('[data-pg="context-menu"]:popover-open')
  const waitClosed = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return el && !el.matches(":popover-open") && el.dataset.state === "closed"
    })

  const isClosed = () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return !el || (!el.matches(":popover-open") && el.dataset.state === "closed")
    })

  // Tests in this file share one page: a test that opens from a menu left open by
  // the one before measures that leftover, not its own gesture. A leak fails
  // the next test only; closing it first keeps the rest of the file honest.
  const menuTest = (name, fn) =>
    test(name, async () => {
      const closed = await isClosed()
      if (!closed) {
        await page.evaluate(() => {
          const el = document.querySelector('[data-pg="context-menu"]')
          if (el.matches(":popover-open")) el.hidePopover()
        })
        await waitClosed()
      }
      eq(closed, true, "starts with the menu closed")
      await fn()
    })

  const waitLeft = (expectedLeft) =>
    page.waitForFunction((expectedLeft) => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return el?.matches(":popover-open") && Math.abs(parseFloat(el.style.left) - expectedLeft) < 1
    }, expectedLeft)

  // Record whether the contextmenu default was prevented (document bubble
  // listener runs after React's root handlers).
  await page.evaluate(() => {
    window.__ctxPrevented = null
    document.addEventListener("contextmenu", (e) => {
      window.__ctxPrevented = e.defaultPrevented
    })
  })

  // Helper: right-click at viewport coords and wait for the menu.
  const rightClickAt = async (x, y) => {
    await page.mouse.click(x, y, { button: "right" })
    await waitOpen()
  }

  // Helper: positionAnchored writes px left/top styles — read those (rects
  // are skewed by the entry scale transform).
  const menuPos = () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return {
        left: parseFloat(el.style.left),
        top: parseFloat(el.style.top),
        width: el.offsetWidth,
        height: el.offsetHeight,
        side: el.dataset.side,
        vw: document.documentElement.clientWidth,
        vh: document.documentElement.clientHeight,
      }
    })

  await menuTest("right-click opens role=menu at pointer coords with first item focused", async () => {
    const box = await trigger.boundingBox()
    const x = Math.round(box.x + box.width / 2)
    const y = Math.round(box.y + box.height / 2)
    await rightClickAt(x, y)

    const menu = page.locator('[data-pg="context-menu"]')
    eq(await menu.getAttribute("role"), "menu", "role=menu")
    eq(await menu.getAttribute("data-state"), "open", "data-state=open")
    eq(await page.evaluate(() => window.__ctxPrevented), true, "native menu suppressed")

    // Cursor sits 2px inside the top-left corner (see ContextMenuContent);
    // top is cross-axis clamped to the viewport (positionAnchored formula).
    // Positioning settles a frame after :popover-open (ResizeObserver), so poll.
    await page.waitForFunction((expectedLeft) => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return Math.abs(parseFloat(el.style.left) - expectedLeft) < 1
    }, x - 2)
    const pos = await menuPos()
    const expectedTop = Math.max(8, Math.min(y - 2, Math.max(8, pos.vh - pos.height - 8)))
    eq(Math.abs(pos.top - expectedTop) < 1, true, `top ~ clamped click y (${pos.top} vs ${expectedTop})`)

    const focusedRole = await page.evaluate(() => document.activeElement?.getAttribute("role"))
    eq(focusedRole, "menuitem", "first item focused")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("right-click at a second spot repositions the menu", async () => {
    const box = await trigger.boundingBox()
    const firstX = Math.round(box.x + box.width / 2)
    await rightClickAt(firstX, Math.round(box.y + box.height / 2))
    await waitLeft(firstX - 2)

    const x = Math.round(box.x + box.width / 4)
    const y = Math.round(box.y + box.height / 4)
    eq(x !== firstX, true, `second spot (${x}) differs from the first (${firstX})`)
    // No pause on purpose: the repeat lands mid entry transition, the quick
    // second right-click a user makes and the tightest case for openAt.
    await page.mouse.click(x, y, { button: "right" })
    await waitLeft(x - 2)

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("Escape right after a right-click on the open menu closes it; the deferred open does not re-show it", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2))
    // One task, before the deferred open runs: a right-click while open
    // (Windows order, contextmenu after the release, so it opens at once),
    // then the user's Escape. A synthetic Escape does not light-dismiss, so
    // the native hide it would cause is done by hand.
    const x = Math.round(box.x + (box.width * 3) / 4)
    const y = Math.round(box.y + (box.height * 3) / 4)
    const wasOpen = await page.evaluate(({ x, y }) => {
      const menu = document.querySelector('[data-pg="context-menu"]')
      const open = menu.matches(":popover-open")
      document
        .querySelector('[data-pg="context-trigger"]')
        .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: 0 }))
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      menu.hidePopover()
      return open
    }, { x, y })
    eq(wasOpen, true, "the menu was open when the second right-click landed")
    await page.waitForFunction((expectedLeft) => Math.abs(parseFloat(document.querySelector('[data-pg="context-menu"]').style.left) - expectedLeft) < 1, x - 2)
    await waitClosed()
    await page.waitForTimeout(100)
    eq(await page.evaluate(() => document.querySelector('[data-pg="context-menu"]').matches(":popover-open")), false, "still closed once the deferred open has run")
  })

  await menuTest("Escape in the same moment the menu appears closes it for good", async () => {
    const box = await trigger.boundingBox()
    // The microtask runs once the deferred open's task ends, before any render
    // React left for later. The synthetic Escape needs the native hide by hand.
    const wasShown = await page.evaluate(({ x, y }) =>
      new Promise((resolve) => {
        const menu = document.querySelector('[data-pg="context-menu"]')
        menu.addEventListener("beforetoggle", () =>
          queueMicrotask(() => {
            const shown = menu.matches(":popover-open")
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
            menu.hidePopover()
            resolve(shown)
          }), { once: true })
        document
          .querySelector('[data-pg="context-trigger"]')
          .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: 0 }))
      }), { x: Math.round(box.x + 40), y: Math.round(box.y + 40) })
    eq(wasShown, true, "precondition: the menu was showing when Escape landed")
    await page.waitForTimeout(100)
    eq(await isClosed(), true, "still closed once every pending render has run")
  })

  await menuTest("arrow nav + Enter selects item, updates readout, closes", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))

    // First focused item is "Back"; ArrowDown skips disabled "Forward" to "Reload".
    await page.keyboard.press("ArrowDown")
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused.startsWith("Reload"), true, "ArrowDown skips disabled item")

    await page.keyboard.press("Enter")
    await waitClosed()
    const readout = await page.locator('[data-pg="context-readout"]').textContent()
    eq(readout, "reload", "readout updated")
  })

  await menuTest("Escape closes and state syncs (can reopen)", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))
    await page.keyboard.press("Escape")
    await waitClosed()

    await rightClickAt(Math.round(box.x + 60), Math.round(box.y + 60))
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("outside click closes and state syncs", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))
    await page.mouse.click(5, 5)
    await waitClosed()
  })

  await menuTest("menu flips near the right viewport edge", async () => {
    const box = await trigger.boundingBox()
    const vw = await page.evaluate(() => document.documentElement.clientWidth)
    // Click as close to the right edge as the trigger area allows.
    const x = Math.round(Math.min(vw - 20, box.x + box.width - 5))
    const y = Math.round(box.y + box.height / 2)
    await rightClickAt(x, y)

    // Position settles a frame after open — poll until side + bounds match
    // what the final size dictates (flip near the edge, always in-viewport).
    await page.waitForFunction((clickX) => {
      const el = document.querySelector('[data-pg="context-menu"]')
      if (!el?.matches(":popover-open") || el.offsetWidth === 0) return false
      const vw = document.documentElement.clientWidth
      const fitsRight = clickX - 2 + el.offsetWidth <= vw - 8
      const left = parseFloat(el.style.left)
      return el.dataset.side === (fitsRight ? "right" : "left") && left + el.offsetWidth <= vw
    }, x)

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("hover highlights items in menu and submenu", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))

    const reload = page.locator('[data-pg="context-menu"] [role="menuitem"]', {
      hasText: "Reload",
    })
    await reload.hover()
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused.startsWith("Reload"), true, "hovered item highlighted")

    await page.locator('[data-pg="ctx-sub-trigger"]').hover()
    await page.waitForSelector('[data-pg="ctx-sub-content"]:popover-open')
    await page.locator('[data-pg="ctx-sub-content"] [role="menuitem"]').first().hover()
    const inSub = await page.evaluate(() => {
      const sub = document.querySelector('[data-pg="ctx-sub-content"]')
      return sub.contains(document.activeElement)
        ? document.activeElement.getAttribute("role")
        : null
    })
    eq(inSub, "menuitem", "hovered submenu item highlighted")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("held right-click with drift survives the release (light-dismiss race)", async () => {
    // Real gesture: contextmenu fires on the press (macOS), the hand drifts a
    // few px, and the release lands mid entry animation. Regression: the menu
    // used to flash open then light-dismiss on that pointerup.
    const box = await trigger.boundingBox()
    const x = Math.round(box.x + box.width / 2)
    const y = Math.round(box.y + box.height / 2)
    await page.mouse.move(x, y)
    await page.mouse.down({ button: "right" })
    await page.waitForTimeout(120)
    await page.mouse.move(x - 4, y - 4)
    await page.mouse.up({ button: "right" })
    await waitOpen()
    await page.waitForTimeout(400)
    eq(
      await page.evaluate(() =>
        document.querySelector('[data-pg="context-menu"]').matches(":popover-open")
      ),
      true,
      "menu still open after release"
    )

    // Anchored at the press point, not the release point.
    await page.waitForFunction((expectedLeft) => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return Math.abs(parseFloat(el.style.left) - expectedLeft) < 1
    }, x - 2)

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  // ── Sub-task 2: long-press + re-export coverage ─────────────────────

  // Synthetic touch pointer events — Playwright's mouse is pointerType
  // "mouse", so dispatch PointerEvents directly to exercise the touch path.
  const touchEvent = (type, x, y) =>
    page.evaluate(
      ([type, x, y]) => {
        document.querySelector('[data-pg="context-trigger"]').dispatchEvent(
          new PointerEvent(type, {
            pointerType: "touch",
            clientX: x,
            clientY: y,
            bubbles: true,
          })
        )
      },
      [type, x, y]
    )

  await menuTest("touch long-press (700ms) opens at the press point on release", async () => {
    const box = await trigger.boundingBox()
    const x = Math.round(box.x + 60)
    const y = Math.round(box.y + 60)
    await touchEvent("pointerdown", x, y)
    await page.waitForTimeout(800)
    // Open is deferred to the gesture end (see openOnGestureEnd) — the lift
    // triggers it, anchored at the press point.
    await touchEvent("pointerup", x, y)
    await waitOpen()

    await page.waitForFunction((expectedLeft) => {
      const el = document.querySelector('[data-pg="context-menu"]')
      return Math.abs(parseFloat(el.style.left) - expectedLeft) < 1
    }, x - 2)

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("early release or move cancels the long-press", async () => {
    const box = await trigger.boundingBox()
    const x = Math.round(box.x + 60)
    const y = Math.round(box.y + 60)

    await touchEvent("pointerdown", x, y)
    await page.waitForTimeout(200)
    await touchEvent("pointerup", x, y)
    await page.waitForTimeout(700)
    let open = await page.evaluate(() =>
      document.querySelector('[data-pg="context-menu"]').matches(":popover-open")
    )
    eq(open, false, "released early — no open")

    await touchEvent("pointerdown", x, y)
    await page.waitForTimeout(200)
    await touchEvent("pointermove", x + 20, y)
    await page.waitForTimeout(700)
    open = await page.evaluate(() =>
      document.querySelector('[data-pg="context-menu"]').matches(":popover-open")
    )
    eq(open, false, "moved — no open")
  })

  await menuTest("checkbox item toggles and persists on reopen (re-export wiring)", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))

    const cb = page.locator('[data-pg="ctx-cb-bookmarks"]')
    eq(await cb.getAttribute("role"), "menuitemcheckbox", "role=menuitemcheckbox")
    eq(await cb.getAttribute("aria-checked"), "true", "starts checked")

    await cb.click()
    await waitClosed()
    eq(
      await page.locator('[data-pg="ctx-cb-readout"]').textContent(),
      "off",
      "readout toggled"
    )

    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))
    eq(await cb.getAttribute("aria-checked"), "false", "persists on reopen")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await menuTest("radio group single-selects (re-export wiring)", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))

    await page.locator('[role="menuitemradio"][aria-checked="false"]').first().click()
    await waitClosed()
    eq(
      await page.locator('[data-pg="ctx-radio-readout"]').textContent(),
      "colm",
      "radio value changed"
    )
  })

  await menuTest("submenu opens with ArrowRight, Escape closes the whole stack", async () => {
    const box = await trigger.boundingBox()
    await rightClickAt(Math.round(box.x + 40), Math.round(box.y + 40))

    await page.locator('[data-pg="ctx-sub-trigger"]').focus()
    await page.keyboard.press("ArrowRight")
    await page.waitForSelector('[data-pg="ctx-sub-content"]:popover-open')

    const focusedRole = await page.evaluate(() => {
      const sub = document.querySelector('[data-pg="ctx-sub-content"]')
      return sub.contains(document.activeElement)
        ? document.activeElement.getAttribute("role")
        : null
    })
    eq(focusedRole, "menuitem", "first submenu item focused")

    await page.keyboard.press("Escape")
    await waitClosed()
    const subClosed = await page.evaluate(
      () => !document.querySelector('[data-pg="ctx-sub-content"]').matches(":popover-open")
    )
    eq(subClosed, true, "submenu closed with the stack")
  })

  await menuTest("disabled trigger lets the native context menu through", async () => {
    const disabledArea = page.locator('[data-pg="context-disabled-trigger"]')
    await disabledArea.scrollIntoViewIfNeeded()
    const box = await disabledArea.boundingBox()
    await page.mouse.click(
      Math.round(box.x + box.width / 2),
      Math.round(box.y + box.height / 2),
      { button: "right" }
    )

    eq(await page.evaluate(() => window.__ctxPrevented), false, "default not prevented")
    const opened = await page.evaluate(() =>
      [...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open"))
    )
    eq(opened, false, "our menu did not open")
  })

  /* ---- Destructive item ----
     Computed colours come back as oklch()/oklab(), so they go through a canvas
     to sRGB before the ratio is taken. --destructive is resolved on a probe
     inside the menu, so the comparison sees the same theme the item does. */
  const axeSource = readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8")
  const paintOf = (selector) =>
    page.evaluate((selector) => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      const rgb = (css) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = "rgba(0, 0, 0, 0)"
        ctx.fillStyle = css
        ctx.fillRect(0, 0, 1, 1)
        const d = ctx.getImageData(0, 0, 1, 1).data
        return [d[0], d[1], d[2], d[3] / 255]
      }
      const lum = (c) =>
        c.slice(0, 3)
          .map((v) => v / 255)
          .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
          .reduce((sum, s, i) => sum + s * [0.2126, 0.7152, 0.0722][i], 0)
      const el = document.querySelector(selector)
      const resolve = (token) => {
        const probe = document.createElement("span")
        probe.style.color = `var(${token})`
        el.parentElement.append(probe)
        const value = getComputedStyle(probe).color
        probe.remove()
        return value
      }
      let surface = null
      for (let node = el; node && !surface; node = node.parentElement) {
        const c = rgb(getComputedStyle(node).backgroundColor)
        if (c[3] > 0.99) surface = c
      }
      const style = getComputedStyle(el)
      const [hi, lo] = [lum(rgb(style.color)), lum(surface)].sort((a, b) => b - a)
      return {
        color: style.color,
        background: style.backgroundColor,
        destructive: resolve("--destructive"),
        muted: resolve("--muted-foreground"),
        ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100,
      }
    }, selector)
  const axeContrast = (selector) =>
    page.evaluate(async ({ selector, source }) => {
      if (!window.axe) (0, eval)(source)
      const results = await window.axe.run(document.querySelector(selector), { runOnly: ["color-contrast"] })
      return results.violations.flatMap((v) => v.nodes.map((n) => n.html))
    }, { selector, source: axeSource })
  const openMenus = () =>
    page.evaluate(() => [...document.querySelectorAll('[role="menu"]')].filter((el) => el.matches(":popover-open")).length)

  for (const scheme of ["light", "dark"]) {
    // The theme is read from prefers-color-scheme at import: emulate, then load.
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#context-menu`)
    await page.waitForSelector('[data-pg="ctx-destructive-item"]', { state: "attached" })

    await test(`${scheme}: destructive item paints --destructive, its default siblings do not`, async () => {
      const area = page.locator('[data-pg="ctx-destructive-trigger"]')
      await area.scrollIntoViewIfNeeded()
      const box = await area.boundingBox()
      await page.mouse.click(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), { button: "right" })
      await page.waitForSelector('[data-pg="ctx-destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="ctx-destructive-menu"]').getAnimations().length === 0)
      const marked = await page.evaluate(() =>
        [...document.querySelectorAll('[data-pg="ctx-destructive-menu"] [role="menuitem"]')].map((el) => ({
          variant: el.getAttribute("data-variant"),
          modifier: el.classList.contains("dropdown-menu-item--destructive"),
          attr: el.hasAttribute("variant"),
        }))
      )
      eq(marked.filter((m) => m.variant === "destructive").length, 1, "one item carries data-variant=destructive")
      eq(marked.filter((m) => m.variant === null).length, marked.length - 1, "default items carry no data-variant")
      eq(marked.map((m) => m.modifier).join(), marked.map((m) => m.variant === "destructive").join(), "the --destructive modifier class marks the same items")
      eq(marked.some((m) => m.attr), false, "no variant attribute reaches the DOM")

      await page.keyboard.press("Home")
      const rest = await paintOf('[data-pg="ctx-destructive-item"]')
      eq(rest.color, rest.destructive, "resting colour is the resolved --destructive")
      const sibling = await paintOf('[data-pg="ctx-destructive-menu"] [role="menuitem"]:not([data-variant])')
      eq(sibling.color === sibling.destructive, false, `default sibling is not --destructive (${sibling.color})`)
      eq(rest.ratio >= 4.5, true, `resting ratio ${rest.ratio}:1 on the popover`)
    })

    await test(`${scheme}: highlighted destructive item keeps 4.5:1 on its tint, axe passes`, async () => {
      await page.keyboard.press("End")
      eq(await page.evaluate(() => document.activeElement?.getAttribute("data-variant")), "destructive", "precondition: destructive item focused")
      const lit = await paintOf('[data-pg="ctx-destructive-item"]')
      const rest = await paintOf('[data-pg="ctx-destructive-menu"] [role="menuitem"]:not([data-variant])')
      eq(lit.color, lit.destructive, "highlighted colour stays --destructive")
      eq(lit.background === rest.background, false, `highlight paints a tint (${lit.background})`)
      eq(lit.ratio >= 4.5, true, `highlighted ratio ${lit.ratio}:1 on the tint`)
      eq((await axeContrast('[data-pg="ctx-destructive-menu"]')).join(" | "), "", "no axe color-contrast violations")
    })
  }

  await page.emulateMedia({ colorScheme: null })
  await page.goto("about:blank")
  await page.goto(`${baseUrl}/#context-menu`)
  await page.waitForSelector('[data-pg="ctx-destructive-item"]', { state: "attached" })

  await test("a disabled destructive item paints muted, not --destructive", async () => {
      const area = page.locator('[data-pg="ctx-destructive-trigger"]')
      await area.scrollIntoViewIfNeeded()
      const box = await area.boundingBox()
      await page.mouse.click(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), { button: "right" })
      await page.waitForSelector('[data-pg="ctx-destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="ctx-destructive-menu"]').getAnimations().length === 0)
    await page.evaluate(() => document.querySelector('[data-pg="ctx-destructive-item"]').setAttribute("aria-disabled", "true"))
    try {
      const paint = await paintOf('[data-pg="ctx-destructive-item"]')
      eq(paint.color, paint.muted, "disabled wins over the variant")
      await page.evaluate(() => document.querySelector('[data-pg="ctx-destructive-item"]').focus())
      eq(await page.evaluate(() => document.activeElement?.matches('[data-pg="ctx-destructive-item"]')), true, "precondition: disabled item focused")
      const lit = await paintOf('[data-pg="ctx-destructive-item"]')
      eq(lit.color, lit.muted, "disabled wins over the variant when focused")
    } finally {
      await page.evaluate(() => document.querySelector('[data-pg="ctx-destructive-item"]').removeAttribute("aria-disabled"))
    }
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
  })

  await test("selecting the destructive item runs onSelect and closes the menu", async () => {
      const area = page.locator('[data-pg="ctx-destructive-trigger"]')
      await area.scrollIntoViewIfNeeded()
      const box = await area.boundingBox()
      await page.mouse.click(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), { button: "right" })
      await page.waitForSelector('[data-pg="ctx-destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="ctx-destructive-menu"]').getAnimations().length === 0)
    await page.keyboard.press("End")
    await page.keyboard.press("Enter")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
    eq(await openMenus(), 0, "menu closed")
    eq(await page.locator('[data-pg="context-readout"]').textContent(), "delete", "onSelect ran")
  })

  await openRoute(page, baseUrl, "context-menu")
  const mount = mounter({ page, repoRoot })

  const subs = ({ h, kit }) => () => {
    const sub = (id, disabled, more) =>
      h(kit.ContextMenuSub, { key: id }, h(kit.ContextMenuSubTrigger, { id, disabled }, id),
        h(kit.ContextMenuSubContent, { id: `${id}-menu` }, h(kit.ContextMenuItem, { id: `${id}-item` }, "Item"), more))
    return h(kit.ContextMenu, { defaultOpen: true }, h(kit.ContextMenuTrigger, null, "Surface"),
      h(kit.ContextMenuContent, null, h(kit.ContextMenuItem, null, "First"), sub("off", true), sub("on", false, sub("deep", false))))
  }

  await test("Space on a submenu trigger opens it like Enter and never scrolls the page", async () => {
    await mount(["ui/context-menu/context-menu.jsx"], subs, async ({ at }) => {
      const focusedId = () => page.evaluate(() => document.activeElement.id)
      const scrolled = () =>
        page.evaluate(async () => {
          for (let frame = 0; frame < 6; frame++) await new Promise(requestAnimationFrame)
          return window.scrollY
        })
      eq(await page.evaluate(() => document.documentElement.scrollHeight > 2 * innerHeight), true, "precondition: the page can scroll")
      await page.evaluate(() => window.scrollTo({ top: 200, behavior: "instant" }))
      const before = await scrolled()
      eq(before, 200, "precondition: scrolled part way")
      await page.waitForSelector('#probe [role="menu"]:popover-open')
      await at("#off").focus()
      await page.keyboard.press("Space")
      eq(await scrolled(), before, "disabled: no scroll")
      eq(await at("#off").getAttribute("aria-expanded"), "false", "disabled: stays shut")
      eq(await focusedId(), "off", "disabled: focus stays")
      await at("#on").focus()
      await page.keyboard.press("Space")
      await page.waitForSelector("#on-menu:popover-open")
      eq(await scrolled(), before, "no scroll")
      eq(await at("#on").getAttribute("aria-expanded"), "true")
      eq(await focusedId(), "on-item", "its first item has focus")
      await at("#deep").focus()
      await page.keyboard.press("Space")
      await page.waitForSelector("#deep-menu:popover-open")
      eq(await focusedId(), "deep-item", "and so for a submenu inside it")
      eq(await at("#on").getAttribute("aria-expanded"), "true", "which leaves its parent open")
    })
  })

  await test("Escape hands focus back to what held it, not to a focusable surface around it", async () => {
    await mount(["ui/context-menu/context-menu.jsx"], ({ React, h, kit, probe }) => () => {
      const [open, setOpen] = React.useState(false)
      probe.open = () => setOpen(true)
      return h(kit.ContextMenu, { open, onOpenChange: setOpen },
        h(kit.ContextMenuTrigger, { id: "surface", tabIndex: 0 }, h("button", { id: "row" }, "Row")),
        h(kit.ContextMenuContent, { id: "menu" }, h(kit.ContextMenuItem, { id: "item" }, "Item")))
    }, async ({ at }) => {
      await at("#row").focus()
      await page.evaluate(() => window.__probe.open())
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => document.getElementById("menu").dataset.state === "closed")
      eq(await page.evaluate(() => document.activeElement.id), "row")
    })
  })

  await test("Escape in a submenu closes every menu and hands focus back to what held it, never to the surface", async () => {
    await mount(["ui/context-menu/context-menu.jsx"], ({ React, h, kit, probe }) => () => {
      const [open, setOpen] = React.useState(false)
      probe.open = () => setOpen(true)
      const sub = (id, more) =>
        h(kit.ContextMenuSub, { key: id }, h(kit.ContextMenuSubTrigger, { id }, id),
          h(kit.ContextMenuSubContent, { id: `${id}-menu` }, h(kit.ContextMenuItem, { id: `${id}-item` }, "Item"), more))
      return [
        h("input", { key: 1, id: "field" }),
        h(kit.ContextMenu, { key: 2, open, onOpenChange: setOpen },
          h(kit.ContextMenuTrigger, { id: "surface", tabIndex: 0 }, "Surface"),
          h(kit.ContextMenuContent, { id: "menu" }, h(kit.ContextMenuItem, { id: "item" }, "Item"), sub("on", sub("deep")))),
      ]
    }, async ({ at }) => {
      const holds = (id) => page.waitForFunction((id) => document.activeElement.id === id, id)
      for (const [from, path] of [["field", ["on"]], ["field", ["on", "deep"]], ["", ["on"]]]) {
        await page.evaluate(() => document.activeElement.blur())
        if (from) await at(`#${from}`).focus()
        await page.evaluate(() => window.__probe.open())
        await holds("item")
        for (const id of path) {
          await at(`#${id}`).focus()
          await page.keyboard.press("Enter")
          await holds(`${id}-item`)
        }
        await page.keyboard.press("Escape")
        await page.waitForFunction(() => document.getElementById("menu").dataset.state === "closed")
        eq(await page.locator('#probe [role="menu"]:popover-open').count(), 0, "every menu is closed")
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        eq(await page.evaluate(() => document.activeElement.id), from, `from "${from}", ${path.length} deep`)
      }
    })
  })

  await test("Escape closes a context menu shown while its owner holds it closed", async () => {
    await mount(["ui/context-menu/context-menu.jsx"], ({ React, h, kit }) => () => {
      const [open, setOpen] = React.useState(false)
      const allowed = false
      return h(kit.ContextMenu, { open, onOpenChange: (next) => setOpen(next && allowed) },
        h(kit.ContextMenuTrigger, { id: "surface" }, "Surface"),
        h(kit.ContextMenuContent, { id: "menu" }, h(kit.ContextMenuItem, { id: "item" }, "Item")))
    }, async ({ at }) => {
      await at("#surface").dispatchEvent("contextmenu", { clientX: 40, clientY: 40 })
      await page.waitForSelector("#menu:popover-open")
      eq(await at("#menu").getAttribute("data-state"), "closed", "precondition: the owner holds it closed")
      await at("#item").focus()
      await page.keyboard.press("Escape")
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await page.locator("#menu:popover-open").count(), 0, "Escape closes it")
    })
  })

  await test("Escape in a context menu inside a popover, or in its submenu, hands focus back to what held it", async () => {
    await mount(["ui/context-menu/context-menu.jsx", "ui/popover/popover.jsx"], ({ React, h, kit, probe }) => () => {
      const [open, setOpen] = React.useState(false)
      probe.open = () => setOpen(true)
      return h(kit.Popover, { defaultOpen: true }, h(kit.PopoverTrigger, { id: "outer-open" }, "Panel"),
        h(kit.PopoverContent, { id: "outer", "aria-label": "Panel" },
          h("input", { id: "field" }),
          h(kit.ContextMenu, { open, onOpenChange: setOpen },
            h(kit.ContextMenuTrigger, { id: "surface", tabIndex: 0 }, "Surface"),
            h(kit.ContextMenuContent, { id: "menu" }, h(kit.ContextMenuItem, { id: "item" }, "Item"),
              h(kit.ContextMenuSub, null, h(kit.ContextMenuSubTrigger, { id: "sub" }, "Sub"),
                h(kit.ContextMenuSubContent, { id: "sub-menu" }, h(kit.ContextMenuItem, { id: "sub-item" }, "Item")))))))
    }, async ({ at }) => {
      const holds = (id) => page.waitForFunction((id) => document.activeElement.id === id, id)
      await page.waitForSelector("#outer:popover-open")
      for (const from of ["submenu", "root"]) {
        await at("#field").focus()
        await page.evaluate(() => window.__probe.open())
        await holds("item")
        if (from === "submenu") {
          await at("#sub").focus()
          await page.keyboard.press("Enter")
          await holds("sub-item")
        }
        await page.keyboard.press("Escape")
        await page.waitForFunction(() => document.getElementById("menu").dataset.state === "closed")
        await page.waitForFunction(() => !document.getElementById("menu").checkVisibility())
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        eq(await page.locator("#outer:popover-open").count(), 1, "precondition: the popover around it stays open")
        eq(await page.evaluate(() => document.activeElement.id), "field", from)
      }
    })
  })

  await test("Escape in a context menu its owner holds closed hands focus back to what held it", async () => {
    await mount(["ui/context-menu/context-menu.jsx"], ({ React, h, kit }) => () => {
      const [open, setOpen] = React.useState(false)
      const allowed = false
      return h(kit.ContextMenu, { open, onOpenChange: (next) => setOpen(next && allowed) },
        h(kit.ContextMenuTrigger, { id: "surface", tabIndex: 0 }, h("button", { id: "row" }, "Row")),
        h(kit.ContextMenuContent, { id: "menu" }, h(kit.ContextMenuItem, { id: "item" }, "Item")))
    }, async ({ at }) => {
      await at("#row").focus()
      await at("#row").dispatchEvent("contextmenu", { clientX: 40, clientY: 40 })
      await page.waitForSelector("#menu:popover-open")
      eq(await at("#menu").getAttribute("data-state"), "closed", "precondition: the owner holds it closed")
      eq(await page.evaluate(() => document.activeElement.id), "row", "precondition: the row still has focus")
      await at("#item").focus()
      await page.keyboard.press("Escape")
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await page.locator("#menu:popover-open").count(), 0, "Escape closes it")
      eq(await page.evaluate(() => document.activeElement.id), "row")
    })
  })
}

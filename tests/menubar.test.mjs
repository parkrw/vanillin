import { readFileSync } from "node:fs"
import { join } from "node:path"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#menubar`)

  const fileTrigger = page.locator('[data-pg="mb-trigger-file"]')
  const editTrigger = page.locator('[data-pg="mb-trigger-edit"]')
  const profilesTrigger = page.locator('[data-pg="mb-trigger-profiles"]')

  const waitOpen = (pg) => page.waitForSelector(`[data-pg="${pg}"]:popover-open`)
  const waitClosed = (pg) =>
    page.waitForFunction((sel) => {
      const el = document.querySelector(sel)
      return el && !el.matches(":popover-open") && el.dataset.state === "closed"
    }, `[data-pg="${pg}"]`)
  const anyMenuOpen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open"))
    )
  const focusedText = () => page.evaluate(() => document.activeElement?.textContent?.trim())

  await test("menubar row: roles + roving tabindex, arrows move focus without opening", async () => {
    const bar = page.locator('[data-pg="menubar"]')
    eq(await bar.getAttribute("role"), "menubar", "role=menubar")

    const triggerInfo = await page.evaluate(() => {
      const els = [...document.querySelectorAll('[data-pg="menubar"] [data-menubar-trigger]')]
      return {
        count: els.length,
        roles: [...new Set(els.map((el) => el.getAttribute("role")))],
        tabbable: els.filter((el) => el.tabIndex === 0).length,
      }
    })
    eq(triggerInfo.count, 4, "four triggers")
    eq(triggerInfo.roles.join(","), "menuitem", "triggers are menuitems")
    eq(triggerInfo.tabbable, 1, "exactly one tabbable trigger")

    await fileTrigger.focus()
    await page.keyboard.press("ArrowRight")
    eq(await focusedText(), "Edit", "ArrowRight moves trigger focus")
    await page.keyboard.press("End")
    eq(await focusedText(), "Profiles", "End focuses last trigger")
    await page.keyboard.press("Home")
    eq(await focusedText(), "File", "Home focuses first trigger")
    eq(await anyMenuOpen(), false, "no menu opened by trigger nav")
  })

  await test("click opens menu below trigger with first item focused; click again closes", async () => {
    await fileTrigger.click()
    const menu = await waitOpen("mb-menu-file")
    eq(await menu.getAttribute("role"), "menu", "role=menu")
    eq(await fileTrigger.getAttribute("aria-expanded"), "true", "trigger expanded")

    // positionAnchored writes px styles; wait for it to settle below the bar.
    const box = await fileTrigger.boundingBox()
    await page.waitForFunction((bottom) => {
      const el = document.querySelector('[data-pg="mb-menu-file"]')
      return parseFloat(el.style.top) >= bottom - 1
    }, box.y + box.height)

    const focused = await page.evaluate(() => ({
      role: document.activeElement?.getAttribute("role"),
      inMenu: document.querySelector('[data-pg="mb-menu-file"]').contains(document.activeElement),
      text: document.activeElement?.textContent?.trim(),
    }))
    eq(focused.role, "menuitem", "a menuitem focused")
    eq(focused.inMenu, true, "focus inside the file menu")
    eq(focused.text.startsWith("New Tab"), true, "first item focused")

    // Toggle closed — and stay closed (regression: light dismiss on pointerdown
    // syncs state before click, so a naive click toggle reopens the menu).
    await fileTrigger.click()
    await waitClosed("mb-menu-file")
    await page.waitForTimeout(300)
    eq(await anyMenuOpen(), false, "menu stays closed after toggle click")
  })

  await test("ArrowDown opens focusing first item, ArrowUp last; Esc refocuses trigger", async () => {
    await fileTrigger.focus()
    await page.keyboard.press("ArrowDown")
    await waitOpen("mb-menu-file")
    eq((await focusedText()).startsWith("New Tab"), true, "ArrowDown focuses first item")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-file")
    eq(
      await page.evaluate(() => document.activeElement?.dataset.pg),
      "mb-trigger-file",
      "Esc returns focus to trigger"
    )

    await page.keyboard.press("ArrowUp")
    await waitOpen("mb-menu-file")
    eq((await focusedText()).startsWith("Print"), true, "ArrowUp focuses last item")
    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-file")
  })

  await test("hover only switches menus while one is open, without item highlight", async () => {
    await page.mouse.move(5, 5)
    await editTrigger.hover()
    await page.waitForTimeout(250)
    eq(await anyMenuOpen(), false, "hover with nothing open does not open")

    await page.mouse.move(5, 5)
    await fileTrigger.click()
    await waitOpen("mb-menu-file")

    await editTrigger.hover()
    await waitOpen("mb-menu-edit")
    await waitClosed("mb-menu-file")
    eq(
      await page.evaluate(() => document.activeElement?.dataset.pg),
      "mb-menu-edit",
      "hover switch focuses the menu itself, not an item"
    )

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-edit")
  })

  await test("ArrowRight/Left inside content move across menus and wrap", async () => {
    await page.mouse.move(5, 5)
    await fileTrigger.click()
    await waitOpen("mb-menu-file")

    await page.keyboard.press("ArrowRight")
    await waitOpen("mb-menu-edit")
    await waitClosed("mb-menu-file")
    eq((await focusedText()).startsWith("Undo"), true, "next menu opens with first item focused")

    await page.keyboard.press("ArrowLeft")
    await waitOpen("mb-menu-file")
    await waitClosed("mb-menu-edit")
    eq((await focusedText()).startsWith("New Tab"), true, "prev menu opens with first item focused")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-file")

    await profilesTrigger.click()
    await waitOpen("mb-menu-profiles")
    await page.keyboard.press("ArrowRight")
    await waitOpen("mb-menu-file")
    await waitClosed("mb-menu-profiles")
    eq((await focusedText()).startsWith("New Tab"), true, "wraps from last menu to first")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-file")
  })

  await test("select closes the menu, clears the bar, reopen works", async () => {
    await page.mouse.move(5, 5)
    await editTrigger.click()
    await waitOpen("mb-menu-edit")
    await page.locator('[data-pg="mb-menu-edit"] [role="menuitem"]', { hasText: "Undo" }).click()
    await waitClosed("mb-menu-edit")
    eq(await page.locator('[data-pg="mb-readout"]').textContent(), "undo", "readout updated")
    eq(await anyMenuOpen(), false, "all menus closed")

    await editTrigger.click()
    await waitOpen("mb-menu-edit")
    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-edit")
  })

  // ── Sub-task 2: submenu vs cross-menu arrows + re-export coverage ────

  await test("ArrowRight on a SubTrigger opens the submenu, not the next menu", async () => {
    await page.mouse.move(5, 5)
    await fileTrigger.click()
    await waitOpen("mb-menu-file")

    await page.locator('[data-pg="mb-sub-trigger"]').focus()
    await page.keyboard.press("ArrowRight")
    await waitOpen("mb-sub-content")
    eq(
      await page.evaluate(() =>
        document.querySelector('[data-pg="mb-menu-edit"]').matches(":popover-open")
      ),
      false,
      "next menu did not open"
    )
    eq((await focusedText()).startsWith("Email link"), true, "first submenu item focused")
  })

  await test("ArrowLeft inside the submenu closes only the sub", async () => {
    // Submenu is open from the previous test.
    await page.keyboard.press("ArrowLeft")
    await waitClosed("mb-sub-content")
    eq(
      await page.evaluate(() =>
        document.querySelector('[data-pg="mb-menu-file"]').matches(":popover-open")
      ),
      true,
      "parent menu still open"
    )
    eq(
      await page.evaluate(() => document.activeElement?.dataset.pg),
      "mb-sub-trigger",
      "focus back on the sub trigger"
    )
  })

  await test("ArrowRight on a plain submenu item jumps to the next menu", async () => {
    // Parent menu still open, focus on the sub trigger — reopen the sub.
    await page.keyboard.press("ArrowRight")
    await waitOpen("mb-sub-content")

    await page.keyboard.press("ArrowRight")
    await waitOpen("mb-menu-edit")
    await waitClosed("mb-menu-file")
    await waitClosed("mb-sub-content")
    eq((await focusedText()).startsWith("Undo"), true, "next menu opens with first item focused")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-edit")
  })

  await test("checkbox item toggles, closes, persists on reopen (re-export wiring)", async () => {
    await page.mouse.move(5, 5)
    const viewTrigger = page.locator('[data-pg="mb-trigger-view"]')
    await viewTrigger.click()
    await waitOpen("mb-menu-view")

    const cb = page.locator('[data-pg="mb-cb-bookmarks"]')
    eq(await cb.getAttribute("role"), "menuitemcheckbox", "role=menuitemcheckbox")
    eq(await cb.getAttribute("aria-checked"), "true", "starts checked")

    await cb.click()
    await waitClosed("mb-menu-view")
    eq(await page.locator('[data-pg="mb-cb-readout"]').textContent(), "off", "readout toggled")

    await viewTrigger.click()
    await waitOpen("mb-menu-view")
    eq(await cb.getAttribute("aria-checked"), "false", "persists on reopen")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-view")
  })

  await test("radio group single-selects (re-export wiring)", async () => {
    await page.mouse.move(5, 5)
    await profilesTrigger.click()
    await waitOpen("mb-menu-profiles")

    await page
      .locator('[data-pg="mb-menu-profiles"] [role="menuitemradio"]', { hasText: "Andy" })
      .click()
    await waitClosed("mb-menu-profiles")
    eq(
      await page.locator('[data-pg="mb-radio-readout"]').textContent(),
      "andy",
      "radio value changed"
    )

    await profilesTrigger.click()
    await waitOpen("mb-menu-profiles")
    const checked = await page.evaluate(
      () =>
        [...document.querySelectorAll('[data-pg="mb-menu-profiles"] [role="menuitemradio"]')]
          .filter((el) => el.getAttribute("aria-checked") === "true")
          .map((el) => el.textContent.trim())
    )
    eq(checked.join(","), "Andy", "exactly one checked")

    await page.keyboard.press("Escape")
    await waitClosed("mb-menu-profiles")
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
    await page.goto(`${baseUrl}/#menubar`)
    await page.waitForSelector('[data-pg="mb-destructive-item"]', { state: "attached" })

    await test(`${scheme}: destructive item paints --destructive, its default siblings do not`, async () => {
      await page.locator('[data-pg="mb-trigger-branch"]').click()
      await page.waitForSelector('[data-pg="mb-menu-branch"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="mb-menu-branch"]').getAnimations().length === 0)
      const marked = await page.evaluate(() =>
        [...document.querySelectorAll('[data-pg="mb-menu-branch"] [role="menuitem"]')].map((el) => ({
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
      const rest = await paintOf('[data-pg="mb-destructive-item"]')
      eq(rest.color, rest.destructive, "resting colour is the resolved --destructive")
      const sibling = await paintOf('[data-pg="mb-menu-branch"] [role="menuitem"]:not([data-variant])')
      eq(sibling.color === sibling.destructive, false, `default sibling is not --destructive (${sibling.color})`)
      eq(rest.ratio >= 4.5, true, `resting ratio ${rest.ratio}:1 on the popover`)
    })

    await test(`${scheme}: highlighted destructive item keeps 4.5:1 on its tint, axe passes`, async () => {
      await page.keyboard.press("End")
      eq(await page.evaluate(() => document.activeElement?.getAttribute("data-variant")), "destructive", "precondition: destructive item focused")
      const lit = await paintOf('[data-pg="mb-destructive-item"]')
      const rest = await paintOf('[data-pg="mb-menu-branch"] [role="menuitem"]:not([data-variant])')
      eq(lit.color, lit.destructive, "highlighted colour stays --destructive")
      eq(lit.background === rest.background, false, `highlight paints a tint (${lit.background})`)
      eq(lit.ratio >= 4.5, true, `highlighted ratio ${lit.ratio}:1 on the tint`)
      eq((await axeContrast('[data-pg="mb-menu-branch"]')).join(" | "), "", "no axe color-contrast violations")
    })
  }

  await page.emulateMedia({ colorScheme: null })
  await page.goto("about:blank")
  await page.goto(`${baseUrl}/#menubar`)
  await page.waitForSelector('[data-pg="mb-destructive-item"]', { state: "attached" })

  await test("a disabled destructive item paints muted, not --destructive", async () => {
      await page.locator('[data-pg="mb-trigger-branch"]').click()
      await page.waitForSelector('[data-pg="mb-menu-branch"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="mb-menu-branch"]').getAnimations().length === 0)
    await page.evaluate(() => document.querySelector('[data-pg="mb-destructive-item"]').setAttribute("aria-disabled", "true"))
    try {
      const paint = await paintOf('[data-pg="mb-destructive-item"]')
      eq(paint.color, paint.muted, "disabled wins over the variant")
      await page.evaluate(() => document.querySelector('[data-pg="mb-destructive-item"]').focus())
      eq(await page.evaluate(() => document.activeElement?.matches('[data-pg="mb-destructive-item"]')), true, "precondition: disabled item focused")
      const lit = await paintOf('[data-pg="mb-destructive-item"]')
      eq(lit.color, lit.muted, "disabled wins over the variant when focused")
    } finally {
      await page.evaluate(() => document.querySelector('[data-pg="mb-destructive-item"]').removeAttribute("aria-disabled"))
    }
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
  })

  await test("selecting the destructive item runs onSelect and closes the menu", async () => {
      await page.locator('[data-pg="mb-trigger-branch"]').click()
      await page.waitForSelector('[data-pg="mb-menu-branch"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="mb-menu-branch"]').getAnimations().length === 0)
    await page.keyboard.press("End")
    await page.keyboard.press("Enter")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
    eq(await openMenus(), 0, "menu closed")
    eq(await page.locator('[data-pg="mb-destructive-readout"]').textContent(), "delete-branch", "onSelect ran")
  })

  await openRoute(page, baseUrl, "menubar")
  const mount = mounter({ page, repoRoot })

  const subs = ({ h, kit }) => () => {
    const sub = (id, disabled, more) =>
      h(kit.MenubarSub, { key: id }, h(kit.MenubarSubTrigger, { id, disabled }, id),
        h(kit.MenubarSubContent, { id: `${id}-menu` }, h(kit.MenubarItem, { id: `${id}-item` }, "Item"), more))
    return h(kit.Menubar, null, h(kit.MenubarMenu, null, h(kit.MenubarTrigger, { id: "open" }, "Open"),
      h(kit.MenubarContent, null, h(kit.MenubarItem, null, "First"), sub("off", true), sub("on", false, sub("deep", false)))))
  }

  await test("Space on a submenu trigger opens it like Enter and never scrolls the page", async () => {
    await mount(["ui/menubar/menubar.jsx"], subs, async ({ at }) => {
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
      await at("#open").click()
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

  await test("Escape returns focus to a trigger the click did not focus, and leaves focus outside alone", async () => {
    // A prevented mousedown leaves the trigger unfocused, as every click does in Safari.
    await mount(["ui/menubar/menubar.jsx"], ({ h, kit, log }) => () => [
      h(kit.Menubar, { key: 1, onValueChange: (value) => log.push(value) },
        ["one", "two"].map((id) =>
          h(kit.MenubarMenu, { key: id, value: id },
            h(kit.MenubarTrigger, { id, onMouseDown: (event) => event.preventDefault() }, id),
            h(kit.MenubarContent, { id: `${id}-menu` }, h(kit.MenubarItem, { id: `${id}-item` }, "Item"))))),
      h("input", { key: 2, id: "outside" }),
    ], async ({ at, log }) => {
      const open = async () => {
        await at("#two").click()
        await page.waitForFunction(() => document.activeElement.id === "two-item")
      }
      const closed = () => page.waitForFunction(() => document.getElementById("two-menu").dataset.state === "closed")
      await open()
      await page.keyboard.press("Escape")
      await closed()
      eq(await page.evaluate(() => document.activeElement.id), "two")
      eq(await log(), '["two",""]', "one report each way")
      await open()
      await at("#outside").evaluate((el) => el.focus())
      await page.keyboard.press("Escape")
      await closed()
      eq(await page.evaluate(() => document.activeElement.id), "outside")
    })
  })

  await test("Escape in a submenu closes every menu and focuses the menubar trigger", async () => {
    await mount(["ui/menubar/menubar.jsx"], subs, async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector('#probe [role="menu"]:popover-open')
      await at("#on").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "on-item")
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => document.getElementById("open").dataset.state === "closed")
      eq(await page.locator('#probe [role="menu"]:popover-open').count(), 0)
      eq(await page.evaluate(() => document.activeElement.id), "open")
    })
  })
}

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { firstFrame } from "./helpers/first-frame.mjs"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#dropdown-menu`)
  const { armFirstFrame, expectFirstFrameInPlace } = firstFrame({ page, eq, near })

  const trigger = page.locator('[data-pg="dropdown-trigger"]')

  // Helper: wait for the menu to be :popover-open with role="menu"
  const waitOpen = () =>
    page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')
  // Helper: wait until menu is closed (not :popover-open AND data-state="closed")
  const waitClosed = () =>
    page.waitForFunction(() => {
      const menus = document.querySelectorAll('.dropdown-menu[role="menu"]')
      return (
        menus.length > 0 &&
        [...menus].every(
          (el) => !el.matches(":popover-open") && el.dataset.state === "closed"
        )
      )
    })

  // Helper: get all non-disabled menuitems in the open menu
  const getItems = () =>
    page.evaluate(() => {
      const menu = document.querySelector('.dropdown-menu[role="menu"]:popover-open')
      if (!menu) return []
      return [...menu.querySelectorAll('[role="menuitem"]')]
        .filter((el) => el.closest('[role="menu"]') === menu && !el.hasAttribute("aria-disabled"))
        .map((el) => el.textContent.trim())
    })

  await test("trigger click opens role=menu below trigger with first item focused", async () => {
    await trigger.click()
    const menu = await waitOpen()
    eq(await menu.evaluate((e) => e.matches(":popover-open")), true, ":popover-open")
    eq(await menu.getAttribute("role"), "menu", "role=menu")
    eq(await menu.getAttribute("data-state"), "open", "data-state=open")
    eq(await menu.getAttribute("data-side"), "bottom", "data-side=bottom")

    // first non-disabled item is focused
    const focusedRole = await page.evaluate(() => document.activeElement?.getAttribute("role"))
    eq(focusedRole, "menuitem", "focused element is menuitem")

    // menu is positioned below trigger
    const below = await page.evaluate(() => {
      const t = document.querySelector('[data-pg="dropdown-trigger"]')
      const m = document.querySelector('.dropdown-menu[role="menu"]:popover-open')
      return m.getBoundingClientRect().top >= t.getBoundingClientRect().bottom
    })
    eq(below, true, "menu below trigger")
  })

  await test("ArrowDown/ArrowUp loop through items, skipping disabled", async () => {
    // menu is already open from previous test, first item focused
    const items = await getItems()

    // ArrowDown to second
    await page.keyboard.press("ArrowDown")
    let focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    // Should be second non-disabled item
    eq(focused, items[1], "ArrowDown to second")

    // Keep pressing ArrowDown to the end, it should loop to first
    for (let i = 2; i < items.length; i++) {
      await page.keyboard.press("ArrowDown")
    }
    // Now at last item, one more ArrowDown loops to first
    await page.keyboard.press("ArrowDown")
    focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[0], "ArrowDown loops to first")

    // ArrowUp from first loops to last
    await page.keyboard.press("ArrowUp")
    focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[items.length - 1], "ArrowUp loops to last")
  })

  await test("Home/End jump to first/last item", async () => {
    await page.keyboard.press("Home")
    let focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    const items = await getItems()
    eq(focused, items[0], "Home focuses first")

    await page.keyboard.press("End")
    focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[items.length - 1], "End focuses last")

    // close for next test
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("hover highlights item via focus; leaving parks focus on the menu", async () => {
    await trigger.click()
    await waitOpen()
    const items = await getItems()
    const target = page
      .locator(
        '.dropdown-menu[role="menu"]:popover-open [role="menuitem"]:not([aria-disabled])'
      )
      .nth(1)
    await target.hover()
    let focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[1], "hovered item focused")

    // Leave onto the menu padding — highlight clears, focus stays in the menu.
    const menuBox = await page
      .locator('.dropdown-menu[role="menu"]:popover-open')
      .boundingBox()
    await page.mouse.move(menuBox.x + menuBox.width / 2, menuBox.y + 2)
    const focusedRole = await page.evaluate(() => document.activeElement?.getAttribute("role"))
    eq(focusedRole, "menu", "focus parked on the menu")

    // Keyboard picks up from the top after a hover reset.
    await page.keyboard.press("ArrowDown")
    focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[0], "ArrowDown resumes at first item")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("Enter on item fires onSelect, closes menu, returns focus to trigger", async () => {
    await trigger.click()
    await waitOpen()

    // Focus first item (should already be focused), press Enter
    await page.keyboard.press("Enter")
    await waitClosed()

    // Readout updated
    const readout = await page.locator('[data-pg="dropdown-readout"]').textContent()
    eq(readout.length > 0, true, "readout has content")

    // Focus returned to trigger
    const focusOnTrigger = await page.evaluate(() =>
      document.activeElement === document.querySelector('[data-pg="dropdown-trigger"]')
    )
    eq(focusOnTrigger, true, "focus returned to trigger")
  })

  await test("click on item fires onSelect, closes menu, returns focus to trigger", async () => {
    await trigger.click()
    await waitOpen()

    // Click the first menuitem
    const firstItem = page.locator('.dropdown-menu[role="menu"]:popover-open [role="menuitem"]').first()
    await firstItem.click()
    await waitClosed()

    // Focus returned to trigger
    const focusOnTrigger = await page.evaluate(() =>
      document.activeElement === document.querySelector('[data-pg="dropdown-trigger"]')
    )
    eq(focusOnTrigger, true, "focus returned to trigger after click")
  })

  await test("onSelect preventDefault keeps menu open", async () => {
    await trigger.click()
    await waitOpen()

    // The demo has an item with data-pg="prevent-close-item" that calls preventDefault
    const preventItem = page.locator('[data-pg="prevent-close-item"]')
    await preventItem.click()

    // Menu should still be open
    const stillOpen = await page.evaluate(() => {
      const menu = document.querySelector('.dropdown-menu[role="menu"]')
      return menu?.matches(":popover-open")
    })
    eq(stillOpen, true, "menu stays open after preventDefault")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("Escape closes and syncs state (can reopen)", async () => {
    await trigger.click()
    await waitOpen()
    await page.keyboard.press("Escape")
    await waitClosed()

    // Reopen to prove state synced
    await trigger.click()
    const el = await waitOpen()
    eq(await el.evaluate((e) => e.matches(":popover-open")), true, "reopened after Esc")
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("outside click closes and syncs state", async () => {
    await trigger.click()
    await waitOpen()
    await page.mouse.click(5, 5)
    await waitClosed()

    // Reopen
    await trigger.click()
    const el = await waitOpen()
    eq(await el.getAttribute("data-state"), "open", "reopened after outside click")
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("Tab closes menu and returns focus to trigger", async () => {
    await trigger.click()
    await waitOpen()
    await page.keyboard.press("Tab")
    await waitClosed()

    const focusOnTrigger = await page.evaluate(() =>
      document.activeElement === document.querySelector('[data-pg="dropdown-trigger"]')
    )
    eq(focusOnTrigger, true, "focus on trigger after Tab")
  })

  await test("trigger has correct aria attributes", async () => {
    eq(await trigger.getAttribute("aria-haspopup"), "menu", "aria-haspopup=menu")
    eq(await trigger.getAttribute("aria-expanded"), "false", "aria-expanded=false when closed")

    await trigger.click()
    await waitOpen()
    eq(await trigger.getAttribute("aria-expanded"), "true", "aria-expanded=true when open")

    const controls = await trigger.getAttribute("aria-controls")
    const exists = await page.evaluate((id) => !!document.getElementById(id), controls)
    eq(exists, true, "aria-controls points to real element")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("ArrowDown on trigger opens menu focusing first item", async () => {
    await trigger.press("ArrowDown")
    await waitOpen()

    const items = await getItems()
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[0], "first item focused on ArrowDown open")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("ArrowUp on trigger opens menu focusing last item", async () => {
    await trigger.press("ArrowUp")
    await waitOpen()

    const items = await getItems()
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    eq(focused, items[items.length - 1], "last item focused on ArrowUp open")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("exit transition plays on close", async () => {
    await trigger.click()
    await waitOpen()
    await page.keyboard.press("Escape")

    const animating = await page.evaluate(() => {
      const el = document.querySelector('.dropdown-menu[role="menu"]')
      if (!el) return false
      return el.getAnimations().length > 0
    })
    eq(animating, true, "exit animation running")

    await waitClosed()
  }, { unsupported: { webkit: "no overlay: the menu leaves the top layer before its exit plays" } })

  await test("Space on item fires onSelect and closes menu", async () => {
    await trigger.click()
    await waitOpen()

    // Clear readout first by checking what it had, then navigate to an item
    await page.keyboard.press("Space")
    await waitClosed()

    const focusOnTrigger = await page.evaluate(() =>
      document.activeElement === document.querySelector('[data-pg="dropdown-trigger"]')
    )
    eq(focusOnTrigger, true, "focus returned to trigger after Space select")
  })

  // ── Sub-task 2: Checkbox + Radio items ──────────────────────────────

  const cbTrigger = page.locator('[data-pg="checkbox-trigger"]')

  const waitCbOpen = () =>
    page.waitForSelector('[data-pg="checkbox-menu"]:popover-open')
  const waitCbClosed = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="checkbox-menu"]')
      return el && !el.matches(":popover-open") && el.dataset.state === "closed"
    })

  await test("checkbox item toggles aria-checked, closes, state persists on reopen", async () => {
    await cbTrigger.click()
    await waitCbOpen()

    // The first checkbox item should start unchecked
    const cbItem = page.locator('[data-pg="cb-statusbar"]')
    eq(await cbItem.getAttribute("role"), "menuitemcheckbox", "role=menuitemcheckbox")
    eq(await cbItem.getAttribute("aria-checked"), "false", "initially unchecked")
    eq(await cbItem.getAttribute("data-state"), "unchecked", "data-state=unchecked")

    // indicator hidden when unchecked
    const indicatorHidden = await cbItem.evaluate((el) => {
      const ind = el.querySelector(".dropdown-menu-item-indicator")
      if (!ind) return true
      const style = getComputedStyle(ind)
      return style.display === "none" || style.visibility === "hidden"
    })
    eq(indicatorHidden, true, "indicator hidden when unchecked")

    // Click to check — should toggle, close menu
    await cbItem.click()
    await waitCbClosed()

    // Reopen — state should persist
    await cbTrigger.click()
    await waitCbOpen()
    eq(await cbItem.getAttribute("aria-checked"), "true", "checked after toggle")
    eq(await cbItem.getAttribute("data-state"), "checked", "data-state=checked")

    // indicator visible when checked
    const indicatorVisible = await cbItem.evaluate((el) => {
      const ind = el.querySelector(".dropdown-menu-item-indicator")
      if (!ind) return false
      const style = getComputedStyle(ind)
      return style.display !== "none" && style.visibility !== "hidden"
    })
    eq(indicatorVisible, true, "indicator visible when checked")

    // Toggle back off
    await cbItem.click()
    await waitCbClosed()
    await cbTrigger.click()
    await waitCbOpen()
    eq(await cbItem.getAttribute("aria-checked"), "false", "unchecked after second toggle")

    // readout reflects state
    const readout = await page.locator('[data-pg="cb-readout"]').textContent()
    eq(readout.includes("statusbar:off"), true, "readout shows unchecked")

    await page.keyboard.press("Escape")
    await waitCbClosed()
  })

  await test("controlled checkbox checked/onCheckedChange", async () => {
    // The demo has a controlled checkbox item (activity bar)
    await cbTrigger.click()
    await waitCbOpen()

    const controlled = page.locator('[data-pg="cb-activity"]')
    eq(await controlled.getAttribute("aria-checked"), "true", "controlled starts checked")

    // Click toggles via onCheckedChange
    await controlled.click()
    await waitCbClosed()

    // Readout updated
    const readout = await page.locator('[data-pg="cb-readout"]').textContent()
    eq(readout.includes("activity:off"), true, "controlled toggled off")

    // Reopen and verify
    await cbTrigger.click()
    await waitCbOpen()
    eq(await controlled.getAttribute("aria-checked"), "false", "controlled now unchecked")

    await page.keyboard.press("Escape")
    await waitCbClosed()
  })

  const radioTrigger = page.locator('[data-pg="radio-trigger"]')

  const waitRadioOpen = () =>
    page.waitForSelector('[data-pg="radio-menu"]:popover-open')
  const waitRadioClosed = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="radio-menu"]')
      return el && !el.matches(":popover-open") && el.dataset.state === "closed"
    })

  await test("radio group is single-select with menuitemradio roles", async () => {
    await radioTrigger.click()
    await waitRadioOpen()

    const items = await page.evaluate(() => {
      const menu = document.querySelector('[data-pg="radio-menu"]:popover-open')
      return [...menu.querySelectorAll('[role="menuitemradio"]')].map((el) => ({
        text: el.textContent.trim(),
        checked: el.getAttribute("aria-checked"),
        state: el.dataset.state,
      }))
    })

    // Should have radio items
    eq(items.length >= 2, true, "has radio items")
    // Initially one should be checked (the default)
    const checkedCount = items.filter((i) => i.checked === "true").length
    eq(checkedCount, 1, "exactly one checked")

    // Click a different item
    const uncheckedItem = page.locator('[role="menuitemradio"][aria-checked="false"]').first()
    await uncheckedItem.click()
    await waitRadioClosed()

    // Readout should show the new value
    const readout = await page.locator('[data-pg="radio-readout"]').textContent()
    eq(readout.length > 0, true, "radio readout updated")

    // Reopen — the newly selected should be checked, old deselected
    await radioTrigger.click()
    await waitRadioOpen()

    const newChecked = await page.evaluate(() => {
      const menu = document.querySelector('[data-pg="radio-menu"]:popover-open')
      return [...menu.querySelectorAll('[role="menuitemradio"]')]
        .filter((el) => el.getAttribute("aria-checked") === "true")
        .map((el) => el.textContent.trim())
    })
    eq(newChecked.length, 1, "still exactly one checked after change")

    await page.keyboard.press("Escape")
    await waitRadioClosed()
  })

  await test("radio item indicator visible only when checked", async () => {
    await radioTrigger.click()
    await waitRadioOpen()

    // checked item should have visible indicator
    const checkedIndicator = await page.evaluate(() => {
      const item = document.querySelector('[role="menuitemradio"][aria-checked="true"]')
      if (!item) return false
      const ind = item.querySelector(".dropdown-menu-item-indicator")
      if (!ind) return false
      return getComputedStyle(ind).display !== "none"
    })
    eq(checkedIndicator, true, "checked radio indicator visible")

    // unchecked item should have hidden indicator
    const uncheckedIndicator = await page.evaluate(() => {
      const item = document.querySelector('[role="menuitemradio"][aria-checked="false"]')
      if (!item) return true
      const ind = item.querySelector(".dropdown-menu-item-indicator")
      if (!ind) return true
      return getComputedStyle(ind).display === "none"
    })
    eq(uncheckedIndicator, true, "unchecked radio indicator hidden")

    await page.keyboard.press("Escape")
    await waitRadioClosed()
  })

  await test("checkbox keyboard nav includes menuitemcheckbox items", async () => {
    await cbTrigger.click()
    await waitCbOpen()

    // The first focused item should be a menuitemcheckbox
    const role = await page.evaluate(() => document.activeElement?.getAttribute("role"))
    eq(role, "menuitemcheckbox", "first focused is menuitemcheckbox")

    // ArrowDown should move to next item
    await page.keyboard.press("ArrowDown")
    const nextRole = await page.evaluate(() => document.activeElement?.getAttribute("role"))
    eq(nextRole === "menuitemcheckbox" || nextRole === "menuitem", true, "arrow navigates to next item")

    // Enter toggles checkbox
    await page.keyboard.press("Home")
    const beforeChecked = await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-checked")
    )
    await page.keyboard.press("Enter")
    await waitCbClosed()

    // Reopen to verify toggle happened
    await cbTrigger.click()
    await waitCbOpen()
    const afterChecked = await page.evaluate(() => {
      const item = document.querySelector('[data-pg="cb-statusbar"]')
      return item?.getAttribute("aria-checked")
    })
    eq(afterChecked !== beforeChecked, true, "Enter toggled checkbox")

    await page.keyboard.press("Escape")
    await waitCbClosed()
  })

  // ── Sub-task 3: Submenu + safe triangle ─────────────────────────────

  const subTrigger = page.locator('[data-pg="sub-trigger"]')

  // Helper: wait for the submenu content to be :popover-open
  const waitSubOpen = () =>
    page.waitForSelector('[data-pg="sub-content"]:popover-open')
  const waitSubClosed = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="sub-content"]')
      return el && !el.matches(":popover-open") && el.dataset.state === "closed"
    })

  await test("ArrowRight on SubTrigger opens SubContent with first item focused", async () => {
    // Open the parent menu first
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    // Navigate to the SubTrigger
    await subTrigger.focus()

    // ArrowRight should open the submenu
    await page.keyboard.press("ArrowRight")
    await waitSubOpen()

    // First item in the submenu should be focused
    const focused = await page.evaluate(() => {
      const el = document.activeElement
      if (!el) return null
      const subContent = document.querySelector('[data-pg="sub-content"]:popover-open')
      if (!subContent) return null
      return subContent.contains(el) ? el.getAttribute("role") : null
    })
    eq(focused, "menuitem", "first submenu item focused")

    // Clean up — Escape closes the whole stack
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("ArrowLeft inside SubContent closes it and refocuses SubTrigger", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    await subTrigger.focus()
    await page.keyboard.press("ArrowRight")
    await waitSubOpen()

    // ArrowLeft should close submenu and refocus SubTrigger
    await page.keyboard.press("ArrowLeft")
    await waitSubClosed()

    const focusedPg = await page.evaluate(() =>
      document.activeElement?.getAttribute("data-pg")
    )
    eq(focusedPg, "sub-trigger", "focus back on SubTrigger")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("hover on SubTrigger opens submenu after delay", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    // Hover over SubTrigger
    await subTrigger.hover()

    // Not open immediately
    const immediateOpen = await page.evaluate(() => {
      const el = document.querySelector('[data-pg="sub-content"]')
      return el?.matches(":popover-open")
    })
    eq(immediateOpen, false, "not open immediately on hover")

    // Wait for the delay (100ms + margin)
    await page.waitForTimeout(200)
    await waitSubOpen()

    // Move pointer away to close
    await page.mouse.move(5, 5)
    await page.waitForTimeout(200)

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("hover-open keeps highlight on SubTrigger; sub items highlight on hover", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    await subTrigger.hover()
    await page.waitForTimeout(200)
    await waitSubOpen()

    // Hover-open must not steal focus into the submenu.
    const focusedPg = await page.evaluate(() => document.activeElement?.dataset?.pg)
    eq(focusedPg, "sub-trigger", "focus stays on SubTrigger after hover-open")

    await page.locator('[data-pg="sub-content"] [role="menuitem"]').first().hover()
    const focusedRole = await page.evaluate(() =>
      document.activeElement?.closest('[data-pg="sub-content"]')
        ? document.activeElement.getAttribute("role")
        : null
    )
    eq(focusedRole, "menuitem", "hovered submenu item focused")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  const subFocus = () =>
    page.evaluate(() => {
      const el = document.activeElement
      const first = document.querySelector('[data-pg="sub-content"]:popover-open [role="menuitem"]')
      return el === first ? "first-sub-item" : el?.dataset?.pg ?? null
    })

  await test("a touch tap on SubTrigger opens the submenu with its first item focused", async () => {
    await page.locator('[data-pg="submenu-trigger"]').click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    // React derives onPointerEnter from pointerover.
    await subTrigger.dispatchEvent("pointerover", { pointerType: "touch" })
    await page.waitForTimeout(250)
    eq(await page.locator('[data-pg="sub-content"]').evaluate((el) => el.matches(":popover-open")), false, "touch enter alone leaves the submenu shut")

    // A tap ends with the touch pointer leaving before click; React derives onPointerLeave from pointerout.
    await subTrigger.dispatchEvent("pointerout", { pointerType: "touch" })
    await subTrigger.dispatchEvent("click")
    await waitSubOpen()
    await page.waitForTimeout(250)
    eq(await subTrigger.getAttribute("aria-expanded"), "true", "trigger reports expanded after the tap settles")
    eq(await subFocus(), "first-sub-item", "first submenu item focused")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("ArrowRight on a hover-opened submenu moves focus to its first item", async () => {
    await page.locator('[data-pg="submenu-trigger"]').click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    await subTrigger.hover()
    await page.waitForTimeout(200)
    await waitSubOpen()
    eq(await subFocus(), "sub-trigger", "hover-open leaves focus on SubTrigger")

    await page.keyboard.press("ArrowRight")
    eq(await subFocus(), "first-sub-item", "ArrowRight moves focus into the open submenu")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("safe triangle: diagonal move from SubTrigger into SubContent keeps it open", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    // Hover SubTrigger to open submenu
    await subTrigger.hover()
    await page.waitForTimeout(200)
    await waitSubOpen()

    // Get SubTrigger and SubContent bounding boxes
    const boxes = await page.evaluate(() => {
      const trigger = document.querySelector('[data-pg="sub-trigger"]')
      const content = document.querySelector('[data-pg="sub-content"]')
      const tr = trigger.getBoundingClientRect()
      const cr = content.getBoundingClientRect()
      return {
        triggerRight: tr.right,
        triggerCenterY: tr.top + tr.height / 2,
        contentLeft: cr.left,
        contentCenterY: cr.top + cr.height / 2,
        contentTop: cr.top,
        contentBottom: cr.bottom,
      }
    })

    // Move diagonally from trigger toward the subcontent at human speed
    // (~320ms total, well past the 100ms close delay) — the safe triangle
    // must keep deferring the close for the whole travel.
    const startX = boxes.triggerRight - 2
    const startY = boxes.triggerCenterY
    const endX = boxes.contentLeft + 10
    const endY = boxes.contentCenterY

    await page.mouse.move(startX, startY)
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(
        startX + ((endX - startX) * i) / 8,
        startY + ((endY - startY) * i) / 8
      )
      await page.waitForTimeout(40)
    }

    // Submenu should still be open after the diagonal move
    const stillOpen = await page.evaluate(() => {
      const el = document.querySelector('[data-pg="sub-content"]')
      return el?.matches(":popover-open")
    })
    eq(stillOpen, true, "submenu stays open during diagonal move")

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("moving straight down to sibling item closes submenu", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    // Hover SubTrigger to open submenu
    await subTrigger.hover()
    await page.waitForTimeout(200)
    await waitSubOpen()

    // Move straight down to a sibling item below the SubTrigger
    const siblingItem = page.locator('[data-pg="after-sub-item"]')
    await siblingItem.hover()

    // Wait for the close to happen
    await waitSubClosed()

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("moving off SubTrigger and back keeps the submenu open until the pointer leaves for a sibling", async () => {
    await page.locator('[data-pg="submenu-trigger"]').click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    await subTrigger.hover()
    await page.waitForTimeout(200)
    await waitSubOpen()

    const hovered = () => subTrigger.evaluate((el) => el.matches(":hover"))
    const box = await subTrigger.boundingBox()
    const x = box.x + box.width / 2
    await page.mouse.move(x, box.y + box.height + 3)
    eq(await hovered(), false, "precondition: the pointer left SubTrigger")
    await page.mouse.move(x, box.y + box.height / 2)
    eq(await hovered(), true, "precondition: the pointer is back on SubTrigger")

    // Past the 100ms open and close timers.
    await page.waitForTimeout(200)
    eq(await page.locator('[data-pg="sub-content"]').evaluate((el) => el.matches(":popover-open")), true, "submenu still open")
    eq(await subTrigger.getAttribute("aria-expanded"), "true", "trigger reports expanded")

    await page.locator('[data-pg="after-sub-item"]').hover()
    await waitSubClosed()

    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("Escape inside SubContent closes the whole stack and refocuses root trigger", async () => {
    const subMenuTrigger = page.locator('[data-pg="submenu-trigger"]')
    await subMenuTrigger.click()
    await page.waitForSelector('[data-pg="submenu-menu"]:popover-open')

    await subTrigger.focus()
    await page.keyboard.press("ArrowRight")
    await waitSubOpen()

    // Escape should close everything
    await page.keyboard.press("Escape")
    await waitClosed()

    // SubContent should also be closed
    const subClosed = await page.evaluate(() => {
      const el = document.querySelector('[data-pg="sub-content"]')
      return el && !el.matches(":popover-open")
    })
    eq(subClosed, true, "subcontent closed")

    // Focus should be back on the root trigger
    const focusedPg = await page.evaluate(() =>
      document.activeElement?.getAttribute("data-pg")
    )
    eq(focusedPg, "submenu-trigger", "focus on root trigger after Esc")
  })

  await test("held-press click on the open trigger closes, not reopens", async () => {
    // Regression (task-16): pointerdown light-dismisses the popover and the
    // queued toggle syncs state to closed before a slow click's mouseup —
    // without the pointerdown snapshot the click re-toggles it open.
    // Playwright's instant click passes either way; hold the press.
    await trigger.click()
    await waitOpen()
    const box = await trigger.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(150)
    await page.mouse.up()
    await waitClosed()
    await page.waitForTimeout(150)
    const reopened = await page.evaluate(() =>
      document.querySelector('.dropdown-menu[role="menu"]:popover-open') !== null
    )
    eq(reopened, false, "menu stays closed after held-press click")
  })

  await test("first frame is already in place: align end", async () => {
    await armFirstFrame('.dropdown-menu[role="menu"]')
    await page.getByRole("button", { name: "Aligned end" }).click()
    await expectFirstFrameInPlace('.dropdown-menu[role="menu"]')
    await page.keyboard.press("Escape")
    await waitClosed()
  })

  await test("RTL submenu opened during its parent's entry sits against the laid-out trigger", async () => {
    // A subtree-local 2s entry keeps the parent scaling in from 0.96 while the
    // submenu opens — the state that anchored it to a shrunken trigger.
    const rtlTrigger = page.getByRole("button", { name: "RTL menu" })
    const parentMotion = (value) =>
      rtlTrigger.evaluate((el, value) => {
        const menu = document.getElementById(el.getAttribute("aria-controls"))
        if (value) menu.style.setProperty("--motion-fast", value)
        else menu.style.removeProperty("--motion-fast")
      }, value)
    await parentMotion("2s")
    try {
      await rtlTrigger.click()
      await waitOpen()
      const subTrigger = page.getByRole("menuitem", { name: "More options" })
      await subTrigger.focus()
      await armFirstFrame(".dropdown-menu-sub-content")
      await page.keyboard.press("ArrowLeft")
      const steady = await expectFirstFrameInPlace(".dropdown-menu-sub-content")
      // Layout offsets ignore transforms: the trigger's box once the parent settles.
      const parent = await subTrigger.evaluate((el) => {
        const menu = el.closest(".dropdown-menu")
        const style = getComputedStyle(menu)
        return {
          scale: new DOMMatrixReadOnly(style.transform).a,
          offsetParentIsMenu: el.offsetParent === menu,
          triggerLeft: parseFloat(style.left) + menu.clientLeft + el.offsetLeft,
          triggerTop: parseFloat(style.top) + menu.clientTop + el.offsetTop - menu.scrollTop,
        }
      })
      eq(parent.scale < 1, true, `parent still scaling in after the submenu's first frames (${parent.scale})`)
      eq(parent.offsetParentIsMenu, true, "trigger offsets measured from its menu")
      eq(steady.side, "left", "RTL submenu opens to the left")
      near(steady.left + steady.width, parent.triggerLeft, 1, "flush against the trigger's laid-out left")
      near(steady.top, parent.triggerTop, 1, "aligned with the trigger's laid-out top")
      await page.keyboard.press("Escape")
      await page.keyboard.press("Escape")
      await waitClosed()
    } finally {
      await parentMotion(null)
    }
  })

  await test("a menu that rests transformed anchors its submenu to the trigger as drawn", async () => {
    // A consumer's resting transform is where the trigger is drawn; only a
    // running entry transition is mapped to its end.
    const rtlTrigger = page.getByRole("button", { name: "RTL menu" })
    const restShift = (on) =>
      rtlTrigger.evaluate((el, on) => {
        const menu = document.getElementById(el.getAttribute("aria-controls"))
        if (on) {
          menu.style.setProperty("transform", "translate(12px, 18px)", "important")
          menu.style.setProperty("transition", "none", "important")
        } else {
          menu.style.removeProperty("transform")
          menu.style.removeProperty("transition")
        }
      }, on)
    await restShift(true)
    try {
      await rtlTrigger.click()
      await waitOpen()
      const subTrigger = page.getByRole("menuitem", { name: "More options" })
      const host = await subTrigger.evaluate((el) => {
        const menu = el.closest(".dropdown-menu")
        return { transform: getComputedStyle(menu).transform, animations: menu.getAnimations().length }
      })
      eq(host.transform, "matrix(1, 0, 0, 1, 12, 18)", "precondition: the menu rests translated")
      eq(host.animations, 0, "precondition: no entry transition running")
      await subTrigger.focus()
      await page.keyboard.press("ArrowLeft")
      await page.waitForSelector(".dropdown-menu-sub-content:popover-open")
      const { sub, trigger } = await subTrigger.evaluate(
        (el) =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const content = document.querySelector(".dropdown-menu-sub-content:popover-open")
                const style = getComputedStyle(content)
                resolve({
                  sub: { left: parseFloat(style.left), top: parseFloat(style.top), width: content.offsetWidth },
                  trigger: el.getBoundingClientRect().toJSON(),
                })
              })
            )
          )
      )
      near(sub.left + sub.width, trigger.left, 1, "flush against the drawn trigger's left")
      near(sub.top, trigger.top, 1, "aligned with the drawn trigger's top")
      await page.keyboard.press("Escape")
      await page.keyboard.press("Escape")
      await waitClosed()
    } finally {
      await restShift(false)
    }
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
    await page.goto(`${baseUrl}/#dropdown-menu`)
    await page.waitForSelector('[data-pg="destructive-item"]', { state: "attached" })

    await test(`${scheme}: destructive item paints --destructive, its default siblings do not`, async () => {
      await page.locator('[data-pg="destructive-trigger"]').click()
      await page.waitForSelector('[data-pg="destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="destructive-menu"]').getAnimations().length === 0)
      const marked = await page.evaluate(() =>
        [...document.querySelectorAll('[data-pg="destructive-menu"] [role="menuitem"]')].map((el) => ({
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
      const rest = await paintOf('[data-pg="destructive-item"]')
      eq(rest.color, rest.destructive, "resting colour is the resolved --destructive")
      const sibling = await paintOf('[data-pg="destructive-menu"] [role="menuitem"]:not([data-variant])')
      eq(sibling.color === sibling.destructive, false, `default sibling is not --destructive (${sibling.color})`)
      eq(rest.ratio >= 4.5, true, `resting ratio ${rest.ratio}:1 on the popover`)
    })

    await test(`${scheme}: highlighted destructive item keeps 4.5:1 on its tint, axe passes`, async () => {
      await page.keyboard.press("End")
      eq(await page.evaluate(() => document.activeElement?.getAttribute("data-variant")), "destructive", "precondition: destructive item focused")
      const lit = await paintOf('[data-pg="destructive-item"]')
      const rest = await paintOf('[data-pg="destructive-menu"] [role="menuitem"]:not([data-variant])')
      eq(lit.color, lit.destructive, "highlighted colour stays --destructive")
      eq(lit.background === rest.background, false, `highlight paints a tint (${lit.background})`)
      eq(lit.ratio >= 4.5, true, `highlighted ratio ${lit.ratio}:1 on the tint`)
      eq((await axeContrast('[data-pg="destructive-menu"]')).join(" | "), "", "no axe color-contrast violations")
    })
  }

  await page.emulateMedia({ colorScheme: null })
  await page.goto("about:blank")
  await page.goto(`${baseUrl}/#dropdown-menu`)
  await page.waitForSelector('[data-pg="destructive-item"]', { state: "attached" })

  await test("a disabled destructive item paints muted, not --destructive", async () => {
      await page.locator('[data-pg="destructive-trigger"]').click()
      await page.waitForSelector('[data-pg="destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="destructive-menu"]').getAnimations().length === 0)
    await page.evaluate(() => document.querySelector('[data-pg="destructive-item"]').setAttribute("aria-disabled", "true"))
    try {
      const paint = await paintOf('[data-pg="destructive-item"]')
      eq(paint.color, paint.muted, "disabled wins over the variant")
      await page.evaluate(() => document.querySelector('[data-pg="destructive-item"]').focus())
      eq(await page.evaluate(() => document.activeElement?.matches('[data-pg="destructive-item"]')), true, "precondition: disabled item focused")
      const lit = await paintOf('[data-pg="destructive-item"]')
      eq(lit.color, lit.muted, "disabled wins over the variant when focused")
    } finally {
      await page.evaluate(() => document.querySelector('[data-pg="destructive-item"]').removeAttribute("aria-disabled"))
    }
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
  })

  await test("selecting the destructive item runs onSelect and closes the menu", async () => {
      await page.locator('[data-pg="destructive-trigger"]').click()
      await page.waitForSelector('[data-pg="destructive-menu"]:popover-open')
      await page.waitForFunction(() => document.querySelector('[data-pg="destructive-menu"]').getAnimations().length === 0)
    await page.keyboard.press("End")
    await page.keyboard.press("Enter")
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="menu"]')].some((el) => el.matches(":popover-open")))
    eq(await openMenus(), 0, "menu closed")
    eq(await page.locator('[data-pg="destructive-readout"]').textContent(), "delete", "onSelect ran")
  })

  await openRoute(page, baseUrl, "dropdown-menu")
  const mount = mounter({ page, repoRoot })

  await test("Enter follows a link item and closes the menu, and a disabled one goes nowhere", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], ({ h, kit, log }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, null,
          h(kit.DropdownMenuItem, { as: "a", href: "#", id: "off", disabled: true, onClick: (event) => { event.preventDefault(); log.push("off") } }, "Off"),
          h(kit.DropdownMenuItem, { as: "a", href: "#dropdown-menu", id: "docs", onSelect: () => log.push("selected") }, "Docs"))),
    async ({ at, log }) => {
      await page.evaluate(() => {
        window.__followed = 0
        document.querySelector("#docs").addEventListener("click", () => window.__followed++)
      })
      await at("#open").click()
      await at("#off").focus()
      await page.keyboard.press("Enter")
      eq(await log(), "[]", "the disabled link is not clicked")
      await at("#docs").focus()
      await page.keyboard.press("Enter")
      eq(await page.evaluate(() => window.__followed), 1, "the browser's own link click ran")
      eq(await log(), '["selected"]', "and the item was selected once")
      await page.waitForFunction(() => !document.querySelector('#probe [role="menu"]').matches(":popover-open"))
    })
  })

  const subMenus = ({ h, kit }) => () =>
    h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
      h(kit.DropdownMenuContent, null,
        h(kit.DropdownMenuItem, { id: "first" }, "First"),
        ["off", "on"].map((id) =>
          h(kit.DropdownMenuSub, { key: id },
            // pointer-events back on, as for a tooltip that says why it is off, so the mouse reaches the handlers.
            h(kit.DropdownMenuSubTrigger, { id, disabled: id === "off", style: { pointerEvents: "auto" } }, id),
            h(kit.DropdownMenuSubContent, { id: `${id}-menu` }, h(kit.DropdownMenuItem, { id: `${id}-item` }, "Item"))))))
  const focused = () => page.evaluate(() => document.activeElement.id)
  const shown = (selector) => page.locator(`${selector}:popover-open`).count()

  await test("arrow keys skip a disabled submenu trigger, and an enabled one still opens", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], subMenus, async ({ at }) => {
      await at("#open").focus()
      await page.keyboard.press("ArrowDown")
      eq(await focused(), "first")
      await page.keyboard.press("ArrowDown")
      eq(await focused(), "on", "past the disabled one")
      await page.keyboard.press("ArrowUp")
      eq(await focused(), "first", "and back past it")
      eq(await at("#off").getAttribute("aria-disabled"), "true")
      eq(await at("#on").getAttribute("aria-disabled"), null)
      await page.keyboard.press("End")
      await page.keyboard.press("ArrowRight")
      await page.waitForSelector("#on-menu:popover-open")
      eq(await focused(), "on-item")
    })
  })

  await test("a disabled submenu trigger opens by no click, key or hover, and takes no focus from the pointer", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], subMenus, async ({ at }) => {
      await at("#open").focus()
      await page.keyboard.press("ArrowDown")
      await at("#off").hover({ force: true })
      await page.waitForTimeout(200)
      eq(await shown("#off-menu"), 0, "hover")
      eq(await focused(), "first", "the pointer moves no focus onto it")
      await at("#off").click({ force: true })
      await page.waitForTimeout(60)
      eq(await shown("#off-menu"), 0, "click")
      await at("#off").focus()
      for (const key of ["ArrowRight", "Enter"]) {
        await page.keyboard.press(key)
        await page.waitForTimeout(60)
        eq(await shown("#off-menu"), 0, key)
      }
      await at("#on").hover()
      await page.waitForSelector("#on-menu:popover-open")
    })
  })

  const authored = ({ h, kit }) => () =>
    [["class", { className: "probe-grid" }], ["style", { style: { display: "grid" } }]].map(([id, look]) =>
      h("div", { key: id }, h("style", null, ".probe-grid { display: grid }"),
        h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: `${id}-open` }, "Open"),
          h(kit.DropdownMenuContent, { id: `${id}-panel`, ...look }, h(kit.DropdownMenuItem, null, "Item"), h("input", { id: `${id}-inside` }))),
        h("input", { id: `${id}-after` })))
  const authoredReads = (id, display, opacity) =>
    page.waitForFunction(([id, display, opacity]) => {
      const now = getComputedStyle(document.getElementById(id))
      return now.display === display && now.opacity === opacity
    }, [`${id}-panel`, display, opacity], { timeout: 5000 })
  const authoredMidFade = (id) =>
    page.waitForFunction((id) => {
      const { opacity, display } = getComputedStyle(document.getElementById(id))
      return opacity > 0 && opacity < 1 && display === "grid"
    }, `${id}-panel`, { timeout: 5000 })
  const slowly = async (fn) => {
    await page.evaluate(() => document.documentElement.style.setProperty("--motion-scale", "10"))
    try {
      await fn()
    } finally {
      await page.evaluate(() => document.documentElement.style.removeProperty("--motion-scale"))
    }
  }

  await test("a closed menu is gone, whatever display its author sets, and reopens with its entry fade", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], authored, async ({ at }) => {
      for (const id of ["class", "style"]) {
        const tabLandsOn = async () => {
          await at(`#${id}-open`).focus()
          await page.keyboard.press("Tab")
          return page.evaluate(() => document.activeElement.id)
        }
        await authoredReads(id, "none", "0")
        eq(await tabLandsOn(), `${id}-after`, `${id}: before the first open`)
        await at(`#${id}-open`).click()
        await authoredReads(id, "grid", "1")
        const middle = await at(`#${id}-panel`).evaluate((el) => {
          const box = el.getBoundingClientRect()
          return [box.x + box.width / 2, box.y + box.height / 2]
        })
        const hit = () =>
          page.evaluate(([id, [x, y]]) => document.getElementById(id).contains(document.elementFromPoint(x, y)), [`${id}-panel`, middle])
        eq(await hit(), true, `${id}: precondition: open, the panel is under that point`)
        await page.keyboard.press("Escape")
        await authoredReads(id, "none", "0")
        eq(await hit(), false, `${id}: closed, it is not`)
        eq(await tabLandsOn(), `${id}-after`, `${id}: closed again`)
        await slowly(async () => {
          await at(`#${id}-open`).click()
          await authoredMidFade(id)
        })
        await authoredReads(id, "grid", "1")
        await page.keyboard.press("Escape")
        await authoredReads(id, "none", "0")
      }
    })
  })

  await test("a menu with its author's display still fades out", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], authored, async ({ at }) => {
      for (const id of ["class", "style"]) {
        await at(`#${id}-open`).click()
        await authoredReads(id, "grid", "1")
        await slowly(async () => {
          await page.keyboard.press("Escape")
          await authoredMidFade(id)
        })
        await authoredReads(id, "none", "0")
      }
    })
  }, { unsupported: { webkit: "a popover drops to display: none at once, so no exit fade runs" } })

  const subs = ({ h, kit }) => () => {
    const sub = (id, disabled, more) =>
      h(kit.DropdownMenuSub, { key: id }, h(kit.DropdownMenuSubTrigger, { id, disabled }, id),
        h(kit.DropdownMenuSubContent, { id: `${id}-menu` }, h(kit.DropdownMenuItem, { id: `${id}-item` }, "Item"), more))
    return h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
      h(kit.DropdownMenuContent, null, h(kit.DropdownMenuItem, null, "First"), sub("off", true), sub("on", false, sub("deep", false))))
  }

  await test("Space on a submenu trigger opens it like Enter and never scrolls the page", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], subs, async ({ at }) => {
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

  // A prevented mousedown leaves the trigger unfocused, as every click does in Safari.
  const unfocused = ({ h, kit, log }) => () => [
    h(kit.DropdownMenu, { key: 1, onOpenChange: (open) => log.push(open) },
      h(kit.DropdownMenuTrigger, { id: "open", onMouseDown: (event) => event.preventDefault() }, "Open"),
      h(kit.DropdownMenuContent, { id: "menu" },
        h(kit.DropdownMenuItem, { id: "first" }, "First"),
        h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
          h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, null, "Item"))))),
    h("input", { key: 2, id: "outside" }),
  ]
  const menuGone = (id) => page.waitForFunction((id) => document.getElementById(id).dataset.state === "closed", id)

  await test("Escape returns focus to a trigger the click did not focus, and reports one close", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], unfocused, async ({ at, log }) => {
      const open = async () => {
        await page.evaluate(() => document.activeElement.blur())
        await at("#open").click()
        await page.waitForFunction(() => document.activeElement.id === "first")
      }
      await open()
      await page.keyboard.press("Escape")
      await menuGone("menu")
      eq(await focused(), "open", "from an item")
      eq(await log(), "[true,false]")

      await open()
      await at("#sub").hover()
      await page.waitForSelector("#sub-menu:popover-open")
      eq(await focused(), "sub", "precondition: hover left focus in the root menu")
      await page.keyboard.press("Escape")
      await menuGone("menu")
      await menuGone("sub-menu")
      eq(await focused(), "open", "with a submenu open by hover")
      eq(await log(), "[true,false,true,false]")

      await open()
      await at("#outside").evaluate((el) => el.focus())
      eq(await shown("#menu"), 1, "precondition: the menu is still open")
      await page.keyboard.press("Escape")
      await menuGone("menu")
      eq(await focused(), "outside", "focus outside the menu is not moved")
    })
  })

  await test("Escape closes a popover open inside the menu first, then the menu, which needs no items", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/popover/popover.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null,
        h(kit.DropdownMenuTrigger, { id: "open", onMouseDown: (event) => event.preventDefault() }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.Popover, null, h(kit.PopoverTrigger, { id: "inner-open" }, "More"),
            h(kit.PopoverContent, { id: "inner", "aria-label": "More" }, "Text")),
          h("div", { id: "bare", popover: "" }, "Bare"),
          h("div", { id: "tip", popover: "manual" }, "Tip"))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#inner-open").focus()
      await page.keyboard.press("Enter")
      await page.waitForSelector("#inner:popover-open")
      await page.keyboard.press("Escape")
      await menuGone("inner")
      eq(await shown("#menu"), 1, "the menu stays")
      eq(await focused(), "inner-open", "and so does focus")
      await at("#bare").evaluate((el) => el.showPopover())
      await page.keyboard.press("Escape")
      eq(await shown("#bare"), 0, "a plain popover closes first too")
      eq(await shown("#menu"), 1)
      await at("#tip").evaluate((el) => el.showPopover())
      await page.keyboard.press("Escape")
      await menuGone("menu")
      eq(await focused(), "open", "a manual one, such as a tooltip, does not hold the menu open")
    })
  })

  await test("Escape that ends an IME composition leaves the menu open", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" }, h("input", { id: "filter" }))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#filter").focus()
      const escape = (init) =>
        at("#filter").evaluate((el, init) => {
          el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }))
        }, init)
      await escape({ isComposing: true })
      await escape({ keyCode: 229 })
      eq(await shown("#menu"), 1)
      eq(await focused(), "filter")
      await escape({})
      eq(await shown("#menu"), 0, "counter-check: a plain one closes it")
      eq(await focused(), "open")
    })
  }, { unsupported: { webkit: "it light-dismisses a popover on any Escape, a composing one included" } })

  await test("Escape in a menu inside a dialog closes only the menu", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { id: "dialog", "aria-label": "Edit" },
        h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
          h(kit.DropdownMenuContent, { id: "menu" }, h(kit.DropdownMenuItem, { id: "first" }, "First"))))),
    async () => {
      const dialogOpen = () => page.locator("#dialog[open]").count()
      await page.locator("#open").click()
      await page.waitForFunction(() => document.activeElement.id === "first")
      await page.keyboard.press("Escape")
      await menuGone("menu")
      eq(await dialogOpen(), 1, "the dialog stays")
      eq(await focused(), "open")
      await page.keyboard.press("Escape")
      await page.locator("#dialog[open]").waitFor({ state: "detached" })
    })
  })

  await test("Escape in a submenu closes a popover open inside it first, then every menu", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/popover/popover.jsx"], ({ h, kit, log }) => () => {
      const more = (id) =>
        h(kit.Popover, { key: id }, h(kit.PopoverTrigger, { id: `${id}-open` }, "More"),
          h(kit.PopoverContent, { id, "aria-label": "More" }, "Text"))
      const sub = (id, ...rest) =>
        h(kit.DropdownMenuSub, { key: id }, h(kit.DropdownMenuSubTrigger, { id }, id),
          h(kit.DropdownMenuSubContent, { id: `${id}-menu` }, h(kit.DropdownMenuItem, { id: `${id}-item` }, "Item"), ...rest))
      return h(kit.DropdownMenu, { onOpenChange: (open) => log.push(open) },
        h(kit.DropdownMenuTrigger, { id: "open", onMouseDown: (event) => event.preventDefault() }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" }, sub("on", more("on-more"), sub("deep", more("deep-more")))))
    }, async ({ at, log }) => {
      const menus = () => page.locator('#probe [role="menu"]:popover-open').count()
      for (const [path, depth] of [[["on"], 2], [["on", "deep"], 3]]) {
        const inner = `${path.at(-1)}-more`
        await at("#open").click()
        await page.waitForSelector("#menu:popover-open")
        for (const id of path) {
          await at(`#${id}`).focus()
          await page.keyboard.press("Enter")
          await page.waitForFunction((id) => document.activeElement.id === id, `${id}-item`)
        }
        await at(`#${inner}-open`).focus()
        await page.keyboard.press("Enter")
        await page.waitForSelector(`#${inner}:popover-open`)
        await page.keyboard.press("Escape")
        await menuGone(inner)
        eq(await menus(), depth, `${inner}: every menu stays`)
        eq(await focused(), `${inner}-open`, `${inner}: and so does focus`)
        await page.keyboard.press("Escape")
        await menuGone("menu")
        for (const id of path) await menuGone(`${id}-menu`)
        eq(await menus(), 0, `${inner}: the next one closes them all`)
        eq(await focused(), "open", `${inner}: and focuses the trigger`)
      }
      eq(await log(), "[true,false,true,false]", "one report each way")
    })
  })

  await test("Escape that ends an IME composition in a submenu leaves every menu open", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h("input", { id: "filter" }))))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForSelector("#sub-menu:popover-open")
      await at("#filter").focus()
      const escape = (init) =>
        at("#filter").evaluate((el, init) => {
          el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }))
        }, init)
      for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
        await escape(composing)
        await page.evaluate(() => new Promise(requestAnimationFrame))
        eq(await shown("#menu"), 1)
        eq(await shown("#sub-menu"), 1)
        eq(await focused(), "filter")
      }
      await escape({})
      await menuGone("menu")
      eq(await shown("#sub-menu"), 0, "counter-check: a plain one closes both")
      eq(await focused(), "open")
    })
  }, { unsupported: { webkit: "it light-dismisses a popover on any Escape, a composing one included" } })

  await test("Escape in a submenu inside a dialog closes the menus and never reaches the dialog", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/dialog/dialog.jsx"], ({ h, kit, log }) => () =>
      h(kit.Dialog, { defaultOpen: true },
        h(kit.DialogContent, { id: "dialog", "aria-label": "Edit", onKeyDown: (event) => log.push(event.key) },
          h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
            h(kit.DropdownMenuContent, { id: "menu" },
              h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
                h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"))))))),
    async ({ log }) => {
      const dialogOpen = () => page.locator("#dialog[open]").count()
      await page.locator("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await page.locator("#sub").focus()
      await page.keyboard.press("ArrowRight")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.keyboard.press("Escape")
      await menuGone("menu")
      await menuGone("sub-menu")
      eq(await dialogOpen(), 1, "the dialog stays")
      eq(await focused(), "open")
      eq(await log(), "[]", "and hears nothing")
      await page.keyboard.press("Escape")
      await page.locator("#dialog[open]").waitFor({ state: "detached" })
      eq(await log(), '["Escape"]', "counter-check: the next one is the dialog's")
    })
  })

  await test("Escape in a field a submenu portals elsewhere leaves focus in it", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "lib/portal.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"),
              h(kit.Portal, null, h("input", { id: "far" })))))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.locator("#far").evaluate((el) => el.focus())
      await page.keyboard.press("Escape")
      await menuGone("sub-menu")
      eq(await focused(), "far")
    })
  })

  await test("a menu whose owner refuses to close stays open through Escape in a submenu", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], ({ React, h, kit, log }) => () => {
      const [open, setOpen] = React.useState(false)
      return h(kit.DropdownMenu, { open, onOpenChange: (next) => { log.push(next); if (next) setOpen(true) } },
        h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item")))))
    }, async ({ at, log }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.keyboard.press("Escape")
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await at("#open").getAttribute("aria-expanded"), "true", "precondition: the owner still holds it open")
      eq(await shown("#menu"), 1, "so the menu is still shown")
      eq(await shown("#sub-menu"), 1, "and so is its submenu")
      eq(await log(), "[true,false]", "the owner was asked once")
    })
  })

  await test("Escape in a dialog open inside a submenu closes only the dialog", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"),
              h(kit.Dialog, null, h(kit.DialogTrigger, { id: "ask" }, "Ask"),
                h(kit.DialogContent, { id: "dialog", "aria-label": "Ask" }, h("input", { id: "answer" }))))))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await at("#ask").focus()
      await page.keyboard.press("Enter")
      await page.waitForSelector("#dialog[open]")
      eq(await shown("#sub-menu"), 1, "precondition: the dialog opens over its menus")
      await at("#answer").focus()
      await page.keyboard.press("Escape")
      await page.locator("#dialog[open]").waitFor({ state: "detached" })
      eq([await shown("#menu"), await shown("#sub-menu")].join(), "1,1", "the menus stay")
      await at("#item").focus()
      await page.keyboard.press("Escape")
      await menuGone("menu")
      eq(await shown("#sub-menu"), 0, "the next one closes both")
      eq(await focused(), "open")
    })
  }, { unsupported: { webkit: "one Escape closes a modal dialog and the top popover along with it" } })

  await test("Escape in a select open inside a menu or a submenu closes only the select", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/select/select.jsx"], ({ h, kit }) => () => {
      const pick = (id) =>
        h(kit.Select, { key: id, defaultValue: "a" },
          h(kit.SelectTrigger, { id, "aria-label": id }, h(kit.SelectValue)),
          h(kit.SelectContent, { id: `${id}-list` }, h(kit.SelectItem, { value: "a" }, "A")))
      return h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" }, pick("near"),
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"), pick("deep")))))
    }, async ({ at }) => {
      const backOut = async (id) => {
        await at(`#${id}`).focus()
        await page.keyboard.press("Enter")
        await page.waitForSelector(`#${id}-list:popover-open`)
        await page.keyboard.press("Escape")
        await menuGone(`${id}-list`)
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        return [await shown("#menu"), await shown("#sub-menu"), await focused()].join()
      }
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      eq(await backOut("deep"), "1,1,deep")
      await page.keyboard.press("Escape")
      await menuGone("menu")
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      eq(await backOut("near"), "1,0,near")
    })
  })

  await test("Escape in a popover inside a submenu leaves the dialog around the menu open", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/dialog/dialog.jsx", "ui/popover/popover.jsx"], ({ h, kit }) => () =>
      h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { id: "dialog", "aria-label": "Edit" },
        h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
          h(kit.DropdownMenuContent, { id: "menu" },
            h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
              h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"),
                h(kit.Popover, null, h(kit.PopoverTrigger, { id: "more" }, "More"),
                  h(kit.PopoverContent, { id: "inner", "aria-label": "More" }, "Text")))))))),
    async () => {
      await page.locator("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await page.locator("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.locator("#more").focus()
      await page.keyboard.press("Enter")
      await page.waitForSelector("#inner:popover-open")
      await page.keyboard.press("Escape")
      await menuGone("inner")
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq(await page.locator('#dialog[data-state="open"]').count(), 1)
      eq(await shown("#sub-menu"), 1, "and the submenu")
    })
  })

  await test("Escape closes every menu when a submenu keeps its keys from its ancestors", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx"], ({ h, kit }) => () =>
      h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" },
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu", onKeyDown: (event) => event.stopPropagation() },
              h(kit.DropdownMenuItem, { id: "item" }, "Item"))))),
    async ({ at }) => {
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await page.keyboard.press("Escape")
      await menuGone("sub-menu")
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      eq([await shown("#menu"), await shown("#sub-menu"), await focused()].join(), "0,0,open")
    })
  })

  await test("Escape in a field in a popover inside a menu or a submenu hands focus to the popover's trigger, or to the menu", async () => {
    await mount(["ui/dropdown-menu/dropdown-menu.jsx", "ui/popover/popover.jsx"], ({ h, kit }) => () => {
      const more = (id) =>
        h(kit.Popover, { key: id }, h(kit.PopoverTrigger, { id }, "More"),
          h(kit.PopoverContent, { id: `${id}-panel`, "aria-label": "More" }, h("input", { id: `${id}-field` })))
      return h(kit.DropdownMenu, null, h(kit.DropdownMenuTrigger, { id: "open" }, "Open"),
        h(kit.DropdownMenuContent, { id: "menu" }, more("near"),
          h(kit.DropdownMenuSub, null, h(kit.DropdownMenuSubTrigger, { id: "sub" }, "Sub"),
            h(kit.DropdownMenuSubContent, { id: "sub-menu" }, h(kit.DropdownMenuItem, { id: "item" }, "Item"), more("deep"),
              h("div", { id: "bare-panel", popover: "" }, h("input", { id: "bare-field" }))))))
    }, async ({ at }) => {
      const backOut = async (id) => {
        await at(`#${id}-field`).focus()
        eq(await focused(), `${id}-field`, "precondition: focus is inside the popover")
        await page.keyboard.press("Escape")
        await page.waitForFunction((id) => !document.getElementById(id).checkVisibility(), `${id}-panel`)
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        return [await shown("#menu"), await shown("#sub-menu"), await focused()].join()
      }
      const press = async (id) => {
        await at(`#${id}`).focus()
        await page.keyboard.press("Enter")
        await page.waitForSelector(`#${id}-panel:popover-open`)
      }
      await at("#open").click()
      await page.waitForSelector("#menu:popover-open")
      await press("near")
      eq(await backOut("near"), "1,0,near")
      await at("#sub").focus()
      await page.keyboard.press("Enter")
      await page.waitForFunction(() => document.activeElement.id === "item")
      await press("deep")
      eq(await backOut("deep"), "1,1,deep")
      await at("#bare-panel").evaluate((el) => el.showPopover())
      eq(await backOut("bare"), "1,1,sub-menu", "one no trigger names")
    })
  })
}

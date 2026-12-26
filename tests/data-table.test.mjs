import { readFileSync } from "node:fs"
import { join } from "node:path"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  // Park pointer at 0,0 — position carries over from previous test files.
  await page.mouse.move(0, 0)
  await page.goto(`${baseUrl}/#data-table`)

  const dt = page.locator('[data-pg="dt"]')
  await dt.waitFor()

  // Helpers
  const cellTexts = (colIndex) =>
    page.$$eval(
      '[data-pg="dt"] .table-body .table-row',
      (rows, ci) =>
        rows.map((r) => {
          const cells = r.querySelectorAll(".table-cell")
          return cells[ci]?.textContent?.trim() ?? ""
        }),
      colIndex
    )

  const selectionText = () =>
    page.locator('[data-pg="dt-selection"]').textContent()

  const pageInfo = () =>
    page.locator('[data-pg="dt-pager"] .data-table-page-info').textContent()

  // The text between the arrows, which is what a sighted reader gets.
  const pageTextIn = (root) => root.locator(".data-table-page-size").textContent()
  const pageText = (pager) => pageTextIn(page.locator(`[data-pg="${pager}"]`))

  const shownMenu = page.locator('.dropdown-menu[role="menu"]:popover-open')

  const openPageSizes = async (pager) => {
    await page.locator(`[data-pg="${pager}"] .data-table-page-size`).click()
    await shownMenu.waitFor()
  }

  const listPageSizes = async (pager) => {
    await openPageSizes(pager)
    const items = await shownMenu.getByRole("menuitemradio").evaluateAll((els) =>
      els.map((el) => ({ size: el.textContent.trim(), checked: el.getAttribute("aria-checked") === "true" }))
    )
    await page.keyboard.press("Escape")
    await shownMenu.waitFor({ state: "hidden" })
    return { sizes: items.map((i) => i.size).join(","), checked: items.filter((i) => i.checked).map((i) => i.size).join(",") }
  }

  const pickPageSize = async (pager, size) => {
    await openPageSizes(pager)
    await shownMenu.getByRole("menuitemradio", { name: String(size), exact: true }).click()
    await shownMenu.waitFor({ state: "hidden" })
  }

  // ── Sorting ────────────────────────────────────────────────────────

  await test("sort toggle on email changes row order + aria-sort", async () => {
    // Click email header sort button
    const emailSortBtn = dt.locator(".data-table-sort-btn").first()
    await emailSortBtn.click()

    // aria-sort on the <th>
    const th = dt.locator('.table-head[aria-sort]')
    eq(await th.getAttribute("aria-sort"), "ascending", "aria-sort=ascending after first click")

    // Emails should be ascending
    const emails = await cellTexts(2) // col 0=select, 1=status, 2=email
    const sorted = [...emails].sort((a, b) => a.localeCompare(b))
    eq(emails.join(","), sorted.join(","), "emails sorted ascending")

    // Click again -> descending
    await emailSortBtn.click()
    eq(
      await th.getAttribute("aria-sort"),
      "descending",
      "aria-sort=descending after second click"
    )
    const emails2 = await cellTexts(2)
    const sortedDesc = [...emails2].sort((a, b) => b.localeCompare(a))
    eq(emails2.join(","), sortedDesc.join(","), "emails sorted descending")

    // Click again toggles back to ascending (the button uses toggleSorting(getIsSorted() === "asc"))
    await emailSortBtn.click()
    eq(
      await th.getAttribute("aria-sort"),
      "ascending",
      "aria-sort back to ascending"
    )
  })

  await test("sort toggle on amount sorts numerically", async () => {
    // Click amount sort button (second sort button)
    const amountSortBtn = dt.locator(".data-table-sort-btn").nth(1)
    await amountSortBtn.click()

    const amounts = await cellTexts(3)
    // Parse currency strings to numbers
    const nums = amounts.map((s) => parseFloat(s.replace(/[$,]/g, "")))
    const sorted = [...nums].sort((a, b) => a - b)
    eq(nums.join(","), sorted.join(","), "amounts sorted ascending")

    // Clear sort: click email header to move sort away from amount
    const emailSortBtn = dt.locator(".data-table-sort-btn").first()
    await emailSortBtn.click()
    // Then click email again to cycle past it, resetting to ascending on email
    // Just leave email sorted for now; the important thing is amount sort worked
  })

  // Reset sort state: click email sort to get a clean state
  // Actually let's just keep going — the filter test doesn't depend on sort order.

  // ── Filtering ──────────────────────────────────────────────────────

  await test("filter narrows visible rows", async () => {
    const filterInput = page.locator('[data-pg="dt-filter"]')
    await filterInput.fill("alice")

    // Wait for re-render
    await page.waitForTimeout(50)

    const emails = await cellTexts(2)
    eq(emails.length, 1, "filter to 'alice' shows 1 row")
    eq(
      emails[0].toLowerCase().includes("alice"),
      true,
      "visible email contains 'alice'"
    )

    // Filter for gmail — matches only example@gmail.com
    await filterInput.fill("gmail")
    await page.waitForTimeout(50)
    const emails2 = await cellTexts(2)
    eq(emails2.length, 1, "filter to 'gmail' shows 1 row")
    eq(emails2[0], "example@gmail.com", "the match is example@gmail.com")

    // Clear filter
    await filterInput.fill("")
    await page.waitForTimeout(50)
    const emails3 = await cellTexts(2)
    eq(emails3.length, 10, "clearing filter restores 10 rows per page")
  })

  // ── Column visibility ──────────────────────────────────────────────

  await test("column visibility toggle hides a column", async () => {
    // Open the Columns dropdown
    const colsBtn = page.locator('[data-pg="dt-columns-btn"]')
    await colsBtn.click()

    // Wait for the dropdown to appear
    await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')

    // Find the "status" checkbox item and uncheck it
    const statusItem = page.locator(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitemcheckbox"]',
      { hasText: "status" }
    )
    await statusItem.click()

    // The menu should close; wait a tick
    await page.waitForTimeout(100)

    // Status column should be gone — header count reduced
    const headerTexts = await page.$$eval(
      '[data-pg="dt"] .table-head',
      (ths) => ths.map((th) => th.textContent.trim())
    )
    eq(
      headerTexts.some((h) => h.toLowerCase() === "status"),
      false,
      "status header is hidden"
    )

    // Re-enable: open dropdown again and click status
    await colsBtn.click()
    await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')
    const statusItem2 = page.locator(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitemcheckbox"]',
      { hasText: "status" }
    )
    await statusItem2.click()
    await page.waitForTimeout(100)

    const headerTexts2 = await page.$$eval(
      '[data-pg="dt"] .table-head',
      (ths) => ths.map((th) => th.textContent.trim())
    )
    eq(
      headerTexts2.some((h) => h.toLowerCase().includes("status")),
      true,
      "status header is back"
    )
  })

  // ── Row selection ──────────────────────────────────────────────────

  await test("header checkbox selects all, shows indeterminate on partial", async () => {
    // Make sure no sort confusion — reset filter
    const filterInput = page.locator('[data-pg="dt-filter"]')
    await filterInput.fill("")
    await page.waitForTimeout(50)

    // Click the first row's checkbox (row checkbox is in the first cell)
    const firstRowCheckbox = dt
      .locator(".table-body .table-row")
      .first()
      .locator(".checkbox")
    await firstRowCheckbox.click()

    // Header checkbox should be indeterminate
    const headerCheckbox = dt
      .locator(".table-header .checkbox")
    eq(
      await headerCheckbox.getAttribute("aria-checked"),
      "mixed",
      "header checkbox is mixed (indeterminate) with one row selected"
    )

    // Selection count should show 1
    const selText = await selectionText()
    eq(selText.startsWith("1 of"), true, "selection count shows 1")

    // Click header checkbox to select all
    await headerCheckbox.click()
    eq(
      await headerCheckbox.getAttribute("aria-checked"),
      "true",
      "header checkbox is checked after select-all"
    )

    // All page rows should be selected
    const sel2 = await selectionText()
    eq(sel2.startsWith("10 of"), true, "10 rows selected on page")

    // Click header again to deselect all
    await headerCheckbox.click()
    eq(
      await headerCheckbox.getAttribute("aria-checked"),
      "false",
      "header checkbox unchecked after deselect-all"
    )
    const sel3 = await selectionText()
    eq(sel3.startsWith("0 of"), true, "0 rows selected")
  })

  await test("selection count text updates correctly", async () => {
    // Select two rows
    const rows = dt.locator(".table-body .table-row")
    await rows.nth(0).locator(".checkbox").click()
    await rows.nth(1).locator(".checkbox").click()

    const text = await selectionText()
    eq(text, "2 of 20 row(s) selected.", "selection count is 2 of 20")

    // Deselect both
    await rows.nth(0).locator(".checkbox").click()
    await rows.nth(1).locator(".checkbox").click()

    const text2 = await selectionText()
    eq(text2, "0 of 20 row(s) selected.", "selection count is 0 of 20")
  })

  // ── Pagination ─────────────────────────────────────────────────────

  await test("pagination next/prev with page-size math", async () => {
    // Default: 10 per page, 20 items => 2 pages
    eq(await pageInfo(), "Page 1 of 2", "starts on page 1 of 2")
    eq(await pageText("dt-pager"), "1 / 2 · 10 rows", "the same page and the size, between the arrows")

    // Previous should be disabled
    eq(
      await page.locator('[data-pg="dt-pager"] [aria-label="Previous page"]').isDisabled(),
      true,
      "prev disabled on first page"
    )

    // Click next
    await page.locator('[data-pg="dt-pager"] [aria-label="Next page"]').click()
    eq(await pageInfo(), "Page 2 of 2", "moved to page 2")
    eq(
      await page.locator('[data-pg="dt-pager"] [aria-label="Next page"]').isDisabled(),
      true,
      "next disabled on last page"
    )

    // Click prev
    await page.locator('[data-pg="dt-pager"] [aria-label="Previous page"]').click()
    eq(await pageInfo(), "Page 1 of 2", "back to page 1")

    // Change page size to 5 => 4 pages
    await pickPageSize("dt-pager", 5)
    eq(await pageInfo(), "Page 1 of 4", "5 per page = 4 pages")

    // Navigate to last page
    await page.locator('[data-pg="dt-pager"] [aria-label="Next page"]').click()
    await page.locator('[data-pg="dt-pager"] [aria-label="Next page"]').click()
    await page.locator('[data-pg="dt-pager"] [aria-label="Next page"]').click()
    eq(await pageInfo(), "Page 4 of 4", "on last page")
    eq(await pageText("dt-pager"), "4 / 4 · 5 rows", "the text between the arrows follows")

    const rowCount = await dt.locator(".table-body .table-row").count()
    eq(rowCount, 5, "last page has 5 rows")

    // Reset to 10 per page
    await pickPageSize("dt-pager", 10)
    eq(await pageInfo(), "Page 1 of 2", "reset to 10 per page")
  })

  await test("pager controls carry accessible names, and the page text opens a menu named Rows per page", async () => {
    const pager = page.locator('[data-pg="dt-pager"]')
    const names = await pager
      .locator("button")
      .evaluateAll((els) => els.map((b) => b.getAttribute("aria-label")))
    eq(names.join("|"), "Previous page|Page 1 / 2 · 10 rows per page|Next page", "buttons are named, no first/last by default")
    await openPageSizes("dt-pager")
    eq(await shownMenu.getAttribute("aria-label"), "Rows per page", "the menu's name")
    await page.keyboard.press("Escape")
    await shownMenu.waitFor({ state: "hidden" })
    eq(
      await pager.locator(".data-table-page-info").getAttribute("aria-live"),
      "polite",
      "page text is announced"
    )
  })

  await test("page-size change from a later page returns to page 1", async () => {
    const pager = page.locator('[data-pg="dt-pager"]')
    await pickPageSize("dt-pager", 5)
    await pager.getByLabel("Next page").click()
    await pager.getByLabel("Next page").click()
    eq(await pageInfo(), "Page 3 of 4", "moved two pages in")
    await pickPageSize("dt-pager", 10)
    // Keeping the top row (row 10) in view would land on page 2 of 2.
    eq(await pageInfo(), "Page 1 of 2", "size change resets the index")
  })

  await test("picking the page size already in use keeps the page", async () => {
    const pager = page.locator('[data-pg="dt-pager"]')
    await pager.getByLabel("Next page").click()
    eq(await pageInfo(), "Page 2 of 2", "precondition: on page 2")
    try {
      await pickPageSize("dt-pager", 10)
      eq(await pageInfo(), "Page 2 of 2", "the size did not change, so the page holds")
    } finally {
      const previous = pager.getByLabel("Previous page")
      if (await previous.isEnabled()) await previous.click()
    }
  })

  await test("page-size menu lists exactly the offered sizes and follows the table", async () => {
    await page.locator('[data-pg="dt-demo-pager"]').waitFor()
    const before = await listPageSizes("dt-demo-pager")
    eq(before.sizes, "3,5,8", "the offered sizes, nothing added")
    eq(before.checked, "3", "the menu checks the size the table pages by")
    await pickPageSize("dt-demo-pager", 5)
    eq((await listPageSizes("dt-demo-pager")).checked, "5", "the check follows the table")
    await pickPageSize("dt-demo-pager", 3)
  })

  await test("an unlisted current page size is added to the menu until another is picked", async () => {
    await page.locator('[data-pg="dt-unlisted-pager"]').waitFor()
    const before = await listPageSizes("dt-unlisted-pager")
    eq(before.sizes, "3,4,5,8", "4 joins the listed sizes, in order")
    eq(before.checked, "4", "the menu checks the size the table pages by")
    await pickPageSize("dt-unlisted-pager", 5)
    eq((await listPageSizes("dt-unlisted-pager")).sizes, "3,5,8", "the offered sizes return once another is picked")
  })

  await test("a forced-colors focus rule reaches every control in the pager", async () => {
    // The focus ring is a box-shadow, which forced colors drop. The outline
    // that replaces it needs a rule whose selector matches the control.
    const reached = await page.locator('[data-pg="dt-pager"] button').evaluateAll((els) => {
      const selectors = []
      const walk = (rules, inForcedColors) => {
        for (const rule of rules) {
          if (rule.cssRules && rule.media) {
            walk(rule.cssRules, inForcedColors || rule.media.mediaText.includes("forced-colors"))
          } else if (rule.selectorText && inForcedColors && rule.style.outlineStyle === "solid") {
            selectors.push(...rule.selectorText.split(",").map((x) => x.trim()))
          }
        }
      }
      for (const sheet of document.styleSheets) {
        try { walk(sheet.cssRules, false) } catch { /* cross-origin sheet */ }
      }
      const focus = selectors.filter((sel) => sel.endsWith(":focus-visible") && sel !== ":focus-visible")
      return els.map((el) => focus.some((sel) => el.matches(sel.replace(/:focus-visible$/, ""))))
    })
    eq(reached.join(","), "true,true,true", "previous, rows per page and next")
  })

  await test("pager arrows flip under dir=rtl and not under ltr", async () => {
    const pager = page.locator('[data-pg="dt-demo-pager"]')
    const scale = () =>
      pager
        .getByLabel("Next page")
        .locator("svg")
        .evaluate((el) => getComputedStyle(el).scale)
    eq(await scale(), "none", "ltr arrows are not mirrored")
    await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
    try {
      eq(await scale(), "-1 1", "rtl arrows are mirrored")
    } finally {
      await page.evaluate(() => document.documentElement.removeAttribute("dir"))
    }
  })

  await test("first/last buttons jump to the ends and disable there", async () => {
    const pager = page.locator('[data-pg="dt-demo-pager"]')
    const info = () => pager.locator(".data-table-page-info").textContent()
    await pager.waitFor()
    const total = Number((await info()).match(/of (\d+)/)[1])
    eq(await pager.getByLabel("First page").isDisabled(), true, "first disabled on page 1")
    eq(await pager.getByLabel("Last page").isDisabled(), false, "last enabled on page 1")
    await pager.getByLabel("Last page").click()
    eq(await info(), `Page ${total} of ${total}`, "last jumps to the final page")
    eq(await pager.getByLabel("Last page").isDisabled(), true, "last disabled at the end")
    eq(await pager.getByLabel("Next page").isDisabled(), true, "next disabled at the end")
    await pager.getByLabel("First page").click()
    eq(await info(), `Page 1 of ${total}`, "first returns to page 1")
  })

  // ── Row actions ────────────────────────────────────────────────────

  await test("row actions menu opens", async () => {
    // Click the first row's actions button
    const actionsTrigger = dt
      .locator(".table-body .table-row")
      .first()
      .locator(".data-table-actions-trigger")
    await actionsTrigger.click()

    // Wait for menu
    const menu = await page.waitForSelector(
      '.dropdown-menu[role="menu"]:popover-open'
    )
    eq(!!menu, true, "actions menu opened")

    // Check menu items
    const items = await page.$$eval(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitem"]',
      (els) => els.map((el) => el.textContent.trim())
    )
    eq(items.includes("Copy payment ID"), true, "has Copy payment ID")
    eq(items.includes("View customer"), true, "has View customer")
    eq(items.includes("View payment details"), true, "has View payment details")

    // Close menu by pressing Escape
    await page.keyboard.press("Escape")
    await page.waitForTimeout(100)
  })

  // ── DataTableRowActions ────────────────────────────────────────────

  const ra = page.locator('[data-pg="dt-row-actions"]')
  const raTrigger = (name) => ra.getByRole("button", { name: `Actions for ${name}`, exact: true })
  const raSelection = () => page.locator('[data-pg="dt-row-actions-selection"]').textContent()
  const raOutput = () => page.locator('[data-pg="dt-row-actions-output"]').textContent()
  const openMenu = ".data-table-row-actions-content:popover-open"
  // The toggle event syncs React a task after the popover hides, so a key
  // pressed before aria-expanded flips would toggle a stale open state.
  const menuClosed = () =>
    page.waitForFunction(
      (sel) => !document.querySelector(sel) && !document.querySelector('.data-table-actions-trigger[aria-expanded="true"]'),
      openMenu
    )

  await test("row actions: each row's trigger is named for its row and the demo passes axe", async () => {
    const names = await ra.locator(".table-body .data-table-actions-trigger").evaluateAll((els) =>
      els.map((el) => ({
        label: el.getAttribute("aria-label"),
        part: el.classList.contains("data-table-row-actions"),
        iconHidden: el.querySelector("svg").getAttribute("aria-hidden"),
        text: el.textContent.trim(),
      }))
    )
    eq(
      names.map((n) => n.label).join(" | "),
      "Actions for Alice Chen | Actions for Bob Kim | Actions for Carol Diaz | Actions for Dan Okafor",
      "one distinct name per row"
    )
    eq(names.every((n) => n.part && n.iconHidden === "true" && n.text === ""), true, "part class, hidden glyph, no text")

    const payments = await dt.locator(".table-body .data-table-actions-trigger").evaluateAll((els) =>
      els.map((el) => el.getAttribute("aria-label"))
    )
    eq(payments.every((name) => /^Actions for payment [0-9a-z]{8}$/.test(name)), true, `payments rows are named per payment: ${payments.join(", ")}`)
    eq(new Set(payments).size, payments.length, "no two payment triggers share a name")

    await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
    const violations = await page.evaluate(async () => {
      const results = await window.axe.run(document.querySelector('[data-pg="dt-row-actions"]'))
      return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)
    })
    eq(violations.join("\n"), "", "axe reports no violations on the demo")
  })

  for (const key of ["Enter", "Space"]) {
    await test(`row actions: ${key} opens the menu on its first item, Escape returns focus to that row's trigger`, async () => {
      await raTrigger("Bob Kim").focus()
      await page.keyboard.press(key)
      await page.waitForSelector(openMenu)
      const opened = await page.evaluate((sel) => {
        const menu = document.querySelector(sel)
        return {
          focusedText: document.activeElement.textContent.trim(),
          focusInMenu: menu.contains(document.activeElement),
          expanded: document.querySelector('[aria-label="Actions for Bob Kim"]').getAttribute("aria-expanded"),
        }
      }, openMenu)
      eq(opened.focusedText, "Edit", "first item focused")
      eq(opened.focusInMenu, true, "focus is inside the open menu")
      eq(opened.expanded, "true", "the trigger reports expanded")

      await page.keyboard.press("Escape")
      await menuClosed()
      eq(
        await page.evaluate(() => document.activeElement.getAttribute("aria-label")),
        "Actions for Bob Kim",
        "focus back on the same row's trigger"
      )
      eq(await raTrigger("Bob Kim").getAttribute("aria-expanded"), "false", "collapsed again")
    })
  }

  await test("row actions: an item's onSelect gets the row it was opened from", async () => {
    eq(await raOutput(), "No action yet.", "precondition: nothing has run")
    await raTrigger("Carol Diaz").click()
    await page.locator(openMenu).getByRole("menuitem", { name: "Duplicate" }).click()
    await menuClosed()
    eq(await raOutput(), "Duplicate: Carol Diaz", "pointer: the clicked row's data")

    await raTrigger("Alice Chen").focus()
    await page.keyboard.press("Enter")
    await page.waitForSelector(openMenu)
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")
    await menuClosed()
    eq(await raOutput(), "Archive: Alice Chen", "keyboard: the focused row's data")
  })

  await test("row actions: the trigger and its menu leave a row's click handler alone", async () => {
    // Precondition: the demo's rows toggle selection on click, so a click that
    // escaped the trigger would show up in the count.
    eq(await raSelection(), "0 of 4 row(s) selected.", "nothing selected")
    const danRow = ra.locator(".table-body .table-row", { hasText: "Dan Okafor" })
    const danCell = danRow.getByRole("cell", { name: "Dan Okafor", exact: true })
    await danCell.click()
    eq(await raSelection(), "1 of 4 row(s) selected.", "a click on the row selects it")
    await danCell.click()
    eq(await raSelection(), "0 of 4 row(s) selected.", "and again deselects it")

    await raTrigger("Dan Okafor").click()
    await page.waitForSelector(openMenu)
    eq(await raSelection(), "0 of 4 row(s) selected.", "opening the menu selects nothing")
    await page.locator(openMenu).getByRole("menuitem", { name: "Edit" }).click()
    await menuClosed()
    eq(await raOutput(), "Edit: Dan Okafor", "the item ran")
    eq(await raSelection(), "0 of 4 row(s) selected.", "choosing an item selects nothing")
  })

  await test("row actions: the menu lines up with the trigger's inline end in LTR and RTL", async () => {
    const measure = async (pg) => {
      const trigger = page.locator(`[data-pg="${pg}"] .table-body .data-table-actions-trigger`).first()
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      await page.waitForSelector(openMenu)
      // The entry scale skews getBoundingClientRect until it finishes.
      await page.waitForFunction((sel) => document.querySelector(sel).getAnimations().length === 0, openMenu)
      const box = await page.evaluate(
        ({ pg, sel }) => {
          const t = document.querySelector(`[data-pg="${pg}"] .table-body .data-table-actions-trigger`).getBoundingClientRect()
          const m = document.querySelector(sel).getBoundingClientRect()
          return { tLeft: t.left, tRight: t.right, mLeft: m.left, mRight: m.right }
        },
        { pg, sel: openMenu }
      )
      await page.keyboard.press("Escape")
      await menuClosed()
      return box
    }
    const ltr = await measure("dt-row-actions")
    near(ltr.mRight, ltr.tRight, 1, "ltr: menu's right edge on the trigger's")
    eq(ltr.mLeft < ltr.tLeft - 20, true, `ltr: menu extends leftward (${ltr.mLeft} vs ${ltr.tLeft})`)

    const rtl = await measure("dt-row-actions-rtl")
    near(rtl.mLeft, rtl.tLeft, 1, "rtl: menu's left edge on the trigger's")
    eq(rtl.mRight > rtl.tRight + 20, true, `rtl: menu extends rightward (${rtl.mRight} vs ${rtl.tRight})`)
  })

  await test("row actions: the trigger overhangs the cell padding instead of making the row taller", async () => {
    const rows = await dt.locator(".table-body .table-row").first().evaluate((row) => {
      const trigger = row.querySelector(".data-table-actions-trigger")
      const cell = trigger.closest(".table-cell")
      const lineHeight = parseFloat(getComputedStyle(cell).lineHeight)
      const triggerBox = trigger.getBoundingClientRect()
      const cellBox = cell.getBoundingClientRect()
      const withTrigger = row.getBoundingClientRect().height
      trigger.style.display = "none"
      const withoutTrigger = row.getBoundingClientRect().height
      trigger.style.display = ""
      return {
        lineHeight,
        triggerHeight: triggerBox.height,
        triggerWidth: triggerBox.width,
        insideCell: triggerBox.top >= cellBox.top && triggerBox.bottom <= cellBox.bottom,
        withTrigger,
        withoutTrigger,
      }
    })
    // Precondition: the target is taller than a text line, so it would grow
    // the row if its layout box were not shrunk.
    eq(rows.triggerHeight > rows.lineHeight, true, `trigger ${rows.triggerHeight}px vs line ${rows.lineHeight}px`)
    eq(rows.triggerWidth, rows.triggerHeight, "square target")
    eq(rows.insideCell, true, "the overhang stays inside the cell")
    eq(rows.withTrigger, rows.withoutTrigger, "row height unchanged by the trigger")
  })

  // ── Global filter ──────────────────────────────────────────────────

  await test("global filter matches across columns", async () => {
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    await globalInput.fill("pending")
    await page.waitForTimeout(50)

    const statuses = await cellTexts(1) // col 0=select, 1=status
    eq(statuses.every((s) => s.toLowerCase() === "pending"), true, "all rows are pending")
    eq(statuses.length, 5, "5 pending rows")

    // Search by email substring
    await globalInput.fill("alice")
    await page.waitForTimeout(50)
    const emails = await cellTexts(2)
    eq(emails.length, 1, "global filter finds alice")
    eq(emails[0], "alice@example.com", "matched alice email")

    await globalInput.fill("")
    await page.waitForTimeout(50)
  })

  // ── Search-match highlighting ──────────────────────────────────────

  await test("highlight: global filter paints matches in the table body", async () => {
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    await globalInput.fill("alice")
    await page.waitForTimeout(100)

    const info = await page.evaluate(() => {
      const hl = CSS.highlights?.get("vanillin-table-search")
      if (!hl) return { count: 0, allInBody: false, texts: [] }
      const ranges = [...hl]
      const body = document.querySelector('[data-pg="dt"] .table-body')
      return {
        count: ranges.length,
        allInBody: ranges.every((r) => body.contains(r.startContainer)),
        texts: ranges.map((r) => r.toString()),
      }
    })
    eq(info.count > 0, true, `ranges registered: ${info.count}`)
    eq(info.allInBody, true, "every range is inside the table body")
    eq(
      info.texts.every((t) => t.toLowerCase() === "alice"),
      true,
      `ranges cover the query only: ${info.texts.join("|")}`
    )
  })

  await test("highlight: does not paint header text", async () => {
    // "Email" is a column title; the ref is on TableBody, so the header
    // must stay unpainted even when the query matches it.
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    await globalInput.fill("email")
    await page.waitForTimeout(100)

    const inHeader = await page.evaluate(() => {
      const hl = CSS.highlights?.get("vanillin-table-search")
      if (!hl) return false
      const header = document.querySelector('[data-pg="dt"] .table-header')
      return [...hl].some((r) => header.contains(r.startContainer))
    })
    eq(inHeader, false, "no header ranges")
  })

  await test("highlight: clearing the filter clears the registration", async () => {
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    await globalInput.fill("")
    await page.waitForTimeout(100)
    const has = await page.evaluate(
      () => CSS.highlights?.has("vanillin-table-search") ?? false
    )
    eq(has, false, "highlight deleted on empty query")
  })

  await test("highlight: registry name is the table's own, not ui/command's", async () => {
    // ui/command registers `vanillin-search`; CSS.highlights is one global
    // registry, so a shared name would let the faceted filter's Command
    // blank the table's paint.
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    await globalInput.fill("alice")
    await page.waitForTimeout(100)
    const names = await page.evaluate(() => ({
      table: CSS.highlights?.has("vanillin-table-search") ?? false,
      shared: CSS.highlights?.has("vanillin-search") ?? false,
    }))
    eq(names.table, true, "table paints under its own name")
    eq(names.shared, false, "table does not register under ui/command's name")
    await globalInput.fill("")
    await page.waitForTimeout(50)
  })

  await test("global + column filters AND together", async () => {
    const globalInput = page.locator('[data-pg="dt-global-filter"]')
    const emailInput = page.locator('[data-pg="dt-filter"]')

    // Global: "example.com" matches all 20 rows
    await globalInput.fill("example.com")
    await page.waitForTimeout(50)
    // Column: "alice" narrows to 1
    await emailInput.fill("alice")
    await page.waitForTimeout(50)

    const emails = await cellTexts(2)
    eq(emails.length, 1, "AND of global + column filter gives 1 row")
    eq(emails[0], "alice@example.com", "alice row survives both filters")

    await globalInput.fill("")
    await emailInput.fill("")
    await page.waitForTimeout(50)
  })

  // ── Toolbar layout ────────────────────────────────────────────────

  await test("toolbar: both filters share one row with the facet trigger, at its height", async () => {
    const m = await dt.evaluate((root) => {
      const rect = (el) => el.getBoundingClientRect()
      const row = root.querySelector(".data-table-toolbar-filters")
      const inputs = [...row.querySelectorAll(".data-table-filter")]
      const trigger = row.querySelector(".data-table-facet-trigger")
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const gap = parseFloat(getComputedStyle(row).columnGap)
      const cap = parseFloat(getComputedStyle(inputs[0]).maxInlineSize)
      return {
        rowWidth: rect(row).width,
        cappedNeed: inputs.length * cap + rect(trigger).width + gap * inputs.length,
        cap,
        widths: inputs.map((el) => rect(el).width),
        tops: [...inputs, trigger].map((el) => Math.round(rect(el).top)),
        heights: [...inputs, trigger].map((el) => Math.round(rect(el).height)),
        smButtonHeight: 2 * rem,
      }
    })
    // Precondition: at their 16rem cap the two inputs plus the trigger do not
    // fit the row, so a single row is only possible because they shrink.
    eq(m.cappedNeed > m.rowWidth, true, `capped inputs would not fit (${m.cappedNeed} > ${m.rowWidth})`)
    eq(m.widths.every((w) => w < m.cap), true, `inputs shrank below the cap: ${m.widths}`)
    eq(new Set(m.tops).size, 1, `one row (tops ${m.tops})`)
    eq(new Set(m.heights).size, 1, `equal heights (${m.heights})`)
    eq(m.heights[0], m.smButtonHeight, "controls are 2rem, the sm button height")
  })

  // ── Faceted filter ─────────────────────────────────────────────────

  await test("faceted counts reflect other filters, not own selection", async () => {
    // Open the status facet
    const facetBtn = dt.locator(".data-table-facet-trigger")
    await facetBtn.click()
    await page.waitForTimeout(100)

    // Read initial counts — should sum to 20 (all rows)
    const countEls = page.locator(".data-table-facet-count")
    const initialCounts = await countEls.allTextContents()
    const initialSum = initialCounts.reduce((s, c) => s + Number(c), 0)
    eq(initialSum, 20, "facet counts sum to total rows before any filter")

    // Select "pending" — counts must NOT collapse; they should still
    // reflect rows passing everything except the status filter
    const pendingItem = page.locator('[role="option"]', { hasText: "pending" })
    await pendingItem.click()
    await page.waitForTimeout(100)

    const afterCounts = await countEls.allTextContents()
    const afterSum = afterCounts.reduce((s, c) => s + Number(c), 0)
    eq(afterSum, 20, "facet counts still sum to 20 after selecting pending")

    // Table should show only pending rows
    const statuses = await cellTexts(1)
    eq(statuses.every((s) => s.toLowerCase() === "pending"), true, "table shows only pending")

    // Clear
    const clearItem = page.locator(".data-table-facet-clear")
    await clearItem.click()
    await page.waitForTimeout(100)

    // Close popover
    await page.keyboard.press("Escape")
    await page.waitForTimeout(100)
  })

  await test("multi-value facet filter", async () => {
    const facetBtn = dt.locator(".data-table-facet-trigger")
    await facetBtn.click()
    await page.waitForTimeout(100)

    // Select "pending" and "failed"
    const pendingItem = page.locator('[role="option"]', { hasText: "pending" })
    await pendingItem.click()
    await page.waitForTimeout(50)
    const failedItem = page.locator('[role="option"]', { hasText: "failed" })
    await failedItem.click()
    await page.waitForTimeout(100)

    // Close popover
    await page.keyboard.press("Escape")
    await page.waitForTimeout(100)

    // Table should show pending + failed rows
    const statuses = await cellTexts(1)
    const validStatuses = statuses.every(
      (s) => s.toLowerCase() === "pending" || s.toLowerCase() === "failed"
    )
    eq(validStatuses, true, "table shows only pending and failed")
    eq(statuses.length, 9, "5 pending + 4 failed = 9 rows")

    // Clear: reopen, clear
    await facetBtn.click()
    await page.waitForTimeout(100)
    const clearItem = page.locator(".data-table-facet-clear")
    await clearItem.click()
    await page.waitForTimeout(100)
    await page.keyboard.press("Escape")
    await page.waitForTimeout(100)
  })

  await test("facet: opening focuses the search input so typing filters at once", async () => {
    const facetBtn = dt.locator(".data-table-facet-trigger")
    const before = await page.evaluate(
      () => document.activeElement?.classList.contains("command-input") ?? false
    )
    eq(before, false, "input is not focused before opening")

    await facetBtn.click()
    await page.waitForTimeout(150)
    const opened = await page.evaluate(() => {
      const pop = document.querySelector(".data-table-facet-content:popover-open")
      return {
        open: !!pop,
        inputFocused: !!pop && document.activeElement === pop.querySelector(".command-input"),
      }
    })
    eq(opened.open, true, "popover opened")
    eq(opened.inputFocused, true, "search input took focus")

    // No click into the input: keystrokes must already land there. The match
    // paints under ui/command's own registry (ISSUES I1 — closed, it works).
    await page.keyboard.type("pen")
    await page.waitForTimeout(150)
    const typed = await page.evaluate(() => {
      const pop = document.querySelector(".data-table-facet-content:popover-open")
      const ranges = CSS.highlights?.get("vanillin-search")
      return {
        value: pop.querySelector(".command-input").value,
        visible: [...pop.querySelectorAll('[role="option"]')]
          .filter((o) => !o.hidden)
          .map((o) => o.textContent.trim()),
        ranges: ranges ? [...ranges].map((r) => r.toString()) : [],
      }
    })
    eq(typed.value, "pen", "keystrokes reached the input")
    eq(typed.visible.join(","), "pending5,processing4", "list filtered by the query")
    eq(typed.ranges.join(","), "pen", "one highlight range over the contiguous match")

    await page.keyboard.press("Escape")
    await page.waitForTimeout(150)
    const closed = await page.evaluate(() => ({
      open: !!document.querySelector(".data-table-facet-content:popover-open"),
      onTrigger: document.activeElement?.classList.contains("data-table-facet-trigger") ?? false,
    }))
    eq(closed.open, false, "Escape closed the popover")
    eq(closed.onTrigger, true, "focus returned to the trigger")
  })

  await test("facet: Escape returns focus to the trigger when opening left focus on <body>", async () => {
    // Safari does not focus a clicked button, so the popover opens with
    // <body> focused. element.click() does the same in Chrome.
    await page.evaluate(() => {
      const root = document.querySelector('[data-pg="dt"]')
      const content = root.querySelector(".data-table-facet-content")
      content.addEventListener(
        "beforetoggle",
        () => { window.__facetFocusAtOpen = document.activeElement?.tagName },
        { once: true }
      )
      document.activeElement?.blur()
      root.querySelector(".data-table-facet-trigger").click()
    })
    await page.waitForFunction(() =>
      document.activeElement?.closest(".data-table-facet-content:popover-open")
    )
    eq(await page.evaluate(() => window.__facetFocusAtOpen), "BODY", "precondition: <body> held focus as it opened")

    await page.keyboard.press("Escape")
    await page.waitForTimeout(150)
    const closed = await page.evaluate(() => ({
      open: !!document.querySelector(".data-table-facet-content:popover-open"),
      onTrigger: document.activeElement?.classList.contains("data-table-facet-trigger") ?? false,
      onBody: document.activeElement === document.body,
    }))
    eq(closed.open, false, "Escape closed the popover")
    eq(closed.onBody, false, "focus did not drop to <body>")
    eq(closed.onTrigger, true, "focus returned to the trigger")
  })

  await test("facet: reopening starts with an empty query and the full list", async () => {
    // The content stays mounted between opens, so without a reset the last
    // query would greet the next open with a pre-filtered list.
    const facetBtn = dt.locator(".data-table-facet-trigger")
    const read = () =>
      page.evaluate(() => {
        const pop = document.querySelector(".data-table-facet-content:popover-open")
        return {
          value: pop.querySelector(".command-input").value,
          visible: [...pop.querySelectorAll('[role="option"]')].filter((o) => !o.hidden).length,
          painted: CSS.highlights?.has("vanillin-search") ?? false,
        }
      })

    await facetBtn.click()
    await page.waitForTimeout(150)
    await page.keyboard.type("pen")
    await page.waitForTimeout(150)
    const before = await read()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(150)
    await facetBtn.click()
    await page.waitForTimeout(150)
    const after = await read()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(100)

    eq(before.value, "pen", "precondition: a query was typed before closing")
    eq(before.visible, 2, "precondition: the query had narrowed the list")
    eq(before.painted, true, "precondition: the match was painted")
    eq(after.value, "", "query cleared on reopen")
    eq(after.visible, 4, "every status listed again")
    eq(after.painted, false, "stale highlight ranges released")
  })

  await test("facet: a search shows no separator, and clearing it brings the line back above Clear filters", async () => {
    await dt.locator(".data-table-facet-trigger").click()
    const pop = page.locator(".data-table-facet-content:popover-open")
    await pop.waitFor()
    // What paints in the list, top to bottom.
    const painted = () =>
      pop.locator(".command-list").evaluate((list) =>
        [...list.querySelectorAll('[role="option"], [role="separator"], .command-empty')]
          .filter((el) => el.getClientRects().length > 0)
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .map((el) => el.dataset.value ?? (el.role === "separator" ? "---" : el.textContent))
          .join(",")
      )
    const search = async (query, expected, message) => {
      await pop.locator(".command-input").fill(query)
      const deadline = Date.now() + 2000
      while ((await painted()) !== expected && Date.now() < deadline) await page.waitForTimeout(20)
      eq(await painted(), expected, message)
    }
    const all = "failed,pending,processing,success"

    await search("", all, "nothing selected: no separator")
    await search("pen", "pending,processing", "nothing selected: none in a search either")

    await pop.locator('[role="option"][data-value="pending"]').click()
    await pop.locator(".data-table-facet-clear").waitFor({ state: "attached" })
    await search("pen", "pending,processing", "a pick during a search adds no line")
    await search("", `${all},---,Clear filters`, "precondition: a selection puts the line above Clear filters")
    await search("pen", "pending,processing", "a search that matches options shows them alone")
    await search("clear", "Clear filters", "a search that matches Clear filters shows it alone")
    await search("zzz", "No results found.", "a search with no match shows the message alone")
    await search("", `${all},---,Clear filters`, "clearing the search brings the line back")

    await search("pen", "pending,processing", "precondition: closing on a search")
    await page.keyboard.press("Escape")
    await pop.waitFor({ state: "hidden" })
    await dt.locator(".data-table-facet-trigger").click()
    await pop.waitFor()
    eq(await painted(), `${all},---,Clear filters`, "reopening shows the full list and its line")

    await pop.locator(".data-table-facet-clear").click()
    await search("", all, "clearing the filter takes the line away")
    await page.keyboard.press("Escape")
    await pop.waitFor({ state: "hidden" })
  })

  // ── Multi-sort ─────────────────────────────────────────────────────

  await test("shift-click builds two-key sort and secondary orders ties", async () => {
    // Plain click email to make it the sole sort key (direction depends
    // on prior state — we only care that it becomes the primary)
    const emailSortBtn = dt.locator(".data-table-sort-btn").first()
    await emailSortBtn.click()
    await page.waitForTimeout(50)

    const emailTh = dt.locator(".table-head").nth(2) // select=0, status=1, email=2
    const emailDir = await emailTh.getAttribute("aria-sort")
    eq(emailDir !== null, true, "email th has aria-sort after plain click")

    // Shift-click amount to add secondary sort
    const amountSortBtn = dt.locator(".data-table-sort-btn").nth(1)
    await amountSortBtn.click({ modifiers: ["Shift"] })
    await page.waitForTimeout(50)

    // aria-sort stays on email (primary) only
    const amountTh = dt.locator(".table-head").nth(3)
    eq(await emailTh.getAttribute("aria-sort"), emailDir, "primary email keeps aria-sort")
    eq(await amountTh.getAttribute("aria-sort"), null, "secondary amount has no aria-sort")

    // Amount sort button should have an aria-label mentioning "sort 2"
    const amountLabel = await amountSortBtn.getAttribute("aria-label")
    eq(
      amountLabel != null && amountLabel.includes("sort 2"),
      true,
      "amount button aria-label mentions sort 2"
    )
  })

  await test("plain click resets multi-sort to single column", async () => {
    // Plain click amount — should reset to single sort on amount only
    const amountSortBtn = dt.locator(".data-table-sort-btn").nth(1)
    await amountSortBtn.click()
    await page.waitForTimeout(50)

    // aria-sort on amount, not email
    const emailTh = dt.locator(".table-head").nth(2)
    const amountTh = dt.locator(".table-head").nth(3)
    eq(await emailTh.getAttribute("aria-sort"), null, "email th no aria-sort after reset")
    eq(await amountTh.getAttribute("aria-sort") !== null, true, "amount th has aria-sort")

    // Email sort button should not have a secondary sort aria-label
    const emailSortBtn = dt.locator(".data-table-sort-btn").first()
    eq(await emailSortBtn.getAttribute("aria-label"), null, "email button has no aria-label")
  })

  // ── Column sizing ─────────────────────────────────────────────────

  const dtSized = page.locator('[data-pg="dt-sized"]')

  await test("un-sized table keeps table-layout auto", async () => {
    // The first demo table (dt) must NOT have table-layout: fixed
    const tableStyle = await dt.locator(".table").evaluate(
      (el) => getComputedStyle(el).tableLayout
    )
    eq(tableStyle, "auto", "original table has table-layout: auto")
  })

  await test("sized table uses table-layout fixed", async () => {
    await dtSized.waitFor()
    const tableStyle = await dtSized.locator(".table").evaluate(
      (el) => getComputedStyle(el).tableLayout
    )
    eq(tableStyle, "fixed", "sized table has table-layout: fixed")
  })

  await test("column without a cell renderer shows the accessor value", async () => {
    // The email column declares accessorKey only — flexRender's default cell.
    await dtSized.waitFor()
    const emails = await dtSized
      .locator(".table-body .table-row")
      .evaluateAll((rows) =>
        rows.map((r) => r.querySelectorAll(".table-cell")[3]?.textContent?.trim() ?? "")
      )
    eq(emails.length > 0, true, "sized table has rows")
    eq(emails.every((t) => t.includes("@")), true, `email cells render values: [${emails.join(",")}]`)
  })

  await test("drag resizer changes column width, survives re-sort", async () => {
    await dtSized.waitFor()
    const resizer = dtSized.locator(".data-table-resizer").first()

    // Read initial width from the CSS var
    const initialWidth = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-id"), 10)
    )

    // hover() scrolls into view and positions the mouse on the element
    await resizer.hover()
    const box = await resizer.boundingBox()
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(100)

    const afterWidth = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-id"), 10)
    )
    eq(afterWidth > initialWidth, true, `width grew from ${initialWidth} to ${afterWidth}`)

    // Sort the email column, then check width survived
    const emailSortBtn = dtSized.locator(".data-table-sort-btn").first()
    await emailSortBtn.click()
    await page.waitForTimeout(50)

    const afterSort = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-id"), 10)
    )
    eq(afterSort, afterWidth, "width survives re-sort")
  })

  await test("resize clamps to minSize and maxSize", async () => {
    await dtSized.waitFor()
    // Email column has minSize: 100. Drag its resizer far left.
    // select has enableResizing: false, so resizers: id(0), status(1), email(2), amount(3)
    const resizer = dtSized.locator(".data-table-resizer").nth(2) // email
    await resizer.hover()
    const box = await resizer.boundingBox()

    // Drag far left — should clamp to minSize 100
    await page.mouse.down()
    await page.mouse.move(box.x - 500, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(100)

    const clampedWidth = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-email"), 10)
    )
    eq(clampedWidth, 100, "email clamped to minSize 100")
  })

  await test("arrow-key resize and double-click reset", async () => {
    await dtSized.waitFor()
    // Focus the email resizer
    const resizer = dtSized.locator(".data-table-resizer").nth(2)
    await resizer.focus()

    // Read current size
    const before = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-email"), 10)
    )

    // Press ArrowRight twice = +16
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")
    await page.waitForTimeout(50)

    const after = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-email"), 10)
    )
    eq(after, before + 16, "ArrowRight twice adds 16px")

    // Double-click resets to column def size (260)
    await resizer.dblclick()
    await page.waitForTimeout(50)

    const reset = await dtSized.locator(".table").evaluate(
      (el) => parseInt(getComputedStyle(el).getPropertyValue("--dt-size-email"), 10)
    )
    eq(reset, 260, "double-click resets to column def size")
  })

  await test("narrowed column clips to an ellipsis instead of overlapping the next cell", async () => {
    await dtSized.waitFor()
    // Widen amount to its max first: while the columns still fit the 36rem
    // scroller, table-layout: fixed stretches them all and nothing is squeezed.
    const amountResizer = dtSized.locator(".data-table-resizer").nth(3)
    await amountResizer.focus()
    await page.keyboard.press("End")
    const idResizer = dtSized.locator(".data-table-resizer").nth(0)
    await idResizer.focus()
    await page.keyboard.press("Home")
    // Back to the start of the scrollport: hit-testing a cell that a previous
    // test scrolled out of view answers with the docs-site nav on top of it.
    await dtSized.locator(".scroll-area-viewport").evaluate((el) => { el.scrollLeft = 0 })
    await page.waitForTimeout(100)

    const probe = await dtSized.evaluate((root) => {
      const cells = [
        ...root.querySelector(".table-body .table-row").querySelectorAll(".table-cell"),
      ]
      const narrowed = cells[1] // id — an 8-char <code>, no spaces to wrap at
      const neighbour = cells[2]
      const style = getComputedStyle(narrowed)
      const box = neighbour.getBoundingClientRect()
      // Un-clipped, the id text reached ~34px past its own box; hit-test a
      // point just inside the neighbour, where those characters painted.
      const hit = document.elementFromPoint(box.left + 4, box.top + box.height / 2)
      return {
        scrollWidth: narrowed.scrollWidth,
        clientWidth: narrowed.clientWidth,
        overflowX: style.overflowX,
        textOverflow: style.textOverflow,
        whiteSpace: style.whiteSpace,
        hitFromNarrowed: narrowed.contains(hit),
        hitInNeighbour: neighbour.contains(hit),
        hitDesc: hit ? `${hit.tagName}.${hit.className}` : "null",
        neighbourBox: [Math.round(box.left), Math.round(box.top), Math.round(box.width)],
      }
    })

    // Restore before asserting — the pinning tests below drive this same demo,
    // and a failed assertion must not leave it at 40px/800px.
    await idResizer.dblclick()
    await amountResizer.dblclick()
    await page.waitForTimeout(50)

    eq(
      probe.scrollWidth > probe.clientWidth,
      true,
      `id cell content overflows its column (${probe.scrollWidth} > ${probe.clientWidth})`
    )
    eq(
      probe.hitFromNarrowed,
      false,
      `narrowed cell's text stops at its own box (hit ${probe.hitDesc})`
    )
    eq(
      probe.hitInNeighbour,
      true,
      `the next cell owns its own leading edge (hit ${probe.hitDesc} at ${probe.neighbourBox})`
    )
    eq(probe.whiteSpace, "nowrap", "text stays on one line, so it clips per character")
    eq(probe.overflowX, "hidden", "narrowed cell clips instead of painting outside")
    eq(probe.textOverflow, "ellipsis", "dropped characters are marked with an ellipsis")
  })

  await test("narrowed header clips its text instead of painting over the next header", async () => {
    await dtSized.waitFor()
    // Status at its 40px minimum. "Status" alone is ~40px wide under Linux font
    // metrics, so it may not overflow at all; a long label overflows 40px in
    // any font. React leaves the text node alone while the header string is
    // unchanged, so the swap holds until the finally block restores it.
    const longLabel = "Status of the payment"
    const statusResizer = dtSized.locator(".data-table-resizer").nth(1)
    await statusResizer.focus()
    await page.keyboard.press("Home")
    // Drop focus so the handle's focus paint is not in the pixel sample.
    await statusResizer.blur()
    await dtSized.locator(".scroll-area-viewport").evaluate((el) => { el.scrollLeft = 0 })
    await dtSized.locator(".table-header").scrollIntoViewIfNeeded()
    await page.waitForTimeout(100)

    // Measure inside try/finally: the pinning tests below drive this same demo,
    // and a throw here must not leave the column at 40px.
    const swapLabel = (from, to) =>
      dtSized.evaluate(
        (root, [from, to]) => {
          const head = root.querySelectorAll(".table-head")[2]
          const node = [...head.childNodes].find(
            (n) => n.nodeType === Node.TEXT_NODE && n.nodeValue === from
          )
          if (node) node.nodeValue = to
          return Boolean(node)
        },
        [from, to]
      )
    let swapped, restored, probe, ink
    try {
      swapped = await swapLabel("Status", longLabel)
      probe = await dtSized.evaluate((root) => {
        const heads = [...root.querySelectorAll(".table-head")]
        const narrowed = heads[2]
        const neighbour = heads[3]
        const style = getComputedStyle(narrowed)
        const box = (el) => {
          const b = el.getBoundingClientRect()
          return { x: b.x, y: b.y, width: b.width, height: b.height }
        }
        const text = document.createRange()
        text.selectNodeContents(narrowed)
        const label = document.createRange()
        label.selectNodeContents(neighbour.querySelector(".data-table-sort-btn"))
        return {
          clientWidth: narrowed.clientWidth,
          scrollWidth: narrowed.scrollWidth,
          textWidth: text.getBoundingClientRect().width,
          overflowX: style.overflowX,
          textOverflow: style.textOverflow,
          whiteSpace: style.whiteSpace,
          neighbour: box(neighbour),
          neighbourPadding: parseFloat(getComputedStyle(neighbour).paddingInlineStart),
          neighbourLabel: box(label),
        }
      })

      // Clipping is paint-only: layout still reports the full text box, and the
      // later header hit-tests on top of the earlier one's overflow either way.
      // So sample the pixels — the neighbour's leading padding must carry no
      // ink, while its own label (the same sampling) must.
      const png = (await page.screenshot()).toString("base64")
      ink = await page.evaluate(
        async ({ png, neighbour, neighbourPadding, neighbourLabel }) => {
          const img = new Image()
          img.src = `data:image/png;base64,${png}`
          await img.decode()
          const canvas = document.createElement("canvas")
          canvas.width = img.width
          canvas.height = img.height
          const ctx = canvas.getContext("2d", { willReadFrequently: true })
          ctx.drawImage(img, 0, 0)
          const scale = img.width / window.innerWidth
          const at = (x, y) => ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data
          const background = at(neighbour.x + 2, neighbour.y + 2)
          const deviation = (x0, x1, y0, y1) => {
            let strongest = 0
            for (let x = x0; x <= x1; x++)
              for (let y = y0; y <= y1; y++) {
                const pixel = at(x, y)
                for (const channel of [0, 1, 2])
                  strongest = Math.max(strongest, Math.abs(pixel[channel] - background[channel]))
              }
            return strongest
          }
          const y0 = neighbourLabel.y
          const y1 = neighbourLabel.y + neighbourLabel.height
          return {
            leadingPadding: deviation(neighbour.x + 1, neighbour.x + neighbourPadding - 2, y0, y1),
            ownLabel: deviation(neighbourLabel.x, neighbourLabel.x + neighbourLabel.width, y0, y1),
          }
        },
        { png, ...probe }
      )
    } finally {
      restored = await swapLabel(longLabel, "Status")
      await statusResizer.dblclick()
      await page.waitForTimeout(50)
    }

    eq(swapped, true, "the Status header's own text node took the long label")
    eq(restored, true, "the Status header got its own label back")
    eq(
      probe.textWidth > probe.clientWidth,
      true,
      `header text is wider than its column (${probe.textWidth} > ${probe.clientWidth})`
    )
    eq(
      probe.scrollWidth > probe.clientWidth,
      true,
      `header content overflows its box (${probe.scrollWidth} > ${probe.clientWidth})`
    )
    eq(ink.ownLabel > 40, true, `sampling sees the neighbour's own label (${ink.ownLabel})`)
    eq(ink.leadingPadding <= 8, true, `no ink in the neighbour's leading padding (${ink.leadingPadding})`)
    eq(probe.whiteSpace, "nowrap", "header text stays on one line, so it clips per character")
    eq(probe.overflowX, "hidden", "header clips instead of painting outside")
    eq(probe.textOverflow, "ellipsis", "dropped characters are marked with an ellipsis")
  })

  await test("scroller: a table that fits its viewport shows no horizontal overflow", async () => {
    await dtSized.waitFor()
    const viewport = dtSized.locator(".scroll-area-viewport")
    const measure = () =>
      viewport.evaluate((vp) => ({
        table: vp.querySelector(".table").getBoundingClientRect().width,
        client: vp.clientWidth,
        scroll: vp.scrollWidth,
        flagged: vp.closest(".data-table-scroller").hasAttribute("data-has-overflow-x"),
      }))
    const colsBtn = page.locator('[data-pg="dt-sized-columns-btn"]')
    const toggleStatus = async () => {
      await colsBtn.click()
      await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')
      await page
        .locator('.dropdown-menu[role="menu"]:popover-open [role="menuitemcheckbox"]', { hasText: "status" })
        .click()
      await page.waitForTimeout(200)
      if (await page.locator('.dropdown-menu[role="menu"]:popover-open').count()) {
        await page.keyboard.press("Escape")
        await page.waitForTimeout(100)
      }
    }

    // Counter-precondition: with every column visible the table is wider than
    // the viewport, and the scroll area says so.
    const wide = await measure()

    // Hide status: the remaining columns fit the viewport exactly.
    await toggleStatus()
    const fits = await measure()
    // The last header's handle sits inside its cell, so it is reachable and
    // no longer a source of scrollable overflow past the table.
    const handle = await dtSized.evaluate((root) => {
      const th = [...root.querySelectorAll(".table-head")].at(-1)
      const box = th.getBoundingClientRect()
      const hit = document.elementFromPoint(box.right - 2, box.top + box.height / 2)
      return hit === th.querySelector(".data-table-resizer")
    })
    await toggleStatus()
    const restored = await measure()

    eq(wide.table > wide.client, true, `all columns overflow the viewport (${wide.table} > ${wide.client})`)
    eq(wide.flagged, true, "overflow is flagged while the table is wider")
    eq(fits.table <= fits.client, true, `precondition: the table fits (${fits.table} <= ${fits.client})`)
    eq(fits.scroll, fits.client, `nothing left to scroll (${fits.scroll} vs ${fits.client})`)
    eq(fits.flagged, false, "no horizontal bar for a table that fits — the flag followed the column change")
    eq(handle, true, "last column's resizer is hit-testable at the header's end edge")
    eq(restored.flagged, true, "overflow flagged again once status is back")
  })

  // ── Column pinning ────────────────────────────────────────────────

  await test("pin left: column stays at inset-inline-start 0 after horizontal scroll", async () => {
    await dtSized.waitFor()
    // Pin the "id" column left via the Columns dropdown
    const colsBtn = page.locator('[data-pg="dt-sized-columns-btn"]')
    await colsBtn.click()
    await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')

    // Click the pin item for "id" (first click pins left)
    const pinItem = page.locator(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitem"]',
      { hasText: /^id:/ }
    )
    await pinItem.click()
    await page.waitForTimeout(100)

    // Close dropdown if still open
    await page.keyboard.press("Escape")
    await page.waitForTimeout(50)

    // The id header cell should have the pinned class
    const idTh = dtSized.locator(".table-head.data-table-pinned").first()
    await idTh.waitFor()

    // Scroll the scroll-area viewport (the scroller since DataTableScroller
    // took over from .table-container's overflow) to the right.
    const viewport = dtSized.locator(".data-table-scroller .scroll-area-viewport")
    const scrolled = await viewport.evaluate((el) => {
      el.scrollLeft = 200
      return el.scrollLeft
    })
    await page.waitForTimeout(50)
    // Guard: if the viewport were not the scroller this would stay 0 and
    // every assertion below would pass vacuously.
    eq(scrolled > 0, true, `viewport actually scrolled: ${scrolled}`)

    // The pinned column should still be at inset-inline-start: 0
    const insetStart = await idTh.evaluate(
      (el) => getComputedStyle(el).insetInlineStart
    )
    eq(insetStart, "0px", "pinned column stays at inset-inline-start: 0")

    // …and still painted at the viewport's start edge, not scrolled away.
    const delta = await viewport.evaluate((vp) => {
      const cell = vp.querySelector(".table-head.data-table-pinned")
      return Math.abs(cell.getBoundingClientRect().left - vp.getBoundingClientRect().left)
    })
    eq(delta <= 1, true, `pinned header sits at the viewport edge (${delta}px off)`)
  })

  await test("scroller: overlay scrollbar measures the same element as pinning", async () => {
    const root = dtSized.locator(".data-table-scroller")
    await root.waitFor()
    // ScrollArea sets data-has-overflow-x on the root once its viewport
    // overflows; the inner .table-container must not scroll at all.
    const state = await root.evaluate((el) => {
      const inner = el.querySelector(".table-container")
      inner.scrollLeft = 200
      return {
        overflowX: el.hasAttribute("data-has-overflow-x"),
        bar: !!el.querySelector('.scroll-area-scrollbar[data-orientation="horizontal"]'),
        innerOverflow: getComputedStyle(inner).overflowX,
        innerScrollLeft: inner.scrollLeft,
      }
    })
    eq(state.overflowX, true, "scroll area reports horizontal overflow")
    eq(state.bar, true, "horizontal overlay scrollbar is mounted")
    eq(state.innerOverflow, "visible", "ui/table's own overflow stands down")
    eq(state.innerScrollLeft, 0, "inner container does not scroll")
  })

  await test("pin left: header cell is sticky, not just relative", async () => {
    // `.data-table-sized .table-head { position: relative }` out-specifies
    // `.data-table-pinned`, so header pinning silently degraded to relative.
    const pos = await dtSized
      .locator(".table-head.data-table-pinned")
      .first()
      .evaluate((el) => getComputedStyle(el).position)
    eq(pos, "sticky", "pinned header cell is sticky")
  })

  await test("pinned cell background is opaque", async () => {
    // The id column is still pinned from the previous test
    const pinnedCell = dtSized.locator(
      ".table-body .table-row:first-child .data-table-pinned"
    ).first()
    await pinnedCell.waitFor()

    const bg = await pinnedCell.evaluate((el) => {
      const style = getComputedStyle(el)
      return style.backgroundColor
    })
    // Background must be opaque — no "/ 0" or "transparent" or alpha < 1
    const isOpaque =
      !bg.includes("transparent") &&
      !bg.includes("/ 0") &&
      !bg.match(/rgba?\([^)]+,\s*0\s*\)/)
    eq(isOpaque, true, `pinned cell bg is opaque: ${bg}`)
  })

  await test("pinned cell tracks row hover background", async () => {
    const row = dtSized.locator(".table-body .table-row").first()
    const pinnedCell = row.locator(".data-table-pinned").first()

    // Get background before hover
    const bgBefore = await pinnedCell.evaluate(
      (el) => getComputedStyle(el).backgroundColor
    )

    // Hover the row
    await row.hover()
    await page.waitForTimeout(100)

    const bgHover = await pinnedCell.evaluate(
      (el) => getComputedStyle(el).backgroundColor
    )
    eq(bgHover !== bgBefore, true, `bg changed on hover: ${bgBefore} → ${bgHover}`)

    // The hovered bg must still be opaque
    const isOpaque =
      !bgHover.includes("transparent") &&
      !bgHover.includes("/ 0") &&
      !bgHover.match(/rgba?\([^)]+,\s*0\s*\)/)
    eq(isOpaque, true, `hovered pinned bg is opaque: ${bgHover}`)

    // Move mouse away
    await page.mouse.move(0, 0)
    await page.waitForTimeout(50)
  })

  await test("pinned cell tracks row selection background", async () => {
    // Select the first row
    const checkbox = dtSized.locator(
      ".table-body .table-row:first-child .checkbox"
    ).first()
    await checkbox.click()
    await page.waitForTimeout(50)

    const pinnedCell = dtSized.locator(
      ".table-body .table-row:first-child .data-table-pinned"
    ).first()
    const bgSel = await pinnedCell.evaluate(
      (el) => getComputedStyle(el).backgroundColor
    )

    // Should not be the default var(--background); it should match --accent
    const bgDefault = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--background").trim()
    )
    eq(bgSel !== bgDefault, true, `selected pinned bg differs from default`)

    // Deselect
    await checkbox.click()
    await page.waitForTimeout(50)
  })

  await test("unpin restores normal cell", async () => {
    // Unpin the "id" column: click pin item again (left → right), then again (right → unpin)
    const colsBtn = page.locator('[data-pg="dt-sized-columns-btn"]')
    await colsBtn.click()
    await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')

    const pinItem = page.locator(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitem"]',
      { hasText: /^id:/ }
    )
    // Currently "pinned left" → click → "pinned right"
    await pinItem.click()
    await page.waitForTimeout(50)

    // Reopen
    await colsBtn.click()
    await page.waitForSelector('.dropdown-menu[role="menu"]:popover-open')
    const pinItem2 = page.locator(
      '.dropdown-menu[role="menu"]:popover-open [role="menuitem"]',
      { hasText: /^id:/ }
    )
    // Currently "pinned right" → click → "unpinned"
    await pinItem2.click()
    await page.waitForTimeout(100)
    await page.keyboard.press("Escape")
    await page.waitForTimeout(50)

    // No pinned cells should remain
    const pinnedCount = await dtSized.locator(".data-table-pinned").count()
    eq(pinnedCount, 0, "no pinned cells after unpin")
  })

  // ── Grouping ──────────────────────────────────────────────────────

  const dtGrouped = page.locator('[data-pg="dt-grouped"]')
  const groupedDataRows = dtGrouped.locator(
    ".table-body .table-row:not(.data-table-group-row)"
  )
  const groupedPageInfo = () =>
    page.locator('[data-pg="dt-grouped-pager"] .data-table-page-info').textContent()

  await test("grouping produces collapsed group rows in value order", async () => {
    await dtGrouped.waitFor()

    const groupRows = dtGrouped.locator(".data-table-group-row")
    eq(await groupRows.count(), 4, "4 status groups")
    eq(await groupedDataRows.count(), 0, "children hidden while collapsed")
    eq(
      await groupRows.first().getAttribute("data-depth"),
      "0",
      "top-level groups have depth 0"
    )

    const labels = await dtGrouped
      .locator(".data-table-group-label")
      .allTextContents()
    eq(
      labels.join(","),
      "failed,pending,processing,success",
      "groups ordered by value"
    )

    const counts = await dtGrouped
      .locator(".data-table-group-count")
      .allTextContents()
    eq(
      counts.reduce((s, c) => s + Number(c), 0),
      20,
      "leaf counts sum to all rows"
    )
  })

  await test("expand/collapse round-trips", async () => {
    const firstToggle = dtGrouped.locator(".data-table-group-toggle").first()
    eq(await firstToggle.getAttribute("aria-expanded"), "false", "starts collapsed")

    await firstToggle.click()
    await page.waitForTimeout(50)
    eq(await firstToggle.getAttribute("aria-expanded"), "true", "expanded after click")
    eq(await groupedDataRows.count(), 4, "failed group shows its 4 rows")

    await firstToggle.click()
    await page.waitForTimeout(50)
    eq(await firstToggle.getAttribute("aria-expanded"), "false", "collapsed again")
    eq(await groupedDataRows.count(), 0, "children hidden after collapse")
  })

  await test("nested grouping adds depth-1 group rows", async () => {
    await page.locator('[data-pg="dt-grouped-nested"]').click()
    await page.waitForTimeout(50)
    eq(
      await dtGrouped.locator(".data-table-group-row").count(),
      4,
      "still 4 collapsed top-level groups"
    )

    // Expand the first status group — its children are method group rows
    const firstToggle = dtGrouped.locator(".data-table-group-toggle").first()
    await firstToggle.click()
    await page.waitForTimeout(50)

    const depth1 = dtGrouped.locator('.data-table-group-row[data-depth="1"]')
    eq(await depth1.count(), 2, "failed splits into 2 method groups")
    eq(await groupedDataRows.count(), 0, "no data rows until a method group opens")

    // Expand the first method group — exactly its leaf rows appear
    const leafCount = Number(
      await depth1.first().locator(".data-table-group-count").textContent()
    )
    await depth1.first().locator(".data-table-group-toggle").click()
    await page.waitForTimeout(50)
    eq(await groupedDataRows.count(), leafCount, "method group reveals its leaves")

    // Restore: collapse the status group, back to single-level grouping
    await firstToggle.click()
    await page.waitForTimeout(50)
    await page.locator('[data-pg="dt-grouped-nested"]').click()
    await page.waitForTimeout(50)
    eq(
      await dtGrouped.locator(".data-table-group-row").count(),
      4,
      "back to 4 status groups"
    )
    eq(await groupedDataRows.count(), 0, "all collapsed after restore")
  })

  await test("sort applies within each group, not across the result", async () => {
    // Expand all (page size 30 shows the full flattened result)
    await page.locator('[data-pg="dt-grouped-expand-all"]').click()
    await page.waitForTimeout(50)
    eq(
      await dtGrouped.locator(".table-body .table-row").count(),
      24,
      "4 group rows + 20 data rows when all expanded"
    )

    await dtGrouped.locator(".data-table-sort-btn").first().click()
    await page.waitForTimeout(50)

    const rows = await page.$$eval(
      '[data-pg="dt-grouped"] .table-body .table-row',
      (els) =>
        els.map((el) => {
          const isGroup = el.classList.contains("data-table-group-row")
          const cell = el.querySelectorAll(".table-cell")[3]
          return {
            isGroup,
            amount: isGroup ? null : parseFloat(cell.textContent.replace(/[$,]/g, "")),
          }
        })
    )
    eq(rows.filter((r) => r.isGroup).length, 4, "group headers intact after sort")

    let withinGroupSorted = true
    let prev = -Infinity
    for (const r of rows) {
      if (r.isGroup) {
        prev = -Infinity
        continue
      }
      if (r.amount < prev) withinGroupSorted = false
      prev = r.amount
    }
    eq(withinGroupSorted, true, "amounts ascend within each group")

    const amounts = rows.filter((r) => !r.isGroup).map((r) => r.amount)
    const globallySorted = amounts.every((a, i) => i === 0 || a >= amounts[i - 1])
    eq(globallySorted, false, "sort does not run across group boundaries")
  })

  await test("pagination applies to the flattened result", async () => {
    // All expanded from the previous test: 24 flattened rows
    await pickPageSize("dt-grouped-pager", 10)
    await page.waitForTimeout(50)
    eq(await groupedPageInfo(), "Page 1 of 3", "24 flattened rows = 3 pages of 10")
    eq(await dtGrouped.locator(".table-body .table-row").count(), 10, "page 1 has 10 rows")

    await page.locator('[data-pg="dt-grouped-pager"] [aria-label="Next page"]').click()
    await page.locator('[data-pg="dt-grouped-pager"] [aria-label="Next page"]').click()
    await page.waitForTimeout(50)
    eq(await groupedPageInfo(), "Page 3 of 3", "on last page")
    eq(await dtGrouped.locator(".table-body .table-row").count(), 4, "last page has 4 rows")
    eq(
      await page.locator('[data-pg="dt-grouped-pager"] [aria-label="Next page"]').isDisabled(),
      true,
      "next disabled on last page"
    )

    // Restore: one page again, everything collapsed
    await pickPageSize("dt-grouped-pager", 30)
    await page.waitForTimeout(50)
    await page.locator('[data-pg="dt-grouped-expand-all"]').click()
    await page.waitForTimeout(50)
    eq(await groupedDataRows.count(), 0, "collapse-all hides data rows")
  })

  // ── Manual modes ──────────────────────────────────────────────────

  const dtManual = page.locator('[data-pg="dt-manual"]')
  const manualProducts = () =>
    page.$$eval('[data-pg="dt-manual"] .table-body .table-row', (rows) =>
      rows.map((r) => r.querySelectorAll(".table-cell")[1].textContent.trim())
    )
  const manualFires = () =>
    page.locator('[data-pg="dt-manual-fires"]').textContent()

  await test("manualSorting preserves data order; callback fires once per change", async () => {
    await dtManual.waitFor()
    const before = await manualProducts()
    eq(before.join(","), "Keyboard,Mouse,Headset,Cable,Dock", "initial data order")
    eq(await manualFires(), "onSortingChange fired 0 time(s).", "no fires yet")

    const sortBtn = dtManual.locator(".data-table-sort-btn")
    await sortBtn.click()
    await page.waitForTimeout(50)
    eq(
      await dtManual.locator(".table-head[aria-sort]").getAttribute("aria-sort"),
      "ascending",
      "sort indicator updates"
    )
    eq((await manualProducts()).join(","), before.join(","), "row order preserved")
    eq(await manualFires(), "onSortingChange fired 1 time(s).", "fired exactly once")

    await sortBtn.click()
    await page.waitForTimeout(50)
    eq(
      await dtManual.locator(".table-head[aria-sort]").getAttribute("aria-sort"),
      "descending",
      "indicator toggles to descending"
    )
    eq((await manualProducts()).join(","), before.join(","), "order still untouched")
    eq(await manualFires(), "onSortingChange fired 2 time(s).", "fired exactly twice")
  })

  // ── Server-side (manualPagination + manualSorting) ────────────────

  const dtServer = page.locator('[data-pg="dt-server"]')
  const serverPageInfo = () =>
    page.locator('[data-pg="dt-server-pager"] .data-table-page-info').textContent()
  const serverIdle = () =>
    page.waitForSelector('[data-pg="dt-server-status"][data-loading="false"]')
  const serverOrders = () =>
    page.$$eval('[data-pg="dt-server"] .table-body .table-row', (rows) =>
      rows.map((r) => r.querySelectorAll(".table-cell")[0].textContent.trim())
    )

  await test("manualPagination derives page count from rowCount", async () => {
    await dtServer.waitFor()
    await serverIdle()
    eq(await serverPageInfo(), "Page 1 of 50", "500 rows / 10 per page = 50 pages")
    eq((await serverOrders()).join(","), "1,2,3,4,5,6,7,8,9,10", "first server page")
  })

  await test("manual pager shows plain text when no sizes are offered and gates prev on page 1", async () => {
    const pager = page.locator('[data-pg="dt-server-pager"]')
    eq(await pager.locator("button.data-table-page-size").count(), 0, "no rows-per-page trigger")
    eq(await pageText("dt-server-pager"), "1 / 50 · 10 rows", "the page and size as text")
    eq(await pager.getByLabel("Previous page").isDisabled(), true, "prev disabled on page 1")
    eq(await pager.getByLabel("Next page").isDisabled(), false, "next enabled with 49 more pages")
  })

  await test("page change triggers a server re-fetch", async () => {
    await page.locator('[data-pg="dt-server-pager"] [aria-label="Next page"]').click()
    await page.waitForSelector('[data-pg="dt-server-status"][data-loading="true"]')
    await serverIdle()
    eq(await serverPageInfo(), "Page 2 of 50", "moved to page 2")
    eq(
      (await serverOrders()).join(","),
      "11,12,13,14,15,16,17,18,19,20",
      "second server page"
    )
  })

  await test("sort change re-fetches server-sorted data and resets to page 1", async () => {
    await dtServer.locator(".data-table-sort-btn").click()
    await page.waitForSelector('[data-pg="dt-server-status"][data-loading="true"]')
    await serverIdle()
    eq(await serverPageInfo(), "Page 1 of 50", "sorting resets to page 1")

    const amounts = await page.$$eval(
      '[data-pg="dt-server"] .table-body .table-row',
      (rows) =>
        rows.map((r) =>
          parseFloat(
            r.querySelectorAll(".table-cell")[2].textContent.replace(/[$,]/g, "")
          )
        )
    )
    const ascending = amounts.every((a, i) => i === 0 || a >= amounts[i - 1])
    eq(ascending, true, "server returned the sorted page")
  })

  // ── Narrow column ─────────────────────────────────────────────────

  await test("in a narrow column the toolbar wraps, and the pager stays one line while its leading text gives way", async () => {
    const measure = () =>
      dt.evaluate((root) => {
        const rect = (el) => el.getBoundingClientRect()
        const count = root.querySelector(".data-table-selection-count")
        const buttons = [...root.querySelectorAll(".data-table-page-nav button")]
        const middles = buttons.map((el) => rect(el).top + rect(el).height / 2)
        const range = document.createRange()
        range.selectNodeContents(count)
        return {
          sectionRight: Math.round(rect(root).right),
          paginationRight: Math.round(rect(root.querySelector(".data-table-pagination")).right),
          navRight: Math.round(rect(buttons.at(-1)).right),
          actionsRight: Math.round(rect(root.querySelector(".data-table-toolbar-actions")).right),
          toolbar: rect(root.querySelector(".data-table-toolbar")).height,
          controls: rect(root.querySelector(".data-table-page-nav")).width,
          rowSpread: Math.max(...middles) - Math.min(...middles),
          countLines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
        }
      })

    const original = page.viewportSize()
    const wide = await measure()
    await page.setViewportSize({ width: 320, height: original.height })
    await page.waitForTimeout(200)
    let narrow
    try {
      narrow = await measure()
    } finally {
      await page.setViewportSize(original)
      await page.waitForTimeout(100)
    }

    // Counter-precondition: with room, the leading text keeps one line.
    eq(wide.countLines, 1, `leading text on one line at ${original.width}px`)
    eq(narrow.countLines > 1, true, `the narrow column is too short for the text (${narrow.countLines} lines)`)
    eq(narrow.controls, wide.controls, "the controls gave up no width")
    eq(narrow.rowSpread < 1, true, `one row of page controls (spread ${narrow.rowSpread})`)
    eq(narrow.navRight <= narrow.paginationRight, true, `controls end inside the pager (${narrow.navRight} vs ${narrow.paginationRight})`)
    eq(
      narrow.paginationRight <= narrow.sectionRight,
      true,
      `pagination stays inside its section (${narrow.paginationRight} vs ${narrow.sectionRight})`
    )
    eq(narrow.toolbar > wide.toolbar, true, `the toolbar wrapped (${narrow.toolbar} vs ${wide.toolbar})`)
    eq(
      narrow.actionsRight <= narrow.sectionRight,
      true,
      `toolbar actions stay inside their section (${narrow.actionsRight} vs ${narrow.sectionRight})`
    )
  })

  // ── Icon toolbar ───────────────────────────────────────────────────

  const kit = (path) => `/@fs/${repoRoot.replace(/^\//, "")}${path}`

  const icons = page.locator('[data-pg="dt-icons"]')
  const searchIcon = icons.getByRole("button", { name: "Search contacts" })
  const searchField = icons.locator(".data-table-search-field")
  const searchInput = icons.getByRole("searchbox", { name: "Search contacts" })
  const iconRows = () => icons.locator("tbody tr")
  const focusName = () => page.evaluate(() => {
    const el = document.activeElement
    return el === document.body ? "body" : `${el.tagName} ${el.getAttribute("aria-label")}`
  })
  const closeSearch = async () => {
    if ((await searchField.count()) === 0) return
    if ((await searchInput.count()) > 0) await searchInput.fill("")
    await page.evaluate(() => document.activeElement?.blur())
    await searchField.waitFor({ state: "detached" })
  }
  // Two frames, so a MediaQueryList the page holds has refreshed in WebKit.
  const emulate = async (media) => {
    await page.emulateMedia(media)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  // Every frame of the field's box from `act` until it rests or goes.
  const sampleField = (pg, act) =>
    page.evaluate(async ({ pg, act }) => {
      const root = document.querySelector(`[data-pg="${pg}"]`)
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width } }
      // WebKit scrolls to a field focused off screen, which would read as every icon moving.
      root.scrollIntoView({ block: "center" })
      const button = box(root.querySelector(".data-table-search .data-table-tool"))
      const others = () => JSON.stringify([...root.querySelectorAll(".data-table-toolbar > :not(.data-table-search) .data-table-tool")].map(box))
      const before = others()
      if (act === "open") root.querySelector(".data-table-search .data-table-tool").click()
      else root.querySelector(".data-table-search input").blur()
      const frames = []
      let moved = false
      let still = 0
      while (still < 10) {
        await new Promise(requestAnimationFrame)
        const field = root.querySelector(".data-table-search-field")
        moved ||= others() !== before
        if (!field) break
        const frame = { ...box(field), opacity: Number(getComputedStyle(field).opacity) }
        still = frames.length && Math.abs(frames.at(-1).width - frame.width) < 0.01 && field.dataset.state === "open" && frame.opacity === 1 ? still + 1 : 0
        frames.push(frame)
      }
      return { button, frames, moved, mounted: !!root.querySelector(".data-table-search-field") }
    }, { pg, act })

  await test("icon search: a click opens it focused, typing filters from page 1, and it closes on blur once empty", async () => {
    await icons.waitFor()
    eq(await searchField.count(), 0, "precondition: no field before the click")
    eq(await searchIcon.getAttribute("aria-expanded"), "false")
    await icons.getByRole("button", { name: "Next page" }).click()
    eq(await pageTextIn(icons), "2 / 3 · 3 rows", "precondition: on page 2")

    await searchIcon.click()
    // Typed at once: the field holds focus by the time the click returns.
    await page.keyboard.type("carol")
    await page.waitForFunction(() => document.querySelectorAll('[data-pg="dt-icons"] tbody tr').length === 1)
    eq(await searchInput.inputValue(), "carol")
    eq((await iconRows().first().textContent()).startsWith("Carol Diaz"), true, "the matching row")
    eq(await pageTextIn(icons), "1 / 1 · 3 rows", "back on page 1")
    eq(await icons.locator(".data-table-search .data-table-tool").getAttribute("aria-expanded"), "true")

    await page.evaluate(() => document.activeElement.blur())
    await page.waitForTimeout(400)
    eq(await searchInput.isVisible(), true, "a field holding text stays through a blur")
    await searchInput.fill("")
    await page.evaluate(() => document.activeElement.blur())
    await searchField.waitFor({ state: "detached" })
    eq(await searchIcon.isVisible(), true, "the icon is back")
  })

  for (const { pg, dir } of [{ pg: "dt-icons", dir: "ltr" }, { pg: "dt-icons-rtl", dir: "rtl" }]) {
    await test(`icon search: ${dir}: the field grows out of the button toward the inline start, shrinks back the same way, and no icon moves`, async () => {
      await emulate({ reducedMotion: "no-preference" })
      // Slowed, so both runs cross many frames on a loaded machine.
      const slow = await page.addStyleTag({ content: ".data-table-search-field { --motion-medium: 600ms }" })
      try {
        const start = dir === "ltr" ? "left" : "right"
        const end = dir === "ltr" ? "right" : "left"
        const check = (run, name) => {
          const widths = run.frames.map((f) => f.width)
          const between = run.frames.filter((f) => f.width > run.button.width + 5 && f.width < 185)
          eq(between.length >= 3, true, `${name}: frames between the button's ${run.button.width}px and 192px: ${widths.map(Math.round)}`)
          eq(between.every((f) => f.opacity > 0.4 && f.opacity < 1), true, `${name}: fading, ${between.map((f) => f.opacity)}`)
          eq(run.frames.every((f) => Math.abs(f[end] - run.button[end]) < 0.6), true, `${name}: the end edge stays on the button's`)
          eq(run.moved, false, `${name}: the other icons held still`)
        }
        const opening = await sampleField(pg, "open")
        check(opening, "open")
        near(opening.frames.at(-1).width, 192, 0.5, "12rem when open")
        eq(Math.sign(opening.frames.at(-1)[start] - opening.button[start]), dir === "ltr" ? -1 : 1, "grown toward the inline start")

        const closing = await sampleField(pg, "close")
        check(closing, "close")
        eq(closing.mounted, false, "gone once closed")
      } finally {
        await slow.evaluate((el) => el.remove())
        await emulate({ reducedMotion: null })
      }
    })
  }

  await test("icon search: reopened partway through closing, one field settles open, and closed partway through opening, none is left", async () => {
    await emulate({ reducedMotion: "no-preference" })
    const slow = await page.addStyleTag({ content: ".data-table-search-field { --motion-medium: 2000ms }" })
    const width = () => searchField.evaluate((el) => el.getBoundingClientRect().width)
    const fullWidth = () => page.waitForFunction(() => document.querySelector('[data-pg="dt-icons"] .data-table-search-field')?.getBoundingClientRect().width > 191.9)
    try {
      await searchIcon.click()
      await fullWidth()
      await page.keyboard.press("Escape")
      await page.waitForTimeout(150)
      eq(await searchField.getAttribute("data-state"), "closed", "precondition: still closing")
      await page.keyboard.press("Enter")
      await fullWidth()
      await page.waitForTimeout(300)
      eq(await searchField.count(), 1, "one field")
      eq(await searchField.getAttribute("data-state"), "open")
      eq(await focusName(), "INPUT Search contacts")
      await page.keyboard.press("Escape")
      await searchField.waitFor({ state: "detached" })

      await page.keyboard.press("Enter")
      eq((await width()) < 191, true, "precondition: still opening")
      await page.keyboard.press("Escape")
      await searchField.waitFor({ state: "detached" })
      eq(await focusName(), "BUTTON Search contacts")
    } finally {
      await slow.evaluate((el) => el.remove())
      await emulate({ reducedMotion: null })
      await closeSearch()
    }
  })

  await test("icon search: Escape clears the text, a second Escape closes it and returns focus to the icon", async () => {
    await searchIcon.click()
    await page.keyboard.type("bob")
    await page.keyboard.press("Escape")
    eq(await searchInput.inputValue(), "", "cleared")
    eq(await searchField.getAttribute("data-state"), "open", "still open")
    eq(await focusName(), "INPUT Search contacts")
    await page.keyboard.press("Escape")
    await searchField.waitFor({ state: "detached" })
    eq(await focusName(), "BUTTON Search contacts")
    await closeSearch()
  })

  await test("icon search: the clear button shows only over text, and pressing it empties the field and keeps focus there", async () => {
    await searchIcon.click()
    const clear = icons.getByRole("button", { name: "Clear search" })
    eq(await clear.count(), 0, "none over an empty field")
    await page.keyboard.type("bob")
    await clear.click()
    await clear.waitFor({ state: "detached" })
    await page.waitForTimeout(400)
    eq(await searchInput.inputValue(), "")
    eq(await searchField.getAttribute("data-state"), "open", "the press did not close it")
    eq(await focusName(), "INPUT Search contacts")

    await page.keyboard.type("bob")
    await clear.focus()
    await page.keyboard.press("Escape")
    eq(await searchInput.inputValue(), "", "Escape on the clear button clears too")
    eq(await focusName(), "INPUT Search contacts")
    await closeSearch()
  })

  await test("icon search: with reduced motion it opens at full width and unmounts at once", async () => {
    await emulate({ reducedMotion: "reduce" })
    try {
      const opened = await sampleField("dt-icons", "open")
      near(opened.frames[0].width, 192, 0.5, "full width in the first frame")
      eq(opened.frames[0].opacity, 1)
      const closed = await sampleField("dt-icons", "close")
      eq(closed.frames.length <= 1, true, `${closed.frames.length} frames after closing`)
      eq(closed.mounted, false)
    } finally {
      await emulate({ reducedMotion: null })
    }
  })

  await test("icon search: text set from outside opens it without taking focus, clearing it closes it, a kept value stays, and Escape leaves a dialog open", async () => {
    const seen = await page.evaluate(async ({ tableUrl, dialogUrl }) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const h = React.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableSearch } = await import(tableUrl)
      const { Dialog, DialogContent, DialogTitle } = await import(dialogUrl)
      const host = document.createElement("div")
      host.id = "dt-search-probe"
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "dt-search-probe-" })
      const settle = () => new Promise((resolve) => setTimeout(resolve, 450))
      const state = () => host.querySelector(".data-table-search-field")?.dataset.state ?? "none"
      const out = {}

      root.render(h(DataTableSearch, { value: "", onValueChange() {} }))
      await settle()
      out.empty = state()
      root.render(h(DataTableSearch, { value: "api", onValueChange() {} }))
      await settle()
      out.set = state()
      out.focusTaken = host.contains(document.activeElement)
      const input = host.querySelector("input")
      input.focus()
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
      input.blur()
      await settle()
      out.kept = `${state()} ${host.querySelector("input")?.value}`
      root.render(h(DataTableSearch, { value: "", onValueChange() {} }))
      await settle()
      out.cleared = state()

      function InDialog() {
        const [query, setQuery] = React.useState("")
        return h(Dialog, { defaultOpen: true }, h(DialogContent, null, h(DialogTitle, null, "Probe"), h(DataTableSearch, { value: query, onValueChange: setQuery, label: "Probe search" })))
      }
      root.render(h(InDialog))
      await settle()
      window.__searchProbe = () => { root.unmount(); host.remove() }
      return out
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), dialogUrl: kit("ui/dialog/dialog.jsx") })
    try {
      eq(JSON.stringify(seen), JSON.stringify({ empty: "none", set: "open", focusTaken: false, kept: "open api", cleared: "none" }))
      const dialogs = page.locator("dialog[open]")
      await dialogs.getByRole("button", { name: "Probe search" }).click()
      await page.keyboard.type("x")
      await page.keyboard.press("Escape")
      await page.keyboard.press("Escape")
      await dialogs.locator(".data-table-search-field").waitFor({ state: "detached" })
      eq(await dialogs.count(), 1, "the dialog is open after the search took two Escapes")
      await page.keyboard.press("Escape")
      await dialogs.waitFor({ state: "detached" })
    } finally {
      await page.evaluate(() => window.__searchProbe())
    }
  })

  await test("icon search: a cramped empty search closes when a drag handle takes focus", async () => {
    await page.evaluate(async ({ tableUrl, dragUrl }) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const h = React.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableSearch } = await import(tableUrl)
      const { useDragResize } = await import(dragUrl)
      const host = document.createElement("div")
      host.id = "dt-drag-probe"
      document.querySelector("main").prepend(host)
      function Probe() {
        const [query, setQuery] = React.useState("")
        const { handleProps } = useDragResize({ defaultSize: 100, min: 50, max: 300 })
        return h("div", null,
          h("div", { className: "data-table-toolbar data-table-toolbar--icons", style: { inlineSize: "100px" } },
            h(DataTableSearch, { value: query, onValueChange: setQuery, label: "Probe search" })),
          h("div", { ...handleProps, id: "dt-drag-handle", "aria-label": "Resize", style: { inlineSize: "40px", blockSize: "40px", touchAction: "none" } }))
      }
      const root = createRoot(host, { identifierPrefix: "dt-drag-probe-" })
      root.render(h(Probe))
      window.__dragProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), dragUrl: kit("lib/use-drag-resize.js") })
    const probe = page.locator("#dt-drag-probe")
    try {
      await probe.getByRole("button", { name: "Probe search" }).click()
      await probe.locator(".data-table-search[data-cramped] input:focus").waitFor()
      const at = await probe.locator("#dt-drag-handle").evaluate((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" })
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
      await page.mouse.move(at.x, at.y)
      await page.mouse.down()
      await page.mouse.up()
      eq(await page.evaluate(() => document.activeElement.id), "dt-drag-handle", "precondition: the handle took focus")
      await probe.locator(".data-table-search-field").waitFor({ state: "detached", timeout: 3000 })
    } finally {
      await page.evaluate(() => window.__dragProbe())
    }
  })

  await test("icon search: a ref and an onChange passed to it reach the input", async () => {
    const seen = await page.evaluate(async (tableUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableSearch } = await import(tableUrl)
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "dt-ref-probe-" })
      const ref = { current: null }
      let heard = "nothing"
      try {
        root.render(h(DataTableSearch, { value: "x", onValueChange() {}, ref, onChange: (event) => { heard = event.target.value } }))
        await new Promise((resolve) => setTimeout(resolve, 100))
        const input = host.querySelector("input")
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "xy")
        input.dispatchEvent(new Event("input", { bubbles: true }))
        return { ref: ref.current?.tagName ?? "none", heard }
      } finally {
        root.unmount()
        host.remove()
      }
    }, kit("ui/data-table/data-table.jsx"))
    eq(JSON.stringify(seen), JSON.stringify({ ref: "INPUT", heard: "xy" }))
  })

  await test("icon search: with no value it keeps its own text, and defaultValue seeds it", async () => {
    await page.evaluate(async (tableUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableSearch } = await import(tableUrl)
      const host = document.createElement("div")
      host.id = "dt-uncontrolled-probe"
      document.querySelector("main").prepend(host)
      const heard = []
      const bar = "data-table-toolbar data-table-toolbar--icons"
      const root = createRoot(host, { identifierPrefix: "dt-uncontrolled-probe-" })
      root.render(h("div", null,
        h("div", { className: bar }, h(DataTableSearch, { label: "Probe search", onValueChange: (q) => heard.push(q) })),
        h("div", { className: bar }, h(DataTableSearch, { label: "Seeded search", defaultValue: "bob" }))))
      window.__uncontrolledProbe = { heard, done: () => { root.unmount(); host.remove() } }
    }, kit("ui/data-table/data-table.jsx"))
    const probe = page.locator("#dt-uncontrolled-probe")
    try {
      await probe.getByRole("button", { name: "Probe search" }).click()
      await page.keyboard.type("bob")
      eq(await probe.getByRole("searchbox", { name: "Probe search" }).inputValue(), "bob")
      await page.keyboard.press("Escape")
      eq(await probe.getByRole("searchbox", { name: "Probe search" }).inputValue(), "")
      eq(await page.evaluate(() => window.__uncontrolledProbe.heard.join(",")), "b,bo,bob,")
      const seeded = probe.getByRole("searchbox", { name: "Seeded search" })
      eq(await seeded.count(), 1, "defaultValue opens the field")
      eq(await seeded.inputValue(), "bob")
    } finally {
      await page.evaluate(() => window.__uncontrolledProbe.done())
    }
  })

  await test("icon search: disabled, its clear button changes nothing and its icon opens no field", async () => {
    await page.evaluate(async (tableUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableSearch } = await import(tableUrl)
      const host = document.createElement("div")
      host.id = "dt-disabled-probe"
      document.querySelector("main").prepend(host)
      const heard = []
      const bar = "data-table-toolbar data-table-toolbar--icons"
      const root = createRoot(host, { identifierPrefix: "dt-disabled-probe-" })
      const render = (disabled) => root.render(h("div", null,
        h("div", { className: bar, id: "dt-disabled-seeded" }, h(DataTableSearch, { label: "Seeded search", defaultValue: "bob", disabled: true, onValueChange: (q) => heard.push(q) })),
        h("div", { className: bar, id: "dt-disabled-empty" }, h(DataTableSearch, { label: "Empty search", disabled }))))
      render(true)
      window.__disabledProbe = { heard, render, done: () => { root.unmount(); host.remove() } }
    }, kit("ui/data-table/data-table.jsx"))
    try {
      const seeded = page.locator("#dt-disabled-seeded")
      await seeded.locator("input:disabled").waitFor()
      await seeded.locator(".data-table-search-clear").evaluate((el) => el.click())
      await page.waitForTimeout(450)
      eq(await page.evaluate(() => window.__disabledProbe.heard.length), 0, "a disabled search keeps its text")

      const empty = page.locator("#dt-disabled-empty")
      const field = empty.locator(".data-table-search-field")
      await empty.locator(".data-table-tool").evaluate((el) => el.click())
      await page.waitForTimeout(450)
      eq(await field.count(), 0, "no field opens")

      await page.evaluate(() => window.__disabledProbe.render(false))
      await empty.getByRole("button", { name: "Empty search" }).click()
      await field.waitFor()
      await page.evaluate(() => window.__disabledProbe.render(true))
      await field.waitFor({ state: "detached", timeout: 3000 })
    } finally {
      await page.evaluate(() => window.__disabledProbe.done())
    }
  })

  await test("icon filter: the picks are in its name and in a dot that forced colors keep, past two it counts them, and axe passes", async () => {
    await page.evaluate(async ({ tableUrl, hookUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableFacetedFilter } = await import(tableUrl)
      const { useDataTable } = await import(hookUrl)
      const host = document.createElement("div")
      host.id = "dt-filter-probe"
      host.style.padding = "2rem"
      document.querySelector("main").prepend(host)
      const data = ["Designer", "Engineer", "PM"].map((role) => ({ role }))
      const options = data.map(({ role }) => ({ value: role, label: role === "Designer" ? h("em", null, role) : role }))
      const columns = [{ accessorKey: "role", header: "Role" }]
      const Probe = () => h("div", { className: "data-table-toolbar data-table-toolbar--icons" },
        h(DataTableFacetedFilter, { column: useDataTable({ data, columns }).getColumn("role"), title: "Role", iconOnly: true, options }))
      const root = createRoot(host, { identifierPrefix: "dt-filter-probe-" })
      root.render(h(Probe))
      window.__filterProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), hookUrl: kit("lib/use-data-table.js") })
    const probe = page.locator("#dt-filter-probe")
    const trigger = probe.locator(".data-table-facet-trigger")
    try {
      await trigger.waitFor()
      const dot = trigger.locator(".data-table-facet-dot")
      const pick = async (...names) => {
        await trigger.click()
        for (const name of names) await probe.getByRole("option", { name }).click()
        await page.keyboard.press("Escape")
        await probe.locator(".data-table-facet-content:popover-open").waitFor({ state: "hidden" })
      }
      eq(await trigger.getAttribute("aria-label"), "Filter by Role")
      eq(await dot.count(), 0, "no dot while nothing is picked")
      await pick(/Designer/)
      eq(await trigger.getAttribute("aria-label"), "Filter by Role: Designer", "an element label is named by its value")
      const painted = () => dot.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        return { size: r.width, style: s.borderTopStyle, seen: s.borderTopColor !== getComputedStyle(document.body).backgroundColor }
      })
      eq(JSON.stringify(await painted()), JSON.stringify({ size: 8, style: "solid", seen: true }))
      await emulate({ forcedColors: "active" })
      try {
        eq(JSON.stringify(await painted()), JSON.stringify({ size: 8, style: "solid", seen: true }), "under forced colors")
      } finally {
        await emulate({ forcedColors: null })
      }
      await pick(/Engineer/, /PM/)
      eq(await trigger.getAttribute("aria-label"), "Filter by Role: 3 selected")
      await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
      const violations = await page.evaluate(async () =>
        (await window.axe.run(document.querySelector("#dt-filter-probe .data-table-tool-anchor"))).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)
      )
      eq(violations.join("\n"), "", "axe with picks")
      await trigger.click()
      await probe.getByRole("option", { name: "Clear filters" }).click()
      await page.keyboard.press("Escape")
      eq(await trigger.getAttribute("aria-label"), "Filter by Role")
    } finally {
      await page.evaluate(() => window.__filterProbe())
    }
  })

  await test("icon buttons: hover and keyboard focus show the name in a tooltip, a click puts it away, and a tap shows none", async () => {
    const button = icons.getByRole("button", { name: "Columns" })
    const shown = icons.locator(".tooltip:popover-open:visible")
    await page.mouse.move(0, 0)
    await button.hover()
    await shown.waitFor()
    eq(await shown.textContent(), "Columns")
    await button.click()
    await shownMenu.waitFor()
    eq(await shown.count(), 0, "after the click")
    await page.keyboard.press("Escape")
    await shownMenu.waitFor({ state: "hidden" })
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.activeElement?.blur())

    await searchIcon.focus()
    await page.keyboard.press("Tab")
    await shown.waitFor()
    eq(await shown.textContent(), "Columns", "after Tab from the search")
    await page.evaluate(() => document.activeElement.blur())
    await shown.waitFor({ state: "detached" })

    await page.mouse.click(1, 1)
    await button.evaluate((el) => {
      const touch = { bubbles: true, cancelable: true, pointerId: 9, pointerType: "touch", isPrimary: true }
      el.dispatchEvent(new PointerEvent("pointerover", touch))
      el.focus({ focusVisible: false })
    })
    await page.waitForTimeout(100)
    eq(await focusName(), "BUTTON Columns", "precondition: the tap focused the button")
    eq(await shown.count(), 0, "after a tap")
    await page.evaluate(() => document.activeElement.blur())
  })

  await test("icon buttons: a click inside the provider's delay keeps the tooltip away, and one named by aria-label shows that name", async () => {
    await page.evaluate(async ({ tableUrl, tooltipUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableToolButton } = await import(tableUrl)
      const { TooltipProvider } = await import(tooltipUrl)
      const host = document.createElement("div")
      host.id = "dt-delay-probe"
      host.style.padding = "4rem"
      document.querySelector("main").prepend(host)
      const root = createRoot(host, { identifierPrefix: "dt-delay-probe-" })
      root.render(h(TooltipProvider, { delayDuration: 500 },
        h(DataTableToolButton, { label: "Sort" }),
        h(DataTableToolButton, { "aria-label": "Group" }),
        h("span", { id: "dt-delay-name" }, "Pin"),
        h(DataTableToolButton, { "aria-labelledby": "dt-delay-name" })))
      window.__delayProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), tooltipUrl: kit("ui/tooltip/tooltip.jsx") })
    const probe = page.locator("#dt-delay-probe")
    const shown = probe.locator(".tooltip:popover-open:visible")
    try {
      const sort = probe.getByRole("button", { name: "Sort" })
      await page.mouse.move(0, 0)
      await sort.click()
      await page.waitForTimeout(900)
      eq(await shown.count(), 0, "tooltips open after the click")
      await page.mouse.move(0, 0)
      await page.waitForTimeout(400)
      await sort.hover()
      await shown.waitFor()
      eq(await shown.textContent(), "Sort", "the next hover shows it again")
      await probe.getByRole("button", { name: "Group" }).hover()
      await page.waitForFunction(() => document.querySelector("#dt-delay-probe .tooltip:popover-open")?.textContent === "Group")
      await probe.getByRole("button", { name: "Pin" }).hover()
      await page.waitForTimeout(900)
      eq((await shown.allTextContents()).join("|"), "", "no blank tooltip")
      eq(await shown.count(), 0)
    } finally {
      await page.mouse.move(0, 0)
      await page.evaluate(() => window.__delayProbe())
    }
  })

  await test("icon buttons: leaving one before its tooltip opened does not skip the next one's delay", async () => {
    await page.evaluate(async ({ tableUrl, tooltipUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableToolButton } = await import(tableUrl)
      const { TooltipProvider } = await import(tooltipUrl)
      const host = document.createElement("div")
      host.id = "dt-sweep-probe"
      host.style.padding = "4rem"
      document.querySelector("main").prepend(host)
      const root = createRoot(host, { identifierPrefix: "dt-sweep-probe-" })
      root.render(h(TooltipProvider, { delayDuration: 1000 },
        h(DataTableToolButton, { label: "One" }),
        h(DataTableToolButton, { label: "Two" })))
      window.__sweepProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), tooltipUrl: kit("ui/tooltip/tooltip.jsx") })
    const probe = page.locator("#dt-sweep-probe")
    const shown = probe.locator(".tooltip:popover-open:visible")
    try {
      await page.mouse.move(0, 0)
      await page.waitForTimeout(400)
      await probe.getByRole("button", { name: "One" }).hover()
      await page.waitForTimeout(100)
      eq(await shown.count(), 0, "precondition: the first tooltip has not opened")
      await probe.getByRole("button", { name: "Two" }).hover()
      await page.waitForTimeout(200)
      eq(await shown.count(), 0, "the second button waits out its own delay")
    } finally {
      await page.mouse.move(0, 0)
      await page.evaluate(() => window.__sweepProbe())
    }
  })

  await test("icon buttons: a blank or undefined aria-label leaves label as the name", async () => {
    const names = await page.evaluate(async (tableUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableToolButton } = await import(tableUrl)
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "dt-name-probe-" })
      try {
        root.render(h("div", null,
          h(DataTableToolButton, { label: "Sort", "aria-label": undefined }),
          h(DataTableToolButton, { label: "Sort", "aria-label": "" })))
        await new Promise((resolve) => setTimeout(resolve, 100))
        return [...host.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || "none").join(",")
      } finally {
        root.unmount()
        host.remove()
      }
    }, kit("ui/data-table/data-table.jsx"))
    eq(names, "Sort,Sort")
  })

  await test("icon search: leaving the window keeps an empty field open, and an Escape that ends a composition keeps the text", async () => {
    await searchIcon.click()
    await searchInput.evaluate((el) => el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })))
    await page.waitForTimeout(400)
    eq(await focusName(), "INPUT Search contacts", "precondition: the input is still the active element")
    eq(await searchField.getAttribute("data-state"), "open", "open after the window's blur")
    await page.keyboard.type("bob")
    await searchInput.evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true })))
    await page.waitForTimeout(100)
    eq(await searchInput.inputValue(), "bob", "the composing Escape left the text")
    await closeSearch()
  })

  await test("icon search: an Escape that ends a composition keeps the text when only keyCode 229 marks it", async () => {
    await searchIcon.click()
    try {
      await page.keyboard.type("bob")
      eq(await searchInput.inputValue(), "bob", "precondition: the field holds text")
      await searchInput.evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 229, bubbles: true, cancelable: true })))
      await page.waitForTimeout(100)
      eq(await searchInput.inputValue(), "bob", "the composing Escape left the text")
      await page.keyboard.press("Escape")
      eq(await searchInput.inputValue(), "", "a plain Escape clears it")
    } finally {
      await closeSearch()
    }
  })

  await test("icon buttons: they are square and at least 24px at the smallest control scale and density", async () => {
    const sizes = () => icons.locator(".data-table-tool").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height] }))
    eq((await sizes()).every(([w, h]) => w === 32 && h === 32), true, "2rem at the default scale")
    const style = await page.addStyleTag({ content: ":root { --control-scale: 0.5; --density-scale: 0.5 }" })
    try {
      const small = await sizes()
      eq(small.every(([w, h]) => w === 24 && h === 24), true, JSON.stringify(small))
    } finally {
      await style.evaluate((el) => el.remove())
    }
  })

  await test("icon toolbar: axe passes with text in the search, in light and dark", async () => {
    await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
    await searchIcon.click()
    await page.keyboard.type("e")
    try {
      for (const dark of [false, true]) {
        await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), dark)
        await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
        const violations = await page.evaluate(async () => {
          const results = await window.axe.run(document.querySelector('[data-pg="dt-icons"]'))
          return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)
        })
        eq(violations.join("\n"), "", dark ? "dark" : "light")
      }
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
      await closeSearch()
    }
  })

  await test("pager: a search with no match reads 1 / 1 with both ends disabled, and so does a caller's pageCount of 0", async () => {
    await searchIcon.click()
    await page.keyboard.type("zzzz")
    await icons.locator("tbody tr", { hasText: "No results." }).waitFor()
    const ends = (root) => root.locator(".data-table-page-nav .data-table-tool").evaluateAll((els) => els.map((el) => el.disabled).join(","))
    eq(await pageTextIn(icons), "1 / 1 · 3 rows")
    eq(await ends(icons), "true,true")
    await closeSearch()

    await page.evaluate(async ({ tableUrl, hookUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTablePagination } = await import(tableUrl)
      const { useDataTable } = await import(hookUrl)
      const host = document.createElement("div")
      host.id = "dt-pager-probe"
      document.body.appendChild(host)
      const data = []
      const columns = [{ accessorKey: "id", header: "Id" }]
      const Probe = () => h(DataTablePagination, { table: useDataTable({ data, columns, manualPagination: true, pageCount: 0, initialPageSize: 1 }) })
      const root = createRoot(host, { identifierPrefix: "dt-pager-probe-" })
      root.render(h(Probe))
      window.__pagerProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), hookUrl: kit("lib/use-data-table.js") })
    try {
      const probe = page.locator("#dt-pager-probe")
      await probe.locator(".data-table-page-size").waitFor()
      eq(await pageTextIn(probe), "1 / 1 · 1 row")
      eq(await probe.locator(".data-table-page-info").textContent(), "Page 1 of 1")
      eq(await ends(probe), "true,true")
    } finally {
      await page.evaluate(() => window.__pagerProbe())
    }
  })

  await test("icon filter: a picked blank value is in the button's name as well as its dot", async () => {
    await page.evaluate(async ({ tableUrl, hookUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableFacetedFilter } = await import(tableUrl)
      const { useDataTable } = await import(hookUrl)
      const host = document.createElement("div")
      host.id = "dt-blank-probe"
      document.querySelector("main").prepend(host)
      const data = [{ role: "" }, { role: "PM" }]
      const columns = [{ accessorKey: "role", header: "Role" }]
      const Probe = () => h("div", { className: "data-table-toolbar data-table-toolbar--icons" },
        h(DataTableFacetedFilter, { column: useDataTable({ data, columns }).getColumn("role"), title: "Role", iconOnly: true }))
      const root = createRoot(host, { identifierPrefix: "dt-blank-probe-" })
      root.render(h(Probe))
      window.__blankProbe = () => { root.unmount(); host.remove() }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), hookUrl: kit("lib/use-data-table.js") })
    const probe = page.locator("#dt-blank-probe")
    const trigger = probe.locator(".data-table-facet-trigger")
    try {
      await trigger.waitFor()
      eq(await trigger.getAttribute("aria-label"), "Filter by Role", "precondition: nothing picked")
      await trigger.click()
      await probe.getByRole("option").first().click()
      await trigger.locator(".data-table-facet-dot").waitFor()
      eq(await trigger.getAttribute("aria-label"), "Filter by Role: (blank)")
    } finally {
      await page.evaluate(() => window.__blankProbe())
    }
  })

  await test("icon toolbar: the filter's popover and the pager's menu line up with their trigger's inline end in LTR and RTL", async () => {
    await page.evaluate(async ({ tableUrl, hookUrl, dirUrl }) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableFacetedFilter, DataTablePagination } = await import(tableUrl)
      const { useDataTable } = await import(hookUrl)
      const { DirectionProvider } = await import(dirUrl)
      const host = document.createElement("div")
      host.id = "dt-align-probe"
      host.style.padding = "2rem"
      document.querySelector("main").prepend(host)
      host.scrollIntoView({ block: "start" })
      const data = [{ role: "Designer" }]
      const columns = [{ accessorKey: "role", header: "Role" }]
      const Probe = () => {
        const table = useDataTable({ data, columns })
        return h("div", null,
          h("div", { className: "data-table-toolbar data-table-toolbar--icons" }, h(DataTableFacetedFilter, { column: table.getColumn("role"), title: "Role", iconOnly: true })),
          h(DataTablePagination, { table }))
      }
      const root = createRoot(host, { identifierPrefix: "dt-align-probe-" })
      window.__alignProbe = {
        render: (dir) => root.render(h(DirectionProvider, { dir, key: dir }, h(Probe))),
        done: () => { root.unmount(); host.remove() },
      }
    }, { tableUrl: kit("ui/data-table/data-table.jsx"), hookUrl: kit("lib/use-data-table.js"), dirUrl: kit("lib/direction.jsx") })
    const probe = page.locator("#dt-align-probe")
    try {
      for (const dir of ["ltr", "rtl"]) {
        await page.evaluate((dir) => window.__alignProbe.render(dir), dir)
        for (const [trigger, layer] of [[".data-table-facet-trigger", ".data-table-facet-content"], [".data-table-page-size", ".dropdown-menu"]]) {
          await probe.locator(trigger).click()
          await probe.locator(`${layer}:popover-open`).waitFor()
          await page.waitForFunction((layer) => document.querySelector(`#dt-align-probe ${layer}`).getAnimations().length === 0, layer)
          const edges = await probe.evaluate((el, [trigger, layer]) => {
            const [t, l] = [trigger, layer].map((s) => el.querySelector(s).getBoundingClientRect())
            return { left: l.left - t.left, right: l.right - t.right }
          }, [trigger, layer])
          const [end, start] = dir === "ltr" ? ["right", "left"] : ["left", "right"]
          near(edges[end], 0, 1, `${dir} ${layer}: inline end edges`)
          eq(Math.abs(edges[start]) > 8, true, `${dir} ${layer}: precondition: wider than its trigger`)
          await page.keyboard.press("Escape")
          await probe.locator(`${layer}:popover-open`).waitFor({ state: "detached" })
        }
      }
    } finally {
      await page.evaluate(() => window.__alignProbe.done())
    }
  })

  await test("pager: with first and last buttons in a 200px column the arrows narrow, none under 24px, and nothing passes the edge", async () => {
    const pager = page.locator('[data-pg="dt-demo-pager"]')
    const measure = (width) => pager.evaluate((el, width) => {
      el.style.inlineSize = width
      const right = el.getBoundingClientRect().right
      const buttons = [...el.querySelectorAll(".data-table-page-nav button")].map((b) => b.getBoundingClientRect())
      el.style.inlineSize = ""
      return { widths: buttons.map((b) => b.width), tops: new Set(buttons.map((b) => b.top)).size, past: buttons.at(-1).right - right }
    }, width)
    const arrows = (m) => m.widths.filter((_, i) => i !== 2)
    eq(arrows(await measure("")).join(","), "32,32,32,32", "precondition: full size with room")
    const narrow = await measure("200px")
    eq(narrow.past < 0.6, true, `${narrow.past}px past the edge`)
    eq(narrow.tops, 1, "one line")
    eq(arrows(narrow).every((w) => w >= 24 && w < 32), true, `arrows ${arrows(narrow)}`)
  })

  await test("icon buttons: one with no name warns once, and one named by label or aria-label does not", async () => {
    const warned = await page.evaluate(async (tableUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { DataTableToolButton } = await import(tableUrl)
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "dt-tool-probe-" })
      const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
      const original = console.warn
      const counts = []
      let count = 0
      console.warn = (...args) => { if (String(args[0]).includes("<DataTableToolButton> has no label")) count++ }
      try {
        for (const [key, props] of Object.entries({ none: {}, blank: { label: " " }, label: { label: "Sort" }, aria: { "aria-label": "Sort" } })) {
          count = 0
          root.render(h(DataTableToolButton, { key, ...props }))
          await settle()
          root.render(h(DataTableToolButton, { key, ...props, "data-again": "" }))
          await settle()
          counts.push(`${key} ${count}`)
        }
      } finally {
        console.warn = original
        root.unmount()
        host.remove()
      }
      return counts.join(", ")
    }, kit("ui/data-table/data-table.jsx"))
    eq(warned, "none 1, blank 1, label 0, aria 0")
  })

  await test("pager: under RTL the text keeps its order and the arrows flip", async () => {
    const rtl = page.locator('[data-pg="dt-icons-rtl"]')
    const seen = await rtl.locator(".data-table-page-size").evaluate((el) => {
      const text = el.querySelector("bdi").firstChild
      const at = (i) => { const r = document.createRange(); r.setStart(text, i); r.setEnd(text, i + 1); return r.getBoundingClientRect().left }
      return { text: text.data, ordered: at(0) < at(4) && at(4) < at(8) }
    })
    eq(JSON.stringify(seen), JSON.stringify({ text: "1 / 3 · 3 rows", ordered: true }))
    eq(await rtl.getByRole("button", { name: "Next page" }).locator("svg").evaluate((el) => getComputedStyle(el).scale), "-1 1")
  })

  // ── Engine harness ─────────────────────────────────────────────────
  //
  // These three cover row identity, the filter index and the page clamp —
  // engine state the rendered demos can't reach. The page's own tables are
  // fixtures for every test above, so the harness mounts useDataTable into
  // a throwaway root and tears it down again.

  const hookUrl = `/@fs/${repoRoot.replace(/^\//, "")}lib/use-data-table.js`

  const mount = async (config) => {
    await page.evaluate(
      async ({ url, cfg }) => {
        const reactMod = await import("/@id/react")
        const React = reactMod.default ?? reactMod
        const domMod = await import("/@id/react-dom/client")
        const createRoot = domMod.createRoot ?? domMod.default.createRoot
        const { useDataTable } = await import(url)

        window.__dtIndexOfCalls = 0
        const data = cfg.data.slice()
        if (cfg.countIndexOf) {
          // Own property on the instance: the engine's old scan called
          // `data.indexOf(item)` once per surviving row.
          data.indexOf = function (...args) {
            window.__dtIndexOfCalls++
            return Array.prototype.indexOf.apply(this, args)
          }
        }
        // Built once per mount so their identity stays stable across renders.
        const columns = cfg.columns
        const getRowId = cfg.rowIdKey
          ? (item) => String(item[cfg.rowIdKey])
          : undefined

        const host = document.createElement("div")
        document.body.appendChild(host)
        const probe = {}
        function Harness() {
          const [rows, setRows] = React.useState(data)
          probe.setData = setRows
          probe.table = useDataTable({
            data: rows,
            columns,
            ...cfg.options,
            ...(getRowId ? { getRowId } : {}),
          })
          return null
        }
        const root = createRoot(host)
        root.render(React.createElement(Harness))
        probe.teardown = () => {
          root.unmount()
          host.remove()
        }
        window.__dt = probe
        await new Promise((r) => setTimeout(r, 50))
      },
      { url: hookUrl, cfg: config }
    )
  }

  const read = () =>
    page.evaluate(() => {
      const k = (item) => item.id ?? item.name
      const t = window.__dt.table
      return {
        rowKeys: t.getRowModel().rows.map((r) => k(r.original)),
        rowIds: t.getRowModel().rows.map((r) => r.id),
        selected: t
          .getFilteredSelectedRowModel()
          .rows.map((r) => k(r.original)),
        pageIndex: t.getState().pagination.pageIndex,
        pageCount: t.getPageCount(),
        canPrev: t.getCanPreviousPage(),
        indexOfCalls: window.__dtIndexOfCalls,
      }
    })

  const act = async (name, arg) => {
    await page.evaluate(
      ({ name, arg }) => {
        const t = window.__dt.table
        if (name === "select") {
          const k = (item) => item.id ?? item.name
          for (const row of t.getRowModel().rows) {
            if (arg.includes(k(row.original))) row.toggleSelected(true)
          }
        } else if (name === "setData") {
          window.__dt.setData(arg)
        } else {
          t[name](arg)
        }
      },
      { name, arg }
    )
    await page.waitForTimeout(50)
  }

  const unmount = () => page.evaluate(() => window.__dt.teardown())

  await test("getRowId keys selection to the record, the index default to the slot", async () => {
    const rows = [
      { id: "a", name: "Ann" },
      { id: "b", name: "Bo" },
      { id: "c", name: "Cy" },
      { id: "d", name: "Di" },
    ]
    const columns = [{ accessorKey: "name", header: "Name" }]
    const reversed = [...rows].reverse().map((r) => ({ ...r }))

    // Precondition: with getRowId, selection follows the records through a
    // refetch that returns fresh objects in a new order.
    await mount({ data: rows, columns, rowIdKey: "id" })
    await act("select", ["a", "b"])
    eq((await read()).selected.sort().join(","), "a,b", "a and b selected")
    await act("setData", reversed)
    const keyed = await read()
    eq(keyed.rowKeys.join(","), "d,c,b,a", "data reordered")
    eq(keyed.selected.sort().join(","), "a,b", "same records still selected")
    eq(keyed.rowIds.join(","), "d,c,b,a", "row ids come from getRowId")
    await unmount()

    // Counter-precondition: the index default keys the slot, so the same
    // reorder moves the selection onto different records.
    await mount({ data: rows, columns })
    await act("select", ["a", "b"])
    eq((await read()).selected.sort().join(","), "a,b", "a and b selected")
    await act("setData", reversed)
    const indexed = await read()
    eq(indexed.rowKeys.join(","), "d,c,b,a", "data reordered")
    eq(
      indexed.selected.sort().join(","),
      "c,d",
      "index default keeps positions 0 and 1, now holding d and c"
    )
    eq(indexed.rowIds.join(","), "0,1,2,3", "row ids are positions")
    await unmount()
  })

  await test("filtering resolves original indices without scanning data", async () => {
    const rows = [
      { id: "i0", tag: "drop" },
      { id: "i1", tag: "keep" },
      { id: "i2", tag: "drop" },
      { id: "i3", tag: "drop" },
      { id: "i4", tag: "keep" },
      { id: "i5", tag: "drop" },
    ]
    await mount({
      data: rows,
      columns: [
        { accessorKey: "id", header: "Id" },
        { accessorKey: "tag", header: "Tag" },
      ],
      countIndexOf: true,
    })

    const before = await read()
    eq(before.rowKeys.length, 6, "all six rows before filtering")

    await act("setGlobalFilter", "keep")
    const after = await read()

    // Counter-precondition: the ids still name each row's position in the
    // unfiltered data, so the index map didn't just number the survivors.
    eq(after.rowKeys.join(","), "i1,i4", "only the keep rows survive")
    eq(after.rowIds.join(","), "1,4", "ids are positions in the source data")

    // Precondition: no per-row linear scan, before or after the filter.
    eq(after.indexOfCalls, 0, "data.indexOf never called")
    await unmount()
  })

  await test("data that shrinks the page count clamps pageIndex in state", async () => {
    const rows = [
      ...Array.from({ length: 15 }, (_, i) => ({
        id: `a-${String(i).padStart(2, "0")}`,
      })),
      ...Array.from({ length: 35 }, (_, i) => ({
        id: `b-${String(i).padStart(2, "0")}`,
      })),
    ]
    await mount({
      data: rows,
      columns: [{ accessorKey: "id", header: "Id" }],
      options: { initialPageSize: 10 },
    })

    await act("setPageIndex", 4)
    const last = await read()
    eq(last.pageCount, 5, "50 rows over 10 per page")
    eq(last.pageIndex, 4, "on the last page")

    // 15 rows → 2 pages, so page 4 no longer exists. A filter would not do: it
    // returns to the first page by itself.
    await act("setData", rows.slice(0, 15))
    const clamped = await read()
    eq(clamped.pageCount, 2, "two pages left")
    eq(clamped.pageIndex, 1, "state clamped to the last surviving page")
    eq(clamped.rowKeys[0], "a-10", "page 1 rendered")
    eq(clamped.canPrev, true, "previous is available")

    // Counter-precondition: one click has to move the view. With a stale
    // index in state the first clicks only walk 4→3→2 and render page 1.
    await act("previousPage")
    const back = await read()
    eq(back.pageIndex, 0, "one click reaches page 0")
    eq(back.rowKeys[0], "a-00", "the rendered page moved")
    await unmount()
  })

  await test("a global filter that keeps the page count still returns to the first page", async () => {
    await mount({
      data: Array.from({ length: 50 }, (_, i) => ({ id: `row-${i}` })),
      columns: [{ accessorKey: "id", header: "Id" }],
      options: { initialPageSize: 10 },
    })
    await act("setPageIndex", 3)
    eq((await read()).pageIndex, 3, "precondition: on page 4")
    await page.evaluate(() => (window.__dt.setGlobal = window.__dt.table.setGlobalFilter))
    await act("setGlobalFilter", "row")
    const after = await read()
    eq(after.pageCount, 5, "counter-precondition: every row still matches, so nothing clamps the page")
    eq(after.pageIndex, 0)
    eq(
      await page.evaluate(() => window.__dt.setGlobal === window.__dt.table.setGlobalFilter),
      true,
      "the setter is the same function after a render, so an effect may depend on it"
    )
    await unmount()
  })

  await test("a column filter takes the values its facets report, numbers included", async () => {
    await mount({
      data: [{ id: "a", code: 200 }, { id: "b", code: 404 }, { id: "c", code: 200 }],
      columns: [{ accessorKey: "id", header: "Id" }, { accessorKey: "code", header: "Code" }],
    })
    await page.evaluate(() => {
      const column = window.__dt.table.getColumn("code")
      column.setFilterValue([[...column.getFacetedUniqueValues().keys()][0]])
    })
    await page.waitForTimeout(50)
    eq((await read()).rowKeys.join(), "a,c")
    await unmount()
  })

  // ── DataTableRowActions, mounted ad hoc ────────────────────────────
  //
  // An unnamed trigger is a mistake to warn about, not a pattern to put on the
  // docs page, and the RTL mapping of every align value needs more instances
  // than the page shows. Each probe mounts into its own root, and console.warn
  // is patched inside the page so each probe's warning count is its own.

  await test("row actions: a missing or blank name warns once per trigger; align maps to the reading direction", async () => {
    const probes = await page.evaluate(
      async ({ tableUrl, menuUrl, dirUrl }) => {
        const reactModule = await import("/@id/react")
        const h = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { DataTableRowActions } = await import(tableUrl)
        const { DropdownMenuItem } = await import(menuUrl)
        const { DirectionProvider } = await import(dirUrl)

        const captured = []
        const originalWarn = console.warn
        console.warn = (...args) => {
          captured.push(String(args[0]))
          originalWarn(...args)
        }
        const warnCount = () => captured.filter((m) => m.includes("<DataTableRowActions> has no label")).length
        const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
        let clicks = 0

        const probe = async (props, { dir = "ltr", rerender = false } = {}) => {
          const before = warnCount()
          const host = document.createElement("div")
          document.body.appendChild(host)
          const root = createRoot(host, { identifierPrefix: "row-actions-probe-" })
          const tree = (extra) =>
            h(DirectionProvider, { dir }, h(DataTableRowActions, { ...props, ...extra }, h(DropdownMenuItem, null, "Edit")))
          root.render(tree({}))
          await settle()
          if (rerender) {
            root.render(tree({ "data-rerender": "1" }))
            await settle()
          }
          const trigger = host.querySelector("button")
          trigger.click()
          await settle()
          const menu = host.querySelector('[role="menu"]')
          const out = {
            warned: warnCount() - before,
            name: trigger.getAttribute("aria-label"),
            align: menu.dataset.align,
            open: menu.matches(":popover-open"),
            classes: trigger.className,
            dataProbe: trigger.getAttribute("data-probe"),
          }
          root.unmount()
          host.remove()
          await settle()
          return out
        }

        const external = document.createElement("span")
        external.id = "row-actions-probe-name"
        external.textContent = "Probe row"
        document.body.appendChild(external)

        try {
          return {
            unnamed: await probe({}, { rerender: true }),
            named: await probe({ label: "Actions for Probe" }),
            blank: await probe({ label: "   " }),
            labelledby: await probe({ "aria-labelledby": "row-actions-probe-name" }),
            ariaLabel: await probe({ "aria-label": "Probe row actions" }),
            passThrough: await probe({
              label: "x",
              className: "probe-extra",
              "data-probe": "kept",
              onClick: () => {
                clicks += 1
              },
            }),
            clicks,
            ltrStart: await probe({ label: "x", align: "start" }),
            rtlEnd: await probe({ label: "x" }, { dir: "rtl" }),
            rtlStart: await probe({ label: "x", align: "start" }, { dir: "rtl" }),
            rtlCenter: await probe({ label: "x", align: "center" }, { dir: "rtl" }),
          }
        } finally {
          console.warn = originalWarn
          external.remove()
        }
      },
      {
        tableUrl: `/@fs/${repoRoot.replace(/^\//, "")}ui/data-table/data-table.jsx`,
        menuUrl: `/@fs/${repoRoot.replace(/^\//, "")}ui/dropdown-menu/dropdown-menu.jsx`,
        dirUrl: `/@fs/${repoRoot.replace(/^\//, "")}lib/direction.jsx`,
      }
    )

    eq(probes.unnamed.warned, 1, "no label: warned once, across a re-render")
    eq(probes.unnamed.name, null, "no label: no aria-label")
    eq(probes.unnamed.open, true, "the probe's menu opened, so the mount was live")
    eq(probes.named.warned, 0, "label: silent")
    eq(probes.named.name, "Actions for Probe", "label: becomes the accessible name")
    eq(probes.blank.warned, 1, "blank label: warned once")
    eq(probes.labelledby.warned, 0, "aria-labelledby: silent")
    eq(probes.ariaLabel.warned, 0, "aria-label prop: silent")
    eq(probes.ariaLabel.name, "Probe row actions", "aria-label prop: names the trigger")

    eq(
      probes.passThrough.classes,
      "data-table-row-actions data-table-actions-trigger probe-extra",
      "className joins the part and trigger classes"
    )
    eq(probes.passThrough.dataProbe, "kept", "other props land on the trigger")
    eq(probes.clicks, 1, "the caller's onClick runs once")
    eq(probes.passThrough.open, true, "and the menu still opens")

    eq(probes.named.align, "end", "ltr default: end")
    eq(probes.ltrStart.align, "start", "ltr start: start")
    eq(probes.rtlEnd.align, "start", "rtl default: the physical start is the inline end")
    eq(probes.rtlStart.align, "end", "rtl start: the physical end")
    eq(probes.rtlCenter.align, "center", "rtl center: unchanged")
  })

  // Last: it navigates, so nothing after it depends on the demo's state.
  await test("row actions: the trigger's glyph has 3:1 against its row in light and dark", async () => {
    const ratios = {}
    try {
      for (const scheme of ["light", "dark"]) {
        // color-scheme.js reads prefers-color-scheme at import, so emulate
        // before a real navigation instead of toggling .dark on a loaded page.
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/#data-table`)
        await page.locator('[data-pg="dt-row-actions"] .data-table-actions-trigger').first().waitFor()
        ratios[scheme] = await page.evaluate(() => {
          const ctx2d = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
          const parse = (css) => {
            ctx2d.clearRect(0, 0, 1, 1)
            ctx2d.fillStyle = css
            ctx2d.fillRect(0, 0, 1, 1)
            const d = ctx2d.getImageData(0, 0, 1, 1).data
            return [d[0], d[1], d[2], d[3] / 255]
          }
          const lum = (rgb) => {
            const [r, g, b] = rgb.map((v) => {
              const c = v / 255
              return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
          }
          const svg = document.querySelector('[data-pg="dt-row-actions"] .data-table-actions-trigger svg')
          let bg = null
          for (let node = svg.parentElement; node && !bg; node = node.parentElement) {
            const c = parse(getComputedStyle(node).backgroundColor)
            if (c[3] > 0.9) bg = c.slice(0, 3)
          }
          const fg = parse(getComputedStyle(svg).stroke === "none" ? getComputedStyle(svg).color : getComputedStyle(svg).stroke)
          const over = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]))
          const [hi, lo] = [lum(over), lum(bg)].sort((x, y) => y - x)
          return {
            ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100,
            dark: document.documentElement.classList.contains("dark"),
          }
        })
      }
    } finally {
      await page.emulateMedia({ colorScheme: "light" })
      await page.goto("about:blank")
      await page.goto(`${baseUrl}/#data-table`)
    }
    eq(ratios.light.dark, false, "light run is on the light scheme")
    eq(ratios.dark.dark, true, "dark run is on the dark scheme")
    eq(ratios.light.ratio >= 3, true, `light: ${ratios.light.ratio}:1`)
    eq(ratios.dark.ratio >= 3, true, `dark: ${ratios.dark.ratio}:1`)
  })

  await test("in a panel, the toolbar sits in the panel's head after its action and still drives the table", async () => {
    const panel = page.locator('[data-pg="dt-panel"]')
    await panel.waitFor()
    const head = panel.locator(".panel-head")
    const search = page.getByRole("searchbox", { name: "Search contacts" })
    eq(await search.evaluate((el) => el.closest(".panel-head") !== null), true)
    eq(await panel.locator(".panel-body .data-table-toolbar").count(), 0)
    const labels = await head.locator(".panel-actions").evaluate((el) =>
      [...el.querySelectorAll("button, input")].map((c) => c.getAttribute("aria-label") ?? c.textContent.trim()),
    )
    eq(JSON.stringify(labels), JSON.stringify(["New contact", "Search contacts", "Columns"]))
    const rows = () => panel.locator(".panel-body tbody tr").count()
    const all = await rows()
    await search.fill("Carol")
    await page.waitForFunction(() => document.querySelectorAll('[data-pg="dt-panel"] .panel-body tbody tr').length === 1)
    eq(all > 1, true, `${all} rows before the search`)
    await search.fill("")
    await page.locator('[data-pg="dt-panel-columns"]').click()
    await page.getByRole("menuitemcheckbox", { name: "Role" }).click()
    await page.waitForFunction(() => document.querySelectorAll('[data-pg="dt-panel"] .panel-body thead th').length === 2)
    await page.keyboard.press("Escape")
  })

  await openRoute(page, baseUrl, "data-table")
  const mountParts = mounter({ page, repoRoot })

  await test("a server-paged table keeps its page while the count is 0, and clamps to a known one", async () => {
    await mountParts(["lib/use-data-table.js"], ({ React, h, kit, log, probe }) => () => {
      const [rowCount, setRowCount] = React.useState(30)
      const table = kit.useDataTable({ data: [], columns: [{ accessorKey: "a" }], manualPagination: true, rowCount, onPaginationChange: (next) => log.push(next.pageIndex) })
      Object.assign(probe, { table, setRowCount })
      return h("output", null, table.getState().pagination.pageIndex)
    }, async ({ at, log }) => {
      const step = async (call) => {
        await page.evaluate((call) => { new Function("probe", call)(window.__probe) }, call)
        await page.waitForTimeout(50)
      }
      await step("probe.table.setPageIndex(2)")
      await step("probe.setRowCount(0)")
      eq(await at("output").textContent(), "2", "loading keeps the page")
      eq(await log(), "[2]", "and asks for no other")
      await step("probe.setRowCount(11)")
      eq(await at("output").textContent(), "1", "a real count that shrank clamps to its last page")
    })
  })

  await test("the footer never names a page past the count while a server count is 0", async () => {
    await mountParts(["ui/data-table/data-table.jsx", "lib/use-data-table.js"], ({ React, h, kit, probe }) => () => {
      const [rowCount, setRowCount] = React.useState(30)
      const table = kit.useDataTable({ data: [], columns: [{ accessorKey: "a" }], manualPagination: true, rowCount })
      Object.assign(probe, { table, setRowCount })
      return h(kit.DataTablePagination, { table })
    }, async ({ at }) => {
      const info = async () => (await at(".data-table-page-info").textContent()).trim()
      const previous = at('[aria-label="Previous page"]')
      await page.evaluate(() => window.__probe.table.setPageIndex(2))
      await page.waitForTimeout(50)
      eq(await info(), "Page 3 of 3", "precondition: on the last page")
      eq(await previous.isDisabled(), false, "precondition: there is a page to go back to")
      await page.evaluate(() => window.__probe.setRowCount(0))
      await page.waitForTimeout(50)
      eq(await info(), "Page 1 of 1")
      eq(await previous.isDisabled(), true, "nothing to go back to")
      await page.evaluate(() => window.__probe.setRowCount(30))
      await page.waitForTimeout(50)
      eq(await info(), "Page 3 of 3", "the count coming back restores the page")
    })
  })

  await test("a server pageCount of 0 reads as page 1", async () => {
    await mountParts(["ui/data-table/data-table.jsx", "lib/use-data-table.js"], ({ h, kit }) => () => {
      const table = kit.useDataTable({ data: [], columns: [{ accessorKey: "a" }], manualPagination: true, pageCount: 0 })
      return h(kit.DataTablePagination, { table })
    }, async ({ at }) => {
      eq((await at(".data-table-page-info").textContent()).trim(), "Page 1 of 1")
    })
  })

  await test("facet options count booleans and blanks, and sort numbers by size", async () => {
    await mountParts(["ui/data-table/data-table.jsx", "lib/use-data-table.js"], ({ h, kit }) => () => {
      const data = [[true, 10], [true, 2], [false, 1], [null, 10]].map(([active, size]) => ({ active, size }))
      const table = kit.useDataTable({ data, columns: [{ accessorKey: "active" }, { accessorKey: "size" }] })
      return ["active", "size"].map((id) => h(kit.DataTableFacetedFilter, { key: id, id, column: table.getColumn(id), title: id }))
    }, async ({ at }) => {
      const options = async (id) => {
        await at(`#${id}`).click()
        const shown = await at(".popover:popover-open [role=option]").evaluateAll((els) => els.map((el) => [...el.querySelectorAll(":scope > span")].slice(1).map((s) => s.textContent).join(":")).join(" "))
        await page.keyboard.press("Escape")
        return shown
      }
      eq(await options("active"), "false:1 null:1 true:2")
      eq(await options("size"), "1:1 2:1 10:2")
    })
  })

  const fire = (type, clientX, target = "document", pointerId = 7) => page.evaluate(({ type, clientX, target, pointerId }) => {
    const node = target === "document" ? document : document.querySelector(target)
    node.dispatchEvent(new PointerEvent(type, { pointerId, button: 0, clientX, bubbles: true, cancelable: true }))
  }, { type, clientX, target, pointerId })

  await test("a canceled column drag lets go of the pointer and keeps the last width", async () => {
    await mountParts(["ui/data-table/data-table.jsx", "lib/use-data-table.js"], ({ h, kit }) => () => {
      const table = kit.useDataTable({ data: [], columns: [{ accessorKey: "a", size: 150 }] })
      const column = table.getColumn("a")
      return h("table", null, h("thead", null, h("tr", null, h("th", { style: { position: "relative", height: 30 } }, h(kit.DataTableColumnResizer, { column }), h("output", null, column.getSize())))))
    }, async ({ at }) => {
      await fire("pointerdown", 100, "#probe .data-table-resizer")
      await fire("pointermove", 140)
      await fire("pointercancel", 0)
      await page.waitForFunction(() => document.querySelector("#probe output").textContent === "190")
      eq(await at(".data-table-resizer").getAttribute("data-resizing"), null, "the handle is idle")
      await fire("pointermove", 300)
      eq(await at("table").evaluate((el) => el.style.getPropertyValue("--dt-size-a")), "190px", "a later move resizes nothing")
    })
  })

  await test("a column drag ignores a second pointer and ends when the table unmounts", async () => {
    await mountParts(["ui/data-table/data-table.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [shown, setShown] = React.useState(true)
      Object.assign(probe, { setShown })
      const column = { id: "a", columnDef: {}, getSize: () => 150, setSize: (size) => log.push(size) }
      return shown && h("table", null, h("thead", null, h("tr", null, h("th", { style: { position: "relative", height: 30 } }, h(kit.DataTableColumnResizer, { column })))))
    }, async ({ at, log }) => {
      const width = () => at("table").evaluate((el) => el.style.getPropertyValue("--dt-size-a"))
      await fire("pointerdown", 100, "#probe .data-table-resizer")
      await fire("pointermove", 140)
      await fire("pointermove", 300, "document", 8)
      eq(await width(), "190px", "the second pointer resizes nothing")
      await fire("pointerup", 300, "document", 8)
      eq(await log(), "[]", "and commits nothing")
      await fire("pointermove", 150)
      eq(await width(), "200px", "the first one is still dragging")
      await page.evaluate(() => window.__probe.setShown(false))
      await at("table").waitFor({ state: "detached" })
      await fire("pointerup", 150)
      eq(await log(), "[]", "a release after the unmount commits nothing")
    })
  })

  const orders = async (values, options = {}) => {
    const isDate = values[0] instanceof Date
    const cfg = { values: isDate ? values.map((v) => v.getTime()) : values, isDate, options }
    let orders
    await mountParts(["lib/use-data-table.js"], { toString: () => `({ kit, probe }) => {
      const cfg = ${JSON.stringify(cfg)}
      const data = cfg.values.map((v) => ({ v: cfg.isDate ? new Date(v) : v }))
      const columns = [{ accessorKey: "v" }]
      return () => { probe.table = kit.useDataTable({ data, columns, initialPageSize: 50, ...cfg.options }); return null }
    }` }, async () => {
      const sorted = async (desc) => {
        await page.evaluate((desc) => window.__probe.table.getColumn("v").toggleSorting(desc), desc)
        await page.waitForTimeout(50)
        return page.evaluate(() => window.__probe.table.getRowModel().rows.map((row) => {
          const value = row.isGrouped ? row.groupValue : row.original.v
          return value instanceof Date ? value.toISOString().slice(0, 10) : value
        }))
      }
      orders = { asc: await sorted(false), desc: await sorted(true) }
    })
    return orders
  }
  const list = (values) => JSON.stringify(values)

  await test("text sorts the way people read it: case aside, numbers by size, accents beside their letter", async () => {
    const names = await orders(["Zed", "alice", null, "item10", "Bob", "item2", "école", "Eve", "dan"])
    eq(list(names.asc), list(["alice", "Bob", "dan", "école", "Eve", "item2", "item10", "Zed", null]))
    eq(list(names.desc), list(["Zed", "item10", "item2", "Eve", "école", "dan", "Bob", "alice", null]), "blanks stay last")
    const ties = await orders(["b", "Resume", "résumé", "resume", "a"])
    eq(list(ties.asc), list(["a", "b", "Resume", "résumé", "resume"]), "equal but for case and accents: the data's order")
    eq(list(ties.desc), list(["Resume", "résumé", "resume", "b", "a"]), "in both directions")
    const blank = await orders(["a", null, ""])
    eq(list(blank.asc), list(["", "a", null]), "an empty string is text, null is a blank")
    eq(list(blank.desc), list(["a", "", null]))
  })

  await test("numbers, ISO dates and Date objects sort by value, and a version reads as whole numbers", async () => {
    const both = async (shuffled, asc) => {
      const got = await orders(shuffled)
      eq(list(got.asc), list(asc))
      eq(list(got.desc), list([...asc].reverse()))
    }
    await both([10, -2, 9.5, 1.1, 1.09], [-2, 1.09, 1.1, 9.5, 10])
    await both(["2026-10-01", "2025-12-31", "2026-02-28", "2026-02-03"], ["2025-12-31", "2026-02-03", "2026-02-28", "2026-10-01"])
    await both([new Date("2026-10-01"), new Date("2025-12-31"), new Date("2026-02-03")], ["2025-12-31", "2026-02-03", "2026-10-01"])
    await both(["1.10", "1.9", "1.2"], ["1.2", "1.9", "1.10"])
  })

  await test("names equal but for case fall to the next sort key", async () => {
    await mountParts(["lib/use-data-table.js"], ({ kit, probe }) => {
      const data = [["bob", 3], ["Bob", 1], ["alice", 2]].map(([name, size]) => ({ name, size }))
      const columns = [{ accessorKey: "name" }, { accessorKey: "size" }]
      return () => { probe.table = kit.useDataTable({ data, columns }); return null }
    }, async () => {
      const sorted = () => page.evaluate(() => window.__probe.table.getRowModel().rows.map((row) => row.original.size).join())
      await page.evaluate(() => window.__probe.table.getColumn("name").toggleSorting(false))
      await page.waitForTimeout(50)
      eq(await sorted(), "2,3,1", "precondition: by name alone, the data's order")
      await page.evaluate(() => window.__probe.table.getColumn("size").toggleSorting(false, true))
      await page.waitForTimeout(50)
      eq(await sorted(), "2,1,3")
    })
  })

  await test("group headers order as sorted rows do, blanks last", async () => {
    const groups = await orders(["Zed", "item10", null, "alice", "item2", "Bob"], { initialGrouping: ["v"] })
    eq(list(groups.asc), list(["alice", "Bob", "item2", "item10", "Zed", null]))
    eq(list(groups.desc), list(["Zed", "item10", "item2", "Bob", "alice", null]))
    const ties = await orders(["bob", "Zed", "Bob"], { initialGrouping: ["v"] })
    eq(list(ties.asc), list(["bob", "Bob", "Zed"]), "equal but for case: two groups, in the data's order")
    eq(list(ties.desc), list(["Zed", "bob", "Bob"]))
    const sizes = await orders([10, 9, 100], { initialGrouping: ["v"] })
    eq(list(sizes.asc), list([9, 10, 100]), "number groups go by size")
  })
}

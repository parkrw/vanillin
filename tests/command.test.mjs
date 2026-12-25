import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#command`)

  const input = page.locator('[data-pg="cmd-input"]')
  const last = page.locator('[data-pg="cmd-last"]')

  const highlightedPg = () =>
    page.evaluate(() => {
      const id = document.activeElement?.getAttribute("aria-activedescendant")
      return id ? document.getElementById(id)?.getAttribute("data-pg") : null
    })
  const visibleItems = (pg) =>
    page.evaluate(
      (sel) =>
        [
          ...document.querySelectorAll(`[data-pg="${sel}"] [role="option"]:not([hidden])`),
        ].map((el) => el.dataset.value),
      pg
    )

  await test("wiring: roles, list id, first item auto-highlighted", async () => {
    eq(await input.getAttribute("role"), "combobox", "role combobox")
    eq(await input.getAttribute("aria-autocomplete"), "list", "aria-autocomplete")
    const list = page.locator('[data-pg="cmd-list"]')
    eq(await list.getAttribute("role"), "listbox", "list is a listbox")
    eq(await input.getAttribute("aria-controls"), await list.getAttribute("id"), "aria-controls")
    await input.click()
    eq(await highlightedPg(), "cmd-item-calendar", "first item highlighted on mount")
    eq(
      await page.locator('[data-pg="cmd-item-calendar"]').getAttribute("aria-selected"),
      "true",
      "aria-selected on the highlight"
    )
  })

  await test("typing filters; hidden items are display:none; empty state", async () => {
    await input.fill("bil")
    await page.waitForFunction(() => {
      const els = document.querySelectorAll('[data-pg="cmd-list"] [role="option"]:not([hidden])')
      return els.length === 1 && els[0].dataset.value === "billing"
    })
    const filteredDisplay = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-pg="cmd-item-calendar"]')).display
    )
    eq(filteredDisplay, "none", "filtered item is actually display:none")
    eq(await highlightedPg(), "cmd-item-billing", "highlight moved to the only match")
    const suggestionsHidden = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector('[data-pg="cmd-group-suggestions"]')).display ===
        "none"
    )
    eq(suggestionsHidden, true, "group with no matches hidden via :has()")
    eq(
      await page.locator('[data-pg="cmd-separator"]').count(),
      0,
      "separator hidden while searching"
    )
    await input.fill("zzz")
    await page.waitForSelector('[data-pg="cmd-empty"]')
    eq((await visibleItems("cmd-list")).length, 0, "nothing visible")
    eq(await input.getAttribute("aria-activedescendant"), null, "highlight cleared")
    await input.fill("")
    await page.waitForFunction(() => !document.querySelector('[data-pg="cmd-empty"]'))
    eq((await visibleItems("cmd-list")).join(","), "calendar,emoji,launch,profile,billing", "all back")
    eq(await page.locator('[data-pg="cmd-separator"]').count(), 1, "separator back")
  })

  await test("keywords match text that is not in the label", async () => {
    await input.fill("account")
    await page.waitForFunction(() => {
      const els = document.querySelectorAll('[data-pg="cmd-list"] [role="option"]:not([hidden])')
      return els.length === 1 && els[0].dataset.value === "profile"
    })
    await input.fill("")
  })

  await test("arrows and Home/End move the highlight; ends clamp without loop", async () => {
    await input.click()
    await page.keyboard.press("ArrowUp")
    eq(await highlightedPg(), "cmd-item-calendar", "ArrowUp at the first item clamps")
    await page.keyboard.press("ArrowDown")
    eq(await highlightedPg(), "cmd-item-emoji", "next enabled item")
    await page.keyboard.press("ArrowDown")
    eq(await highlightedPg(), "cmd-item-profile", "disabled item skipped")
    await page.keyboard.press("End")
    eq(await highlightedPg(), "cmd-item-billing", "End jumps to the last")
    await page.keyboard.press("ArrowDown")
    eq(await highlightedPg(), "cmd-item-billing", "ArrowDown at the last clamps")
    await page.keyboard.press("Home")
    eq(await highlightedPg(), "cmd-item-calendar", "Home jumps to the first")
  })

  await test("Ctrl+N / Ctrl+P vim bindings move the highlight", async () => {
    await page.keyboard.press("Control+n")
    eq(await highlightedPg(), "cmd-item-emoji", "Ctrl+N moves down")
    await page.keyboard.press("Control+p")
    eq(await highlightedPg(), "cmd-item-calendar", "Ctrl+P moves up")
  })

  await test("Enter activates the highlighted item; click activates too", async () => {
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")
    eq(await last.textContent(), "emoji", "Enter fired onSelect")
    await page.locator('[data-pg="cmd-item-billing"]').click()
    eq(await last.textContent(), "billing", "click fired onSelect")
  })

  await test("disabled item does not activate on click", async () => {
    await page.locator('[data-pg="cmd-item-launch"]').click({ force: true })
    eq(await last.textContent(), "billing", "onSelect not fired for a disabled item")
  })

  await test("loop wraps at both ends; controlled value reports the highlight", async () => {
    const loopInput = page.locator('[data-pg="cmd-loop-input"]')
    const state = page.locator('[data-pg="cmd-loop-state"]')
    await loopInput.click()
    eq(await state.textContent(), "one", "controlled value auto-highlighted")
    await page.keyboard.press("ArrowUp")
    eq(await state.textContent(), "three", "ArrowUp wraps to the last")
    await page.keyboard.press("ArrowDown")
    eq(await state.textContent(), "one", "ArrowDown wraps to the first")
  })

  await test("shouldFilter={false} leaves every item visible", async () => {
    const nofilter = page.locator('[data-pg="cmd-nofilter-input"]')
    await nofilter.fill("zzz")
    await page.waitForTimeout(50)
    eq((await visibleItems("cmd-nofilter-list")).join(","), "alpha,beta", "nothing filtered")
    eq(
      await page.locator('[data-pg="cmd-nofilter-list"] .command-empty').count(),
      0,
      "no empty state"
    )
    await nofilter.fill("")
  })

  await test("CommandDialog: opens focused on the input, Enter selects and closes", async () => {
    await page.locator('[data-pg="cmd-dialog-trigger"]').click()
    await page.waitForSelector('[data-pg="cmd-dialog"][open]')
    const focusIsDialogInput = await page.evaluate(
      () => document.activeElement?.getAttribute("data-pg") === "cmd-dialog-input"
    )
    eq(focusIsDialogInput, true, "showModal() lands on the input")
    await page.locator('[data-pg="cmd-dialog-input"]').fill("docs")
    await page.waitForFunction(() => {
      const els = document.querySelectorAll(
        '[data-pg="cmd-dialog-list"] [role="option"]:not([hidden])'
      )
      return els.length === 1 && els[0].dataset.value === "go-docs"
    })
    await page.keyboard.press("Enter")
    await page.waitForSelector('[data-pg="cmd-dialog"]', { state: "detached" })
    eq(await last.textContent(), "go-docs", "dialog item fired onSelect")
  })

  await test("CommandDialog: Escape closes", async () => {
    await page.locator('[data-pg="cmd-dialog-trigger"]').click()
    await page.waitForSelector('[data-pg="cmd-dialog"][open]')
    await page.keyboard.press("Escape")
    await page.waitForSelector('[data-pg="cmd-dialog"]', { state: "detached" })
  })

  // --- fuzzy scoring + re-sort ---

  const fuzzyInput = page.locator('[data-pg="cmd-fuzzy-input"]')

  /** Visible rows as they paint, top to bottom. */
  const painted = (list) =>
    page.locator(`${list} [role="option"]:not([hidden])`).evaluateAll((els) =>
      els
        .map((el) => ({ value: el.dataset.value, top: el.getBoundingClientRect().top }))
        .sort((a, b) => a.top - b.top)
        .map(({ value }) => value)
    )
  const highlighted = () =>
    page.evaluate(() => {
      const id = document.activeElement?.getAttribute("aria-activedescendant")
      return id ? document.getElementById(id)?.dataset.value : null
    })
  /** The highlight, then where each ArrowDown moves it, until it stops. */
  const walk = async () => {
    const seen = [await highlighted()]
    for (;;) {
      await page.keyboard.press("ArrowDown")
      const next = await highlighted()
      if (next === seen.at(-1)) return seen
      seen.push(next)
    }
  }
  const fuzzyVisual = () => painted('[data-pg="cmd-fuzzy-list"]')

  await test("fuzzy: 'gp' ranks Git Push first", async () => {
    await fuzzyInput.fill("gp")
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-pg="cmd-fuzzy-list"] [role="option"]:not([hidden])')
      return el && el.dataset.value
    })
    const items = await fuzzyVisual()
    eq(items[0], "Git Push", "Git Push is the top result for 'gp'")
    eq(items.includes("Grep"), true, "Grep also matches")
  })

  await test("fuzzy: groups re-order by best member score", async () => {
    // "gp" -> Git group has Git Push (word boundary), Tools has Grep (prefix).
    // Git Push scores higher, so its parent group should appear first visually.
    const groupOrder = await page.evaluate(() => {
      const groups = document.querySelectorAll('[data-pg="cmd-fuzzy-list"] [role="group"]')
      return [...groups]
        .filter((g) => g.querySelector('[role="option"]:not([hidden])'))
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((g) => g.getAttribute("aria-labelledby"))
        .map((id) => document.getElementById(id)?.textContent)
    })
    eq(groupOrder[0], "Git", "Git group appears first for 'gp'")
  })

  await test("fuzzy: ties keep authored (DOM) order", async () => {
    await fuzzyInput.fill("")
    await page.waitForFunction(() => {
      const els = document.querySelectorAll(
        '[data-pg="cmd-fuzzy-list"] [role="option"]:not([hidden])'
      )
      return els.length === 6
    })
    const items = await fuzzyVisual()
    eq(items[0], "Git Status", "first authored item stays first with empty search")
    eq(items[5], "Generate Report", "last authored item stays last")
  })

  await test("fuzzy: arrow keys traverse visual order after re-sort", async () => {
    await fuzzyInput.fill("gp")
    await page.waitForFunction(() => {
      const els = document.querySelectorAll(
        '[data-pg="cmd-fuzzy-list"] [role="option"]:not([hidden])'
      )
      return els.length > 0
    })
    await fuzzyInput.click()
    eq(await highlighted(), "Git Push", "highlight starts on the top-scored item")
    eq((await walk()).join(","), (await fuzzyVisual()).join(","), "ArrowDown walks the rows as they paint")
    await fuzzyInput.fill("")
  })

  await test("fuzzy: a group paints its items by score, under its heading", async () => {
    eq((await fuzzyVisual()).slice(-2).join(","), "Grep,Generate Report", "authored order with no search")
    await fuzzyInput.fill("ge")
    const rows = await fuzzyVisual()
    eq(await highlighted(), "Generate Report", "the best match is highlighted")
    eq(rows[0], "Generate Report", "and paints first")
    eq(rows.includes("Grep"), true, "Grep matches too")
    eq((await walk()).join(","), rows.join(","), "ArrowDown walks every row as it paints")
    const headingFirst = await page.evaluate(() =>
      [...document.querySelectorAll('[data-pg="cmd-fuzzy-list"] [role="group"]')].every((group) => {
        const heading = group.querySelector(".command-group-heading").getBoundingClientRect()
        return [...group.querySelectorAll('[role="option"]:not([hidden])')].every(
          (el) => el.getBoundingClientRect().top >= heading.bottom
        )
      })
    )
    eq(headingFirst, true, "each heading stays above its rows")
    await fuzzyInput.fill("")
  })

  await test("a disabled match shows without the empty message", async () => {
    await input.fill("unavail")
    eq((await visibleItems("cmd-list")).join(","), "launch", "the disabled row is the only match")
    eq(await page.locator('[data-pg="cmd-empty"]').count(), 0, "no empty message beside it")
    eq(await input.getAttribute("aria-activedescendant"), null, "and it takes no highlight")
    await input.fill("zzz")
    eq((await visibleItems("cmd-list")).length, 0, "nothing matches")
    eq(await page.locator('[data-pg="cmd-empty"]').count(), 1, "the empty message shows")
    await input.fill("")
  })

  await test("shouldFilter={false} does not reorder items", async () => {
    const nofilter = page.locator('[data-pg="cmd-nofilter-input"]')
    await nofilter.fill("zzz")
    await page.waitForTimeout(50)
    eq((await visibleItems("cmd-nofilter-list")).join(","), "alpha,beta", "nothing filtered or reordered")
    await nofilter.fill("")
  })

  await test("CommandLoading: announces and does not trigger CommandEmpty", async () => {
    const asyncInput = page.locator('[data-pg="cmd-async-input"]')
    await asyncInput.fill("xyz")
    // Loading should appear before the fake fetch resolves.
    await page.waitForSelector('[data-pg="cmd-async-loading"]')
    const role = await page.locator('[data-pg="cmd-async-loading"]').getAttribute("role")
    eq(role, "status", "loading has role=status")
    const live = await page.locator('[data-pg="cmd-async-loading"]').getAttribute("aria-live")
    eq(live, "polite", "loading has aria-live=polite")
    // Empty state must NOT show while loading is mounted.
    const emptyCount = await page.locator('[data-pg="cmd-async-empty"]').count()
    eq(emptyCount, 0, "CommandEmpty suppressed while loading")
    await asyncInput.fill("")
  })

  await openRoute(page, baseUrl, "command")
  const mount = mounter({ page, repoRoot })

  await test("groups rank by their best item, beside items outside any group", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => {
      const scores = { a1: 0.5, a2: 0.9, b1: 0.9, b2: 0.7, solo: 0.8, w1: 0.3, w2: 0.4, h1: 0.95, forced: 0, c1: 5, c2: 1 }
      const item = (value, props) => h(kit.CommandItem, { key: value, value, ...props }, value)
      return () =>
        h(kit.Command, { filter: (value, search) => (search === "c" ? value[0] === "c" : value[0] !== "c") && scores[value] },
          h(kit.CommandInput, { id: "ci" }),
          h(kit.CommandList, { id: "cl" },
            h(kit.CommandGroup, { heading: "Kept", id: "kept", forceMount: true }, item("k1")),
            h(kit.CommandGroup, { heading: "Forced" }, item("forced", { forceMount: true })),
            item("solo"),
            h(kit.CommandGroup, { heading: "A" }, item("a1"), h("p", { id: "note" }, "note"), item("a2")),
            h(kit.CommandGroup, { heading: "Wrapped" }, h("div", null, item("w1"), item("w2"))),
            h(kit.CommandGroup, { heading: "B" }, item("b1"), item("b2")),
            h(kit.CommandGroup, { heading: "C", id: "c" }, item("c2"), item("c1")),
            h(kit.CommandGroup, { heading: "Hidden", id: "hidden", hidden: true }, item("h1"))))
    }, async ({ at }) => {
      const top = (selector) => at(selector).evaluate((el) => el.getBoundingClientRect().top)
      const rows = async () => (await painted("#cl")).filter((value) => value !== "h1").join(",")
      eq(await rows(), "k1,forced,solo,a1,a2,w1,w2,b1,b2,c2,c1", "authored order with no search")
      eq((await top('[data-value="a1"]')) < (await top("#note")) && (await top("#note")) < (await top('[data-value="a2"]')), true, "the note sits where it was authored")
      eq(await at("#hidden").evaluate((el) => getComputedStyle(el).display), "none", "a hidden group stays hidden")
      await at("#ci").fill("x")
      eq(await rows(), "a2,a1,b1,b2,solo,w1,w2,forced", "tied groups keep authored order; a forced row is last")
      eq((await walk()).join(","), await rows(), "ArrowDown walks them as they paint, past the hidden group")
      eq((await top("#note")) > (await top('[data-value="a1"]')), true, "the note drops below its group's rows")
      eq((await top("#kept")) > (await top('[data-value="w2"]')), true, "a kept group with no match drops below every match")
      await at("#ci").fill("c")
      eq(await rows(), "c1,c2,forced", "scores above 1 still rank")
      eq(await at("#c").evaluate((el) => el.firstElementChild.getBoundingClientRect().bottom <= Math.min(...[...el.querySelectorAll('[role="option"]')].map((row) => row.getBoundingClientRect().top))), true, "under the heading")
    })
  })

  await test("a group re-ranks when a better item mounts mid-search", async () => {
    await mount(["ui/command/command.jsx"], ({ React, h, kit, probe }) => () => {
      const [late, setLate] = React.useState(false)
      probe.add = () => setLate(true)
      return h(kit.Command, null,
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandGroup, { heading: "A" }, h(kit.CommandItem, null, "Merge")),
          h(kit.CommandGroup, { heading: "B" }, h(kit.CommandItem, null, "Grep"), late && h(kit.CommandItem, null, "Generate"))))
    }, async ({ at }) => {
      await at("#ci").fill("ge")
      eq((await painted("#cl")).join(","), "Merge,Grep", "before it mounts")
      await page.evaluate(() => window.__probe.add())
      await at("#cl").getByText("Generate").waitFor()
      eq((await painted("#cl")).join(","), "Generate,Grep,Merge", "its group leads")
      await at("#ci").press("Home")
      eq((await walk()).join(","), "Generate,Grep,Merge", "and the arrows follow")
    })
  })

  await test("CommandDialog paints and walks a group by score", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.CommandDialog, { defaultOpen: true },
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandGroup, { heading: "Tools" }, ["Grep", "Generate Report"].map((value) => h(kit.CommandItem, { key: value, value }, value))))),
    async () => {
      await page.locator("#ci").fill("ge")
      eq((await painted("#cl")).join(","), "Generate Report,Grep", "best match first")
      eq((await walk()).join(","), "Generate Report,Grep", "ArrowDown moves down")
    })
  })

  await test("a list that CSS reveals on focus shows no empty message", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.Command, { id: "palette" },
        h("style", null, "#palette:not(:focus-within) #cl { display: none }"),
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandEmpty, null, "No results found."),
          h(kit.CommandItem, { value: "one" }, "One"))),
    async ({ at }) => {
      eq(await at("#cl").evaluate((el) => getComputedStyle(el).display), "none", "hidden before focus")
      await at("#ci").focus()
      eq((await painted("#cl")).join(","), "one", "the row shows")
      eq(await at(".command-empty").count(), 0, "no empty message beside it")
      eq(await highlighted(), "one", "the first row is highlighted")
    })
  })

  await test("items in a display: contents wrapper walk as they paint", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () => {
      const items = (...values) =>
        h("div", { style: { display: "contents" } }, values.map((value) => h(kit.CommandItem, { key: value, value }, value)))
      return h(kit.Command, null,
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          items("Grep", "Generate Report"),
          h(kit.CommandGroup, { heading: "Git" }, items("Merge", "Get"))))
    },
    async ({ at }) => {
      await at("#ci").fill("ge")
      const rows = "Generate Report,Get,Merge,Grep"
      eq((await painted("#cl")).join(","), rows, "best match paints first")
      eq(await highlighted(), "Generate Report", "and is highlighted")
      eq((await walk()).join(","), rows, "ArrowDown moves down")
    })
  })

  await test("a search set while CSS hides the list highlights the best match", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.Command, { id: "palette" },
        h("style", null, "#palette:not(:focus-within) #cl { display: none }"),
        h(kit.CommandInput, { id: "ci", value: "ge" }),
        h(kit.CommandList, { id: "cl" },
          ["Grep", "Generate Report"].map((value) => h(kit.CommandItem, { key: value, value }, value)))),
    async ({ at }) => {
      eq(await at("#cl").evaluate((el) => getComputedStyle(el).display), "none", "hidden before focus")
      await at("#ci").focus()
      eq((await painted("#cl")).join(","), "Generate Report,Grep", "best match paints first")
      eq(await highlighted(), "Generate Report", "and is highlighted")
    })
  })

  await test("items styled display: contents keep the highlight and the arrow keys", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.Command, null,
        h("style", null, "#cl .row:not([hidden]) { display: contents }"),
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandEmpty, null, "No results found."),
          ["one", "two"].map((value) =>
            h(kit.CommandItem, { key: value, value, className: "row" }, h("span", null, value))))),
    async ({ at }) => {
      eq(await at('[data-value="one"]').evaluate((el) => getComputedStyle(el).display), "contents", "the item has no box")
      eq(await at('[data-value="one"] span').isVisible(), true, "its content paints")
      eq(await at(".command-empty").count(), 0, "no empty message beside the rows")
      await at("#ci").focus()
      eq(await highlighted(), "one", "the first row is highlighted")
      await page.keyboard.press("ArrowDown")
      eq(await highlighted(), "two", "ArrowDown moves down")
    })
  })

  await test("bare text after a group's items stays below the ranked rows", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.Command, null,
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandGroup, { heading: "Tools", id: "g" },
            h(kit.CommandItem, { value: "Grep" }, "Grep"),
            "2 more hidden"))),
    async ({ at }) => {
      const textBelow = () => at("#g").evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el.lastChild)
        return range.getBoundingClientRect().top > el.querySelector('[role="option"]').getBoundingClientRect().top
      })
      eq(await textBelow(), true, "below the row with no search")
      await at("#ci").fill("ge")
      eq((await painted("#cl")).join(","), "Grep", "the row matches")
      eq(await textBelow(), true, "still below the row while searching")
    })
  })

  await test("notes after contents-wrapped items stay below the ranked rows", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit }) => () =>
      h(kit.Command, null,
        h(kit.CommandInput, { id: "ci" }),
        h(kit.CommandList, { id: "cl" },
          h(kit.CommandGroup, { heading: "Tools" },
            h("div", { style: { display: "contents" } },
              ["Grep", "Generate Report"].map((value) => h(kit.CommandItem, { key: value, value }, value)),
              h("p", { className: "note" }, "inside the wrapper")),
            h("p", { className: "note" }, "after it")))),
    async ({ at }) => {
      const notesLast = () => at("#cl").evaluate((el) => {
        const top = Math.min(...[...el.querySelectorAll(".note")].map((note) => note.getBoundingClientRect().top))
        return [...el.querySelectorAll('[role="option"]:not([hidden])')].every((row) => row.getBoundingClientRect().bottom <= top)
      })
      eq(await notesLast(), true, "below the rows with no search")
      await at("#ci").fill("ge")
      eq((await painted("#cl")).join(","), "Generate Report,Grep", "both rows match and rank")
      eq(await notesLast(), true, "still below the rows while searching")
    })
  })

  await test("Enter that confirms an IME composition runs no command", async () => {
    await mount(["ui/command/command.jsx"], ({ h, kit, log }) => () =>
      h(kit.Command, null, h(kit.CommandInput, { id: "ci" }), h(kit.CommandList, null, h(kit.CommandItem, { value: "deploy", onSelect: () => log.push("ran") }, "Deploy"))),
    async ({ at, log }) => {
      const enter = (init) => at("#ci").evaluate((el, init) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })), init)
      await page.waitForFunction(() => document.querySelector("#ci").getAttribute("aria-activedescendant"))
      await enter({ isComposing: true })
      await enter({ keyCode: 229 })
      eq(await log(), "[]", "both spellings of a composing Enter")
      await enter({})
      eq(await log(), '["ran"]', "a plain Enter runs it")
    })
  })
}

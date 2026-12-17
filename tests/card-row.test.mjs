import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  const warnings = []
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") warnings.push(msg.text())
  })
  await openRoute(page, baseUrl, "card-row")

  // One character per half-card track, a letter per cell, "." for an empty track; a cell whose
  // edges miss the grid's resolved track lines reads as a string naming it.
  const layout = (pg, width) =>
    page.evaluate(async ({ pg, width }) => {
      const row = document.querySelector(`[data-pg="${pg}"]`)
      row.style.inlineSize = `${width}px`
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const grid = row.querySelector(".card-row-grid")
      const style = getComputedStyle(grid)
      const tracks = style.gridTemplateColumns.split(" ").map(parseFloat)
      const gap = parseFloat(style.columnGap)
      const box = grid.getBoundingClientRect()
      const rtl = style.direction === "rtl"
      const used = tracks.reduce((sum, track) => sum + track, 0) + gap * (tracks.length - 1)
      const starts = []
      const ends = []
      let x = (box.width - used) / 2
      for (const track of tracks) {
        starts.push(x)
        ends.push(x + track)
        x += track + gap
      }
      const rows = []
      let top = null
      for (const [i, cell] of [...grid.children].entries()) {
        const r = cell.getBoundingClientRect()
        const from = rtl ? box.right - r.right : r.left - box.left
        const to = rtl ? box.right - r.left : r.right - box.left
        const first = starts.findIndex((s) => Math.abs(s - from) < 0.5)
        const last = ends.findIndex((e) => Math.abs(e - to) < 0.5)
        if (first < 0 || last < 0) return `cell ${i} at ${from}-${to} is off ${tracks.length} tracks`
        if (top === null || Math.abs(r.top - top) > 0.5) {
          rows.push(Array(tracks.length).fill("."))
          top = r.top
        }
        rows.at(-1).fill(String.fromCharCode(97 + i), first, last + 1)
      }
      return rows.map((cells) => cells.join(""))
    }, { pg, width })

  const shapes = async (pg, widths) => {
    const out = []
    for (const width of widths) out.push(await layout(pg, width))
    return JSON.stringify(out)
  }
  const same = async (pg, widths, expected) => eq(await shapes(pg, widths), JSON.stringify(expected))

  const cells = (pg) =>
    page.locator(`[data-pg="${pg}"] .card-row-item`).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        const card = el.firstElementChild?.getBoundingClientRect()
        return { left: r.left, right: r.right, width: r.width, height: r.height, card: card ? card.height : null }
      }),
    )

  await test("five cards stand 5 across, then 3 over 2 where 4 or 3 fit, then 2, 2 and 1, then stack", async () => {
    await same("cr-five", [1300, 1000, 800, 600, 400], [
      ["aabbccddee"],
      ["aabbcc", ".ddee."],
      ["aabbcc", ".ddee."],
      ["aabb", "ccdd", ".ee."],
      ["aa", "bb", "cc", "dd", "ee"],
    ])
  })

  await test("the row steps up where one more card fits at the narrowest card width with the widest density's gaps", async () => {
    await same("cr-five", [1244, 1243, 476, 475], [
      ["aabbccddee"],
      ["aabbcc", ".ddee."],
      ["aabb", "ccdd", ".ee."],
      ["aa", "bb", "cc", "dd", "ee"],
    ])
  })

  await test("cards share the row's width up to the widest card width, and the row sits centered", async () => {
    await layout("cr-five", 1300)
    for (const cell of await cells("cr-five")) near(cell.width, (1300 - 4 * 24) / 5, 0.5)
    await layout("cr-five", 2000)
    const wide = await cells("cr-five")
    for (const cell of wide) near(cell.width, 290, 0.5)
    const box = await page.locator('[data-pg="cr-five"]').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right }
    })
    near(wide[0].left - box.left, box.right - wide.at(-1).right, 0.5)
    eq(wide[0].left - box.left > 100, true, "the five cards leave room either side")
  })

  await test("every cell stretches its card to the row's height", async () => {
    await layout("cr-five", 1300)
    const headers = await page.locator('[data-pg="cr-five"] .card-header').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    )
    eq(headers.at(-1) > headers[0] + 10, true, `the last card's content is taller: ${headers}`)
    const row = await cells("cr-five")
    for (const cell of row) {
      near(cell.height, row[0].height, 0.5)
      near(cell.card, cell.height, 0.5)
    }
  })

  await test("three cards stand in one row wherever 3 fit, then 2 over 1; six stand 3 over 3", async () => {
    await same("cr-three", [1300, 1000, 800, 600], [["aabbcc"], ["aabbcc"], ["aabbcc"], ["aabb", ".cc."]])
    await same("cr-six", [1300], [["aabbcc", "ddeeff"]])
  })

  await test("seven single cards at three across stand 3, 2 and 2", async () => {
    const rows = await layout("cr-seven", 800)
    eq(JSON.stringify(rows.map((row) => row.replace(/\./g, "").length / 2)), JSON.stringify([3, 2, 2]))
    await same("cr-seven", [1300, 1000, 800], [
      ["aabbccdd", ".eeffgg."],
      ["aabbccdd", ".eeffgg."],
      ["aabbcc", ".ddee.", ".ffgg."],
    ])
  })

  await test("under spacious density every card is still at least 13.75rem wide", async () => {
    const row = page.locator('[data-pg="cr-five"]')
    const gap = () => row.evaluate((el) => getComputedStyle(el.querySelector(".card-row-grid")).columnGap)
    eq(await gap(), "24px")
    await row.evaluate((el) => el.setAttribute("data-density", "spacious"))
    try {
      eq(await gap(), "30px")
      await same("cr-five", [1244, 1243], [["aabbccddee"], ["aabbcc", ".ddee."]])
      for (const width of [1244, 1196, 476, 464]) {
        await layout("cr-five", width)
        for (const cell of await cells("cr-five")) eq(cell.width > 219.5, true, `a ${cell.width}px card at ${width}px`)
      }
    } finally {
      await row.evaluate((el) => el.removeAttribute("data-density"))
    }
  })

  await test("a max above 5 still holds the row to 5 across", async () => {
    await same("cr-max-8", [1300, 800], [
      ["aabbccdd", "eeffgghh"],
      ["aabbcc", "ddeeff", ".gghh."],
    ])
  })

  await test("a max of 2 holds every width to 2 across, and a max of 1 stacks", async () => {
    await same("cr-max-2", [1300, 1000, 800, 600], Array(4).fill(["aabb", ".cc."]))
    await same("cr-max-1", [1300, 1000, 800, 600], Array(4).fill(["aa", "bb"]))
  })

  await test("a spanning card takes its columns and the gaps between them, and counts as that many cards", async () => {
    await same("cr-span", [1300, 800, 600], [["aaaabb"], ["aaaabb"], ["aaaa", ".bb."]])
    const [wide, narrow] = await cells("cr-span")
    near(wide.width, narrow.width * 2 + 24, 0.5)
  })

  await test("a span wider than the cards that fit narrows to their columns", async () => {
    await same("cr-span-wide", [1300, 800, 600], [["aaaaaaaabb"], ["aaaaaa", "..bb.."], ["aaaa", ".bb."]])
  })

  await test("spans that cannot pair keep the fewest rows at the narrowest width that holds them", async () => {
    await same("cr-span-pairs", [1300], [["aaaabbbb", "..cccc.."]])
    await same("cr-span-full", [1300], [["aaaaaaaaaa", "....bb...."]])
  })

  await test("a max or span that is not a whole number of at least 1 falls back, a fraction rounding down", async () => {
    await same("cr-fallback", [1300], [["aaaabbcc", ".ddeeff."]])
  })

  await test("one card stands at the widest card width, centered, --card-row-card-max sets that width, and no cards draw nothing", async () => {
    await layout("cr-one", 1300)
    const [one] = await cells("cr-one")
    near(one.width, 290, 0.5)
    const box = await page.locator('[data-pg="cr-one"]').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right }
    })
    near(one.left - box.left, box.right - one.right, 0.5)
    await layout("cr-one", 200)
    near((await cells("cr-one"))[0].width, 200, 0.5)
    await page.locator('[data-pg="cr-one"]').evaluate((el) => el.style.setProperty("--card-row-card-max", "20rem"))
    await layout("cr-one", 1300)
    near((await cells("cr-one"))[0].width, 320, 0.5)
    await page.locator('[data-pg="cr-one"]').evaluate((el) => el.style.removeProperty("--card-row-card-max"))
    const none = await page.locator('[data-pg="cr-none"]').evaluate((el) => ({
      cells: el.querySelectorAll(".card-row-item").length,
      height: el.getBoundingClientRect().height,
    }))
    eq(JSON.stringify(none), JSON.stringify({ cells: 0, height: 0 }))
  })

  await test("a row and an item take their own class, style and attributes, and span is no attribute", async () => {
    const item = await page.locator('[data-pg="cr-span-item"]').evaluate((el) => ({
      className: el.className,
      span: el.hasAttribute("span"),
      minBlockSize: getComputedStyle(el).minBlockSize,
      parent: el.parentElement.className,
    }))
    eq(JSON.stringify(item), JSON.stringify({ className: "card-row-item cr-wide", span: false, minBlockSize: "96px", parent: "card-row-grid" }))
    const row = await page.locator('[data-pg="cr-three"]').evaluate((el) => ({
      className: el.className,
      marginBlockEnd: getComputedStyle(el).marginBlockEnd,
    }))
    eq(JSON.stringify(row), JSON.stringify({ className: "card-row cr-own", marginBlockEnd: "8px" }))
    eq(await page.locator('[data-pg="cr-five"]').evaluate((el) => getComputedStyle(el).marginBlockEnd), "0px")
  })

  await test("a fragment's cards and a bare string are each a cell, a false or null child leaves no gap", async () => {
    eq(JSON.stringify(await page.locator('[data-pg="cr-fragments"] .card-row-item').allTextContents()), JSON.stringify([
      "Instances42", "vCPUs168", "Storage18 TB", "Volumes57", "Updated hourly",
    ]))
    await same("cr-fragments", [1300], [["aabbccddee"]])
  })

  await test("cells keep their DOM node across a reorder of keyed fragments, React warning of nothing", async () => {
    await page.locator('[data-pg="cr-fragments"] .card-row-item').first().evaluate((el) => {
      el.cardRowMark = true
    })
    await page.locator('[data-pg="cr-reorder"]').click()
    await page.waitForFunction(() =>
      document.querySelector('[data-pg="cr-fragments"] .card-row-item')?.textContent.startsWith("Storage"),
    )
    eq(JSON.stringify(warnings.filter((text) => /key/i.test(text))), "[]")
    eq(JSON.stringify(await page.locator('[data-pg="cr-fragments"] .card-row-item').allTextContents()), JSON.stringify([
      "Storage18 TB", "Volumes57", "Instances42", "vCPUs168", "Updated hourly",
    ]))
    eq(await page.locator('[data-pg="cr-fragments"] .card-row-item').nth(2).evaluate((el) => el.cardRowMark === true), true)
  })

  await test("right to left, the first card stands at the inline start on the right and short rows stay centered", async () => {
    await same("cr-rtl", [1300, 1000, 600], [["aabbccddee"], ["aabbcc", ".ddee."], ["aabb", "ccdd", ".ee."]])
    const rtl = await cells("cr-rtl")
    eq(rtl[0].left > rtl[1].left, true, "the first card is right of the second")
    await layout("cr-five", 1300)
    const ltr = await cells("cr-five")
    eq(ltr[0].left < ltr[1].left, true, "left to right, the first card is left of the second")
  })
}

import { readFileSync } from "node:fs"

// Chromium takes the clipboard grants. WebKit knows neither permission, writes
// to the machine's own pasteboard and refuses readText to a script, so there
// an in-page stand-in holds what the kit wrote. On Firefox every later suite
// shares this page, so the stand-in is removed when this one ends.
const clipboardAccess = async (page, origin) => {
  if (page.context().browser().browserType().name() === "chromium") {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin })
    return { dispose: async () => {} }
  }
  return page.addInitScript(() => {
    let held = ""
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          held = String(text)
        },
        readText: async () => held,
      },
    })
  })
}

export default async function run(context) {
  const clipboard = await clipboardAccess(context.page, context.baseUrl)
  try {
    await suite(context)
  } finally {
    await clipboard.dispose()
  }
}

async function suite({ page, baseUrl, test, eq }) {
  // The beads only render when motion is allowed; pin it so the host's setting
  // cannot turn this suite into a no-op.
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto(`${baseUrl}/#home`)
  await page.locator(".pg-hd-circuit-bead").first().waitFor({ state: "attached" })

  // Two reads 120ms apart inside one evaluate, so the gap is not a round trip.
  // A bead counts only while its head and its fourth circle are both showing:
  // before a circle's begin it sits at the SVG origin, and once parked it is
  // hidden at the wire's end.
  const sampleBeads = (board) =>
    page.evaluate(async (board) => {
      const centre = (el) => {
        const r = el.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      const read = () =>
        [...document.querySelectorAll(`${board} .pg-hd-circuit-bead`)].map((bead) => {
          const circles = bead.querySelectorAll("circle")
          return {
            head: centre(circles[0]),
            tail: centre(circles[3]),
            shown: Number(getComputedStyle(circles[0]).opacity) > 0.3 && Number(getComputedStyle(circles[3]).opacity) > 0.3,
          }
        })
      const first = read()
      await new Promise((resolve) => setTimeout(resolve, 120))
      const second = read()
      return { bus: centre(document.querySelector(".pg-hd-circuit-bus")), first, second }
    }, board)

  const beadsRunIntoTheCommand = async (board) => {
    const seen = new Map()
    for (let round = 0; round < 40 && seen.size < 3; round++) {
      const { bus, first, second } = await sampleBeads(board)
      first.forEach((a, i) => {
        const b = second[i]
        if (!a.shown || !b.shown) return
        const move = { x: b.head.x - a.head.x, y: b.head.y - a.head.y }
        if (Math.hypot(move.x, move.y) <= 2) return
        const dist = (p) => Math.hypot(p.x - bus.x, p.y - bus.y)
        seen.set(i, {
          approaches: dist(b.head) < dist(a.head),
          headLeads: (a.head.x - a.tail.x) * move.x + (a.head.y - a.tail.y) * move.y > 0,
        })
      })
      await page.waitForTimeout(150)
    }
    eq(seen.size >= 3, true, `moving beads observed (${seen.size})`)
    for (const [i, s] of seen) {
      eq(s.approaches, true, `bead ${i} moves toward the command`)
      eq(s.headLeads, true, `bead ${i} has its head in front of its tail`)
    }
  }

  await test("beads run from each chip into the command, head first", () => beadsRunIntoTheCommand(".pg-hd-circuit"))

  await test("beads are painted before the chips, so they pass under them", async () => {
    const order = await page.evaluate(() => {
      const beads = [...document.querySelectorAll(".pg-hd-circuit .pg-hd-circuit-bead")]
      const chips = [...document.querySelectorAll(".pg-hd-circuit .pg-hd-circuit-chip")]
      return {
        beads: beads.length,
        chips: chips.length,
        allBefore: beads.every((b) => chips.every((c) => b.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)),
      }
    })
    eq(order.beads, 6, "bead count")
    eq(order.chips, 6, "chip count")
    eq(order.allBefore, true, "every bead precedes every chip")
  })

  await test("a wire crossing the Command chip never shows a bead on top of it", async () => {
    // (310, 568) in the 1440×720 view box: inside the Command chip, on the
    // second wire's vertical run, the stretch its beads travel under the chip.
    const hits = await page.evaluate(async () => {
      const svg = document.querySelector(".pg-hd-circuit")
      const point = new DOMPoint(310, 568).matrixTransform(svg.getScreenCTM())
      const out = []
      for (let i = 0; i < 20; i++) {
        const el = document.elementFromPoint(point.x, point.y)
        out.push(el?.closest(".pg-hd-circuit-chip") ? "chip" : el?.closest(".pg-hd-circuit-bead") ? "bead" : el?.tagName ?? "none")
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
      return out
    })
    eq(hits.every((hit) => hit === "chip"), true, `hits ${[...new Set(hits)].join(",")}`)
  })

  await test("above 64rem the strip stays hidden behind the full board", async () => {
    eq(await page.locator(".pg-hd-strip").evaluate((el) => getComputedStyle(el).display), "none")
    eq(await page.locator(".pg-hd-circuit").evaluate((el) => getComputedStyle(el).display), "block")
  })

  await test("at 390 the strip replaces the board, every wire ends on the command's top edge, and each label sits inside its chip", async () => {
    await page.setViewportSize({ width: 390, height: 900 })
    try {
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".pg-hd-circuit")).display === "none")
      eq(await page.locator(".pg-hd-strip").evaluate((el) => getComputedStyle(el).display), "block", "precondition: strip shown")
      const geometry = await page.evaluate(() => {
        const svg = document.querySelector(".pg-hd-strip")
        const field = document.querySelector(".pg-hd-install").getBoundingClientRect()
        const ends = [...svg.querySelectorAll("path.pg-hd-circuit-trace")].map((path) => {
          const p = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM())
          return { x: p.x, y: p.y }
        })
        const labels = [...svg.querySelectorAll(".pg-hd-circuit-chip")].map((chip) => {
          const box = chip.querySelector("rect").getBoundingClientRect()
          const text = chip.querySelector("text").getBoundingClientRect()
          return { label: chip.textContent, inside: text.left >= box.left && text.right <= box.right && text.top >= box.top && text.bottom <= box.bottom }
        })
        return { field: { left: field.left, right: field.right, top: field.top }, ends, labels }
      })
      eq(geometry.ends.length, 5, "wire count")
      for (const [i, end] of geometry.ends.entries()) {
        eq(Math.abs(end.y - geometry.field.top) <= 1, true, `wire ${i} ends at y ${end.y}, command top ${geometry.field.top}`)
        eq(end.x > geometry.field.left && end.x < geometry.field.right, true, `wire ${i} ends at x ${end.x}`)
      }
      for (const { label, inside } of geometry.labels) eq(inside, true, `${label} inside its chip`)
      await beadsRunIntoTheCommand(".pg-hd-strip")
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  await test("each wire's end node sits on the wire's last point, on the board and the strip", async () => {
    const misses = await page.evaluate(() =>
      [".pg-hd-circuit", ".pg-hd-strip"].flatMap((board) => {
        const wires = [...document.querySelectorAll(`${board} path.pg-hd-circuit-trace:not(.pg-hd-circuit-trace--faint)`)]
        const nodes = [...document.querySelectorAll(`${board} .pg-hd-circuit-node`)]
        if (wires.length !== nodes.length) return [`${board}: ${wires.length} wires, ${nodes.length} nodes`]
        return wires.flatMap((wire, i) => {
          const p = wire.getPointAtLength(wire.getTotalLength())
          const node = nodes[i]
          return Math.hypot(p.x - node.cx.baseVal.value, p.y - node.cy.baseVal.value) < 0.5 ? [] : [`${board} wire ${i}`]
        })
      }),
    )
    eq(misses.join(" | "), "")
  })

  await test("with reduced motion the strip keeps its chips and wires and drops its beads", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await page.waitForFunction(() => document.querySelectorAll(".pg-hd-circuit-bead").length === 0)
      eq(await page.locator(".pg-hd-strip .pg-hd-circuit-chip").count(), 5)
      eq(await page.locator(".pg-hd-strip path.pg-hd-circuit-trace").count(), 5)
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" })
      await page.locator(".pg-hd-strip .pg-hd-circuit-bead").first().waitFor({ state: "attached" })
    }
  })

  await test("the install field below the buttons copies the README's install command, says Copied, then Copy again", async () => {
    // A read that matches only proves a write if the clipboard held something else first.
    const sentinel = "__clipboard-not-written__"
    await page.evaluate((s) => navigator.clipboard.writeText(s), sentinel)
    eq(await page.evaluate(() => navigator.clipboard.readText()), sentinel, "precondition: clipboard holds the sentinel")

    const field = page.locator(".pg-hd-install")
    const ctas = await page.locator(".pg-hd-ctas").boundingBox()
    const box = await field.boundingBox()
    eq(box.y > ctas.y + ctas.height, true, `field starts ${box.y}, buttons end ${ctas.y + ctas.height}`)
    eq(await field.evaluate((el) => el.classList.contains("copy-field")), true, "the kit's CopyField")

    const shown = await field.locator(".copy-field-value").textContent()
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
    eq(readme.includes(`\n${shown}`), true, `README installs with ${shown}`)

    const button = field.locator(".copy-field-btn")
    const labelled = (want) =>
      page.waitForFunction((w) => document.querySelector(".pg-hd-install .copy-field-btn").getAttribute("aria-label") === w, want, { timeout: 5000 })
    eq(await button.getAttribute("aria-label"), "Copy install command")
    await button.click()
    await labelled("Copied")
    eq(await page.evaluate(() => navigator.clipboard.readText()), shown)
    await labelled("Copy install command")
  })
}

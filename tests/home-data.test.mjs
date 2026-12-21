const WIDTHS = [320, 360, 390, 507, 640, 768, 1024, 1025, 1440]
const REGIONS = ["All regions", "Americas", "Europe", "Asia-Pacific"]
const GROUP = '.pg-sd-head [role="radiogroup"][aria-label="Region"]'

export default async function run({ page, baseUrl, test, eq }) {
  const settle = () => page.waitForTimeout(250)
  const openHome = async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${baseUrl}/#home`)
    for (const section of [".pg-ss", ".pg-sd"]) await page.locator(section).waitFor()
  }
  const pick = (label) => page.locator(GROUP).getByText(label, { exact: true }).click()
  // CI's Linux fonts run wider than macOS's; letter-spacing widens every face alike.
  const withText = async (wide, fn) => {
    const tag = wide ? await page.addStyleTag({ content: "* { letter-spacing: 0.06em !important; }" }) : null
    try {
      await fn()
    } finally {
      await tag?.evaluate((el) => el.remove())
    }
  }

  await page.emulateMedia({ reducedMotion: "reduce" })
  await openHome()

  await test("the studio's radius slider is at most 31rem wide wherever the controls stack over the stage", async () => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await settle()
      const at = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect()
        return { slider: box(".pg-ss-controls .slider").width, stacked: box(".pg-ss-controls").bottom <= box(".pg-ss-stage").top }
      })
      eq(at.stacked, width <= 1024, `${width}: precondition: controls over the stage`)
      eq(at.slider > 0 && at.slider <= 496, true, `${width}: slider ${at.slider}px wide`)
    }
  })

  await test("on a tablet the studio's controls sit two to a row, and on a phone one", async () => {
    for (const [width, perRow] of [[390, 1], [768, 2], [1024, 2]]) {
      await page.setViewportSize({ width, height: 900 })
      await settle()
      const lefts = await page.locator(".pg-ss-controls > *").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)))
      eq(new Set(lefts).size, perRow, `${width}: columns at ${lefts}`)
    }
  })

  const switchHolds = async (wide, dir) => {
    const group = page.locator(GROUP)
    await group.evaluate((el, value) => el.setAttribute("dir", value), dir)
    try {
      await withText(wide, async () => {
        // 458 is the widest window with the grid and 460 a row with the least room to spare.
        for (const width of [...WIDTHS, 458, 460]) {
          await page.setViewportSize({ width, height: 900 })
          await settle()
          const items = await group.locator('[role="radio"]').evaluateAll((els) =>
            els.map((el) => {
              const { left, right, top, bottom, height } = el.getBoundingClientRect()
              const range = document.createRange()
              range.selectNodeContents(el)
              const text = range.getBoundingClientRect()
              const style = getComputedStyle(el)
              return {
                left, right, top, bottom, height,
                whole: text.left >= left && text.right <= right,
                border: parseFloat(style.borderTopWidth),
                round: ["TopLeft", "TopRight", "BottomLeft", "BottomRight"].filter((corner) => parseFloat(style[`border${corner}Radius`]) > 0).join(),
              }
            }),
          )
          const at = `${width} ${dir}${wide ? " wide text" : ""}`
          const rows = new Set(items.map((item) => Math.round(item.top))).size
          eq(rows, width <= 458 ? 2 : 1, `${at}: rows`)
          eq(items.every((item) => item.whole), true, `${at}: labels whole`)
          eq(new Set(items.map((item) => item.height)).size, 1, `${at}: item heights ${items.map((item) => item.height)}`)
          eq(items.every((item) => item.left >= 0 && item.right <= width), true, `${at}: inside the window`)
          const [start, end] = dir === "rtl" ? ["Right", "Left"] : ["Left", "Right"]
          const corners = rows === 2
            ? [`Top${start}`, `Top${end}`, `Bottom${start}`, `Bottom${end}`]
            : [`Top${start},Bottom${start}`, "", "", `Top${end},Bottom${end}`]
          eq(items.map((item) => item.round).join(" | "), corners.join(" | "), `${at}: rounded corners`)
          const [a, b, c] = items
          const across = dir === "rtl" ? a.left - b.right : b.left - a.right
          eq(Math.round(across * 10) / 10, -a.border, `${at}: neighbours share one border`)
          if (rows === 2) eq(Math.round((c.top - a.bottom) * 10) / 10, -a.border, `${at}: rows share one border`)
        }
      })
    } finally {
      await group.evaluate((el) => el.removeAttribute("dir"))
    }
  }

  await test("the studio's Density switch is one fused row at every width, and at 320 when its text runs wider", async () => {
    const holds = async (at) => {
      const items = await page.locator('.pg-ss-controls [role="radiogroup"][aria-label="Density"] [role="radio"]').evaluateAll((els) =>
        els.map((el) => {
          const { left, right, top } = el.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(el)
          const text = range.getBoundingClientRect()
          const column = el.closest(".pg-ss-control").getBoundingClientRect()
          return { top, whole: text.left >= left && text.right <= right, inside: left >= column.left - 0.5 && right <= column.right + 0.5 }
        }),
      )
      eq(items.length, 3, "precondition: items")
      eq(new Set(items.map((item) => item.top)).size, 1, `${at}: rows at ${items.map((item) => item.top)}`)
      eq(items.every((item) => item.whole), true, `${at}: labels whole`)
      eq(items.every((item) => item.inside), true, `${at}: inside its column`)
    }
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await settle()
      await holds(width)
    }
    await page.setViewportSize({ width: 320, height: 900 })
    await withText(true, async () => {
      await settle()
      await holds("320 wide text")
    })
  })

  for (const dir of ["ltr", "rtl"]) {
    await test(`${dir}: the region switch is one fused row, or an even 2 by 2 on a phone, round on its outer corners alone`, () => switchHolds(false, dir))
    await test(`${dir}: the region switch holds its shape when its text runs wider`, () => switchHolds(true, dir))
  }

  await test("at 390 the arrow keys walk all four regions, and the checked one keeps its border over its neighbours'", async () => {
    await page.setViewportSize({ width: 390, height: 900 })
    await pick("All regions")
    const seen = []
    for (let i = 0; i < REGIONS.length; i++) {
      const state = await page.locator(`${GROUP} [aria-checked="true"]`).evaluate((el) => {
        el.scrollIntoView({ block: "center" })
        const { left, right, top, bottom } = el.getBoundingClientRect()
        const [x, y] = [(left + right) / 2, (top + bottom) / 2]
        const edges = [[left + 0.5, y], [right - 0.5, y], [x, top + 0.5], [x, bottom - 0.5]]
        return { name: el.textContent, onTop: edges.every(([ex, ey]) => document.elementFromPoint(ex, ey) === el) }
      })
      seen.push(state.name)
      eq(state.onTop, true, `${state.name}: every edge on top`)
      await page.keyboard.press("ArrowRight")
    }
    eq(seen.join(), REGIONS.join(), "regions in arrow order")
    await pick("All regions")
  })

  // 1025 is the narrowest three cards to a row.
  const statsHold = (wide, widths) =>
    withText(wide, async () => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        for (const region of REGIONS) {
          await pick(region)
          await settle()
          const stats = await page.locator(".pg-sd-kpi").evaluateAll((els) =>
            els.map((el) => {
              const range = document.createRange()
              range.selectNodeContents(el.querySelector("strong"))
              const spark = el.querySelector(".sparkline").getBoundingClientRect()
              return {
                text: el.querySelector("strong").textContent,
                gap: spark.left - range.getBoundingClientRect().right,
                width: spark.width,
                height: spark.height,
                inside: spark.right <= el.getBoundingClientRect().right,
              }
            }),
          )
          eq(stats.length, 3, "precondition: stats")
          for (const stat of stats) {
            const at = `${width} ${region}${wide ? " wide text" : ""}: ${stat.text}`
            eq(stat.gap >= 8, true, `${at} ends ${stat.gap}px before its sparkline`)
            eq(stat.height, 36, `${at} sparkline height`)
            eq(stat.width >= 32 && stat.inside, true, `${at} sparkline ${stat.width}px wide, inside its card`)
          }
        }
      }
      await pick("All regions")
    })

  await test("no stat runs into its sparkline, for any region at any width", () => statsHold(false, WIDTHS))
  await test("no stat runs into its sparkline when its text runs wider", () => statsHold(true, [320, 360, 1025]))

  await test("at 320 each stat's sparkline dot stays round", async () => {
    await page.setViewportSize({ width: 320, height: 900 })
    await pick("All regions")
    await settle()
    const dots = await page.locator(".pg-sd-kpi .sparkline-dot").evaluateAll((els) =>
      els.map((el) => {
        const { width, height } = el.getBoundingClientRect()
        return `${Math.round(width * 10) / 10}x${Math.round(height * 10) / 10}`
      }),
    )
    eq(dots.length, 3, "precondition: dots")
    eq(dots.join(), "4x4,4x4,4x4", "dot boxes")
  })

  await test("the flow chart's middle bar equals its regions, its plans and the Revenue stat, for every region", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const region of REGIONS) {
      await pick(region)
      await settle()
      const flow = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll(".pg-sd .chart-sankey-node")].map((el) => ({ id: el.dataset.id, value: Number(el.dataset.value), x: Number(el.getAttribute("x")) }))
        const svg = document.querySelector(".pg-sd .chart-sankey svg")
        return {
          nodes,
          stat: document.querySelector(".pg-sd-kpi strong").textContent,
          spoken: document.getElementById(svg.getAttribute("aria-describedby")).textContent,
        }
      })
      const xs = [...new Set(flow.nodes.map((node) => node.x))].sort((a, b) => a - b)
      eq(xs.length, 3, `${region}: columns`)
      const column = (i) => flow.nodes.filter((node) => node.x === xs[i])
      // Sums of tenths carry float noise.
      const total = (nodes) => nodes.reduce((n, node) => n + node.value, 0).toFixed(1)
      eq(column(0).length, region === "All regions" ? 3 : 1, `${region}: regions`)
      eq(column(1).map((node) => node.id).join(), "revenue", `${region}: middle column`)
      eq(column(2).length, 4, `${region}: plans`)
      eq(total(column(0)), total(column(1)), `${region}: regions add up to the middle bar`)
      eq(total(column(2)), total(column(1)), `${region}: plans add up to the middle bar`)
      eq(`$${Math.round(column(1)[0].value)}k`, flow.stat, `${region}: middle bar and Revenue stat`)
      eq(flow.spoken.startsWith(`${flow.stat} of revenue.`), true, `${region}: spoken total "${flow.spoken}"`)
    }
    await pick("All regions")
  })

  await test("the flow chart gives each plan the revenue its table row gives, for every region", async () => {
    for (const region of REGIONS) {
      await pick(region)
      await settle()
      const plans = await page.evaluate(() => {
        const spoken = document.getElementById("pg-sd-flow").textContent.split(" To ")[1]
        return [...document.querySelectorAll(".pg-sd tbody tr")].map((row) => {
          const name = row.cells[0].textContent
          return { name, table: row.cells[3].textContent, spoken: spoken.match(new RegExp(`${name} (\\$[\\d,]+k)`))[1], bar: document.querySelector(`.pg-sd .chart-sankey-node[data-id="${name.toLowerCase()}"]`).dataset.value }
        })
      })
      eq(plans.length, 4, "precondition: plans")
      for (const plan of plans) {
        eq(plan.spoken, plan.table, `${region} ${plan.name}: spoken and table`)
        eq(`$${Math.round(plan.bar)}k`, plan.table, `${region} ${plan.name}: bar and table`)
      }
    }
    await pick("All regions")
  })

  await test("the flow chart's bars stand apart and no label covers a bar or another label, for any region", async () => {
    for (const width of [320, 360, 390, 1025, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const region of REGIONS) {
        await pick(region)
        await settle()
        const found = await page.evaluate(() => {
          const all = (selector) => [...document.querySelectorAll(`.pg-sd ${selector}`)].map((el) => ({ name: el.textContent || el.dataset.id, box: el.getBoundingClientRect() }))
          const [bars, labels] = [all(".chart-sankey-node"), all(".chart-sankey-label")]
          const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
          const lefts = [...new Set(bars.map((bar) => Math.round(bar.box.left)))].sort((a, b) => a - b)
          const card = document.querySelector(".pg-sd-view:has(.chart-sankey)").getBoundingClientRect()
          return {
            count: labels.length,
            gap: Math.min(lefts[1] - lefts[0], lefts[2] - lefts[1]) - bars[0].box.width,
            hits: labels.flatMap((label, i) => [...bars, ...labels.slice(i + 1)].filter((other) => meet(label.box, other.box)).map((other) => `${label.name} on ${other.name}`)),
            out: labels.filter((label) => label.box.left < card.left || label.box.right > card.right).map((label) => label.name),
          }
        })
        eq(found.count, region === "All regions" ? 8 : 6, `${width} ${region}: precondition: labels`)
        eq(found.gap >= 16, true, `${width} ${region}: ${found.gap}px between bars`)
        eq(found.hits.join(" | "), "", `${width} ${region}: overlaps`)
        eq(found.out.join(" | "), "", `${width} ${region}: labels past the card`)
      }
    }
    await pick("All regions")
  })

  // A band is one thick stroke: on a curve too tight for its width the stroke
  // swings past the bars and past the thin edge lines drawn along it.
  await test("the flow chart's bands stay between their bars and under their edge lines, and none reaches the Revenue label, for any region", async () => {
    for (const width of [320, 360, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const region of REGIONS) {
        await pick(region)
        await settle()
        const found = await page.evaluate(() => {
          const links = [...document.querySelectorAll(".pg-sd .chart-sankey-link")]
          const label = document.querySelector('.pg-sd .chart-sankey-label[data-index="0"]').getBoundingClientRect()
          const past = new Set()
          const covers = new Set()
          let spill = 0
          for (const link of links) {
            const name = `${link.dataset.source}-${link.dataset.target}`
            const at = (x, y) => link.isPointInStroke(new DOMPoint(x, y))
            const half = Number(link.getAttribute("stroke-width")) / 2
            const length = link.getTotalLength()
            const [start, end] = [link.getPointAtLength(0), link.getPointAtLength(length)]
            const [top, bottom] = [Math.min(start.y, end.y) - half - 10, Math.max(start.y, end.y) + half + 10]
            for (let y = top; y <= bottom; y += 2) {
              for (let d = 1; d <= 25; d += 2) if (at(start.x - d, y) || at(end.x + d, y)) past.add(name)
            }
            for (let i = 1; i < 20; i++) {
              const { x, y } = link.getPointAtLength((length * i) / 20)
              for (const side of [-1, 1]) {
                let out = 0
                while (out < 20 && at(x, y + side * (half + out + 0.5))) out += 0.5
                spill = Math.max(spill, out)
              }
            }
            const toLocal = link.getScreenCTM().inverse()
            for (let x = label.left; x <= label.right; x += 2) {
              for (let y = label.top; y <= label.bottom; y += 2) {
                const point = new DOMPoint(x, y).matrixTransform(toLocal)
                if (at(point.x, point.y)) covers.add(name)
              }
            }
          }
          return { count: links.length, past: [...past].join(), covers: [...covers].join(), spill }
        })
        eq(found.count, region === "All regions" ? 7 : 5, `${width} ${region}: precondition: bands`)
        eq(found.past, "", `${width} ${region}: bands past their bars`)
        eq(found.spill <= 1.5, true, `${width} ${region}: a band spills ${found.spill}px past its edge line`)
        eq(found.covers, "", `${width} ${region}: bands under the Revenue label`)
      }
    }
    await pick("All regions")
  })

  await test("on a phone no flow label passes its card at Large text and Heavy weight", async () => {
    try {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto("about:blank")
        await page.goto(`${baseUrl}/?theme=ink-10-comfortable-text.large-weight.heavy#home`)
        await page.locator('.pg-sd .chart-sankey-node[data-id="revenue"]').waitFor()
        await settle()
        const at = await page.evaluate(() => {
          const card = document.querySelector(".pg-sd-flow").getBoundingClientRect()
          return {
            scale: getComputedStyle(document.documentElement).getPropertyValue("--text-scale").trim(),
            out: [...document.querySelectorAll(".pg-sd-flow .chart-sankey-label")]
              .filter((el) => el.getBoundingClientRect().left < card.left || el.getBoundingClientRect().right > card.right)
              .map((el) => el.textContent),
          }
        })
        eq(at.scale, "1.125", `${width}: precondition: Large text`)
        eq(at.out.join(" | "), "", `${width}: labels past the card`)
      }
    } finally {
      await page.evaluate(() => localStorage.removeItem("pg-theme"))
      await page.goto("about:blank")
    }
  })

  for (const scheme of ["light", "dark"]) {
    await test(`${scheme}: the middle bar stands at least 3:1 off its card`, async () => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto("about:blank")
      await openHome()
      eq(await page.evaluate(() => document.documentElement.classList.contains("dark")), scheme === "dark", "precondition: site follows the scheme")
      await page.locator('.pg-sd .chart-sankey-node[data-id="revenue"]').waitFor()
      const ratio = await page.evaluate(() => {
        const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
        const luminance = (color) => {
          context.fillStyle = color
          context.fillRect(0, 0, 1, 1)
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const bar = luminance(getComputedStyle(document.querySelector('.pg-sd .chart-sankey-node[data-id="revenue"]')).fill)
        const card = luminance(getComputedStyle(document.querySelector(".pg-sd-view")).backgroundColor)
        return (Math.max(bar, card) + 0.05) / (Math.min(bar, card) + 0.05)
      })
      eq(ratio >= 3, true, `contrast ${ratio.toFixed(2)}`)
    })
  }

  await page.emulateMedia({ colorScheme: null, reducedMotion: null })
  await page.goto("about:blank")
  await page.setViewportSize({ width: 1280, height: 720 })
}

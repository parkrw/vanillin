import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "tile-chart")

  const host = (pg) => page.locator('[data-pg="' + pg + '"]')
  const image = (pg, i = 0) => host(pg).locator("[role=img]").nth(i)
  const names = (pg) => host(pg).locator("[role=img]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))
  const json = (a, b, message) => eq(JSON.stringify(a), JSON.stringify(b), message)
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

  const arcs = (pg, i = 0) =>
    image(pg, i).evaluate((svg) =>
      [...svg.querySelectorAll(".chart-sector")].map((el) => ({
        key: el.closest("[data-key]").dataset.key,
        start: Number(el.dataset.start),
        end: Number(el.dataset.end),
        fill: getComputedStyle(el).fill,
      })),
    )
  const centers = (pg, i = 0) => image(pg, i).locator(".tile-chart-center").allTextContents()
  // Resolved through fill, inside the chart, so light-dark() and the chart's own properties apply.
  const color = (pg, value, i = 0) =>
    image(pg, i).evaluate((svg, value) => {
      const probe = document.createElementNS("http://www.w3.org/2000/svg", "rect")
      probe.style.fill = value
      ;(svg.matches("svg") ? svg : svg.parentElement).append(probe)
      const out = getComputedStyle(probe).fill
      probe.remove()
      return out
    }, value)
  const bars = (pg, i = 0) =>
    image(pg, i).evaluate((svg) => {
      const floor = svg.getBoundingClientRect()
      return [...svg.querySelectorAll(".chart-bar")].map((el) => {
        const box = el.getBoundingClientRect()
        return { index: Number(el.dataset.index), x: box.x - floor.x, height: box.height / floor.height, opacity: Number(getComputedStyle(el).fillOpacity) }
      })
    })
  const line = (pg, i = 0) =>
    image(pg, i).evaluate((svg) => ({
      box: { width: svg.clientWidth || svg.getBoundingClientRect().width, height: svg.getBoundingClientRect().height },
      paths: [...svg.querySelectorAll(".chart-line")].map((el) => el.getAttribute("d")),
      washes: svg.querySelectorAll(".chart-area").length,
      dots: [...svg.querySelectorAll(".chart-reference-dot")].map((el) => ({
        x: Number(el.getAttribute("cx")),
        y: Number(el.getAttribute("cy")),
        fill: getComputedStyle(el).fill,
      })),
    }))
  const starts = (d) => [...d.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])

  const hover = async (pg, i, fx, fy) => {
    const target = image(pg, i)
    const box = await target.evaluate((el) => {
      el.scrollIntoView({ block: "center", behavior: "instant" })
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy)
    await frames()
    return box
  }
  const leave = async () => {
    await page.mouse.move(2, 2)
    await page.waitForFunction(() => !document.querySelector(".tile-chart-tooltip, .tooltip:popover-open"))
  }
  const tip = () =>
    page.evaluate(() => {
      const el = document.querySelector(".tile-chart-tooltip")
      if (!el) return null
      const text = (root, part) => root.querySelector(".chart-tooltip-" + part)?.textContent ?? null
      const r = el.getBoundingClientRect()
      return {
        label: text(el, "label"),
        rows: [...el.querySelectorAll(".chart-tooltip-item")].map((item) => [text(item, "name"), text(item, "value")]),
        swatches: [...el.querySelectorAll(".chart-tooltip-indicator")].map((swatch) => swatch.style.getPropertyValue("--chart-indicator")),
        marked: [...el.querySelectorAll("[data-active-series]")].map((item) => text(item, "name")),
        open: el.matches(":popover-open"),
        hidden: el.getAttribute("aria-hidden"),
        box: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      }
    })

  // Props no demo needs: the component rendered into a scratch host, read, and removed.
  const url = "/@fs/" + repoRoot.replace(/^\//, "") + "ui/tile-chart/tile-chart.jsx"
  const mount = (name, props, reader) =>
    page.evaluate(
      async ({ url, name, props, reader }) => {
        const react = await import("/@id/react")
        const dom = await import("/@id/react-dom")
        const client = await import("/@id/react-dom/client")
        const h = react.createElement ?? react.default.createElement
        const flushSync = dom.flushSync ?? dom.default.flushSync
        const createRoot = client.createRoot ?? client.default.createRoot
        const kit = await import(url)
        const chart = await import(url.replace("ui/tile-chart/tile-chart.jsx", "ui/chart/chart.jsx"))
        const el = document.createElement("div")
        document.querySelector("main").append(el)
        const root = createRoot(el)
        const tree = kit[name] ? h(kit[name], props) : new Function("h", "kit", "chart", "return (" + name + ")(h, kit, chart)")(h, kit, chart)
        flushSync(() => root.render(tree))
        const out = new Function("el", "return (" + reader + ")(el)")(el)
        root.unmount()
        el.remove()
        return out
      },
      { url, name: String(name), props, reader: String(reader) },
    )
  const readTip = (el) => [
    el.querySelector(".chart-tooltip-label")?.textContent ?? null,
    [...el.querySelectorAll(".chart-tooltip-item")].map((item) => [item.querySelector(".chart-tooltip-name").textContent, item.querySelector(".chart-tooltip-value").textContent, item.dataset.activeSeries ?? null]),
  ]
  const nameOf = (name, props) => mount(name, props, (el) => el.querySelector("[role=img]").getAttribute("aria-label"))

  await test("ring parts run clockwise from 12 o'clock for their share, a gap after each", async () => {
    const [running, stopped] = await arcs("tile-default")
    eq(running.start, 90, "starts at 12 o'clock")
    near(running.end, 90 - 3.6 * 94 * (7 / 9), 0.02, "7 of 9 of what two 3% gaps leave")
    near(running.end - stopped.start, 10.8, 0.02, "a 3% gap")
    near(stopped.end - (90 - 360), 10.8, 0.02, "a gap before 12 o'clock too")
  })

  await test("a tiny part still shows, and the ring never rounds it away to 100%", async () => {
    const [big, tiny] = await arcs("tile-ring", 0)
    eq(0.001 * 338.4 < 1, true, "precondition: its true share is under a degree")
    near(tiny.start - tiny.end, 5.4, 0.02, "1.5% of the circle")
    near(big.start - big.end, 338.4 - 5.4, 0.02, "the other part gives up the room")
    json(await centers("tile-ring", 0), ["99%"])
    json(await mount("TileChartRing", { parts: [[1, "success", "a"], [999, "muted", "b"]] }, (el) => el.querySelector(".tile-chart-center").textContent), "1%")
  })

  await test("a lone part closes the circle and reads 100%", async () => {
    const out = await mount("TileChartRing", { parts: [[5, "success", "up"], [0, "muted", "down"]] }, (el) => ({
      arcs: [...el.querySelectorAll(".chart-sector")].map((s) => [s.dataset.start, s.dataset.end]),
      center: el.querySelector(".tile-chart-center").textContent,
      name: el.querySelector("svg").getAttribute("aria-label"),
    }))
    json(out, { arcs: [["90", "-270"]], center: "100%", name: "5 up · 0 down" })
  })

  await test("the center reads a share, a count, a count of the total, or nothing", async () => {
    json(await centers("tile-default"), ["78%"])
    json(await centers("tile-ring", 1), ["2"])
    json(await centers("tile-ring", 2), ["2/4"])
    json(await centers("tile-ring", 3), [])
  })

  await test("the total sits on its count's baseline", async () => {
    const [count, total] = await image("tile-ring", 2).locator(".tile-chart-center").evaluate((el) => [0, 1].map((i) => el.getStartPositionOfChar(i).y))
    near(count, total, 0.01)
  })

  await test("a long center steps down to fit the hole", async () => {
    const size = (props) =>
      mount("TileChartRing", props, (el) => {
        const text = el.querySelector(".tile-chart-center")
        return { font: parseFloat(getComputedStyle(text).fontSize), width: text.getBoundingClientRect().width, hole: el.querySelector("svg").getBoundingClientRect().width * 0.75 }
      })
    const zero = await mount("TileChartRing", { lead: true, of: true, parts: [[0, "info", "a"], [3, "muted", "b"]] }, (el) => el.querySelector(".tile-chart-center").textContent)
    eq(zero, "0/3", "a lead of nothing still reads")
    const short = await size({ lead: true, of: true, parts: [[2, "info", "a"], [2, "muted", "b"]] })
    const long = await size({ lead: true, of: true, parts: [[412, "info", "a"], [500, "muted", "b"]] })
    eq(long.font < short.font, true, long.font + " under " + short.font)
    eq(long.width < long.hole, true, long.width + " inside " + long.hole)
  })

  await test("a center of any length fits the hole, a long count abbreviated", async () => {
    const read = (parts, of = true) =>
      mount("TileChartRing", { lead: true, of, parts }, (el) => ({
        text: el.querySelector(".tile-chart-center").textContent,
        name: el.querySelector("svg").getAttribute("aria-label"),
        width: el.querySelector(".tile-chart-center").getBoundingClientRect().width,
        hole: el.querySelector("svg").getBoundingClientRect().width * 0.75,
      }))
    const five = await read([[12345, "info", "a"], [55545, "muted", "b"]])
    const four = await read([[1234, "info", "a"], [4444, "muted", "b"]])
    const worded = await read([[3200, "info", "used", "3,200 gigabytes"], [800, "muted", "free"]])
    json([five.text, four.text, worded.text], ["12K/68K", "1.2K/5.7K", "3,200 gigabytes/4K"])
    eq(five.name, "12,345 a · 55,545 b", "the name keeps the exact counts")
    for (const m of [five, four, worded]) eq(m.width < m.hole, true, m.text + " at " + m.width + " inside " + m.hole)
    eq((await read([[12345, "info", "a"]], false)).text, "12,345", "a count that fits is not abbreviated")
  })

  await test("a center in wide letters fits the hole too", async () => {
    // Verdana is as wide as the bold face Linux falls back to; macOS's own is narrower and hides an overflow.
    const style = { fontFamily: "Verdana, 'DejaVu Sans', sans-serif" }
    for (const text of ["120時間", "時間時間時間", "WWW", "WWWWW", "MMMMMM", "mmmmm", "wwwwww", "%%%%%", "@@@@@@", "ABCDE", "OFFLINE!", "10/20", "+1234", "88888", "+12/+34", "100,000", "8888888", "88888888", "999K/999K", "МИНУТ", "ЧАСОВ", "АВСЕО", "ΩΡΕΣΝ", "ШЩЖЮЫ", "шщжюы", "ÉÈÊÀÙ"]) {
      const m = await mount("TileChartRing", { lead: true, style, parts: [[120, "info", "used", text], [48, "muted", "free"]] }, (el) => ({
        width: el.querySelector(".tile-chart-center").getBoundingClientRect().width,
        hole: el.querySelector("svg").getBoundingClientRect().width * 0.75,
      }))
      eq(m.width < m.hole, true, text + " at " + m.width + " inside " + m.hole)
    }
  })

  await test("a number grouped with a narrow space reads as large as one grouped with a comma", async () => {
    const [comma, space] = await Promise.all(
      [",", String.fromCharCode(0x202f)].map((mark) =>
        mount("TileChartRing", { lead: true, parts: [[1234, "info", "used", "1" + mark + "234"]] }, (el) => getComputedStyle(el.querySelector(".tile-chart-center")).fontSize),
      ),
    )
    eq(space, comma)
  })

  await test("center text shrinks with its chart and never grows past its step", async () => {
    const read = (name, props, size) =>
      mount(name, { ...props, style: { "--tile-chart-size": size } }, (el) => {
        const text = el.querySelector(".tile-chart-center")
        const pie = [...el.querySelectorAll("[data-role=pie]")].at(0)
        return { font: parseFloat(getComputedStyle(text).fontSize), width: text.getBoundingClientRect().width, hole: 2 * Number(pie.dataset.inner) }
      })
    const charts = { TileChartRing: { parts: [[7, "success", "a"], [2, "muted", "b"]] }, TileChartGauge: { used: 1, of: 1 }, TileChartGauges: { outer: ["a", 1, 1], inner: ["b", 1, 1] } }
    for (const [name, props] of Object.entries(charts)) {
      const [small, usual, large] = [await read(name, props, "40px"), await read(name, props, undefined), await read(name, props, "160px")]
      for (const m of [small, usual, large]) eq(m.width < m.hole, true, name + ": " + m.width + " inside " + m.hole)
      eq(small.font < usual.font, true, name + " shrinks")
      near(large.font, usual.font, 0.01, name + " keeps its step")
    }
  })

  await test("lead reads a part's text in place of its count", async () => {
    const text = await mount("TileChartRing", { lead: true, parts: [[3200, "info", "used", "3.2 TB"], [800, "muted", "free", "0.8 TB"]] }, (el) => el.querySelector(".tile-chart-center").textContent)
    eq(text, "3.2 TB")
  })

  await test("each tone paints its token, and an unknown tone reads muted", async () => {
    const fills = (await arcs("tile-ring", 3)).map((arc) => arc.fill)
    const expected = []
    for (const token of ["--success", "--tile-chart-warning", "--destructive", "--info", "--muted-foreground"]) expected.push(await color("tile-ring", "var(" + token + ")", 3))
    json(fills, expected)
    eq(new Set(fills).size, 5, "five different colors")
    const odd = await mount("TileChartRing", { parts: [[1, "toString", "a"], [1, "muted", "b"]] }, (el) => [...el.querySelectorAll(".chart-sector")].map((s) => s.getAttribute("fill")))
    eq(odd[0], odd[1])
  })

  await test("more parts than the gaps leave room for all still draw", async () => {
    const drawn = await arcs("tile-odd", 5)
    eq(drawn.length, 40)
    eq(40 * 3 > 100, true, "precondition: forty 3% gaps would not fit")
    for (const arc of drawn) near(arc.start - arc.end, 4.5, 0.03, "an equal arc")
    near(drawn[0].end - drawn[1].start, 4.5, 0.03, "a gap as wide")
    const between = await mount("TileChartRing", { parts: Array.from({ length: 20 }, (_, i) => [i ? 1 : 1000, "info", "p" + i]) }, (el) =>
      [...el.querySelectorAll(".chart-sector")].map((s) => Number(s.dataset.start) - Number(s.dataset.end)),
    )
    eq(between.length, 20)
    near(Math.min(...between), 5.4, 0.03, "a small part keeps 1.5%")
    near(between.reduce((a, b) => a + b), 180, 0.2, "the gaps take half the circle")
  })

  await test("a gauge fills from the left for its share and tones it at 65 and 85", async () => {
    const tones = {}
    for (const token of ["--success", "--tile-chart-warning", "--destructive"]) tones[token] = await color("tile-gauge", "var(" + token + ")")
    const expected = [
      ["64%", 64, "--success"],
      ["65%", 65, "--tile-chart-warning"],
      ["85%", 85, "--destructive"],
    ]
    for (const [i, [text, share, token]] of expected.entries()) {
      const [used, free] = await arcs("tile-gauge", i)
      eq(used.start, 180)
      near(used.end, 180 - 1.8 * share, 0.02)
      eq(free.end, 0)
      eq(used.fill, tones[token], text)
      json(await centers("tile-gauge", i), [text])
    }
    const edge = (used) => mount("TileChartGauge", { used, of: 100 }, (el) => el.querySelector(".chart-sector").getAttribute("fill"))
    eq(await edge(84), await edge(65), "84 is still a warning")
    eq((await edge(84.6)) === (await edge(85)), true, "the tone follows the share the center reads")
  })

  await test("a gauge past its total fills the arc and reads its true share; nothing used leaves the track", async () => {
    const over = await arcs("tile-gauge", 3)
    json(over.map(({ start, end }) => [start, end]), [[180, 0]])
    eq(over[0].fill, await color("tile-gauge", "var(--destructive)"))
    json(await centers("tile-gauge", 3), ["125%"])
    const none = await arcs("tile-gauge", 4)
    json(none.map(({ start, end }) => [start, end]), [[180, 0]])
    eq(none[0].fill, await color("tile-gauge", "var(--tile-chart-track)"))
    json(await centers("tile-gauge", 4), ["0%"])
  })

  await test("the gauge arc spans its box edge to edge and stays inside it", async () => {
    const m = await image("tile-gauge").evaluate((svg) => {
      const box = svg.getBoundingClientRect()
      const parts = [...svg.querySelectorAll(".chart-sector")].map((el) => el.getBoundingClientRect())
      return { left: Math.min(...parts.map((p) => p.left)) - box.left, right: box.right - Math.max(...parts.map((p) => p.right)), top: Math.min(...parts.map((p) => p.top)) - box.top, bottom: box.bottom - Math.max(...parts.map((p) => p.bottom)) }
    })
    for (const [side, inset] of Object.entries(m)) near(inset, 0, 1.5, side)
  })

  await test("a double gauge nests two arcs, each toned by its own share, the outer figure on top", async () => {
    const drawn = await arcs("tile-gauges")
    const used = (key) => drawn.find((arc) => arc.key === key)
    near(used("outer").end, 180 - 180 * (28 / 48), 0.02)
    near(used("inner").end, 180 - 180 * (150 / 192), 0.02)
    eq(used("outer").fill, await color("tile-gauges", "var(--success)"))
    eq(used("inner").fill, await color("tile-gauges", "var(--tile-chart-warning)"))
    json(await centers("tile-gauges"), ["58%", "78%"])
    const radii = await image("tile-gauges").evaluate((svg) =>
      Object.fromEntries([...svg.querySelectorAll("[data-role=pie]")].map((g) => [g.dataset.key, [Number(g.dataset.inner), Number(g.dataset.outer)]])),
    )
    eq(radii.inner[1] < radii.outer[0], true, "the inner arc ends inside the outer")
  })

  await test("bars stand by their share of the tallest, the latest solid and the rest faint", async () => {
    const drawn = await bars("tile-bars", 0)
    const spend = [980, 1050, 1120, 1210, 1180, 1240]
    drawn.forEach((bar, i) => near(bar.height, spend[i] / 1240, 0.01, "bar " + i))
    json(drawn.map((bar) => bar.opacity), [0.45, 0.45, 0.45, 0.45, 0.45, 1])
  })

  await test("a small bar keeps a minimum height and a missing reading leaves its slot empty", async () => {
    const drawn = await bars("tile-bars", 1)
    json(drawn.map((bar) => bar.index), [0, 1, 3])
    near(drawn[1].height, 0.06, 0.01, "1 of 100 stands 6% tall")
    const pitch = drawn[1].x - drawn[0].x
    near(drawn[2].x - drawn[1].x, 2 * pitch, 0.1, "the gap keeps its width")
    const trailing = await mount("TileChartBars", { values: [1, 2, null] }, (el) => [...el.querySelectorAll(".chart-bar")].map((b) => b.getAttribute("fill-opacity")))
    json(trailing, ["0.45", "1"], "the latest reading is solid, not the last slot")
  })

  await test("bars with no reading draw none", async () => {
    json(await mount("TileChartBars", { values: [null, null] }, (el) => [el.querySelectorAll(".chart-bar").length, /NaN|Infinity/.test(el.innerHTML)]), [0, false])
  })

  await test("negative bars and all zeros stand at the minimum height", async () => {
    const odd = await bars("tile-odd", 0)
    json(odd.map((bar) => bar.index), [0, 2, 3])
    near(odd[0].height, 0.06, 0.01)
    near(odd[1].height, 1, 0.01)
    const zeros = await bars("tile-odd", 1)
    eq(zeros.length, 3)
    for (const bar of zeros) near(bar.height, 0.06, 0.01)
    const below = await mount("TileChartBars", { values: [-5, -1] }, (el) => el.querySelectorAll(".chart-bar").length)
    eq(below, 2)
  })

  await test("bars take a tone, or the first chart color", async () => {
    const fill = (pg, i) => image(pg, i).locator(".chart-bar").first().evaluate((el) => getComputedStyle(el).fill)
    eq(await fill("tile-bars", 0), await color("tile-bars", "var(--chart-1)"))
    eq(await fill("tile-bars", 1), await color("tile-bars", "var(--destructive)"))
    eq(await mount("TileChartBars", { values: [1], tone: "danger" }, (el) => el.querySelector(".chart-bar").getAttribute("fill")), "var(--chart-1)", "an unknown tone")
  })

  await test("trend series share one scale from the lowest reading to the highest, a dot on each latest", async () => {
    const { box, paths, washes, dots } = await line("tile-trend", 0)
    const ends = paths.map((d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2])))
    near(Math.min(...ends[0]), 6, 0.1, "18, the highest, at the top")
    near(Math.max(...ends[1]), box.height - 6, 0.1, "4, the lowest, at the bottom")
    eq(washes, 1, "only the first series is washed")
    const y = (v) => box.height - 6 - ((v - 4) / 14) * (box.height - 12)
    near(dots[0].y, y(10), 0.1)
    near(dots[1].y, y(5), 0.1)
    json(dots.map((dot) => dot.fill), [await color("tile-trend", "var(--chart-1)"), await color("tile-trend", "var(--chart-2)")])
  })

  await test("a trend breaks at a missing reading and its dot stays on the latest one", async () => {
    const { box, paths, dots } = await line("tile-trend", 1)
    eq(paths[0].match(/M/g).length, 2, "two runs")
    eq(/NaN|Infinity/.test(paths[0]), false)
    const step = (box.width - 12) / 5
    json(starts(paths[0]).map(([x]) => Math.round(x)), [0, 1, 3, 4].map((i) => Math.round(6 + i * step)))
    near(dots[0].x, 6 + 4 * step, 0.1, "short of the right edge")
  })

  await test("type draws a curve by default and straight segments for linear and step", async () => {
    const step = await mount("TileChartTrend", { points: [1, 5], type: "step" }, (el) => el.querySelector(".chart-line").getAttribute("d"))
    eq(step.match(/L/g).length, 3, "across, up, across")
    eq(/C/.test((await line("tile-trend", 0)).paths[0]), true)
    eq(/C/.test((await line("tile-trend", 1)).paths[0]), false)
  })

  await test("a shorter series lines up with the others' latest reading", async () => {
    const { box, paths, dots } = await line("tile-trend", 2)
    near(dots[0].x, box.width - 6, 0.1)
    near(dots[1].x, dots[0].x, 0.01)
    near(starts(paths[1])[0][0], box.width / 2, 0.5, "starts at the middle of three")
  })

  await test("past five series the chart colors start over", async () => {
    const strokes = await mount("TileChartTrend", { series: Array.from({ length: 6 }, (_, i) => ({ name: "s" + i, pts: [i, i + 1] })) }, (el) => [...el.querySelectorAll(".chart-line")].map((p) => p.getAttribute("stroke")))
    json(strokes, [1, 2, 3, 4, 5, 1].map((n) => "var(--chart-" + n + ")"))
  })

  await test("equal readings lie level at mid-height, zeros on the floor, and one reading is a dot", async () => {
    const flat = await line("tile-odd", 2)
    for (const [, y] of starts(flat.paths[0])) near(y, flat.box.height / 2, 0.1)
    const idle = await line("tile-odd", 3)
    for (const [, y] of starts(idle.paths[0])) near(y, idle.box.height - 6, 0.1)
    const first = await line("tile-odd", 4)
    eq(first.dots.length, 1)
    near(first.dots[0].x, first.box.width / 2, 0.1)
  })

  // Pixels, because WebKit once painted a whole banded stroke in one band.
  const pixels = async (pg, i, points) => {
    const target = image(pg, i)
    const clip = await target.evaluate((el) => {
      el.scrollIntoView({ block: "center", behavior: "instant" })
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    const shot = (await page.screenshot({ clip })).toString("base64")
    return page.evaluate(
      async ({ shot, clip, points }) => {
        const img = new Image()
        img.src = "data:image/png;base64," + shot
        await img.decode()
        const canvas = document.createElement("canvas")
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext("2d", { willReadFrequently: true })
        ctx.drawImage(img, 0, 0)
        const scale = img.width / clip.width
        return points.map(([x, y, css]) => {
          const probe = document.createElement("canvas").getContext("2d")
          probe.fillStyle = css
          probe.fillRect(0, 0, 1, 1)
          const want = probe.getImageData(0, 0, 1, 1).data
          let best = Infinity
          const { data } = ctx.getImageData(Math.round(x * scale) - 2, Math.round(y * scale) - 2, 5, 5)
          for (let p = 0; p < data.length; p += 4) best = Math.min(best, Math.hypot(data[p] - want[0], data[p + 1] - want[1], data[p + 2] - want[2]))
          return best
        })
      },
      { shot, clip, points },
    )
  }
  const banded = async (i, readings, picks) => {
    const tones = { success: await color("tile-thresholds", "var(--success)", i), warning: await color("tile-thresholds", "var(--tile-chart-warning)", i), destructive: await color("tile-thresholds", "var(--destructive)", i) }
    const { box } = await line("tile-thresholds", i)
    const at = (j) => [6 + (j * (box.width - 12)) / (readings.length - 1), 6 + (box.height - 12) * (1 - readings[j] / 100)]
    for (const [j, tone] of picks) {
      const others = Object.keys(tones).filter((name) => name !== tone)
      const [own, ...rest] = await pixels("tile-thresholds", i, [tone, ...others].map((name) => [...at(j), tones[name]]))
      eq(own < 30, true, "reading " + readings[j] + " is painted " + tone + " (off by " + own.toFixed(0) + ")")
      for (const [k, off] of rest.entries()) eq(off > own + 30, true, "reading " + readings[j] + " is not " + others[k] + " (off by " + off.toFixed(0) + ")")
    }
    return tones
  }

  await test("thresholds paint each stretch of the line in its band, and the dot in the latest reading's", async () => {
    const tones = await banded(0, [24, 32, 28, 45, 70, 68, 94, 72], [[1, "success"], [5, "warning"], [6, "destructive"]])
    eq((await line("tile-thresholds", 0)).dots[0].fill, tones.warning, "72 is past 60")
  })

  await test("descending thresholds read lower as worse", async () => {
    const tones = await banded(1, [85, 80, 72, 60, 45, 30, 25, 15], [[1, "success"], [5, "warning"]])
    eq((await line("tile-thresholds", 1)).dots[0].fill, tones.destructive, "15 is past 20")
  })

  await test("a reading on a threshold takes the worse band, and a broken pair of thresholds is ignored", async () => {
    const dot = (props) => mount("TileChartTrend", props, (el) => el.querySelector(".chart-reference-dot").getAttribute("fill"))
    eq(await dot({ points: [10, 60], thresholds: [60, 80] }), "var(--tile-chart-warning)")
    eq(await dot({ points: [10, 80], thresholds: [60, 80] }), "var(--destructive)")
    eq(await dot({ points: [90, 40], thresholds: [40, 20] }), "var(--tile-chart-warning)")
    eq(await dot({ points: [10, 60], thresholds: [60, 60] }), "var(--destructive)", "an equal pair has no warning band")
    for (const thresholds of [[60], [60, Number.NaN], undefined]) eq(await dot({ points: [10, 90], thresholds }), "var(--chart-1)")
  })

  await test("a level line on a threshold is painted whole in the worse band", async () => {
    const painted = (points, thresholds, max) =>
      mount("TileChartTrend", { points, thresholds, max }, (el) => {
        const cy = Number(el.querySelector(".chart-reference-dot").getAttribute("cy"))
        const half = Number(el.querySelector(".chart-line").getAttribute("stroke-width")) / 2
        return [...el.querySelectorAll("clipPath")]
          .filter((clip) => {
            const [y, height] = ["y", "height"].map((name) => Number(clip.firstChild.getAttribute(name)))
            return Math.min(y + height, cy + half) - Math.max(y, cy - half) > 0.01
          })
          .map((clip) => clip.id.split("-").at(-1))
      })
    json(await painted([60, 60], [60, 80]), ["warning"])
    json(await painted([80, 80], [60, 80]), ["destructive"])
    json(await painted([40, 40], [40, 20]), ["warning"], "descending")
    json(await painted([59, 59], [80, 90]), ["success"], "clear of any threshold")
    json(await painted([59.8, 59.8], [60, 80], 100), ["success"], "just short of one")
    json(await painted([60.2, 60.2], [60, 80], 100), ["warning"], "just past one")
    json((await painted([60, 60], [60, 60])), ["destructive"], "an equal pair")
  })

  await test("a level line just under a threshold is painted in its own band", async () => {
    const out = await mount("TileChartTrend", { points: [59, 59], max: 100, thresholds: [60, 80] }, (el) => {
      el.scrollIntoView({ block: "center", behavior: "instant" })
      const box = el.querySelector("svg").getBoundingClientRect()
      const dot = el.querySelector(".chart-reference-dot")
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + Number(dot.getAttribute("cy")))
      return [hit?.closest("[data-key]")?.dataset.key, dot.getAttribute("fill")]
    })
    json(out, ["s0-success", "var(--success)"])
  })

  await test("thresholds band every series, each dot by its own reading", async () => {
    const out = await mount("TileChartTrend", { thresholds: [60, 80], series: [{ name: "a", pts: [10, 90] }, { name: "b", pts: [90, 70] }] }, (el) => ({
      strokes: [...el.querySelectorAll('[data-key^="s1-"] .chart-line')].map((p) => p.getAttribute("stroke")),
      dots: [...el.querySelectorAll(".chart-reference-dot")].map((dot) => dot.getAttribute("fill")),
    }))
    json(out, { strokes: ["var(--success)", "var(--tile-chart-warning)", "var(--destructive)"], dots: ["var(--destructive)", "var(--tile-chart-warning)"] })
  })

  await test("banded trends on one page clip by their own ids, finite even with nothing to draw", async () => {
    const ids = await host("tile-thresholds").locator("clipPath").evaluateAll((els) => els.map((el) => el.id))
    eq(ids.length, 6)
    eq(new Set(ids).size, 6)
    const empty = await mount("TileChartTrend", { points: [null], thresholds: [60, 80] }, (el) => [...el.querySelectorAll("clipPath rect")].map((r) => [r.getAttribute("y"), r.getAttribute("height")]).flat().map(Number))
    eq(empty.length, 6)
    for (const v of empty) eq(Number.isFinite(v), true)
  })

  await test("max holds the scale from zero, and gives way to a reading past it", async () => {
    const dot = (props) => mount("TileChartTrend", props, (el) => Number(el.querySelector(".chart-reference-dot").getAttribute("cy")) / el.querySelector("svg").getBoundingClientRect().height)
    const at = (share) => (6 + 44 * (1 - share)) / 56
    near(await dot({ points: [40, 50], max: 100 }), at(0.5), 0.01)
    near(await dot({ points: [40, 50] }), at(1), 0.01, "without max the highest reading is at the top")
    near(await dot({ points: [40, 200], max: 100 }), at(1), 0.01)
    near(await dot({ points: [-50, 50], max: 100 }), at(2 / 3), 0.01, "a negative reading lowers the floor")
  })

  const runs = (pg, i) =>
    image(pg, i).evaluate((strip) => {
      const box = strip.getBoundingClientRect()
      return {
        width: box.width,
        cells: [...strip.querySelectorAll(".tile-chart-run")].map((el) => {
          const r = el.getBoundingClientRect()
          return { outcome: el.dataset.outcome, left: r.left - box.left, right: box.right - r.right, width: r.width, height: r.height / box.height, color: getComputedStyle(el).backgroundColor }
        }),
      }
    })

  await test("runs draw a cell each, oldest first, a failure taller than a success and in its own color", async () => {
    const { cells, width } = await runs("tile-runs", 0)
    eq(cells.map((cell) => (cell.outcome === "success" ? "o" : "x")).join(""), "ooooooooxooooo")
    for (let i = 1; i < cells.length; i++) near(cells[i].left - cells[i - 1].left - cells[i].width, 2, 0.1, "2px apart")
    near(cells[0].left, 0, 0.5)
    near(cells.at(-1).right, 0, 0.5)
    near(width, 160, 0.5)
    const [ok, failed] = [cells[0], cells[8]]
    near(failed.height, 1, 0.01)
    near(ok.height, 0.6, 0.01)
    eq(failed.color !== ok.color, true)
  })

  await test("a few runs keep their slot width at the end of the strip, an unknown one shortest", async () => {
    const { cells } = await runs("tile-runs", 1)
    json(cells.map((cell) => cell.outcome), ["success", "unknown", "failure"])
    near(cells[0].width, (await runs("tile-runs", 0)).cells[0].width, 0.1)
    near(cells[2].right, 0, 0.5)
    eq(cells[1].height < cells[0].height, true)
  })

  await test("a strip too narrow for its runs clips the oldest", async () => {
    const { cells, width } = await runs("tile-runs", 2)
    eq(cells.length, 60)
    near(cells.at(-1).right, 0, 0.5, "the latest is in view")
    near(cells[0].width, 2, 0.1, "cells stop shrinking at 2px")
    eq(cells[0].left < -width / 2, true, "precondition: the oldest lies outside the box")
    eq(await image("tile-runs", 2).evaluate((el) => getComputedStyle(el).overflowX), "hidden")
  })

  await test("each chart is one image named by its title and figures", async () => {
    json(await names("tile-ring"), [
      "Servers: 999 running · 1 failed",
      "Alerts: 2 urgent · 2 minor",
      "Setup: 2 steps done · 2 steps to go",
      "Checks: 1 passed · 1 late · 1 failed · 1 queued · 1 skipped",
      "Disk: 3.2 TB used · 0.8 TB free",
    ])
    json((await names("tile-gauge")).slice(2, 4), ["Networks: 85% used, 85 of 100", "Networks: 125% used, 10 of 8"])
    json(await names("tile-gauges"), ["Compute: vCPU 28 of 48, 58%; Memory 150 of 192 GB, 78%"])
    json(await names("tile-bars"), ["Spend: latest $1,240", "Alerts: latest 40"])
    json(await names("tile-trend"), ["GB a day: latest Out 10 GB, In 5 GB", "Copies: latest 2", "Restores: latest web 3, db 1"])
    json(await names("tile-runs"), [
      "Last 14 copies: 13 succeeded, 1 failed, latest succeeded",
      "Restores: 1 succeeded, 1 failed, 1 unknown, latest failed",
      "Checks: 30 succeeded, 30 failed, latest succeeded",
    ])
    eq((await names("tile-odd"))[0], "Balance: latest -$20", "a negative figure is read as it is")
  })

  await test("a chart with nothing to draw keeps its box and says it has no data", async () => {
    json(await names("tile-empty"), [
      "Servers: no data",
      "Servers: 0 running · 0 stopped",
      "Networks: no data",
      "Compute: vCPU no data; Memory 96 of 256 GB, 38%",
      "Spend: no data",
      "Copies: no data",
      "Restores: no data",
    ])
    const html = await host("tile-empty").evaluate((el) => el.innerHTML)
    eq(/NaN|Infinity/.test(html), false)
    const heights = await host("tile-empty").locator("[role=img]").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
    for (const height of heights) eq(height > 50, true, "height " + height)
    for (const i of [0, 1]) {
      const drawn = await arcs("tile-empty", i)
      json(drawn.map(({ start, end }) => [start, end]), [[90, -270]])
      eq(drawn[0].fill, await color("tile-empty", "var(--tile-chart-track)"))
      json(await centers("tile-empty", i), [])
    }
    json(await centers("tile-empty", 2), ["–"])
    json(await centers("tile-empty", 3), ["–", "38%"])
  })

  await test("missing props and readings that cannot be read as figures all draw without an error", async () => {
    eq(await nameOf("TileChartRing", {}), "no data")
    eq(await nameOf("TileChartRing", { parts: null, title: "Servers" }), "Servers: no data")
    eq(await nameOf("TileChartGauge", {}), "no data")
    eq(await nameOf("TileChartGauge", { used: -2, of: 4 }), "no data")
    eq(await nameOf("TileChartGauge", { used: 3, of: -4 }), "no data")
    eq(await nameOf("TileChartGauges", {}), "no data; no data")
    eq(await nameOf("TileChartBars", { values: null }), "no data")
    eq(await nameOf("TileChartBars", { values: [Number.NaN] }), "no data")
    eq(await nameOf("TileChartTrend", {}), "no data")
    eq(await nameOf("TileChartTrend", { title: "Copies", series: [{ name: "a", pts: null }, { name: "b", pts: [1, 2] }] }), "Copies: latest b 2")
    eq(await nameOf("TileChartTrend", { points: [-3, -1] }), "latest -1")
    eq(await nameOf("TileChartRuns", {}), "no data")
    eq(await nameOf("TileChartRuns", { runs: ["toString"] }), "1 unknown, latest unknown")
  })

  await test("aria-label replaces the generated name, and other props land on the box", async () => {
    const cases = {
      TileChartRing: { parts: [[1, "info", "a"]] },
      TileChartGauge: { used: 1, of: 2 },
      TileChartGauges: { outer: ["a", 1, 2], inner: ["b", 1, 2] },
      TileChartBars: { values: [1] },
      TileChartTrend: { points: [1] },
      TileChartRuns: { runs: "o" },
    }
    for (const [name, props] of Object.entries(cases)) {
      const out = await mount(name, { ...props, "aria-label": "Mine", "data-box": "", className: "mine", style: { opacity: 0.5 } }, (el) => {
        const box = el.querySelector("[data-box]")
        return { name: el.querySelector("[role=img]").getAttribute("aria-label"), images: el.querySelectorAll("[role=img]").length, base: box.classList.contains("tile-chart"), mine: box.classList.contains("mine"), opacity: box.style.opacity }
      })
      json(out, { name: "Mine", images: 1, base: true, mine: true, opacity: "0.5" }, name)
    }
  })

  await test("a ring's tooltip opens above the chart, lists every part and marks the one under the pointer", async () => {
    const box = await hover("tile-default", 0, 0.95, 0.5)
    const right = await tip()
    json([right.label, right.rows, right.marked], ["Servers", [["running", "7"], ["stopped", "2"]], ["running"]])
    eq(right.open, true, "in the top layer")
    eq(right.hidden, "true", "it repeats the image's name")
    eq(right.box.bottom <= box.y, true, "above the chart")
    json(right.swatches, ["var(--success)", "var(--muted-foreground)"])
    await hover("tile-default", 0, 0.16, 0.2)
    json((await tip()).marked, ["stopped"])
    await leave()
    eq(await tip(), null)
  })

  await test("a tooltip flips below a chart at the top of the window and stays inside it", async () => {
    await image("tile-ring", 0).evaluate((el) => {
      el.closest(".tile-chart").style.cssText = "position:fixed;top:4px;left:4px;z-index:9999"
    })
    try {
      const box = await hover("tile-ring", 0, 0.95, 0.5)
      near(box.y, 4, 0.5, "precondition: no room above")
      const { box: b } = await tip()
      eq(b.top >= box.y + box.height, true, "below the chart")
      eq(b.left >= 0, true, "inside the window")
    } finally {
      await leave()
      await image("tile-ring", 0).evaluate((el) => {
        el.closest(".tile-chart").style.cssText = ""
      })
    }
  })

  await test("a part's text reads in its tooltip, and a ring counting nothing lists its parts unmarked", async () => {
    await hover("tile-ring", 4, 0.95, 0.5)
    json((await tip()).rows, [["used", "3.2 TB"], ["free", "0.8 TB"]])
    await hover("tile-empty", 1, 0.95, 0.5)
    const none = await tip()
    json([none.rows, none.marked], [[["running", "0"], ["stopped", "0"]], []])
    await hover("tile-empty", 0, 0.95, 0.5)
    eq(await tip(), null, "no parts, no tooltip")
    await leave()
  })

  await test("a gauge's tooltip reads used and free, with none free past the total", async () => {
    await hover("tile-gauge", 0, 0.1, 0.6)
    const under = await tip()
    json([under.label, under.rows, under.marked], ["Networks", [["Used", "64"], ["Free", "36"]], ["Used"]])
    json(under.swatches, ["var(--success)", "var(--tile-chart-track)"])
    await hover("tile-gauge", 0, 0.94, 0.8)
    json((await tip()).marked, ["Free"])
    await hover("tile-gauge", 3, 0.1, 0.6)
    json((await tip()).rows, [["Used", "10"], ["Free", "0"]])
    await hover("tile-empty", 2, 0.1, 0.6)
    eq(await tip(), null, "no reading, no tooltip")
    await leave()
  })

  await test("a double gauge's tooltip marks the arc under the pointer, up to the outer arc's inner edge", async () => {
    const radii = await image("tile-gauges").evaluate((svg) => {
      const of = (key) => svg.querySelector('[data-key="' + key + '"]').dataset
      const box = svg.getBoundingClientRect()
      return { cy: Number(of("outer").cy) / box.height, height: box.height, outer: Number(of("outer").inner), outerEdge: Number(of("outer").outer), inner: (Number(of("inner").inner) + Number(of("inner").outer)) / 2 }
    })
    const above = (r) => radii.cy - r / radii.height
    await hover("tile-gauges", 0, 0.5, above((radii.outer + radii.outerEdge) / 2))
    const outer = await tip()
    json([outer.label, outer.rows, outer.marked], ["Compute", [["vCPU", "28 of 48"], ["Memory", "150 of 192 GB"]], ["vCPU"]])
    json(outer.swatches, ["var(--success)", "var(--tile-chart-warning)"])
    await hover("tile-gauges", 0, 0.5, above(radii.outer + 0.6))
    json((await tip()).marked, ["vCPU"], "just inside the outer arc")
    await hover("tile-gauges", 0, 0.5, above(radii.inner))
    json((await tip()).marked, ["Memory"])
    await hover("tile-gauges", 0, 0.5, 0.75)
    eq(await tip(), null, "nothing in the hollow")
    await leave()
  })

  await test("the bar under the pointer turns solid and its tooltip is headed by its label", async () => {
    await hover("tile-bars", 0, 2.5 / 6, 0.5)
    json((await bars("tile-bars", 0)).map((bar) => bar.opacity), [0.45, 0.45, 1, 0.45, 0.45, 1])
    const aug = await tip()
    json([aug.label, aug.rows, aug.swatches], ["Aug", [["Spend", "$1,120"]], ["var(--chart-1)"]])
    await hover("tile-bars", 1, 2.5 / 4, 0.5)
    eq(await tip(), null, "a missing reading has no tooltip")
    await hover("tile-bars", 1, 0.5 / 4, 0.5)
    const plain = await tip()
    json([plain.label, plain.rows, plain.swatches], [null, [["Alerts", "100"]], ["var(--destructive)"]], "no label, no heading")
    await hover("tile-odd", 0, 0.5 / 4, 0.9)
    json((await tip()).rows, [["Balance", "-$40"]], "the true figure, though the bar stands at the minimum")
    await leave()
  })

  await test("a trend's tooltip reads each series at the nearest point, leaving out a missing reading", async () => {
    await hover("tile-trend", 0, 0.5, 0.5)
    const thu = await tip()
    json([thu.label, thu.rows, thu.swatches], ["Thu", [["Out", "16 GB"], ["In", "7 GB"]], ["var(--chart-1)", "var(--chart-2)"]])
    eq(await image("tile-trend", 0).locator(".chart-dot--active").count(), 2, "a marker on each line")
    await hover("tile-trend", 2, 0.05, 0.5)
    json((await tip()).rows, [["web", "1"]], "before the shorter series starts")
    await hover("tile-trend", 1, 0.42, 0.5)
    eq(await tip(), null, "nothing was read there")
    await hover("tile-trend", 1, 0.05, 0.5)
    json((await tip()).rows, [["Copies", "1"]], "a lone series is named by the title")
    await leave()
  })

  await test("a banded trend's hover marker is painted whole in its reading's band", async () => {
    await hover("tile-thresholds", 1, (6 + (4 * 148) / 7) / 160, 0.5)
    const fills = await image("tile-thresholds", 1).evaluate((svg) =>
      [...svg.querySelectorAll(".chart-dot--active")]
        .filter((dot) => {
          const clip = dot.closest("[clip-path]")?.getAttribute("clip-path").match(/#([^)]+)/)[1]
          if (!clip) return true
          const rect = document.getElementById(clip).firstChild
          const [y, height] = ["y", "height"].map((name) => Number(rect.getAttribute(name)))
          const cy = Number(dot.getAttribute("cy"))
          const r = Number(dot.getAttribute("r")) - Number(dot.getAttribute("stroke-width")) / 2
          return Math.min(y + height, cy + r) - Math.max(y, cy - r) > 0.01
        })
        .map((dot) => dot.getAttribute("fill")),
    )
    await leave()
    json(fills, ["var(--success)"])
  })

  await test("a banded trend's tooltip swatch takes the band of the reading under the pointer", async () => {
    const at = async (j) => {
      await hover("tile-thresholds", 0, (6 + (j * 148) / 7) / 160, 0.5)
      const { rows, swatches } = await tip()
      return [rows[0][1], swatches[0]]
    }
    json([await at(1), await at(5), await at(6)], [["32%", "var(--success)"], ["68%", "var(--tile-chart-warning)"], ["94%", "var(--destructive)"]])
    await leave()
  })

  await test("TileChartTooltip lists every slice of a chart of your own, by config label and unit", async () => {
    const box = await hover("tile-own", 0, 0.5, 0.95)
    const own = await tip()
    json([own.label, own.rows, own.marked], ["Storage", [["SSD", "300 GB"], ["HDD", "600 GB"], ["Archive", "100 GB"]], ["HDD"]])
    eq(own.box.bottom <= box.y, true, "above the chart")
    json(own.swatches, ["var(--color-ssd)", "var(--color-hdd)", "var(--color-archive)"])
    await leave()
  })

  await test("in a cartesian chart of your own the tooltip is headed by the category, else by nothing", async () => {
    const read = (tree) => mount(tree, null, readTip)
    json(
      await read((h, kit, chart) =>
        h(chart.ChartContainer, { config: {} }, h(chart.BarChart, { data: [{ day: "Mon", gb: 4 }, { day: "Tue", gb: 9 }] }, h(chart.XAxis, { dataKey: "day", hide: true }), h(chart.Bar, { dataKey: "gb" }), h(kit.TileChartTooltip, { unit: " GB", defaultIndex: 1 }))),
      ),
      ["Tue", [["gb", "9 GB", null]]],
    )
    json(
      await read((h, kit, chart) =>
        h(chart.ChartContainer, { config: {} }, h(chart.BarChart, { data: [{ gb: 4 }, { gb: 9 }] }, h(chart.Bar, { dataKey: "gb" }), h(kit.TileChartTooltip, { defaultIndex: 1 }))),
      ),
      [null, [["gb", "9", null]]],
    )
  })

  await test("an untitled tooltip has no heading, even when the config labels the series' dataKey", async () => {
    json(
      await mount(
        (h, kit, chart) =>
          h(
            chart.ChartContainer,
            { config: { visitors: { label: "Visitors" }, chrome: { label: "Chrome" }, safari: { label: "Safari" } } },
            h(
              chart.PieChart,
              {},
              h(chart.Pie, { data: [{ browser: "chrome", visitors: 275 }, { browser: "safari", visitors: 200 }], dataKey: "visitors", nameKey: "browser" }),
              h(kit.TileChartTooltip, { defaultIndex: 0 }),
            ),
          ),
        null,
        readTip,
      ),
      [null, [["Chrome", "275", "true"], ["Safari", "200", null]]],
    )
    json(
      await mount(
        (h, kit, chart) =>
          h(
            chart.ChartContainer,
            { config: { gb: { label: "Storage" } } },
            h(chart.BarChart, { data: [{ gb: 4 }, { gb: 9 }] }, h(chart.Bar, { dataKey: "gb" }), h(kit.TileChartTooltip, { defaultIndex: 1 })),
          ),
        null,
        readTip,
      ),
      [null, [["Storage", "9", null]]],
    )
  })

  await test("a slice with no value is left out of the tooltip and the mark stays on its own row", async () => {
    json(
      await mount((h, kit, chart) =>
        h(chart.ChartContainer, { config: {} }, h(chart.PieChart, {}, h(chart.Pie, { data: [{ n: "a", v: null }, { n: "b", v: 2 }, { n: "c", v: 3 }], dataKey: "v", nameKey: "n" }), h(kit.TileChartTooltip, { title: "Parts", defaultIndex: 1 }))), null, readTip),
      ["Parts", [["b", "2", "true"], ["c", "3", null]]],
    )
  })

  await test("runs show their name on hover and take no description from it", async () => {
    await hover("tile-runs", 0, 0.5, 0.8)
    await page.waitForFunction(() => document.querySelector(".tooltip:popover-open"))
    const shown = await page.locator(".tooltip:popover-open").evaluate((el) => [el.textContent, el.getAttribute("aria-hidden")])
    json(shown, ["Last 14 copies: 13 succeeded, 1 failed, latest succeeded", "true"])
    eq(await image("tile-runs", 0).getAttribute("aria-describedby"), null)
    await leave()
  })

  await test("no chart is a tab stop", async () => {
    const all = await page.locator('[data-pg^="tile-"]').evaluateAll((hosts) => ({
      images: hosts.reduce((n, el) => n + el.querySelectorAll("[role=img]").length, 0),
      stops: hosts.reduce((n, el) => n + [el, ...el.querySelectorAll("*")].filter((node) => node.tabIndex >= 0).length, 0),
    }))
    eq(all.images > 30, true, "precondition: the charts are on the page")
    eq(all.stops, 0)
  })

  await test("a legend lists each part with a dot in its tone, and no parts render nothing", async () => {
    const legend = host("tile-default").getByRole("list")
    json(await legend.locator("li").allTextContents(), ["7 running", "2 stopped"])
    const dots = await legend.locator(".tile-chart-legend-dot").evaluateAll((els) => els.map((el) => [getComputedStyle(el).backgroundColor, el.getAttribute("aria-hidden"), el.getBoundingClientRect().width]))
    json(dots, [[await color("tile-default", "var(--success)"), "true", 8], [await color("tile-default", "var(--muted-foreground)"), "true", 8]])
    json(await mount("TileChartLegend", { parts: [[3, "info", "done", "3 h"], [Number.NaN, "muted", "left"]] }, (el) => [...el.querySelectorAll("li")].map((li) => li.textContent)), ["3 h done", "0 left"])
    eq(await mount("TileChartLegend", {}, (el) => el.innerHTML), "")
    json(await mount("TileChartLegend", { parts: [[1, "info", "a"]], className: "mine", id: "key" }, (el) => [el.firstChild.className, el.firstChild.id]), ["tile-chart-legend mine", "key"])
  })

  await test("a legend in a narrow tile wraps and keeps every part in view", async () => {
    const m = await host("tile-default").getByRole("list").evaluate((ul) => {
      const read = () => [...ul.children].map((li) => li.getBoundingClientRect()).map((r) => ({ top: r.top, right: r.right }))
      const wide = read()
      ul.style.inlineSize = "5.5rem"
      const narrow = read()
      const edge = ul.getBoundingClientRect().right
      ul.style.inlineSize = ""
      return { wide, narrow, edge }
    })
    near(m.wide[0].top, m.wide[1].top, 0.5, "precondition: one line when it fits")
    eq(m.narrow[1].top > m.narrow[0].top, true)
    for (const item of m.narrow) eq(item.right <= m.edge + 0.5, true)
  })

  await test("right to left, time still runs left to right and arcs keep their direction", async () => {
    eq(await host("tile-rtl").evaluate((el) => getComputedStyle(el).direction), "rtl", "precondition")
    const ring = await arcs("tile-rtl", 0)
    eq(ring[0].start, 90)
    eq(ring[0].end < 90, true, "clockwise")
    eq((await arcs("tile-rtl", 1))[0].start, 180, "from the left")
    const drawn = await bars("tile-rtl", 2)
    eq(drawn[0].x < drawn[2].x, true)
    eq(drawn[2].opacity, 1)
    const trend = await line("tile-rtl", 3)
    near(trend.dots[0].x, trend.box.width - 6, 0.1, "the latest at the right")
    const { cells } = await runs("tile-rtl", 4)
    json(cells.map((cell) => cell.outcome), ["success", "failure"])
    eq(cells[0].left < cells[1].left, true)
    near(cells[1].right, 0, 0.5)
    const items = await host("tile-rtl").locator("li").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left))
    eq(items[0] > items[1], true, "the legend follows the page")
  })

  await test("the size properties size the charts", async () => {
    const size = (name, props) => mount(name, props, (el) => {
      const r = el.querySelector(".tile-chart").getBoundingClientRect()
      return [Math.round(r.width), Math.round(r.height)]
    })
    json(await size("TileChartRing", { parts: [[1, "info", "a"]] }), [84, 84])
    json(await size("TileChartRing", { parts: [[1, "info", "a"]], style: { "--tile-chart-size": "40px" } }), [40, 40])
    json(await size("TileChartGauge", { used: 1, of: 2, style: { "--tile-chart-size": "100px" } }), [140, 70])
    json(await size("TileChartTrend", { points: [1, 2] }), [160, 56])
    json(await size("TileChartTrend", { points: [1, 2], style: { "--tile-chart-width": "120px", "--tile-chart-height": "30px" } }), [120, 30])
    json(await size("TileChartRuns", { runs: "ox", style: { "--tile-chart-width": "120px", "--tile-chart-height": "30px" } }), [120, 30])
    json(await size("TileChartBars", { values: [1, 2, 3], style: { "--tile-chart-height": "30px" } }), [36, 30], "12px a bar")
  })

  const contrasts = () =>
    page.evaluate(() => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      const lum = (css) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = css
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const page = lum(getComputedStyle(document.body).backgroundColor)
      const ratio = (css) => (Math.max(lum(css), page) + 0.05) / (Math.min(lum(css), page) + 0.05)
      const fill = (el) => getComputedStyle(el).fill
      return {
        page,
        bars: [...document.querySelectorAll('[data-pg="tile-bars"] .chart-bar')].map((el) => (parseFloat(getComputedStyle(el).strokeWidth) >= 1 ? ratio(getComputedStyle(el).stroke) : 0)),
        tones: [...document.querySelectorAll('[data-pg="tile-ring"] [aria-label^="Checks"] .chart-sector')].map((el) => ratio(fill(el))),
        text: [...document.querySelectorAll('[data-pg="tile-ring"] .tile-chart-center, [data-pg="tile-ring"] .tile-chart-center-total')].map((el) => ratio(fill(el))),
      }
    })

  await test("every tone and every bar's edge clears 3:1 and the center text 4.5:1, in light and dark", async () => {
    const light = await contrasts()
    try {
      await page.emulateMedia({ colorScheme: "dark" })
      await page.goto("about:blank")
      await openRoute(page, baseUrl, "tile-chart")
      const dark = await contrasts()
      eq(light.page > 0.9 && dark.page < 0.1, true, "precondition: the scheme flipped")
      for (const [scheme, { bars, tones, text }] of Object.entries({ light, dark })) {
        eq(bars.length, 9)
        for (const ratio of bars) eq(ratio >= 3, true, scheme + " bar edge at " + ratio.toFixed(2))
        eq(tones.length, 5)
        for (const ratio of tones) eq(ratio >= 3, true, scheme + " tone at " + ratio.toFixed(2))
        eq(text.length, 5)
        for (const ratio of text) eq(ratio >= 4.5, true, scheme + " text at " + ratio.toFixed(2))
      }
    } finally {
      await page.emulateMedia({ colorScheme: "light" })
      await page.goto("about:blank")
      await openRoute(page, baseUrl, "tile-chart")
    }
  })

  await test("forced colors keep the runs, legend dots and trend dots painted", async () => {
    const read = () =>
      page.evaluate(() => ({
        runs: [...document.querySelectorAll('[data-pg="tile-runs"] .tile-chart-run')].slice(0, 9).map((el) => getComputedStyle(el).backgroundColor),
        dots: [...document.querySelectorAll('[data-pg="tile-default"] .tile-chart-legend-dot')].map((el) => getComputedStyle(el).backgroundColor),
        latest: getComputedStyle(document.querySelector('[data-pg="tile-trend"] .chart-reference-dot')).fill,
        button: getComputedStyle(document.querySelector('[data-pg="tile-default"] li')).color,
      }))
    const before = await read()
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await frames()
      const { button, ...after } = await read()
      eq(button !== before.button, true, "precondition: the legend's text was forced")
      const { button: _, ...authored } = before
      json(after, authored)
    } finally {
      await page.emulateMedia({ forcedColors: "none" })
    }
  }, { unsupported: { webkit: "no forced-color-adjust" } })

  await test("a trend series takes points or pts, and points wins", async () => {
    const read = (item) =>
      mount("TileChartTrend", { series: [{ name: "in", ...item }] }, (el) => ({
        name: el.querySelector("[role=img]").getAttribute("aria-label"),
        line: el.querySelector(".chart-area")?.getAttribute("d") ?? null,
      }))
    const points = await read({ points: [1, 2, 3] })
    eq(points.name, "latest in 3")
    eq(/^M .*[CL]/.test(points.line ?? ""), true, "the line draws: " + points.line)
    json(await read({ pts: [1, 2, 3] }), points)
    json(await read({ points: [1, 2, 3], pts: [9, 9] }), points)
    eq((await read({ points: null, pts: [1, 2, 3] })).name, "latest in 3", "points still loading leaves pts")
  })

  await test("tone error paints the destructive red, on bars and on a ring", async () => {
    const bar = (tone) => mount("TileChartBars", { tone, values: [1, 2, 3] }, (el) => getComputedStyle(el.querySelector(".chart-bar")).fill)
    const [error, destructive, plain] = [await bar("error"), await bar("destructive"), await bar(undefined)]
    eq(error, destructive)
    eq(error !== plain, true, "counter-precondition: not the first chart color, " + plain)
    const ring = (tone) => mount("TileChartRing", { parts: [[1, tone, "failed"]] }, (el) => getComputedStyle(el.querySelector(".chart-sector")).fill)
    eq(await ring("error"), await ring("destructive"))
  })
}

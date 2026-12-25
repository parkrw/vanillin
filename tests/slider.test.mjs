import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#slider`)
  await page.waitForSelector(".slider")

  const thumb = (label) => page.locator(`.slider[aria-label="${label}"] .slider-thumb`)
  const now = async (loc) => Number(await loc.getAttribute("aria-valuenow"))
  // Where a 16px thumb's center sits at a ratio of its travel, which ends half a thumb inside the track.
  const spot = (start, length, ratio) => start + 8 + (length - 16) * ratio
  const clickAt = async (label, ratioX, ratioY = 0.5) => {
    await page.locator(`.slider[aria-label="${label}"]`).scrollIntoViewIfNeeded()
    const box = await page.locator(`.slider[aria-label="${label}"]`).boundingBox()
    await page.mouse.click(spot(box.x, box.width, ratioX), spot(box.y, box.height, ratioY))
  }

  await test("thumb aria", async () => {
    const t = thumb("Default")
    eq(await t.getAttribute("role"), "slider")
    eq(await t.getAttribute("aria-valuemin"), "0")
    eq(await t.getAttribute("aria-valuemax"), "100")
    eq(await t.getAttribute("aria-valuenow"), "33")
    eq(await t.getAttribute("aria-orientation"), "horizontal")
    eq(await t.getAttribute("tabindex"), "0")
  })

  await test("each thumb is named by the slider's aria-label", async () => {
    eq(await page.getByRole("slider", { name: "Default", exact: true }).count(), 1, "single thumb")
    eq(await page.getByRole("slider", { name: "Range minimum", exact: true }).getAttribute("aria-valuenow"), "25")
    eq(await page.getByRole("slider", { name: "Range maximum", exact: true }).getAttribute("aria-valuenow"), "75")
    eq(await page.locator('.slider[aria-label="Range"]').count(), 1, "root keeps aria-label")
  })

  await test("aria-labelledby names each thumb", async () => {
    eq(await page.getByRole("slider", { name: "Zoom", exact: true }).getAttribute("aria-valuenow"), "50")
    eq(await page.getByRole("slider", { name: "Price minimum", exact: true }).getAttribute("aria-valuenow"), "20")
    eq(await page.getByRole("slider", { name: "Price maximum", exact: true }).getAttribute("aria-valuenow"), "80")
  })

  await test("arrow keys", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("ArrowRight")
    eq(await now(t), 34, "ArrowRight")
    await page.keyboard.press("ArrowUp")
    eq(await now(t), 35, "ArrowUp")
    await page.keyboard.press("ArrowLeft")
    await page.keyboard.press("ArrowDown")
    eq(await now(t), 33, "ArrowLeft+ArrowDown")
  })

  await test("Shift+Arrow = 10 steps, PageUp/PageDown", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("Shift+ArrowRight")
    eq(await now(t), 43, "Shift+ArrowRight")
    await page.keyboard.press("PageDown")
    eq(await now(t), 33, "PageDown")
  })

  await test("Home/End clamp to min/max", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("End")
    eq(await now(t), 100, "End")
    await page.keyboard.press("ArrowRight")
    eq(await now(t), 100, "clamped at max")
    await page.keyboard.press("Home")
    eq(await now(t), 0, "Home")
    await page.keyboard.press("ArrowLeft")
    eq(await now(t), 0, "clamped at min")
  })

  await test("pointer click jumps nearest thumb", async () => {
    await clickAt("Default", 0.8)
    near(await now(thumb("Default")), 80, 2)
  })

  await test("pointer drag updates continuously", async () => {
    const box = await page.locator('.slider[aria-label="Default"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(spot(box.x, box.width, 0.6), y)
    await page.mouse.down()
    near(await now(thumb("Default")), 60, 2, "the press on the track sets the value")
    await page.mouse.move(box.x + box.width * 0.3, y, { steps: 5 })
    // React renders a pointermove at continuous priority, in a task after the
    // event, so the last move's value can land after mouse.move resolves.
    await page
      .waitForFunction(
        () => {
          const value = document.querySelector('.slider[aria-label="Default"] .slider-thumb').getAttribute("aria-valuenow")
          return Math.abs(Number(value) - 30) <= 2
        },
        null,
        { timeout: 2000 }
      )
      .catch(() => {})
    const during = await now(thumb("Default"))
    await page.mouse.up()
    near(during, 30, 2, "mid-drag value")
  })

  await test("range thumbs clamp at each other", async () => {
    const thumbs = page.locator('.slider[aria-label="Range"] .slider-thumb')
    await thumbs.nth(1).focus()
    await page.keyboard.press("Home")
    eq(await now(thumbs.nth(1)), 25, "upper clamped to lower")
    await thumbs.nth(0).focus()
    await page.keyboard.press("End")
    eq(await now(thumbs.nth(0)), 25, "lower clamped to upper")
  })

  await test("range drag picks nearest thumb", async () => {
    await page.reload()
    await page.waitForSelector(".slider")
    await clickAt("Range", 0.9)
    const thumbs = page.locator('.slider[aria-label="Range"] .slider-thumb')
    eq(await now(thumbs.nth(0)), 25, "lower unchanged")
    near(await now(thumbs.nth(1)), 90, 2, "upper follows click")
  })

  const renderProbe = (id, sliders, { provider, hostStyle = "" } = {}) =>
    page.evaluate(
      async ({ root, id, sliders, provider, hostStyle }) => {
        const reactModule = await import("/@id/react")
        const createElement = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { Slider } = await import(`${root}ui/slider/slider.jsx`)
        const { DirectionProvider } = await import(`${root}lib/direction.jsx`)
        const host = document.createElement("div")
        host.id = id
        host.style.cssText = `width: 200px; display: grid; gap: 2rem; padding-block: 1rem; ${hostStyle}`
        document.body.appendChild(host)
        const list = sliders.map(([label, defaultValue, props]) =>
          createElement(Slider, { key: label, defaultValue, "aria-label": label, ...props }),
        )
        createRoot(host).render(provider ? createElement(DirectionProvider, provider, list) : list)
        await new Promise((resolve) => setTimeout(resolve, 50))
      },
      { root: `/@fs/${repoRoot.replace(/^\//, "")}`, id, sliders, provider, hostStyle },
    )
  const ends = (label) => [
    page.getByRole("slider", { name: `${label} minimum`, exact: true }),
    page.getByRole("slider", { name: `${label} maximum`, exact: true }),
  ]
  const drag = async (label, fromX, toX) => {
    await page.locator(`.slider[aria-label="${label}"]`).scrollIntoViewIfNeeded()
    const box = await page.locator(`.slider[aria-label="${label}"]`).boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(spot(box.x, box.width, fromX), y)
    await page.mouse.down()
    await page.mouse.move(spot(box.x, box.width, toX), y, { steps: 8 })
    // React renders a pointermove in a task after the event; wait for the last move's value.
    await page
      .waitForFunction(
        ({ label, target }) =>
          [...document.querySelectorAll(`.slider[aria-label="${label}"] .slider-thumb`)].some(
            (thumb) => Math.abs(Number(thumb.getAttribute("aria-valuenow")) - target) <= 2,
          ),
        { label, target: toX * 100 },
        { timeout: 2000 },
      )
      .catch(() => {})
    await page.mouse.up()
  }

  await test("a drag pulls stacked thumbs apart in either direction", async () => {
    await renderProbe("stack-probe", [["Stack up", [50, 50]], ["Stack down", [50, 50]], ["Stack click", [50, 50]], ["Stack click below", [50, 50]], ["Meet", [25, 75]], ["Meet down", [25, 75]]])
    const [upMin, upMax] = ends("Stack up")
    eq(await now(upMin), 50, "minimum starts stacked")
    eq(await now(upMax), 50, "maximum starts stacked")
    await drag("Stack up", 0.5, 0.8)
    eq(await now(upMin), 50, "minimum stays")
    near(await now(upMax), 80, 2, "maximum follows the pointer up")
    const [downMin, downMax] = ends("Stack down")
    await drag("Stack down", 0.5, 0.2)
    near(await now(downMin), 20, 2, "minimum follows the pointer down")
    eq(await now(downMax), 50, "maximum stays")
  })

  await test("a click above stacked thumbs moves the upper one, below them the lower one", async () => {
    await clickAt("Stack click", 0.9)
    const [min, max] = ends("Stack click")
    eq(await now(min), 50, "minimum stays")
    near(await now(max), 90, 2, "maximum jumps")
    await clickAt("Stack click below", 0.1)
    const [lowMin, lowMax] = ends("Stack click below")
    near(await now(lowMin), 10, 2, "minimum jumps")
    eq(await now(lowMax), 50, "maximum stays")
  })

  await test("a thumb dragged into the other hands the drag over", async () => {
    await drag("Meet", 0.25, 0.9)
    const [min, max] = ends("Meet")
    eq(await now(min), 75, "minimum stops at the maximum")
    near(await now(max), 90, 2, "maximum carries on")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Meet maximum", "focus follows the moving thumb")
  })

  await test("a single move past the other thumb hands the drag over", async () => {
    await renderProbe("flick-probe", [["Flick", [25, 75]]])
    const [min, max] = ends("Flick")
    eq(await now(min), 25, "minimum starts at 25")
    eq(await now(max), 75, "maximum starts at 75")
    await page.locator('.slider[aria-label="Flick"]').scrollIntoViewIfNeeded()
    const box = await page.locator('.slider[aria-label="Flick"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(spot(box.x, box.width, 0.25), y)
    await page.mouse.down()
    await page.mouse.move(spot(box.x, box.width, 0.9), y)
    await page.waitForTimeout(100)
    await page.mouse.up()
    eq(await now(min), 75, "minimum stops at the maximum")
    near(await now(max), 90, 2, "maximum takes the rest of the move")
  })

  await test("a single move past two thumbs hands the drag to the last", async () => {
    await renderProbe("flick3-probe", [["Flick three", [25, 50, 75]]])
    const thumbs = [1, 2, 3].map((n) => page.getByRole("slider", { name: `Flick three ${n} of 3`, exact: true }))
    eq(await now(thumbs[0]), 25, "first starts at 25")
    eq(await now(thumbs[2]), 75, "third starts at 75")
    await page.locator('.slider[aria-label="Flick three"]').scrollIntoViewIfNeeded()
    const box = await page.locator('.slider[aria-label="Flick three"]').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(spot(box.x, box.width, 0.25), y)
    await page.mouse.down()
    await page.mouse.move(spot(box.x, box.width, 0.9), y)
    await page.waitForTimeout(100)
    await page.mouse.up()
    eq(await now(thumbs[0]), 50, "first stops at the second")
    eq(await now(thumbs[1]), 75, "second stops at the third")
    near(await now(thumbs[2]), 90, 2, "third takes the rest of the move")
  })

  await test("the upper thumb dragged into the lower hands the drag down", async () => {
    await drag("Meet down", 0.75, 0.1)
    const [min, max] = ends("Meet down")
    near(await now(min), 10, 2, "minimum carries on down")
    eq(await now(max), 25, "maximum stops at the minimum")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Meet down minimum", "focus follows the moving thumb")
  })

  const root = (label) => page.locator(`.slider[aria-label="${label}"]`)
  const labels = async (label) => (await root(label).locator(".slider-tick").allTextContents()).join(" ")
  const geometry = (label) =>
    root(label).evaluate((el) => {
      const box = (node) => {
        const { left, right, top, bottom, width, height } = node.getBoundingClientRect()
        return { left, right, top, bottom, width, height, x: (left + right) / 2, y: (top + bottom) / 2 }
      }
      return {
        root: box(el),
        track: box(el.querySelector(".slider-track")),
        thumb: box(el.querySelector(".slider-thumb")),
        ticks: [...el.querySelectorAll(".slider-tick")].map(box),
        labels: [...el.querySelectorAll(".slider-tick-label")].map(box),
      }
    })

  await test("tickStep marks its multiples plus both ends, and drops a mark crowding an end", async () => {
    await renderProbe("tick-step-probe", [
      ["By 25", [0], { tickStep: 25, tickLabels: true }],
      ["By 33", [0], { tickStep: 33, tickLabels: true }],
      ["From 4", [4], { min: 4, tickStep: 50, tickLabels: true }],
      ["From 30", [30], { min: 30, tickStep: 50, tickLabels: true }],
      ["Below zero", [0], { min: -10, max: 10, tickStep: 5, tickLabels: true }],
      ["Wider than the range", [0], { tickStep: 500, tickLabels: true }],
      ["Half a spacing", [0], { max: 125, tickStep: 50, tickLabels: true }],
      ["Both given", [0], { tickStep: 50, tickCount: 5, tickLabels: true }],
    ])
    eq(await labels("By 25"), "0 25 50 75 100")
    eq(await labels("By 33"), "0 33 66 100", "99 crowds 100")
    eq(await labels("From 4"), "4 50 100", "an uneven min")
    eq(await labels("From 30"), "30 100", "50 crowds 30")
    eq(await labels("Below zero"), "-10 -5 0 5 10")
    eq(await labels("Wider than the range"), "0 100")
    eq(await labels("Half a spacing"), "0 50 100 125", "exactly half a spacing stays")
    eq(await labels("Both given"), "0 50 100", "tickStep wins")
    const { track, ticks } = await geometry("From 4")
    near(ticks[0].x, spot(track.left, track.width, 0), 1, "min where the thumb starts")
    near(ticks[1].x, spot(track.left, track.width, 46 / 96), 1, "50 at its own fraction")
    near(ticks[2].x, spot(track.left, track.width, 1), 1, "max where the thumb ends")
  })

  await test("tickCount spaces that many marks evenly, ends included", async () => {
    await renderProbe("tick-count-probe", [
      ["Count 5", [4], { min: 4, max: 24, tickCount: 5, tickLabels: true }],
      ["Count 2", [0], { tickCount: 2, tickLabels: true }],
      ["Count 2.5", [0], { tickCount: 2.5, tickLabels: true }],
      ["Thirds", [0], { tickCount: 4, tickLabels: true }],
      ["Through zero", [0], { min: -0.3, max: 0.3, step: 0.1, tickCount: 7, tickLabels: true }],
    ])
    eq(await labels("Count 5"), "4 9 14 19 24")
    eq(await labels("Count 2"), "0 100")
    eq(await labels("Count 2.5"), "0 100", "a part of a mark is none")
    eq(await labels("Thirds"), "0 33.3 66.7 100")
    eq(await labels("Through zero"), "-0.3 -0.2 -0.1 0 0.1 0.2 0.3", "no -0 from float noise")
    const { track, ticks } = await geometry("Count 5")
    ticks.forEach((tick, i) => near(tick.x, spot(track.left, track.width, i / 4), 1, `mark ${i}`))
  })

  await test("fractional marks carry no float noise and keep their own decimals", async () => {
    await renderProbe("tick-fraction-probe", [
      ["Tenths", [0], { max: 0.5, step: 0.1, tickStep: 0.1, tickLabels: true }],
      ["Eighths", [0], { max: 0.5, step: 0.125, tickStep: 0.125, tickLabels: true }],
      ["Thousands", [0], { max: 5000, step: 1250, tickStep: 1250, tickLabels: true }],
      ["Quarters", [0], { max: 1, step: 0.25, tickStep: 0.25, tickLabels: true }],
    ])
    eq(await labels("Tenths"), "0 0.1 0.2 0.3 0.4 0.5")
    eq(await labels("Eighths"), "0 0.125 0.25 0.375 0.5")
    eq(await labels("Thousands"), "0 1.25K 2.5K 3.75K 5K", "a short exact figure is not rounded")
    eq(await labels("Quarters"), "0 0.25 0.5 0.75 1")
  })

  await test("marks with different values never share a label", async () => {
    await renderProbe("tick-distinct-probe", [
      ["Years", [2023], { min: 2000, max: 2030, tickStep: 10, tickLabels: true }],
      ["Tiny", [0], { max: 0.001, step: 0.00025, tickStep: 0.00025, tickLabels: true }],
      ["Seventeenths", [0], { max: 1, step: 0.01, tickCount: 18, tickLabels: true }],
    ])
    for (const [label, count] of [["Years", 4], ["Tiny", 5], ["Seventeenths", 18]]) {
      const texts = await root(label).locator(".slider-tick-label").allTextContents()
      eq(texts.length, count, `${label}: marks drawn`)
      eq(new Set(texts).size, count, `${label}: ${texts.join(" ")}`)
    }
  })

  await test("a fractional mark exactly half a spacing from an end stays", async () => {
    await renderProbe("tick-half-fraction-probe", [
      ["Half a tenth", [0], { max: 0.25, step: 0.05, tickStep: 0.1, tickLabels: true }],
      ["Half at min", [0.15], { min: 0.15, max: 0.4, step: 0.05, tickStep: 0.1, tickLabels: true }],
    ])
    eq(await labels("Half a tenth"), "0 0.1 0.2 0.25")
    eq(await labels("Half at min"), "0.15 0.2 0.3 0.4")
  })

  await test("tickLabels writes compact values in the provider's locale; without it the marks stand alone", async () => {
    await renderProbe("tick-label-probe", [
      ["Compact", [0], { max: 10000, tickStep: 2500, tickLabels: true }],
      ["Bare", [0], { max: 10000, tickStep: 2500 }],
    ])
    eq(await labels("Compact"), "0 2.5K 5K 7.5K 10K")
    eq(await root("Bare").locator(".slider-tick").count(), 5, "the marks still draw")
    eq(await root("Bare").locator(".slider-tick-label").count(), 0)
    await renderProbe("tick-locale-probe", [["Dezimal", [0], { max: 1, step: 0.5, tickStep: 0.5, tickLabels: true }]], { provider: { locale: "de-DE" } })
    eq(await labels("Dezimal"), "0 0,5 1")
  })

  await test("a spacing that cannot draw marks leaves the slider's DOM and box as they were", async () => {
    const cases = {
      "No ticks": {},
      "Labels alone": { tickLabels: true },
      "Step 0": { tickStep: 0 },
      "Step 0, count 5": { tickStep: 0, tickCount: 5 },
      "Step below 0": { tickStep: -5 },
      "Step NaN": { tickStep: NaN },
      "Step Infinity": { tickStep: Infinity },
      "Count 0": { tickCount: 0 },
      "Count 1": { tickCount: 1 },
      "Count below 0": { tickCount: -3 },
      "Count NaN": { tickCount: NaN },
      "Empty range": { min: 5, max: 5, tickStep: 1 },
    }
    await renderProbe("tick-none-probe", Object.entries(cases).map(([label, props]) => [label, [50], props]))
    for (const label of Object.keys(cases)) {
      eq(await root(label).evaluate((el) => [...el.children].map((child) => child.className).join(" ")), "slider-track slider-thumb", label)
      eq(await root(label).evaluate((el) => getComputedStyle(el).marginBlockEnd), "0px", `${label}: no room reserved`)
    }
  })

  await test("marks reserve room under the slider without growing the box the pointer maps to", async () => {
    await renderProbe("tick-box-probe", [["Plain box", [50]], ["Marked box", [50], { tickStep: 25 }], ["Labelled box", [50], { tickStep: 25, tickLabels: true }]], { hostStyle: "gap: 0" })
    const plain = await geometry("Plain box")
    for (const label of ["Marked box", "Labelled box"]) {
      const { root: box, ticks } = await geometry(label)
      near(box.height, plain.root.height, 0.01, `${label}: height`)
      near(box.width, plain.root.width, 0.01, `${label}: width`)
      const room = await root(label).evaluate((el) => parseFloat(getComputedStyle(el).marginBlockEnd))
      const drop = Math.max(...ticks.map((tick) => tick.bottom)) - box.bottom
      eq(drop > 0 && drop <= room + 0.5, true, `${label}: marks drop ${drop}px into ${room}px`)
    }
  })

  await test("marks are hidden from the accessibility tree", async () => {
    const tree = await page.locator("#tick-label-probe").ariaSnapshot()
    eq(tree.includes('slider "Compact"'), true, tree)
    eq(tree.includes("2.5K"), false, tree)
  })

  await test("RTL puts min at the right, under the thumb's own travel", async () => {
    await renderProbe("tick-rtl-probe", [["RTL ticks", [0], { tickStep: 25, tickLabels: true }]], { provider: { dir: "rtl" } })
    eq(await labels("RTL ticks"), "0 25 50 75 100")
    const { track, thumb, ticks } = await geometry("RTL ticks")
    near(ticks[0].x, spot(track.left, track.width, 1), 1, "min at the right")
    near(ticks[1].x, spot(track.left, track.width, 0.75), 1, "25 a quarter in from the right")
    near(ticks[4].x, spot(track.left, track.width, 0), 1, "max at the left")
    eq(thumb.x > track.x, true, "the thumb at min is on the same side")
  })

  await test("a click on the track at a mark sets the mark's value and centers the thumb over it", async () => {
    await renderProbe("tick-click-ltr", [["Marked", [10], { tickStep: 25 }]])
    await renderProbe("tick-click-rtl", [["Marked RTL", [10], { tickStep: 25 }]], { provider: { dir: "rtl" } })
    await renderProbe("tick-click-tall", [["Marked tall", [10], { tickStep: 25, orientation: "vertical" }]], { hostStyle: "display: flex; height: 200px" })
    for (const [label, axis] of [["Marked", "x"], ["Marked RTL", "x"], ["Marked tall", "y"]]) {
      await root(label).scrollIntoViewIfNeeded()
      for (const [i, value] of [0, 25, 50, 75, 100].entries()) {
        const { track, ticks } = await geometry(label)
        await page.mouse.click(axis === "x" ? ticks[i].x : track.x, axis === "x" ? track.y : ticks[i].y)
        eq(await now(thumb(label)), value, `${label}: a click on ${value}`)
        near((await geometry(label)).thumb[axis], ticks[i][axis], 0.5, `${label}: the thumb over ${value}`)
      }
    }
  })

  await test("vertical marks run bottom to top beside the track, and a click still lands on its value", async () => {
    await renderProbe("tick-vertical-probe", [
      ["Tall", [0], { tickStep: 25, tickLabels: true, orientation: "vertical" }],
      ["Tall wide", [0], { max: 50000, tickStep: 12500, tickLabels: true, orientation: "vertical" }],
    ], { hostStyle: "display: flex; height: 200px" })
    const { track, thumb: knob, ticks, labels: tall } = await geometry("Tall")
    near(ticks[0].y, spot(track.top, track.height, 1), 1, "min at the bottom")
    near(ticks[1].y, spot(track.top, track.height, 0.75), 1, "25 a quarter up")
    near(ticks[4].y, spot(track.top, track.height, 0), 1, "max at the top")
    eq(tall.every((label) => label.left > knob.right), true, "labels clear the thumb")
    eq(await labels("Tall wide"), "0 12.5K 25K 37.5K 50K")
    const { room, far } = await root("Tall wide").evaluate((el) => ({
      room: parseFloat(getComputedStyle(el).marginInlineEnd),
      far: Math.max(...[...el.querySelectorAll(".slider-tick")].map((tick) => tick.getBoundingClientRect().right)) - el.getBoundingClientRect().right,
    }))
    eq(far <= room, true, `labels reach ${far}px into ${room}px`)
    await clickAt("Tall", 0.5, 0.25)
    near(await now(thumb("Tall")), 75, 1, "a click a quarter down")
    await clickAt("Tall", 0.5, 0.9)
    near(await now(thumb("Tall")), 10, 1, "a click near the bottom")
  })

  await test("a short exact figure stays exact beside a mark that needs rounding", async () => {
    await renderProbe("tick-mixed-probe", [["Mixed", [0], { max: 5024, tickStep: 1250, tickLabels: true }]])
    const texts = await root("Mixed").locator(".slider-tick-label").allTextContents()
    eq(texts.length, 5, "marks drawn")
    eq(texts[1], "1.25K", "1250 is not rounded")
    eq(texts[3], "3.75K", "3750 is not rounded")
  })


  await test("long vertical labels stay inside the reserved margin", async () => {
    await renderProbe("tick-vertical-long-probe", [
      ["Tall tiny", [0], { max: 0.001, step: 0.00025, tickStep: 0.00025, tickLabels: true, orientation: "vertical", style: { outlineOffset: "3px" } }],
    ], { hostStyle: "display: flex; height: 200px" })
    eq(await root("Tall tiny").evaluate((el) => getComputedStyle(el).outlineOffset), "3px", "the caller's style survives")
    eq(await labels("Tall tiny"), "0 0.00025 0.0005 0.00075 0.001")
    const { room, far } = await root("Tall tiny").evaluate((el) => ({
      room: parseFloat(getComputedStyle(el).marginInlineEnd),
      far: Math.max(...[...el.querySelectorAll(".slider-tick")].map((tick) => tick.getBoundingClientRect().right)) - el.getBoundingClientRect().right,
    }))
    eq(far <= room, true, `labels reach ${far}px into ${room}px`)
  })

  await test("labels clear the thumb at any thumb size, and density 0.75 and 1.25 leave them clear", async () => {
    const ticked = { tickStep: 25, tickLabels: true }
    const clear = async (label) => {
      const { thumb, ticks, labels: marks } = await geometry(label)
      eq(ticks[0].top >= thumb.bottom, true, `${label}: mark at ${ticks[0].top}, thumb ends ${thumb.bottom}`)
      eq(marks[0].top - thumb.bottom >= 4, true, `${label}: label clears the 4px focus ring`)
      return thumb.height
    }
    await renderProbe("tick-thumb-probe", [
      ["Small thumb", [0], { ...ticked, style: { "--slider-thumb-size": "0.75rem" } }],
      ["Large thumb", [0], { ...ticked, style: { "--slider-thumb-size": "1.5rem" } }],
    ])
    eq(await clear("Small thumb"), 12, "the size reaches the thumb")
    eq(await clear("Large thumb"), 24, "the size reaches the thumb")
    for (const scale of [0.75, 1.25]) {
      const label = `Density ${scale}`
      await renderProbe(`tick-density-${scale * 100}`, [[label, [0], ticked]], { hostStyle: `--density-scale: ${scale}` })
      eq(await root(label).evaluate((el) => Number(getComputedStyle(el).getPropertyValue("--density-scale"))), scale, "the scale reaches the slider")
      await clear(label)
    }
  })

  await test("marks dim with a disabled slider and take their colour from the theme", async () => {
    await renderProbe("tick-disabled-probe", [["Dimmed", [50], { tickStep: 25, tickLabels: true, disabled: true }]])
    const paint = (label) =>
      root(label).evaluate((el) => ({
        opacity: Number(getComputedStyle(el).opacity),
        line: getComputedStyle(el.querySelector(".slider-tick"), "::before").backgroundColor,
        width: getComputedStyle(el.querySelector(".slider-tick"), "::before").width,
      }))
    eq((await paint("Dimmed")).opacity < 1, true, "dimmed")
    const light = await paint("By 25")
    eq(light.opacity, 1, "an enabled one is not")
    eq(light.width, "1px")
    await page.emulateMedia({ colorScheme: "dark" })
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    const dark = await paint("By 25")
    await page.evaluate(() => document.documentElement.classList.remove("dark"))
    await page.emulateMedia({ colorScheme: "light" })
    eq(dark.line !== light.line, true, `light ${light.line}, dark ${dark.line}`)
  })

  await test("marks stay visible in forced colors", async () => {
    eq(await page.evaluate(() => matchMedia("(forced-colors: active)").matches), false, "precondition: forced colours start off")
    await page.emulateMedia({ forcedColors: "active" })
    try {
      eq(await page.evaluate(() => matchMedia("(forced-colors: active)").matches), true, "precondition: forced colours are on")
      const { line, canvas } = await root("By 25").evaluate((el) => {
        const probe = document.createElement("span")
        probe.style.color = "Canvas"
        el.append(probe)
        const canvas = getComputedStyle(probe).color
        probe.remove()
        return { line: getComputedStyle(el.querySelector(".slider-tick"), "::before").backgroundColor, canvas }
      })
      eq(line !== canvas, true, `line ${line} on ${canvas}`)
    } finally {
      await page.emulateMedia({ forcedColors: null })
    }
  }, { unsupported: { webkit: "no forced-colors mode" } })

  await test("controlled demo updates output", async () => {
    await thumb("Volume").focus()
    await page.keyboard.press("ArrowRight")
    const text = await page
      .locator(".pg-section", { hasText: "Controlled" })
      .locator("span")
      .last()
      .textContent()
    eq(text, "51")
  })

  await test("onValueCommit fires on pointerup and keydown", async () => {
    await page.evaluate(async (sliderUrl) => {
      const reactModule = await import("/@id/react")
      const createElement = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Slider } = await import(sliderUrl)
      const host = document.createElement("div")
      host.style.width = "200px"
      document.body.appendChild(host)
      window.__commitLog = []
      createRoot(host).render(
        createElement(Slider, {
          defaultValue: [50],
          "aria-label": "commit-probe",
          onValueCommit: (v) => window.__commitLog.push(v),
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.jsx`)
    await thumb("commit-probe").focus()
    await page.keyboard.press("ArrowRight")
    await clickAt("commit-probe", 0.25)
    const log = await page.evaluate(() => window.__commitLog)
    eq(log.length, 2, "commit count")
    eq(log[0][0], 51, "keyboard commit value")
  })

  await test("three thumbs are named by position", async () => {
    await page.evaluate(async (sliderUrl) => {
      const reactModule = await import("/@id/react")
      const createElement = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Slider } = await import(sliderUrl)
      const host = document.createElement("div")
      host.id = "three-thumb-probe"
      document.body.appendChild(host)
      createRoot(host).render([
        createElement(Slider, { key: "bare", defaultValue: [10, 50, 90] }),
        createElement(Slider, { key: "gain", defaultValue: [20, 40, 60], "aria-label": "Gain" }),
      ])
      await new Promise((resolve) => setTimeout(resolve, 50))
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.jsx`)
    const probe = page.locator("#three-thumb-probe")
    eq(await probe.getByRole("slider").count(), 6, "two three-thumb sliders render")
    eq(await probe.getByRole("slider", { name: "1 of 3", exact: true }).getAttribute("aria-valuenow"), "10")
    eq(await probe.getByRole("slider", { name: "3 of 3", exact: true }).getAttribute("aria-valuenow"), "90")
    eq(await probe.getByRole("slider", { name: "Gain 2 of 3", exact: true }).getAttribute("aria-valuenow"), "40")
  })

  await test("step snapping", async () => {
    await clickAt("Step 10", 0.44)
    const value = await now(thumb("Step 10"))
    eq(value % 10, 0, "multiple of step")
  })

  await test("disabled ignores pointer and keys", async () => {
    eq(await page.locator('.slider[aria-label="Disabled"]').getAttribute("data-disabled"), "")
    eq(await thumb("Disabled").getAttribute("tabindex"), null, "not tabbable")
    await clickAt("Disabled", 0.1)
    eq(await now(thumb("Disabled")), 60, "value unchanged")
  })

  await test("vertical orientation + keys", async () => {
    const t = thumb("Vertical")
    await t.focus()
    await page.keyboard.press("ArrowUp")
    eq(await now(t), 31, "ArrowUp increments")
    await page.keyboard.press("ArrowDown")
    eq(await now(t), 30, "ArrowDown decrements")
    await clickAt("Vertical", 0.5, 0.2)
    near(await now(t), 80, 3, "click near top")
  })

  await test("thumb position stays in track bounds", async () => {
    const t = thumb("Default")
    await t.focus()
    await page.keyboard.press("Home")
    const rootBox = await page.locator('.slider[aria-label="Default"]').boundingBox()
    let tb = await t.boundingBox()
    if (tb.x < rootBox.x - 0.5) throw new Error(`thumb overflows left: ${tb.x} < ${rootBox.x}`)
    await page.keyboard.press("End")
    tb = await t.boundingBox()
    if (tb.x + tb.width > rootBox.x + rootBox.width + 0.5)
      throw new Error("thumb overflows right")
  })

  const renderBound = (id, { value, slider = {}, inputs = [{}], dir = "ltr", inGroup = false, tag = "div", refuse = false, blurOnEnter = false }) =>
    page.evaluate(
      async ({ root, id, value, slider, inputs, dir, inGroup, tag, refuse, blurOnEnter }) => {
        const reactModule = await import("/@id/react")
        const { createElement, useState } = reactModule.createElement ? reactModule : reactModule.default
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { Slider, SliderInput } = await import(`${root}ui/slider/slider.jsx`)
        const { DirectionProvider } = await import(`${root}lib/direction.jsx`)
        const { InputGroup, InputGroupAddon } = await import(`${root}ui/input-group/input-group.jsx`)
        const host = document.createElement(tag)
        host.id = id
        host.dir = dir
        host.style.width = "300px"
        document.body.append(host)
        const bound = (window.__bound = { calls: [], events: [] })
        const log = (name) => () => bound.events.push(name)
        function Bound() {
          const [current, setCurrent] = useState(value)
          bound.set = setCurrent
          const change = (next) => {
            bound.calls.push(next)
            if (!refuse) setCurrent(next)
          }
          const shared = { value: current, onValueChange: change, "aria-label": id, ...slider }
          return createElement(
            DirectionProvider,
            { dir },
            createElement(Slider, shared),
            inputs.map((props, key) => {
              const input = createElement(SliderInput, {
                key,
                ...shared,
                ...props,
                onChange: log("change"),
                onBlur: log("blur"),
                onKeyDown: (event) => {
                  bound.events.push("keydown")
                  if (blurOnEnter && event.key === "Enter") event.currentTarget.blur()
                },
              })
              return inGroup
                ? createElement(InputGroup, { key }, input, createElement(InputGroupAddon, { align: "inline-end" }, "GB"))
                : input
            }),
          )
        }
        createRoot(host).render(createElement(Bound))
        await new Promise((resolve) => setTimeout(resolve, 50))
      },
      { root: `/@fs/${repoRoot.replace(/^\//, "")}`, id, value, slider, inputs, dir, inGroup, tag, refuse, blurOnEnter },
    )
  const field = (id, index = 0) => page.locator(`#${id} .slider-input`).nth(index)
  const calls = () => page.evaluate(() => JSON.stringify(window.__bound.calls))
  const type = async (input, text) => {
    await input.focus()
    await input.selectText()
    await page.keyboard.type(text)
  }

  await test("a typed number moves the thumb on Enter, never while typing", async () => {
    await renderBound("typed", { value: [30], slider: { min: 10 } })
    await type(field("typed"), "42")
    eq(await field("typed").inputValue(), "42", "precondition: the text is in the field")
    eq(await now(thumb("typed")), 30, "typing moves nothing")
    eq(await calls(), "[]")
    await page.keyboard.press("Enter")
    eq(await now(thumb("typed")), 42)
    eq(await field("typed").evaluate((el) => el === document.activeElement), true, "Enter keeps the focus")
    await field("typed").blur()
    eq(await calls(), "[[42]]", "the blur after Enter adds no second call")
  })

  await test("a typed number moves the thumb on blur", async () => {
    await renderBound("blurred", { value: [30] })
    await type(field("blurred"), "55")
    eq(await now(thumb("blurred")), 30, "precondition: not yet")
    await field("blurred").blur()
    eq(await now(thumb("blurred")), 55)
    eq(await calls(), "[[55]]")
  })

  await test("a number out of range clamps, and the field shows the clamp", async () => {
    await renderBound("clamped", { value: [30], slider: { min: 10, max: 90 } })
    for (const [typed, shown] of [["1", 10], ["500", 90], ["1e3", 90]]) {
      await type(field("clamped"), typed)
      await page.keyboard.press("Enter")
      eq(await now(thumb("clamped")), shown, `${typed} on the slider`)
      eq(await field("clamped").inputValue(), String(shown), `${typed} in the field`)
    }
    eq(await calls(), "[[10],[90]]", "a clamp to the value already there calls nothing")
  })

  await test("a typed number rounds to the step with no float noise", async () => {
    await renderBound("stepped", { value: [0.5], slider: { max: 2, step: 0.1 } })
    for (const [typed, shown] of [["0.30000000000000004", "0.3"], ["1.25", "1.3"], ["0.7000", "0.7"]]) {
      await type(field("stepped"), typed)
      await page.keyboard.press("Enter")
      eq(await field("stepped").inputValue(), shown, typed)
      eq(await now(thumb("stepped")), Number(shown), `${typed} on the slider`)
    }
  })

  await test("text that is not a number brings the current value back", async () => {
    await renderBound("invalid", { value: [30] })
    for (const text of ["", "abc", "-"]) {
      await field("invalid").fill("")
      await page.keyboard.type(text)
      eq(await field("invalid").inputValue(), "", `precondition: "${text}" has no number`)
      await page.keyboard.press("Enter")
      eq(await field("invalid").inputValue(), "30", `"${text}" on Enter`)
      await field("invalid").fill("")
      await page.keyboard.type(text)
      await field("invalid").blur()
      eq(await field("invalid").inputValue(), "30", `"${text}" on blur`)
    }
    eq(await calls(), "[]")
  })

  await test("the same number typed another way tidies the text and calls nothing", async () => {
    await renderBound("same", { value: [30] })
    await type(field("same"), "030.0")
    eq(await field("same").inputValue(), "030.0", "precondition: the long form is in the field")
    await page.keyboard.press("Enter")
    eq(await field("same").inputValue(), "30")
    eq(await calls(), "[]")
  })

  await test("Escape brings the value back and keeps the focus; a dialog closes on the next one", async () => {
    await renderBound("escaped", { value: [30], tag: "dialog" })
    await page.evaluate(() => document.getElementById("escaped").showModal())
    const open = () => page.evaluate(() => document.getElementById("escaped").open)
    await type(field("escaped"), "77")
    await page.keyboard.press("Escape")
    eq(await field("escaped").inputValue(), "30")
    eq(await field("escaped").evaluate((el) => el === document.activeElement), true, "focus stays")
    eq(await open(), true, "the dialog stays for the edit")
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.getElementById("escaped").open)
    eq(await calls(), "[]")
  })

  await test("range inputs stop at each other and pass on the whole array", async () => {
    await renderBound("ranged", { value: [20, 80], inputs: [{ index: 0 }, { index: 1 }] })
    await type(field("ranged", 0), "95")
    await page.keyboard.press("Enter")
    eq(await field("ranged", 0).inputValue(), "80", "the lower stops at the upper")
    await type(field("ranged", 0), "40")
    await page.keyboard.press("Enter")
    await type(field("ranged", 1), "5")
    await page.keyboard.press("Enter")
    eq(await field("ranged", 1).inputValue(), "40", "the upper stops at the lower")
    eq(await calls(), "[[80,80],[40,80],[40,40]]")
  })

  await test("a number value comes back as a number", async () => {
    await renderBound("single", { value: 30 })
    await type(field("single"), "31")
    await page.keyboard.press("Enter")
    eq(await calls(), "[31]")
  })

  await test("the field follows a key or a drag on the thumb", async () => {
    await renderBound("followed", { value: [30] })
    await thumb("followed").focus()
    await page.keyboard.press("ArrowRight")
    eq(await field("followed").inputValue(), "31")
    await drag("followed", 0.31, 0.7)
    const dragged = await now(thumb("followed"))
    near(dragged, 70, 2, "precondition: the drag moved the thumb")
    eq(await field("followed").inputValue(), String(dragged))
  })

  await test("a change from outside waits for the edit to end", async () => {
    await renderBound("outside", { value: [30] })
    const set = (value) => page.evaluate((value) => window.__bound.set(value), value)
    await field("outside").focus()
    await set([35])
    await page.waitForFunction(() => document.querySelector("#outside .slider-input").value === "35")
    await type(field("outside"), "6")
    await set([50])
    await page.waitForFunction(() => document.querySelector("#outside .slider-thumb").getAttribute("aria-valuenow") === "50")
    eq(await field("outside").inputValue(), "6", "the typed text stands")
    await page.keyboard.press("Escape")
    eq(await field("outside").inputValue(), "50", "then the field shows the new value")
  })

  await test("a number typed in one range input survives a press for the other thumb", async () => {
    await renderBound("pressed", { value: [20, 80], inputs: [{ index: 0 }, { index: 1 }] })
    await type(field("pressed", 0), "40")
    eq(await now(thumb("pressed").nth(0)), 20, "precondition: not committed yet")
    await clickAt("pressed", 0.9)
    near(await now(thumb("pressed").nth(1)), 90, 2, "precondition: the press moved the upper thumb")
    eq(await now(thumb("pressed").nth(0)), 40, "the typed number lands")
    eq(await field("pressed", 0).inputValue(), "40")
  })

  await test("a press on the thumb keeps the number just typed for it", async () => {
    await renderBound("kept", { value: [30] })
    await type(field("kept"), "70")
    await root("kept").scrollIntoViewIfNeeded()
    const { thumb: knob } = await geometry("kept")
    await page.mouse.move(knob.x, knob.y)
    await page.mouse.down()
    eq(await now(thumb("kept")), 70)
    eq(await calls(), "[[70]]", "the press adds no change")
    await page.mouse.move(knob.x + 28.4, knob.y)
    await page.waitForFunction(() => document.querySelector("#kept .slider-thumb").getAttribute("aria-valuenow") === "80")
    await page.mouse.up()
    eq(await calls(), "[[70],[80]]", "a drag goes on from the typed number")
  })

  await test("a press picks the thumb nearest once the typed number lands", async () => {
    await renderBound("nearest", { value: [20, 80], inputs: [{ index: 0 }, { index: 1 }] })
    await type(field("nearest", 0), "50")
    await clickAt("nearest", 0.55)
    near(await now(thumb("nearest").nth(0)), 55, 2, "55 is nearer the typed 50 than 80")
    eq(await now(thumb("nearest").nth(1)), 80)
    eq(await thumb("nearest").nth(0).evaluate((el) => el === document.activeElement), true, "and it has the focus")
  })

  await test("an owner that blurs on Enter gets one change", async () => {
    await renderBound("blur-on-enter", { value: [30], blurOnEnter: true })
    await type(field("blur-on-enter"), "60")
    await page.keyboard.press("Enter")
    eq(await field("blur-on-enter").evaluate((el) => el === document.activeElement), false, "precondition: the owner blurred it")
    eq(await calls(), "[[60]]")
  })

  await test("an owner that refuses the change keeps its value in the field", async () => {
    await renderBound("refused", { value: [30], refuse: true })
    await type(field("refused"), "60")
    await page.keyboard.press("Enter")
    eq(await calls(), "[[60]]", "precondition: the owner was asked")
    eq(await field("refused").inputValue(), "30")
  })

  await test("with no value yet the field shows min, as the slider does", async () => {
    await renderBound("unset", { slider: { min: 10 } })
    eq(await now(thumb("unset")), 10, "precondition: the slider")
    eq(await field("unset").inputValue(), "10")
  })

  await test("a label element names a range input that has no aria-label", async () => {
    await renderBound("named-by-label", {
      value: [20, 80],
      inputs: [{ index: 1, id: "to-field", "aria-label": undefined }],
    })
    await page.evaluate(() => {
      const label = document.createElement("label")
      label.htmlFor = "to-field"
      label.textContent = "Up to"
      document.getElementById("named-by-label").prepend(label)
    })
    eq(await page.getByRole("spinbutton", { name: "Up to", exact: true }).inputValue(), "80")
  })

  await test("the owner's handlers run beside the input's own", async () => {
    await renderBound("handled", { value: [30] })
    await type(field("handled"), "4")
    await page.keyboard.press("Enter")
    await field("handled").blur()
    eq(await page.evaluate(() => window.__bound.events.join()), "keydown,change,keydown,blur")
    eq(await now(thumb("handled")), 4, "and the number still lands")
  })

  const submitWith = async (id, { typed, ...options }) => {
    await renderBound(id, { inputs: [{ name: "size" }], tag: "form", ...options })
    await page.evaluate((id) => {
      window.__submitted = "never submitted"
      document.getElementById(id).addEventListener("submit", (event) => {
        event.preventDefault()
        window.__submitted = new FormData(event.target).get("size")
      })
    }, id)
    await type(field(id), typed)
    await page.keyboard.press("Enter")
    return page.evaluate(() => window.__submitted)
  }

  await test("Enter in a form submits the clamped number", async () => {
    eq(await submitWith("submitted", { value: [30], typed: "250" }), "100")
  })

  await test("Enter submits a max that is off the step grid", async () => {
    const submitted = await submitWith("off-grid", { value: [1], slider: { min: 1, step: 5 }, typed: "100" })
    eq(await now(thumb("off-grid")), 100, "precondition: the slider accepts its max")
    eq(await field("off-grid").inputValue(), "100", "precondition: the field shows it")
    eq(submitted, "100")
  })

  await test("the field's own arrow keys move by the step", async () => {
    await renderBound("arrows", { value: [0.3], slider: { max: 1, step: 0.1 } })
    await field("arrows").focus()
    await page.keyboard.press("ArrowUp")
    eq(await field("arrows").inputValue(), "0.4")
    eq(await now(thumb("arrows")), 0.3, "like typing, an arrow waits for Enter or blur")
    await page.keyboard.press("Enter")
    eq(await now(thumb("arrows")), 0.4)
  })

  await test("a touch that scrolls past the field leaves an off-grid max valid", async () => {
    await renderBound("panned", { value: [100], slider: { min: 1, step: 5 }, tag: "form" })
    const valid = () => page.evaluate(() => document.getElementById("panned").checkValidity())
    eq(await valid(), true, "precondition: the off-grid max is valid")
    const touch = { pointerType: "touch", pointerId: 7, isPrimary: true }
    await field("panned").dispatchEvent("pointerdown", touch)
    await field("panned").dispatchEvent("pointercancel", touch)
    eq(await field("panned").evaluate((el) => el === document.activeElement), false, "precondition: a pan does not focus")
    eq(await valid(), true)
    await field("panned").click()
    await field("panned").blur()
    eq(await valid(), true, "nor does a press that leaves again")
  })

  await test("from an off-grid value the field's arrow keys step along the grid to both ends", async () => {
    for (const [id, start, slider, key, presses, landing] of [
      ["arrow-max", 100, { min: 1, step: 5 }, "ArrowDown", 1, 96],
      ["arrow-up", 33, { step: 10 }, "ArrowUp", 1, 40],
      ["arrow-down", 33, { step: 10 }, "ArrowDown", 1, 30],
      ["arrow-fraction", 0.32, { max: 1, step: 0.1 }, "ArrowUp", 1, 0.4],
      ["arrow-to-max", 33, { step: 10 }, "ArrowUp", 7, 100],
      ["arrow-to-min", 36, { step: 10 }, "ArrowDown", 4, 0],
      ["arrow-last-up", 97, { step: 10 }, "ArrowUp", 1, 100],
      ["arrow-last-down", 3, { step: 10 }, "ArrowDown", 1, 0],
    ]) {
      await renderBound(id, { value: [start], slider })
      await field(id).focus()
      for (let i = 0; i < presses; i++) await page.keyboard.press(key)
      await page.keyboard.press("Enter")
      eq(await now(thumb(id)), landing, id)
    }
  })

  await test("after Enter on an off-grid max, an arrow key or the spinner still moves by the step", async () => {
    await renderBound("again", { value: [1], slider: { min: 1, step: 5 } })
    await type(field("again"), "100")
    await page.keyboard.press("Enter")
    eq(await now(thumb("again")), 100, "precondition: on the off-grid max")
    await page.keyboard.press("ArrowDown")
    eq(await field("again").inputValue(), "96")
    await type(field("again"), "100")
    await page.keyboard.press("Enter")
    await field("again").click()
    // stepDown is the spinner's own step, without depending on where an engine draws the button.
    const spun = await field("again").evaluate((el) => {
      el.stepDown()
      return el.value
    })
    eq(spun, "96", "the spinner")
  })

  await test("slider.css leaves an Input's own rules alone", async () => {
    const painted = await page.evaluate(async (url) => {
      const text = (await import(`${url}?inline`)).default
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(text)
      return [...sheet.cssRules].map((rule) => rule.selectorText).filter((selector) => /^\.input\b(?!-)/.test(selector ?? ""))
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/slider/slider.css`)
    eq(painted.join(), "", "a second .input rule would restyle fields such as the sidebar's search")
  })

  await test("disabled takes no typing, and the keypad fits the numbers", async () => {
    await renderBound("keypads", { value: [0], inputs: [{ disabled: true }, { step: 0.5 }, { min: -10 }, { min: 0.5 }] })
    eq(await field("keypads", 0).isDisabled(), true)
    eq(await field("keypads", 1).isDisabled(), false)
    eq(await field("keypads", 0).getAttribute("inputmode"), "numeric")
    eq(await field("keypads", 1).getAttribute("inputmode"), "decimal")
    eq(await field("keypads", 2).getAttribute("inputmode"), null, "phone keypads for numeric and decimal lack a minus")
    eq(await field("keypads", 3).getAttribute("inputmode"), "decimal", "whole steps from 0.5 are never whole")
  })

  await test("a slider and its inputs share one label", async () => {
    const named = (role, name) => page.getByRole(role, { name, exact: true })
    eq(await named("slider", "Memory").getAttribute("aria-valuenow"), "16")
    eq(await named("spinbutton", "Memory").inputValue(), "16")
    eq(await named("slider", "Budget minimum").getAttribute("aria-valuenow"), "100")
    eq(await named("spinbutton", "Budget minimum").inputValue(), "100")
    eq(await named("spinbutton", "Budget maximum").inputValue(), "400")
    await renderBound("Labeled", { value: [20, 80], inputs: [{ index: 0 }, { index: 1 }] })
    eq(await named("spinbutton", "Labeled maximum").inputValue(), "80", "aria-label too")
  })

  await test("in an input group the group draws the one border and ring, in both schemes and RTL", async () => {
    const paint = (id) =>
      page.locator(`#${id} .input-group`).evaluate((group) => {
        const input = group.querySelector(".slider-input")
        const box = (el) => el.getBoundingClientRect()
        const [outer, inner] = [getComputedStyle(group), getComputedStyle(input)]
        return {
          group: outer.borderTopStyle,
          groupRing: outer.boxShadow,
          input: inner.borderTopStyle,
          inputRing: inner.boxShadow,
          fill: inner.backgroundColor,
          text: inner.color,
          inputLeft: box(input).left,
          unitLeft: box(group.querySelector(".input-group-addon")).left,
        }
      })
    const settled = () => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
    await renderBound("grouped", { value: [30], inGroup: true })
    await renderBound("grouped-rtl", { value: [30], inGroup: true, dir: "rtl" })
    const seen = {}
    try {
      for (const scheme of ["light", "dark"]) {
        await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), scheme === "dark")
        await field("grouped").focus()
        await page.keyboard.press("ArrowRight")
        await settled()
        const ltr = await paint("grouped")
        eq(ltr.group, "solid", `${scheme}: the group has the border`)
        eq(ltr.groupRing !== "none", true, `${scheme}: and the ring`)
        eq(ltr.input, "none", `${scheme}: the input has no border`)
        eq(ltr.inputRing, "none", `${scheme}: and no ring`)
        eq(ltr.fill, "rgba(0, 0, 0, 0)", `${scheme}: the group's fill shows`)
        eq(ltr.unitLeft > ltr.inputLeft, true, "the unit follows the number")
        seen[scheme] = ltr.text
      }
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
    }
    eq(seen.light !== seen.dark, true, "the text takes each scheme's color")
    const rtl = await paint("grouped-rtl")
    eq(rtl.unitLeft < rtl.inputLeft, true, "RTL puts the unit on the left")
  })

  await openRoute(page, baseUrl, "slider")
  const mount = mounter({ page, repoRoot })

  await test("a drag ends on release even when the caller prevents that pointerup", async () => {
    await mount(["ui/slider/slider.jsx"], ({ h, kit, log }) => () =>
      h("div", { style: { width: 200, padding: 20 } }, h(kit.Slider, { defaultValue: [0], "aria-label": "Volume", onPointerUp: (event) => event.preventDefault(), onValueChange: (value) => log.push(value[0]) })),
    async ({ at, log }) => {
      const box = await at(".slider").boundingBox()
      const y = box.y + box.height / 2
      await page.mouse.move(box.x + 20, y)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, y, { steps: 3 })
      await page.mouse.up()
      const held = await log()
      eq(JSON.parse(held).length > 1, true, "precondition: the drag moved the thumb")
      await page.mouse.move(box.x + box.width, y, { steps: 3 })
      eq(await log(), held, "a move after release changes nothing")
    })
  })

  await test("steps land on the grid that starts at min, free of float noise", async () => {
    await mount(["ui/slider/slider.jsx"], ({ h, kit }) => () =>
      h("div", null, [
        ["half", { min: 0.5, max: 5, step: 1 }],
        ["quarter", { min: 0.25, max: 5, step: 0.5 }],
        ["tiny", { min: 0, max: 1e-6, step: 1e-7 }],
        ["tenth", { min: 0, max: 1, step: 0.1 }],
      ].map(([id, props]) => h(kit.Slider, { key: id, id, "aria-label": id, ...props }))),
    async ({ at }) => {
      for (const [id, landings] of [
        ["half", ["1.5", "2.5", "3.5"]],
        ["quarter", ["0.75", "1.25", "1.75"]],
        ["tiny", ["1e-7", "2e-7", "3e-7"]],
        ["tenth", ["0.1", "0.2", "0.3"]],
      ]) {
        const handle = at(`#${id} [role=slider]`)
        await handle.focus()
        for (const landing of landings) {
          await page.keyboard.press("ArrowRight")
          eq(await handle.getAttribute("aria-valuenow"), landing, id)
        }
      }
    })
  })

  await test("a canceled pointer commits once and lets the thumb go", async () => {
    await mount(["ui/slider/slider.jsx"], ({ h, kit, log }) => () =>
      h("div", { style: { width: 200, padding: 20 } },
        h(kit.Slider, { defaultValue: [0], "aria-label": "Volume", onValueCommit: (value) => log.push(value[0]) })),
    async ({ at, log }) => {
      const slider = at(".slider")
      const handle = at("[role=slider]")
      const box = await slider.boundingBox()
      const y = box.y + box.height / 2
      await page.mouse.move(box.x + 20, y)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, y, { steps: 3 })
      // WebKit delivers the steps after mouse.move resolves; the last one is the slider's middle.
      await at('[aria-valuenow="50"]').waitFor()
      const held = await handle.getAttribute("aria-valuenow")
      eq(await slider.getAttribute("data-dragging"), "", "precondition: mid-drag")
      eq(await log(), "[]", "precondition: nothing committed yet")
      // A canceled pointer is no longer active, so releasing its capture throws.
      await slider.dispatchEvent("pointercancel", { pointerId: 999, bubbles: true })
      // No pointerup yet: a canceled touch never sends one.
      await page.mouse.move(box.x + box.width, y, { steps: 3 })
      eq(await handle.getAttribute("aria-valuenow"), held, "a later move changes nothing")
      eq(await slider.getAttribute("data-dragging"), null)
      await page.mouse.up()
      eq(await log(), `[${held}]`, "one commit, of the value shown")
    })
  })

  const middle = async (locator) => {
    const box = await locator.boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const committing = (sliders, use) =>
    mount(["ui/slider/slider.jsx", "lib/direction.jsx"], `({ h, kit, log }) => () =>
      h("div", { style: { display: "grid", gap: 24, padding: 12 } }, ${JSON.stringify(sliders)}.map(([id, defaultValue, { dir = "ltr", width = 300, ...props } = {}]) =>
        h(kit.DirectionProvider, { key: id, dir },
          h("div", { dir, style: props.orientation ? { height: 200, display: "flex" } : { width } },
            h(kit.Slider, { id, defaultValue, "aria-label": id, onValueCommit: (value) => log.push([id, ...value]), ...props })))))`, use)

  await test("a press anywhere on a thumb leaves its value and commits nothing", async () => {
    const sliders = [
      ["start", [0]],
      ["half", [50]],
      ["end", [100]],
      ["tens", [40], { step: 10 }],
      ["off-grid", [33], { step: 10 }],
      ["fine", [5001], { max: 10000 }],
      ["rtl", [100], { dir: "rtl" }],
      ["low-pair", [0, 0]],
      ["high-pair", [100, 100]],
      ["overlap", [50, 53]],
      ["off", [50], { disabled: true }],
      ["flat", [5], { min: 5, max: 5 }],
      ["tall", [100], { orientation: "vertical" }],
    ]
    await committing(sliders, async ({ at, log }) => {
      for (const [id, values, props] of sliders) {
        for (const nth of values.keys()) {
          const { x, y } = await middle(at(`#${id} [role=slider]`).nth(nth))
          for (const away of [0, -6, 6]) {
            await page.mouse.click(props?.orientation ? x : x + away, props?.orientation ? y + away : y)
            const shown = await at(`#${id} [role=slider]`).evaluateAll((thumbs) => thumbs.map((thumb) => thumb.getAttribute("aria-valuenow")).join())
            eq(shown, values.join(), `${id}, thumb ${nth}, ${away}px off its center`)
          }
        }
      }
      eq(await log(), "[]", "no commit")
      const { x, y } = await middle(at("#start [role=slider]"))
      await page.mouse.click(x + 71, y)
      eq(await at("#start [role=slider]").getAttribute("aria-valuenow"), "25", "a press on the track moves the thumb there")
      eq(await log(), '[["start",25]]', "and commits once")
    })
  })

  await test("a drag from off a thumb's center moves it by the pointer's distance", async () => {
    await committing([["ltr", [50]], ["rtl", [50], { dir: "rtl" }], ["tall", [50], { orientation: "vertical" }]], async ({ at, log }) => {
      for (const [id, dx, dy, landing] of [["ltr", 71, 0, 75], ["rtl", 71, 0, 25], ["tall", 0, -46, 75]]) {
        const { x, y } = await middle(at(`#${id} [role=slider]`))
        await page.mouse.move(x + 5, y + 5)
        await page.mouse.down()
        await page.mouse.move(x + 5 + dx, y + 5 + dy, { steps: 3 })
        await at(`#${id} [aria-valuenow="${landing}"]`).waitFor()
        await page.mouse.up()
      }
      eq(await log(), '[["ltr",75],["rtl",25],["tall",75]]', "one commit each")
    })
  })

  await test("an off-grid value holds until the drag is nearer to a step", async () => {
    await committing([["off-grid", [33], { step: 10 }]], async ({ at, log }) => {
      const handle = at("#off-grid [role=slider]")
      const { x, y } = await middle(handle)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 1, y)
      await page.mouse.up()
      eq(await handle.getAttribute("aria-valuenow"), "33", "a pixel of jitter")
      eq(await log(), "[]")
      await page.mouse.down()
      await page.mouse.move(x + 14, y)
      await at('#off-grid [aria-valuenow="40"]').waitFor()
      await page.mouse.up()
      eq(await log(), '[["off-grid",40]]')
    })
  })

  await test("a drag from an off-grid value lands on the nearest step, and back on the value where it began", async () => {
    await committing([["last", [100], { step: 30 }]], async ({ at, log }) => {
      const handle = at("#last [role=slider]")
      const { x, y } = await middle(handle)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 28.4, y, { steps: 3 })
      await at('#last [aria-valuenow="90"]').waitFor({ timeout: 2000 }).catch(() => {})
      eq(await handle.getAttribute("aria-valuenow"), "90", "10% left of 100")
      await page.mouse.move(x, y, { steps: 3 })
      await at('#last [aria-valuenow="100"]').waitFor({ timeout: 2000 }).catch(() => {})
      await page.mouse.up()
      eq(await handle.getAttribute("aria-valuenow"), "100", "back where it began")
      eq(await log(), "[]")
      await page.mouse.down()
      await page.mouse.move(x - 28.4, y, { steps: 3 })
      await at('#last [aria-valuenow="90"]').waitFor()
      await page.mouse.up()
      eq(await log(), '[["last",90]]', "one commit")
    })
  })

  await test("a press commits neither the owner's own change nor one the owner refuses", async () => {
    await mount(["ui/slider/slider.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [value, setValue] = React.useState([20])
      probe.set = setValue
      return h("div", { style: { width: 300, padding: 20 } }, h(kit.Slider, { value, "aria-label": "Owned", onValueChange: (next) => log.push(["asked", ...next]), onValueCommit: (next) => log.push(["commit", ...next]) }))
    }, async ({ at, log }) => {
      const handle = at("[role=slider]")
      const { x, y } = await middle(handle)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.evaluate(() => window.__probe.set([60]))
      await at('[aria-valuenow="60"]').waitFor()
      await page.mouse.up()
      eq(await log(), "[]", "the owner's change")
      await page.mouse.click(x, y)
      eq(await handle.getAttribute("aria-valuenow"), "60", "precondition: the owner keeps its value")
      eq(await log(), '[["asked",20]]', "the refused one")
    })
  })

  await test("after a key the owner caps, a drag and a repeat of the key start from the value shown", async () => {
    await mount(["ui/slider/slider.jsx"], ({ React, h, kit, log }) => () => {
      const [value, setValue] = React.useState(60)
      return h("div", { style: { width: 300 } }, h(kit.Slider, { value, "aria-label": "Capped", onValueChange: ([next]) => {
        log.push(["asked", next])
        setValue(Math.min(next, 60))
      }, onValueCommit: ([next]) => log.push(["commit", next]) }))
    }, async ({ at, log }) => {
      const handle = at("[role=slider]")
      await handle.focus()
      await page.keyboard.press("End")
      eq(await handle.getAttribute("aria-valuenow"), "60", "precondition: the owner caps at 60")
      await page.keyboard.press("End")
      // An owner may take a value later, so the commit carries the one asked for.
      eq(await log(), '[["asked",100],["commit",100],["asked",100],["commit",100]]', "each key asks the owner again")
      const { x, y } = await middle(handle)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 71, y, { steps: 3 })
      await at('[aria-valuenow="35"]').waitFor({ timeout: 2000 }).catch(() => {})
      await page.mouse.up()
      eq(await handle.getAttribute("aria-valuenow"), "35", "25% left of 60")
      eq(JSON.parse(await log()).at(-1).join(), "commit,35", "the drag commits the value shown")
    })
  })

  await test("a slider with no thumb takes a press on its track", async () => {
    await committing([["none", []]], async ({ at, log }) => {
      const { x, y } = await middle(at("#none"))
      await page.mouse.click(x, y)
      eq(await at("#none [role=slider]").getAttribute("aria-valuenow"), "50")
      eq(await log(), '[["none",50]]')
    })
  })

  await test("a drag that returns to its starting value commits nothing", async () => {
    await committing([["thumb", [50]], ["track", [50]]], async ({ at, log }) => {
      for (const [id, from] of [["thumb", 0], ["track", 71]]) {
        const { x, y } = await middle(at(`#${id} [role=slider]`))
        await page.mouse.move(x + from, y)
        await page.mouse.down()
        await page.mouse.move(x + 71, y + 1, { steps: 3 })
        await at(`#${id} [aria-valuenow="75"]`).waitFor()
        await page.mouse.move(x, y, { steps: 3 })
        await at(`#${id} [aria-valuenow="50"]`).waitFor()
        await page.mouse.up()
      }
      eq(await log(), "[]")
    })
  })

  await test("a second press or a key during a drag loses no commit", async () => {
    await committing([["pressed", [50]], ["keyed", [50]]], async ({ at, log }) => {
      const pull = async (id) => {
        const { x, y } = await middle(at(`#${id} [role=slider]`))
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 71, y, { steps: 3 })
        await at(`#${id} [aria-valuenow="75"]`).waitFor()
        return { x, y }
      }
      const { x, y } = await pull("pressed")
      // The mouse's own pointer id: capturing one that is not active throws.
      await at("#pressed [role=slider]").dispatchEvent("pointerdown", { pointerId: 1, button: 0, clientX: x + 71, clientY: y, bubbles: true })
      await page.mouse.up()
      eq(await log(), '[["pressed",75]]', "the first press's change")
      const back = await pull("keyed")
      await page.keyboard.press("Home")
      eq(await log(), '[["pressed",75],["keyed",0]]', "precondition: the key commits")
      await page.mouse.move(back.x, back.y, { steps: 3 })
      await at('#keyed [aria-valuenow="50"]').waitFor()
      await page.mouse.up()
      eq(await log(), '[["pressed",75],["keyed",0],["keyed",50]]', "the drag back from the key's value")
    })
  })

  await test("a key that changes nothing commits nothing, held or not", async () => {
    await committing([["top", [100]], ["bottom", [0]], ["rtl", [100], { dir: "rtl" }], ["met", [40, 40]], ["near", [99]]], async ({ at, log }) => {
      const hold = async (id, key) => {
        await at(`#${id} [role=slider]`).first().focus()
        for (let press = 0; press < 3; press++) await page.keyboard.down(key)
        await page.keyboard.up(key)
      }
      for (const [id, keys] of [
        ["top", ["ArrowRight", "ArrowUp", "End", "PageUp"]],
        ["bottom", ["ArrowLeft", "ArrowDown", "Home", "PageDown"]],
        ["rtl", ["ArrowLeft", "End"]],
        ["met", ["ArrowRight", "End"]],
      ]) {
        for (const key of keys) {
          await hold(id, key)
          eq(await log(), "[]", `${id}: ${key}`)
        }
      }
      await hold("near", "PageUp")
      eq(await log(), '[["near",100]]', "one step below the maximum, a held PageUp commits once")
      await hold("top", "ArrowLeft")
      eq(await log(), '[["near",100],["top",99],["top",98],["top",97]]', "each repeat that moves commits")
    })
  })

  await test("a track no longer than its thumb still gives a number", async () => {
    await committing([["tight", [50], { width: 16 }]], async ({ at }) => {
      const handle = at("#tight [role=slider]")
      const { x, y } = await middle(handle)
      await page.mouse.move(x, y)
      await page.mouse.down()
      eq(await handle.getAttribute("aria-valuenow"), "50", "the press")
      await page.mouse.move(x + 40, y)
      await at('#tight [aria-valuenow="100"]').waitFor()
      await page.mouse.up()
    })
  })

  await test("a named slider submits each thumb's value under its name", async () => {
    await mount(["ui/slider/slider.jsx"], ({ h, kit }) => () =>
      h("div", null,
        h("form", { id: "sent" },
          h(kit.Slider, { id: "volume", name: "volume", defaultValue: 30, "aria-label": "Volume" }),
          h(kit.Slider, { name: "price", defaultValue: [20, 80], "aria-label": "Price" }),
          h(kit.Slider, { name: "stacked", defaultValue: [40, 40], "aria-label": "Stacked" }),
          h(kit.Slider, { name: "bare", defaultValue: [], "aria-label": "Bare" }),
          h(kit.Slider, { name: "off", defaultValue: 5, disabled: true, "aria-label": "Off" }),
          h("fieldset", { disabled: true }, h(kit.Slider, { name: "fenced", defaultValue: 5, "aria-label": "Fenced" })),
          h(kit.Slider, { defaultValue: 5, "aria-label": "Unnamed" })),
        h(kit.Slider, { name: "outside", form: "sent", "aria-label": "Outside" })),
    async ({ at }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      eq(await sent(), '[["volume","30"],["price","20"],["price","80"],["stacked","40"],["stacked","40"],["outside","0"]]')
      await at("#volume [role=slider]").focus()
      await page.keyboard.press("ArrowRight")
      eq(await sent(), '[["volume","31"],["price","20"],["price","80"],["stacked","40"],["stacked","40"],["outside","0"]]', "a moved thumb")
    })
  })

  await test("a form reset returns an uncontrolled slider to its default, unless it is canceled or the value is owned", async () => {
    await mount(["ui/slider/slider.jsx"], ({ React, h, kit, log, probe }) => () => {
      const [owned, setOwned] = React.useState([10])
      probe.cancel = true
      return h("div", null,
        h("form", { id: "sent", onReset: (event) => probe.cancel && event.preventDefault() },
          h(kit.Slider, { id: "price", name: "price", defaultValue: [20, 80], "aria-label": "Price" }),
          h(kit.Slider, { name: "still", defaultValue: 40, "aria-label": "Still", onValueChange: (value) => log.push(value) }),
          h(kit.Slider, { id: "owned", name: "owned", value: owned, onValueChange: setOwned, "aria-label": "Owned" }),
          h("button", { type: "reset" }, "Reset")),
        h(kit.Slider, { id: "outside", name: "outside", form: "sent", min: 5, "aria-label": "Outside" }))
    }, async ({ at, log }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      for (const id of ["price", "owned", "outside"]) await at(`#${id} [role=slider]`).first().press("ArrowRight")
      eq(await sent(), '[["price","21"],["price","80"],["still","40"],["owned","11"],["outside","6"]]', "precondition: every control moved")
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["price","21"],["price","80"],["still","40"],["owned","11"],["outside","6"]]', "a canceled reset changes nothing")
      await page.evaluate(() => (window.__probe.cancel = false))
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["price","20"],["price","80"],["still","40"],["owned","11"],["outside","5"]]', "defaults return; an owned value stays its owner's")
      eq(await at("#price [role=slider]").first().getAttribute("aria-valuenow"), "20", "the thumb shows it too")
      eq(await log(), "[]", "a slider already at its default reports no change")
    })
  })
}

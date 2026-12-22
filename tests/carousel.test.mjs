import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await page.goto(`${baseUrl}/#carousel`)

  // Lazy-loaded page — wait for the carousel to mount
  await page.locator('[data-pg="c-basic"] .carousel-content').waitFor()
  // Park mouse so hover state from previous test files doesn't interfere
  await page.mouse.move(0, 0)

  const el = (pg, sel = "") => page.locator(`[data-pg="${pg}"] ${sel}`.trim())

  /** Wait for a scroll animation to settle by polling position stability. */
  const waitForSnap = async (pg, prop = "scrollLeft") => {
    await page.waitForTimeout(80) // let the scroll start
    await page.waitForFunction(
      ({ pg, prop }) => {
        const content = document.querySelector(`[data-pg="${pg}"] .carousel-content`)
        if (!content) return false
        const key = `__csnap_${pg}_${prop}`
        const cur = content[prop]
        if (window[key] === undefined) { window[key] = cur; return false }
        if (Math.abs(window[key] - cur) > 0.5) { window[key] = cur; return false }
        delete window[key]
        return true
      },
      { pg, prop },
      { polling: 100, timeout: 5000 }
    )
  }

  const scrollLeftOf = (pg) =>
    page.evaluate((pg) => document.querySelector(`[data-pg="${pg}"] .carousel-content`).scrollLeft, pg)

  const scrollTopOf = (pg) =>
    page.evaluate((pg) => document.querySelector(`[data-pg="${pg}"] .carousel-content`).scrollTop, pg)

  /** Distance along the scroll axis from the first slide to slide `index`. */
  const slideOffset = (pg, index, prop = "scrollLeft") =>
    page.evaluate(
      ({ pg, index, prop }) => {
        const items = document.querySelectorAll(`[data-pg="${pg}"] .carousel-item`)
        const edge = prop === "scrollTop" ? "offsetTop" : "offsetLeft"
        return items[index][edge] - items[0][edge]
      },
      { pg, index, prop }
    )

  // On Linux WebKit a smooth scroll runs off the main thread, and scrollTop can
  // stand still for 250ms partway, which waitForSnap takes for settled. Where
  // the destination is known, wait for it; the caller's assertion reports a miss.
  const waitForScrollAt = (pg, to, prop = "scrollLeft") =>
    page
      .waitForFunction(
        ({ pg, to, prop }) =>
          Math.abs(document.querySelector(`[data-pg="${pg}"] .carousel-content`)[prop] - to) < 1,
        { pg, to, prop },
        { polling: 16, timeout: 5000 }
      )
      .catch(() => {})

  /** Index of the real (not cloned) slide at the start edge, or -1 mid-scroll. */
  const realAtEdge = (pg) =>
    page.evaluate((pg) => {
      const content = document.querySelector(`[data-pg="${pg}"] .carousel-content`)
      const reals = [...content.querySelectorAll(":scope > .carousel-item:not([data-carousel-clone])")]
      const edge = content.getBoundingClientRect().left
      return reals.findIndex((r) => Math.abs(r.getBoundingClientRect().left - edge) < 1)
    }, pg)

  /** Waits for real slide `index`, or any when null, to rest at the start edge; the caller's assertion reports a miss. */
  const waitForRealAtEdge = async (pg, index = null) => {
    // Left over from an earlier wait, the stay would count before this scroll starts.
    await page.evaluate(() => { delete window.__edgeAt })
    await page
      .waitForFunction(
        ({ pg, index }) => {
          const content = document.querySelector(`[data-pg="${pg}"] .carousel-content`)
          const reals = [...content.querySelectorAll(":scope > .carousel-item:not([data-carousel-clone])")]
          const edge = content.getBoundingClientRect().left
          const off = Math.min(...(index === null ? reals : [reals[index]]).map((r) => Math.abs(r.getBoundingClientRect().left - edge)))
          const now = performance.now()
          // A queued scroll passes over slides on its way: only a stay counts.
          // Linux WebKit can stall for 250ms partway.
          if (off >= 1 || window.__edgeAt !== content.scrollLeft) { window.__edgeAt = content.scrollLeft; window.__edgeSince = now; return false }
          return now - window.__edgeSince > 400
        },
        { pg, index },
        { polling: 16, timeout: 15000 }
      )
      .catch(() => {})
  }

  /** Puts real slide `index` at the start edge and lets the recentre finish. */
  const startOnReal = async (pg, index) => {
    await page.evaluate(({ pg, index }) => {
      const content = document.querySelector(`[data-pg="${pg}"] .carousel-content`)
      const real = content.querySelectorAll(":scope > .carousel-item:not([data-carousel-clone])")[index]
      content.scrollLeft += real.getBoundingClientRect().left - content.getBoundingClientRect().left
    }, { pg, index })
    await waitForRealAtEdge(pg, index)
    eq(await realAtEdge(pg), index, `starts on slide ${index + 1}`)
  }

  /**
   * Presses every key in one task, so no frame, and no scroll, can come between
   * them, and returns how far the track had moved at the last one.
   */
  const pressAll = (pg, keys) =>
    page.evaluate(({ pg, keys }) => {
      const root = document.querySelector(`[data-pg="${pg}"]`)
      const content = root.querySelector(".carousel-content")
      const at = () => content.scrollLeft + content.scrollTop
      const start = at()
      let moved = 0
      for (const key of keys) {
        moved = Math.abs(at() - start)
        const taken = !root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
        if (!taken) throw new Error(`${pg} ignored ${key}`)
      }
      return moved
    }, { pg, keys })
  const times = (n, key) => Array(n).fill(key)

  /**
   * Plays a mouse swipe on `pg` without leaving the page, so each step falls in a
   * known frame: "frame" waits for one, a number drags to that distance, "up"
   * releases, any other string is a key. Returns how far the track stood from
   * `onto`, or from its start, at the last key.
   */
  const playSwipe = (pg, steps, onto = null) =>
    page.evaluate(async ({ pg, steps, onto }) => {
      const root = document.querySelector(`[data-pg="${pg}"]`)
      const track = root.querySelector(".carousel-content")
      const items = track.querySelectorAll(":scope > .carousel-item")
      if (onto !== null) track.scrollLeft += items[onto].getBoundingClientRect().left - track.getBoundingClientRect().left
      const from = track.scrollLeft
      let at = from
      let x = 300
      const send = (type, buttons) =>
        track.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", button: 0, buttons, clientX: x, clientY: 0 }))
      // A synthetic pointer has nothing to capture.
      track.setPointerCapture = () => {}
      send("pointerdown", 1)
      for (const step of steps) {
        if (step === "frame") await new Promise(requestAnimationFrame)
        else if (step === "up") send("pointerup", 0)
        else if (typeof step === "number") { x = 300 + step; send("pointermove", 1) }
        else {
          at = track.scrollLeft
          root.dispatchEvent(new KeyboardEvent("keydown", { key: step, bubbles: true, cancelable: true }))
        }
      }
      delete track.setPointerCapture
      return at - from
    }, { pg, steps, onto })

  /** Reset scroll position to the start. */
  const resetScroll = async (pg) => {
    await page.evaluate(
      (pg) => {
        const c = document.querySelector(`[data-pg="${pg}"] .carousel-content`)
        c.scrollTo({ left: 0, top: 0 })
      },
      pg
    )
    await page.waitForTimeout(120)
  }

  // ---- ARIA ----

  await test("ARIA: root has role=region and aria-roledescription=carousel", async () => {
    eq(await el("c-basic").getAttribute("role"), "region")
    eq(await el("c-basic").getAttribute("aria-roledescription"), "carousel")
  })

  await test("ARIA: slides have role=group and aria-roledescription=slide", async () => {
    const items = el("c-basic", ".carousel-item")
    eq(await items.first().getAttribute("role"), "group")
    eq(await items.first().getAttribute("aria-roledescription"), "slide")
    eq(await items.count(), 5, "5 slides")
  })

  // ---- Prev / Next buttons ----

  await test("prev disabled at start, next enabled", async () => {
    await resetScroll("c-basic")
    eq(await el("c-basic", ".carousel-previous").isDisabled(), true, "prev disabled")
    eq(await el("c-basic", ".carousel-next").isDisabled(), false, "next enabled")
  })

  await test("clicking next advances the snap position", async () => {
    await resetScroll("c-basic")
    const second = await slideOffset("c-basic", 1)
    await el("c-basic", ".carousel-next").click()
    await waitForScrollAt("c-basic", second)
    near(await scrollLeftOf("c-basic"), second, 2, "on the second slide")
  })

  await test("clicking prev goes back to start", async () => {
    // at slide 2 from the previous test
    await el("c-basic", ".carousel-previous").click()
    await waitForScrollAt("c-basic", 0)
    near(await scrollLeftOf("c-basic"), 0, 2, "scrolled back to start")
  })

  await test("next disabled at the last slide", async () => {
    await resetScroll("c-basic")
    const end = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-basic"] .carousel-content')
      return content.scrollWidth - content.clientWidth
    })
    for (let i = 1; i <= 4; i++) {
      await el("c-basic", ".carousel-next").click()
      await waitForScrollAt("c-basic", Math.min(await slideOffset("c-basic", i), end))
    }
    near(await scrollLeftOf("c-basic"), end, 2, "at the end of the track")
    // The buttons follow the scroll position a render later.
    await page.waitForFunction(() => document.querySelector('[data-pg="c-basic"] .carousel-next').disabled).catch(() => {})
    eq(await el("c-basic", ".carousel-next").isDisabled(), true, "next disabled at end")
    eq(await el("c-basic", ".carousel-previous").isDisabled(), false, "prev still enabled")
  })

  // ---- Keyboard ----

  await test("keyboard ArrowRight advances, ArrowLeft goes back", async () => {
    await resetScroll("c-basic")
    await el("c-basic").focus()
    const second = await slideOffset("c-basic", 1)
    await page.keyboard.press("ArrowRight")
    await waitForScrollAt("c-basic", second)
    near(await scrollLeftOf("c-basic"), second, 2, "ArrowRight advanced one slide")

    await page.keyboard.press("ArrowLeft")
    await waitForScrollAt("c-basic", 0)
    near(await scrollLeftOf("c-basic"), 0, 2, "ArrowLeft returned to start")
  })

  // ---- Steps taken while a slide is still scrolling ----

  await test("two quick ArrowRights reach the third slide", async () => {
    await resetScroll("c-basic")
    const [second, third] = [await slideOffset("c-basic", 1), await slideOffset("c-basic", 2)]
    await el("c-basic").focus()
    await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-basic"] .carousel-content')
      window.__pressedAt = []
      window.__onPress = () => window.__pressedAt.push(content.scrollLeft)
      document.addEventListener("keydown", window.__onPress)
    })
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")
    const pressedAt = await page.evaluate(() => {
      document.removeEventListener("keydown", window.__onPress)
      return window.__pressedAt
    })
    eq(pressedAt.length, 2, "two presses")
    eq(pressedAt[1] < second - 2, true, `the second press came before the first landed (scrollLeft=${pressedAt[1]})`)
    await waitForScrollAt("c-basic", third)
    near(await scrollLeftOf("c-basic"), third, 2, "on the third slide")
  })

  await test("quick steps back count from where the scroll is heading", async () => {
    await resetScroll("c-basic")
    const second = await slideOffset("c-basic", 1)
    const moved = await pressAll("c-basic", ["ArrowRight", "ArrowRight", "ArrowLeft"])
    eq(moved < second - 2, true, `the last press came before the first landed (moved ${moved})`)
    await waitForScrollAt("c-basic", second)
    await page.waitForTimeout(400)
    near(await scrollLeftOf("c-basic"), second, 2, "on the second slide")
  })

  await test("presses past either end are not remembered", async () => {
    await resetScroll("c-basic")
    const [second, fourth] = [await slideOffset("c-basic", 1), await slideOffset("c-basic", 3)]
    await pressAll("c-basic", ["ArrowLeft", "ArrowLeft", "ArrowRight"])
    await waitForScrollAt("c-basic", second)
    near(await scrollLeftOf("c-basic"), second, 2, "prev prev next from the first slide: on the second")

    const moved = await pressAll("c-basic", [...times(6, "ArrowRight"), "ArrowLeft"])
    eq(moved < second - 2, true, `the last press came before the first landed (moved ${moved})`)
    await waitForScrollAt("c-basic", fourth)
    await page.waitForTimeout(400)
    near(await scrollLeftOf("c-basic"), fourth, 2, "three presses too many, then back one: on the fourth")
  })

  await test("multi: ArrowLeft after an ArrowRight with no room left steps back one slide", async () => {
    await resetScroll("c-multi")
    const end = await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-multi"] .carousel-content')
      return c.scrollWidth - c.clientWidth
    })
    const [fifth, sixth] = [await slideOffset("c-multi", 4), await slideOffset("c-multi", 5)]
    near(sixth, end, 2, "the sixth of eight slides is the last that can reach the edge")
    await pressAll("c-multi", times(9, "ArrowRight"))
    await waitForScrollAt("c-multi", end)
    near(await scrollLeftOf("c-multi"), end, 2, "nine quick presses stop at the end")
    await pressAll("c-multi", ["ArrowRight", "ArrowLeft"])
    await waitForScrollAt("c-multi", fifth)
    near(await scrollLeftOf("c-multi"), fifth, 2, "ArrowLeft stepped back one slide")
  })

  await test("quick Next and Previous clicks all count", async () => {
    await resetScroll("c-basic")
    const [second, third] = [await slideOffset("c-basic", 1), await slideOffset("c-basic", 2)]
    const clickTwice = (sel) =>
      page.evaluate((sel) => {
        const root = document.querySelector('[data-pg="c-basic"]')
        const content = root.querySelector(".carousel-content")
        const start = content.scrollLeft
        root.querySelector(sel).click()
        const moved = Math.abs(content.scrollLeft - start)
        root.querySelector(sel).click()
        return moved
      }, sel)
    eq((await clickTwice(".carousel-next")) < second - 2, true, "the second Next came before the first landed")
    await waitForScrollAt("c-basic", third)
    near(await scrollLeftOf("c-basic"), third, 2, "two Nexts: on the third slide")
    eq((await clickTwice(".carousel-previous")) < second - 2, true, "the second Previous came before the first landed")
    await waitForScrollAt("c-basic", 0)
    near(await scrollLeftOf("c-basic"), 0, 2, "two Previouses: back at the start")
  })

  await test("rtl: two quick ArrowLefts reach the third slide", async () => {
    await resetScroll("c-rtl")
    const [second, third] = [await slideOffset("c-rtl", 1), await slideOffset("c-rtl", 2)]
    eq(third < second && second < 0, true, "slides run right to left")
    const moved = await pressAll("c-rtl", times(2, "ArrowLeft"))
    eq(moved < -second - 2, true, `the last press came before the first landed (moved ${moved})`)
    await waitForScrollAt("c-rtl", third)
    near(await scrollLeftOf("c-rtl"), third, 2, "on the third slide")
  })

  await test("a step soon after another scroll took over counts from the visible slide", async () => {
    const second = await slideOffset("c-basic", 1)
    // Without scrollend the carousel learns of it once the track has stood still for a second.
    const rest = (await page.evaluate(() => "onscrollend" in window)) ? 200 : 1100
    // Taken over in its first pixels, then with most of the way behind it.
    for (const far of [2, 200]) {
      await resetScroll("c-basic")
      const takenAt = await page.evaluate(async (far) => {
        const root = document.querySelector('[data-pg="c-basic"]')
        const content = root.querySelector(".carousel-content")
        for (let i = 0; i < 3; i++) root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
        while (content.scrollLeft <= far) await new Promise(requestAnimationFrame)
        const at = content.scrollLeft
        content.scrollTo({ left: 0 })
        return at
      }, far)
      eq(takenAt < (await slideOffset("c-basic", 3)) - 2, true, `the other scroll came mid-flight (scrollLeft=${takenAt})`)
      await page.waitForTimeout(rest)
      near(await scrollLeftOf("c-basic"), 0, 2, "the other scroll won")
      await pressAll("c-basic", ["ArrowRight"])
      await waitForScrollAt("c-basic", second)
      await page.waitForTimeout(400)
      near(await scrollLeftOf("c-basic"), second, 2, "one slide on from the first")
    }
  })

  await test("a press as a swipe is released adds to it", async () => {
    await resetScroll("c-basic")
    const third = await slideOffset("c-basic", 2)
    const content = el("c-basic", ".carousel-content")
    await content.scrollIntoViewIfNeeded()
    const box = await content.boundingBox()
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - 60, cy, { steps: 5 })
    // On window, so it runs after the carousel's own pointerup, in the same task.
    await page.evaluate(() => {
      const root = document.querySelector('[data-pg="c-basic"]')
      window.addEventListener("pointerup", () => {
        root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
      }, { once: true })
    })
    await page.mouse.up()
    await waitForScrollAt("c-basic", third)
    near(await scrollLeftOf("c-basic"), third, 2, "the swipe and the press each moved one slide")
    await page.mouse.move(0, 0)
  })

  await test("a drag past the start does not keep a taken-over step alive", async () => {
    await resetScroll("c-basic")
    const second = await slideOffset("c-basic", 1)
    const content = el("c-basic", ".carousel-content")
    // Synthetic: a real mouse drag past the start stops Linux WebKit delivering pointer events to every later drag.
    await playSwipe("c-basic", [80, "frame", "frame"])
    eq(await content.getAttribute("data-dragging"), "", "the drag took hold")
    await content.evaluate((c) =>
      c.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0, buttons: 0, clientX: 380, clientY: 0 })))
    await page.waitForTimeout(200)
    eq(await scrollLeftOf("c-basic"), 0, "the drag had nowhere to go")
    await page.evaluate(async () => {
      const root = document.querySelector('[data-pg="c-basic"]')
      const track = root.querySelector(".carousel-content")
      for (let i = 0; i < 3; i++) root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
      while (track.scrollLeft <= 2) await new Promise(requestAnimationFrame)
      track.scrollTo({ left: 0 })
    })
    await page.waitForTimeout((await page.evaluate(() => "onscrollend" in window)) ? 200 : 1100)
    near(await scrollLeftOf("c-basic"), 0, 2, "the other scroll won")
    await pressAll("c-basic", ["ArrowRight"])
    await waitForScrollAt("c-basic", second)
    await page.waitForTimeout(400)
    near(await scrollLeftOf("c-basic"), second, 2, "one slide on from the first")
  })

  await test("a jump away from a nearly landed step leaves nothing for the next press", async () => {
    await resetScroll("c-basic")
    const second = await slideOffset("c-basic", 1)
    const { takenAt, end } = await page.evaluate(async () => {
      const root = document.querySelector('[data-pg="c-basic"]')
      const content = root.querySelector(".carousel-content")
      const end = content.scrollWidth - content.clientWidth
      for (let i = 0; i < 4; i++) root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
      while (content.scrollLeft < end - 60) await new Promise(requestAnimationFrame)
      const takenAt = content.scrollLeft
      content.scrollTo({ left: 0 })
      return { takenAt, end }
    })
    eq(takenAt < end - 1, true, `the jump came before the step landed (scrollLeft=${takenAt})`)
    await page.waitForTimeout(120)
    await pressAll("c-basic", ["ArrowRight"])
    await waitForScrollAt("c-basic", second)
    near(await scrollLeftOf("c-basic"), second, 2, "one slide on from the first")
  })

  // ---- Pointer swipe ----

  await test("pointer swipe past threshold advances", async () => {
    await resetScroll("c-basic")
    const box = await el("c-basic", ".carousel-content").boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    const second = await slideOffset("c-basic", 1)
    await page.mouse.move(cx - 80, cy, { steps: 5 })
    await page.mouse.up()
    await waitForScrollAt("c-basic", second)
    near(await scrollLeftOf("c-basic"), second, 2, "swipe advanced one slide")
  })

  await test("small pointer drag snaps back", async () => {
    await resetScroll("c-basic")
    const box = await el("c-basic", ".carousel-content").boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - 20, cy, { steps: 3 })
    await page.mouse.up()
    await waitForScrollAt("c-basic", 0)

    const scroll = await page.evaluate(() =>
      document.querySelector('[data-pg="c-basic"] .carousel-content').scrollLeft
    )
    near(scroll, 0, 5, "snapped back to start")
  })

  await test("every small drag in a row takes hold, ends and snaps back", async () => {
    const box = await el("c-basic", ".carousel-content").boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const content = el("c-basic", ".carousel-content")

    for (let i = 1; i <= 3; i++) {
      await resetScroll("c-basic")
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx - 20, cy, { steps: 3 })
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      eq(await content.getAttribute("data-dragging"), "", `drag ${i} took hold`)
      const held = await content.evaluate((c) => c.scrollLeft)
      eq(held >= 10, true, `drag ${i} moved the track (scrollLeft=${held})`)
      await page.mouse.up()
      await waitForScrollAt("c-basic", 0)
      eq(await content.getAttribute("data-dragging"), null, `drag ${i} ended`)
      near(await content.evaluate((c) => c.scrollLeft), 0, 2, `drag ${i} snapped back`)
    }
  })

  await test("a drag whose pointerup never arrives ends on the next buttonless move and snaps back", async () => {
    await resetScroll("c-basic")
    const box = await el("c-basic", ".carousel-content").boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const content = el("c-basic", ".carousel-content")

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - 20, cy, { steps: 3 })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    eq(await content.getAttribute("data-dragging"), "", "drag took hold")
    eq(await content.evaluate((c) => c.style.scrollSnapType), "none", "snapping off mid-drag")

    await content.evaluate((c, x) => {
      c.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", buttons: 0, clientX: x }))
    }, cx - 20)
    await waitForScrollAt("c-basic", 0)
    eq(await content.getAttribute("data-dragging"), null, "drag ended")
    eq(await content.evaluate((c) => c.style.scrollSnapType), "", "snapping restored")
    near(await content.evaluate((c) => c.scrollLeft), 0, 2, "snapped back to start")
    await page.mouse.up()
  })

  // ---- Vertical ----

  await test("vertical: ArrowDown advances, ArrowUp returns", async () => {
    await resetScroll("c-vertical")
    eq(await scrollTopOf("c-vertical"), 0, "starts at the top")
    const second = await slideOffset("c-vertical", 1, "scrollTop")
    await el("c-vertical").focus()
    eq(await page.evaluate(() => document.activeElement?.dataset.pg), "c-vertical", "c-vertical has focus")
    await page.keyboard.press("ArrowDown")
    await waitForScrollAt("c-vertical", second, "scrollTop")
    near(await scrollTopOf("c-vertical"), second, 2, "ArrowDown advanced one slide")

    await page.keyboard.press("ArrowUp")
    await waitForScrollAt("c-vertical", 0, "scrollTop")
    near(await scrollTopOf("c-vertical"), 0, 2, "ArrowUp returned to start")
  })

  await test("vertical: ArrowUp pressed while ArrowDown is still scrolling returns to the first slide", async () => {
    await resetScroll("c-vertical")
    const second = await slideOffset("c-vertical", 1, "scrollTop")
    // Once before any frame, where the track has not moved at all, once partway.
    eq(await pressAll("c-vertical", ["ArrowDown", "ArrowUp"]), 0, "ArrowUp came before the first frame")
    await page.waitForTimeout(600)
    near(await scrollTopOf("c-vertical"), 0, 2, "still at the start")

    const turnedAt = await page.evaluate(async () => {
      const root = document.querySelector('[data-pg="c-vertical"]')
      const content = root.querySelector(".carousel-content")
      const press = (key) => root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      press("ArrowDown")
      while (content.scrollTop <= 2) await new Promise(requestAnimationFrame)
      press("ArrowUp")
      return content.scrollTop
    })
    eq(turnedAt > 2 && turnedAt < second - 2, true, `ArrowUp came mid-scroll (scrollTop=${turnedAt})`)
    await waitForScrollAt("c-vertical", 0, "scrollTop")
    await page.waitForTimeout(400)
    near(await scrollTopOf("c-vertical"), 0, 2, "back at the start")
  })

  await test("vertical: prev disabled at start, next enabled", async () => {
    await resetScroll("c-vertical")
    eq(await el("c-vertical", ".carousel-previous").isDisabled(), true, "prev disabled")
    eq(await el("c-vertical", ".carousel-next").isDisabled(), false, "next enabled")
  })

  // ---- Click-through on interactive content inside slides ----

  await test("mouse click on a button inside a slide registers", async () => {
    const btn = page.locator('[data-pg="c-click-btn"]').first()
    await btn.waitFor()
    eq(await btn.getAttribute("data-clicks"), "0", "starts at 0")
    await btn.click()
    eq(await btn.getAttribute("data-clicks"), "1", "click registered")
    await btn.click()
    eq(await btn.getAttribute("data-clicks"), "2", "second click registered")
  })

  // ---- Alignment ----

  await test("align: center sets scroll-snap-align on items", async () => {
    const item = el("c-align", ".carousel-item").first()
    const snapAlign = await item.evaluate((el) => getComputedStyle(el).scrollSnapAlign)
    eq(snapAlign, "center", "scroll-snap-align is center")
  })

  await test("align: default (start) carousel items have scroll-snap-align: start", async () => {
    const item = el("c-basic", ".carousel-item").first()
    const snapAlign = await item.evaluate((el) => getComputedStyle(el).scrollSnapAlign)
    eq(snapAlign, "start", "scroll-snap-align is start")
  })

  await test("align: center counts quick steps too", async () => {
    await resetScroll("c-align")
    const centerOf = (index) => page.evaluate((index) => {
      const content = document.querySelector('[data-pg="c-align"] .carousel-content')
      const item = content.querySelectorAll(".carousel-item")[index]
      const [c, i] = [content.getBoundingClientRect(), item.getBoundingClientRect()]
      return content.scrollLeft + (i.left + i.width / 2) - (c.left + c.width / 2)
    }, index)
    const [second, third] = [await centerOf(1), await centerOf(2)]
    const moved = await pressAll("c-align", times(2, "ArrowRight"))
    eq(moved < second - 2, true, `the last press came before the first landed (moved ${moved})`)
    await waitForScrollAt("c-align", third)
    near(await scrollLeftOf("c-align"), third, 2, "the third slide is centered")
    await pressAll("c-align", times(2, "ArrowLeft"))
    await waitForScrollAt("c-align", 0)
    near(await scrollLeftOf("c-align"), 0, 2, "and back to the first")
  })

  // ---- Loop ----

  await test("loop: both nav buttons enabled at start", async () => {
    eq(await el("c-loop", ".carousel-previous").isDisabled(), false, "prev enabled")
    eq(await el("c-loop", ".carousel-next").isDisabled(), false, "next enabled")
  })

  await test("loop: next from last slide lands on the first", async () => {
    // Navigate to the last real slide
    for (let i = 0; i < 4; i++) {
      await el("c-loop", ".carousel-next").click()
      await waitForSnap("c-loop")
    }
    // Verify we're at slide 5 (index 4)
    const idxBefore = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const reals = content.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(idxBefore, 4, "at last slide before wrap")

    // Nav buttons still enabled
    eq(await el("c-loop", ".carousel-next").isDisabled(), false, "next still enabled at end")

    // Click next — should wrap to first slide
    await el("c-loop", ".carousel-next").click()
    await waitForSnap("c-loop")
    // Wait a bit for the recentre to complete
    await page.waitForTimeout(300)

    const idxAfter = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const reals = content.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(idxAfter, 0, "wrapped to first slide")
  })

  await test("loop: prev from first slide lands on the last", async () => {
    // Reset to first slide
    await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const firstReal = content.querySelector(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      const ir = firstReal.getBoundingClientRect()
      content.scrollLeft += ir.left - cr.left
    })
    await page.waitForTimeout(200)

    await el("c-loop", ".carousel-previous").click()
    await waitForSnap("c-loop")
    await page.waitForTimeout(300)

    const idx = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const reals = content.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(idx, 4, "wrapped to last slide")
  })

  /** Presses `keys` from real slide `from`, all before the track moves a slide, and checks where it rests. */
  const loopPresses = async (pg, from, keys, want, label) => {
    await startOnReal(pg, from)
    const pitch = await slideOffset(pg, 1)
    const moved = await pressAll(pg, keys)
    eq(moved < pitch - 2, true, `${label}: the last press came before the first landed (moved ${moved})`)
    await waitForRealAtEdge(pg, want)
    eq(await realAtEdge(pg), want, label)
  }

  await test("loop: quick nexts wrap, outrun the trailing clones and run over a lap", async () => {
    await loopPresses("c-loop", 4, times(2, "ArrowRight"), 1, "2 nexts from the last slide")
    await loopPresses("c-loop", 4, times(4, "ArrowRight"), 3, "4 nexts, one more than the clones")
    await loopPresses("c-loop", 0, times(13, "ArrowRight"), 3, "13 nexts over five slides")
  })

  await test("loop: quick prevs from the first slide wrap, outrun the leading clones and run over a lap", async () => {
    await loopPresses("c-loop", 0, times(2, "ArrowLeft"), 3, "2 prevs")
    await loopPresses("c-loop", 0, times(4, "ArrowLeft"), 1, "4 prevs, one more than the clones")
    await loopPresses("c-loop", 0, times(13, "ArrowLeft"), 2, "13 prevs over five slides")
  })

  await test("loop: quick prevs then as many nexts end where they began", async () => {
    await loopPresses("c-loop", 0, [...times(2, "ArrowLeft"), ...times(2, "ArrowRight")], 0, "prev prev next next")
    await loopPresses("c-loop", 0, [...times(6, "ArrowLeft"), ...times(5, "ArrowRight")], 4, "6 prevs, 5 nexts")
  })

  await test("loop: several slides per view count quick steps past the clones", async () => {
    await loopPresses("c-loop-narrow", 0, times(13, "ArrowRight"), 3, "13 nexts over ten slides")
    await loopPresses("c-loop-narrow", 0, times(13, "ArrowLeft"), 7, "13 prevs over ten slides")
  })

  await test("loop: nexts pressed after the prevs have wrapped still net out", async () => {
    await startOnReal("c-loop", 0)
    const gap = await page.evaluate(async () => {
      const root = document.querySelector('[data-pg="c-loop"]')
      const content = root.querySelector(".carousel-content")
      const press = (key) => root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      for (let i = 0; i < 5; i++) press("ArrowLeft")
      // The recentre is the one jump to the right in a run of prevs.
      for (let last = content.scrollLeft; content.scrollLeft <= last + 1; ) {
        last = content.scrollLeft
        await new Promise(requestAnimationFrame)
      }
      const at = content.scrollLeft
      for (let i = 0; i < 3; i++) press("ArrowRight")
      return content.scrollLeft - at
    })
    near(gap, 0, 2, "the nexts came right after the jump")
    await waitForRealAtEdge("c-loop", 3)
    eq(await realAtEdge("c-loop"), 3, "5 prevs and 3 nexts: two slides back")
  })

  await test("loop: a recentre that fires mid-scroll keeps the steps still owed", async () => {
    // Linux WebKit can stall a scroll for longer than the 120ms settle timer, so
    // the recentre runs with the track partway over the clones. Running the
    // timer's callback there gives that state in any engine.
    await startOnReal("c-loop", 4)
    const early = await page.evaluate(async () => {
      const root = document.querySelector('[data-pg="c-loop"]')
      const content = root.querySelector(".carousel-content")
      const items = [...content.querySelectorAll(".carousel-item")]
      const firstClone = items.findIndex((item, i) => i > 4 && item.hasAttribute("data-carousel-clone"))
      const offset = (i) => items[i].offsetLeft - items[0].offsetLeft
      const { setTimeout } = window
      let settle
      window.setTimeout = (fn, ms, ...rest) => {
        if (ms === 120) settle = fn
        return setTimeout.call(window, fn, ms, ...rest)
      }
      try {
        for (let i = 0; i < 3; i++) {
          root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }))
        }
        while (content.scrollLeft < offset(firstClone) - 20) await new Promise(requestAnimationFrame)
      } finally {
        window.setTimeout = setTimeout
      }
      const at = content.scrollLeft
      settle()
      return { at, jumped: content.scrollLeft < at - 100, short: at < offset(firstClone + 2) - 2 }
    })
    eq(early.short, true, `the recentre came before the third step landed (scrollLeft=${early.at})`)
    eq(early.jumped, true, "the track recentred")
    await waitForRealAtEdge("c-loop", 2)
    eq(await realAtEdge("c-loop"), 2, "three nexts from the last slide")
  })

  await test("loop: a wheel or a touch drops the steps still owed", async () => {
    for (const type of ["wheel", "touchstart"]) {
      await startOnReal("c-loop", 0)
      await pressAll("c-loop", times(14, "ArrowRight"))
      await page.evaluate((type) =>
        document.querySelector('[data-pg="c-loop"] .carousel-content').dispatchEvent(new Event(type, { bubbles: true })), type)
      // The scroll under way heads for the third trailing clone. Chrome lets it
      // finish; WebKit can stop it sooner. All 14 steps end on slide 5.
      await waitForRealAtEdge("c-loop")
      const rest = await realAtEdge("c-loop")
      eq(rest >= 0 && rest <= 2, true, `${type}: rests no further than the scroll under way (slide ${rest + 1})`)
      await loopPresses("c-loop", rest, ["ArrowRight"], rest + 1, `${type}: the next press moves one slide`)
    }
  })

  await test("loop: a drag drops the steps still owed", async () => {
    await startOnReal("c-loop", 0)
    const content = el("c-loop", ".carousel-content")
    await content.scrollIntoViewIfNeeded()
    const box = await content.boundingBox()
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await pressAll("c-loop", times(14, "ArrowRight"))
    await page.mouse.move(cx - 20, cy, { steps: 3 })
    eq(await content.getAttribute("data-dragging"), "", "the drag took hold")
    await page.mouse.up()
    await waitForRealAtEdge("c-loop", 0)
    eq(await realAtEdge("c-loop"), 0, "a short drag snaps back to the slide it began on")
    await page.mouse.move(0, 0)
  })

  await test("loop: a swipe wraps past either end", async () => {
    const content = el("c-loop", ".carousel-content")
    for (const [from, by, want] of [[4, -60, 0], [0, 60, 4]]) {
      await startOnReal("c-loop", from)
      await content.scrollIntoViewIfNeeded()
      const box = await content.boundingBox()
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + by, cy, { steps: 5 })
      await page.mouse.up()
      await page.mouse.move(0, 0)
      await waitForRealAtEdge("c-loop", want)
      eq(await realAtEdge("c-loop"), want, `from slide ${from + 1}`)
    }
  })

  await test("loop: a press just after a moving swipe is released adds to it", async () => {
    const half = (await slideOffset("c-loop", 1)) / 2
    // Released as the drag moves, then after a pause: the scrollend still to come
    // is that of the drag's last move, then that of the snap that release brings back.
    for (const pause of [1, 4]) {
      await startOnReal("c-loop", 0)
      const at = await playSwipe("c-loop", [-60, ...times(3, "frame"), -62, ...times(pause, "frame"), "up", "frame", "ArrowRight"])
      eq(at < half, true, `the press came mid-swipe (moved ${at})`)
      await waitForRealAtEdge("c-loop", 2)
      eq(await realAtEdge("c-loop"), 2, `${pause} frames: the swipe and the press each moved one slide`)
    }
  })

  await test("loop: a swipe still advances when a key was pressed during the drag", async () => {
    await startOnReal("c-loop", 0)
    // The drag's move in the last frame cancels the key's scroll.
    await playSwipe("c-loop", [-60, ...times(3, "frame"), "ArrowRight", -62, "frame", "up"])
    await waitForRealAtEdge("c-loop", 1)
    eq(await realAtEdge("c-loop"), 1, "one slide on")
  })

  await test("loop: quick prevs all count on a track with a border", async () => {
    const track = el("c-loop", ".carousel-content")
    const resting = () => track.evaluate((c) =>
      [...c.querySelectorAll(".carousel-item:not([data-carousel-clone])")].findIndex((r) =>
        Math.abs(r.getBoundingClientRect().left - c.getBoundingClientRect().left - c.clientLeft) < 1))
    await startOnReal("c-loop", 0)
    await track.evaluate((c) => { c.style.borderInlineStart = "4px solid" })
    try {
      await page.waitForTimeout(500)
      eq(await resting(), 0, "starts on slide 1")
      await pressAll("c-loop", times(4, "ArrowLeft"))
      await page.waitForTimeout(3000)
      eq(await resting(), 1, "4 prevs from slide 1: on slide 2")
    } finally {
      await track.evaluate((c) => { c.style.borderInlineStart = "" })
    }
  })

  await test("loop: a swipe begun over a clone moves one slide from the slide it shows", async () => {
    const { lead, reals } = await page.evaluate(() => {
      const items = [...document.querySelectorAll('[data-pg="c-loop"] .carousel-item')]
      return {
        lead: items.findIndex((item) => !item.hasAttribute("data-carousel-clone")),
        reals: items.filter((item) => !item.hasAttribute("data-carousel-clone")).length,
      }
    })
    for (const [onto, by, want] of [[lead + reals, -60, 1], [lead - 1, 60, 3]]) {
      await startOnReal("c-loop", 2)
      await playSwipe("c-loop", [by, "frame", "frame", "up"], onto)
      await waitForRealAtEdge("c-loop", want)
      eq(await realAtEdge("c-loop"), want, by < 0 ? "forward from the first trailing clone" : "back from the last leading clone")
    }
  })

  await test("loop: a held key stops adding steps once some are owed", async () => {
    await startOnReal("c-loop", 0)
    await page.evaluate(() => {
      const root = document.querySelector('[data-pg="c-loop"]')
      for (let i = 0; i < 40; i++) {
        root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", repeat: i > 0, bubbles: true, cancelable: true }))
      }
    })
    // Seven steps reach the last clone and the eighth is owed; 40 end on slide 1.
    await waitForRealAtEdge("c-loop", 3)
    eq(await realAtEdge("c-loop"), 3, "eight slides on")
  })

  await test("loop: Enter held on Next stops adding steps once some are owed", async () => {
    await startOnReal("c-loop", 0)
    await el("c-loop", ".carousel-next").focus()
    for (let i = 0; i < 41; i++) await page.keyboard.down("Enter")
    await page.keyboard.up("Enter")
    const slides = await page.evaluate(async () => {
      const content = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const pitch = content.querySelector(".carousel-item").offsetWidth
      let last = content.scrollLeft
      let sum = 0
      // The recentre jumps left, so only rightward travel is counted.
      for (const end = performance.now() + 8000; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        if (content.scrollLeft > last) sum += content.scrollLeft - last
        last = content.scrollLeft
      }
      return sum / pitch
    })
    eq(slides > 1, true, `the presses moved the track (moved ${slides.toFixed(1)})`)
    eq(slides <= 8.1, true, `stops within eight slides of the release (moved ${slides.toFixed(1)})`)
  })

  await test("loop: clones are aria-hidden and inert", async () => {
    const clones = el("c-loop", "[data-carousel-clone]")
    const count = await clones.count()
    eq(count > 0, true, "clones exist")
    for (let i = 0; i < count; i++) {
      eq(await clones.nth(i).getAttribute("aria-hidden"), "true", `clone ${i} aria-hidden`)
      // inert attribute is present (boolean attribute, value is empty string or "true")
      const hasInert = await clones.nth(i).evaluate((el) => el.inert)
      eq(hasInert, true, `clone ${i} inert`)
    }
  })

  await test("loop: focus never lands on a clone via Tab", async () => {
    // Focus the carousel, then tab through — no clone should receive focus
    await el("c-loop").focus()
    const focusedClone = await page.evaluate(() => {
      const carousel = document.querySelector('[data-pg="c-loop"]')
      const clones = carousel.querySelectorAll("[data-carousel-clone]")
      // Try to focus each clone — inert should prevent it
      for (const c of clones) {
        c.focus()
        if (document.activeElement === c) return true
        // Also check children
        const focusable = c.querySelectorAll("button, a, input, [tabindex]")
        for (const f of focusable) {
          f.focus()
          if (document.activeElement === f) return true
        }
      }
      return false
    })
    eq(focusedClone, false, "no clone or clone child is focusable")
  })

  // ---- Autoplay ----

  await test("autoplay: advances slide automatically", async () => {
    // The autoplay demo has a 3s delay — wait for it to advance at least once
    const initial = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-autoplay"] .carousel-content')
      const reals = content.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })

    // Wait for autoplay to tick
    await page.waitForTimeout(3500)
    await waitForSnap("c-autoplay")

    const after = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="c-autoplay"] .carousel-content')
      const reals = content.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = content.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(after !== initial, true, `autoplay advanced from ${initial} to ${after}`)
  })

  await test("autoplay: pauses on hover", async () => {
    // Use .hover() which scrolls the element into view — manual mouse.move
    // fails when the carousel is below the viewport fold.
    await el("c-autoplay").hover()
    await waitForSnap("c-autoplay")          // let any in-flight scroll settle
    await page.waitForTimeout(200)           // recentre rAF headroom

    const before = await page.evaluate(() =>
      document.querySelector('[data-pg="c-autoplay"] .carousel-content').scrollLeft
    )

    // Stay hovered for longer than one autoplay interval
    await page.waitForTimeout(3800)

    const after = await page.evaluate(() =>
      document.querySelector('[data-pg="c-autoplay"] .carousel-content').scrollLeft
    )
    near(after, before, 2, "scrollLeft unchanged while hovered")

    // Move mouse away to resume
    await page.mouse.move(0, 0)
  })

  await test("autoplay: never starts under reduced motion", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    // Full reload so the plugin re-inits under the new media setting
    await page.reload({ waitUntil: "load" })
    await page.locator('[data-pg="c-autoplay"] .carousel-content').waitFor()
    await page.mouse.move(0, 0)

    // Verify the emulation is active
    const isReduced = await page.evaluate(() =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
    eq(isReduced, true, "reduced motion emulation active")

    // Wait for loop initialisation to settle
    await page.waitForTimeout(800)

    // Sample scrollLeft twice separated by more than one autoplay interval
    const before = await page.evaluate(() =>
      document.querySelector('[data-pg="c-autoplay"] .carousel-content').scrollLeft
    )
    await page.waitForTimeout(4000)
    const after = await page.evaluate(() =>
      document.querySelector('[data-pg="c-autoplay"] .carousel-content').scrollLeft
    )
    near(after, before, 2, "scrollLeft unchanged — autoplay did not run")

    // Restore for any remaining tests
    await page.emulateMedia({ reducedMotion: "no-preference" })
  })

  // ---- Clone-count optimisation ----

  await test("loop clones: wide items produce fewer clones than N per side", async () => {
    // c-loop: 5 items at 100% width in a 256px container
    const info = await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop"] .carousel-content')
      const all = c.querySelectorAll(':scope > .carousel-item')
      const clones = c.querySelectorAll(':scope > [data-carousel-clone]')
      const reals = c.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      return { total: all.length, clones: clones.length, reals: reals.length }
    })
    eq(info.reals, 5, "5 real items")
    // With all-N cloning this would be 15 total (5 + 2*5).
    // Measured cloning should produce fewer: 5 + 6 = 11.
    eq(info.total < info.reals * 3, true,
      `total ${info.total} < 3N (${info.reals * 3})`)
    eq(info.clones, 6, "6 clones (3 per side) for wide single-item carousel")
  })

  await test("loop clones: narrow items produce more clones than the wide case", async () => {
    // c-loop-narrow: 10 items at 25% width in a 384px container
    const info = await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-narrow"] .carousel-content')
      const all = c.querySelectorAll(':scope > .carousel-item')
      const clones = c.querySelectorAll(':scope > [data-carousel-clone]')
      const reals = c.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      return { total: all.length, clones: clones.length, reals: reals.length }
    })
    eq(info.reals, 10, "10 real items")
    // With all-N cloning this would be 30 total.
    // Measured cloning should produce fewer: 10 + 12 = 22.
    eq(info.total < info.reals * 3, true,
      `total ${info.total} < 3N (${info.reals * 3})`)
    eq(info.clones, 12, "12 clones (6 per side) for narrow multi-item carousel")
    // More clones than the wide case (6 vs 12)
    eq(info.clones > 6, true, "narrow items need more clones than wide items")
  })

  await test("loop clones: narrow carousel loops forward seamlessly", async () => {
    // Navigate forward through all 10 items and wrap to the first
    const el2 = (sel) => page.locator(`[data-pg="c-loop-narrow"] ${sel}`.trim())

    // Reset to first item
    await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-narrow"] .carousel-content')
      const firstReal = c.querySelector(':scope > .carousel-item:not([data-carousel-clone])')
      c.style.scrollSnapType = 'none'
      c.scrollLeft = firstReal.offsetLeft
      c.style.scrollSnapType = ''
    })
    await page.waitForTimeout(300)

    // Click next 10 times (full cycle)
    for (let i = 0; i < 10; i++) {
      await el2(".carousel-next").click()
      await waitForSnap("c-loop-narrow")
      await page.waitForTimeout(200)
    }

    const idx = await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-narrow"] .carousel-content')
      const reals = c.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = c.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(idx, 0, "looped back to first item after 10 nexts")
  })

  await test("loop clones: narrow carousel loops backward seamlessly", async () => {
    const el2 = (sel) => page.locator(`[data-pg="c-loop-narrow"] ${sel}`.trim())

    // Reset to first item
    await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-narrow"] .carousel-content')
      const firstReal = c.querySelector(':scope > .carousel-item:not([data-carousel-clone])')
      c.style.scrollSnapType = 'none'
      c.scrollLeft = firstReal.offsetLeft
      c.style.scrollSnapType = ''
    })
    await page.waitForTimeout(300)

    // Click prev once — should wrap to last item
    await el2(".carousel-previous").click()
    await waitForSnap("c-loop-narrow")
    await page.waitForTimeout(300)

    const idx = await page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-narrow"] .carousel-content')
      const reals = c.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])')
      const cr = c.getBoundingClientRect()
      let best = 0, bestDist = Infinity
      reals.forEach((r, i) => {
        const d = Math.abs(r.getBoundingClientRect().left - cr.left)
        if (d < bestDist) { bestDist = d; best = i }
      })
      return best
    })
    eq(idx, 9, "wrapped to last item (index 9)")
  })
  await test("loop: slides that arrive late, shrink below the clone count, then empty all render", async () => {
    const counts = () => page.evaluate(() => {
      const c = document.querySelector('[data-pg="c-loop-changing"] .carousel-content')
      const clones = [...c.querySelectorAll(':scope > [data-carousel-clone]')]
      return {
        reals: c.querySelectorAll(':scope > .carousel-item:not([data-carousel-clone])').length,
        clones: clones.length,
        maxSrc: Math.max(-1, ...clones.map((n) => Number(n.dataset.cloneIndex))),
      }
    })
    const pick = (name) => page.locator('[data-pg="c-loop-changing"]').locator("xpath=..").getByRole("button", { name, exact: true })

    eq(JSON.stringify(await counts()), JSON.stringify({ reals: 0, clones: 0, maxSrc: -1 }), "starts with no slides and no clones")

    await pick("5 slides").click()
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-pg="c-loop-changing"] [data-carousel-clone]').length === 6)
    eq((await counts()).reals, 5, "5 real slides")
    // 3 clones per side measured at 5 slides is what overruns a 2-slide list
    eq((await counts()).clones, 6, "3 clones per side before shrinking")

    await pick("2 slides").click()
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-pg="c-loop-changing"] .carousel-item:not([data-carousel-clone])').length === 2)
    const two = await counts()
    eq(two.clones > 0 && two.clones <= 4, true, `clones ${two.clones} capped at 2 per side`)
    eq(two.maxSrc, 1, "every clone copies one of the 2 real slides")

    await pick("None").click()
    await page.waitForFunction(() =>
      !document.querySelector('[data-pg="c-loop-changing"] .carousel-item'))
    eq(JSON.stringify(await counts()), JSON.stringify({ reals: 0, clones: 0, maxSrc: -1 }), "back to no slides and no clones")
  })
  await test("loop: with no slides Previous and Next are disabled until slides arrive", async () => {
    const pick = (name) => page.locator('[data-pg="c-loop-changing"]').locator("xpath=..").getByRole("button", { name, exact: true })
    const prev = el("c-loop-changing", ".carousel-previous")
    const next = el("c-loop-changing", ".carousel-next")
    eq(await page.locator('[data-pg="c-loop-changing"] .carousel-item').count(), 0, "starts with no slides")
    eq(await prev.isDisabled(), true, "prev disabled with no slides")
    eq(await next.isDisabled(), true, "next disabled with no slides")

    await pick("5 slides").click()
    await page.waitForFunction(() =>
      !document.querySelector('[data-pg="c-loop-changing"] .carousel-next').disabled)
    eq(await prev.isDisabled(), false, "prev enabled once slides arrive")

    await pick("1 slide").click()
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-pg="c-loop-changing"] .carousel-item:not([data-carousel-clone])').length === 1)
    eq(await prev.isDisabled(), false, "prev stays enabled with one slide")
    eq(await next.isDisabled(), false, "next stays enabled with one slide")

    await pick("None").click()
    await page.waitForFunction(() =>
      document.querySelector('[data-pg="c-loop-changing"] .carousel-next').disabled)
    eq(await prev.isDisabled(), true, "prev disabled again once slides empty")
  })

  await test("loop: quick steps with two, one and no slides", async () => {
    const pick = (name) => page.locator('[data-pg="c-loop-changing"]').locator("xpath=..").getByRole("button", { name, exact: true })
    const slides = (n) =>
      page.waitForFunction((n) =>
        document.querySelectorAll('[data-pg="c-loop-changing"] .carousel-item:not([data-carousel-clone])').length === n, n)
    await pick("2 slides").click()
    await slides(2)
    await loopPresses("c-loop-changing", 0, times(5, "ArrowRight"), 1, "5 nexts over two slides")
    await loopPresses("c-loop-changing", 0, times(3, "ArrowLeft"), 1, "3 prevs over two slides")

    await pick("1 slide").click()
    await slides(1)
    await loopPresses("c-loop-changing", 0, times(3, "ArrowRight"), 0, "3 nexts over one slide")

    await pick("None").click()
    await slides(0)
    eq(await pressAll("c-loop-changing", ["ArrowRight", "ArrowLeft"]), 0, "no slides: nothing moves")
  })

  /** Mounts a carousel outside the docs page; `window.__probe` holds its api and a `render(count)`. */
  const mountProbe = (count, { dir = "ltr", style, ...opts } = {}) =>
    page.evaluate(
      async ({ url, directionUrl, count, dir, style, opts }) => {
        const reactModule = await import("/@id/react")
        const createElement = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { Carousel, CarouselContent, CarouselItem } = await import(url)
        const { DirectionProvider } = await import(directionUrl)
        const host = document.createElement("div")
        host.dir = dir
        host.style.width = "200px"
        document.body.appendChild(host)
        const root = createRoot(host)
        const probe = { unmount() { root.unmount(); host.remove(); delete window.__probe } }
        const setApi = (api) => { probe.api = api }
        probe.render = (count) =>
          root.render(
            createElement(DirectionProvider, { dir },
              createElement(Carousel, { setApi, opts, "data-pg": "c-probe" },
                createElement(CarouselContent, null,
                  Array.from({ length: count }, (_, i) => createElement(CarouselItem, { key: i, style }, i + 1))))),
          )
        window.__probe = probe
        probe.render(count)
        while (!probe.api) await new Promise(requestAnimationFrame)
      },
      {
        url: `/@fs/${repoRoot.replace(/^\//, "")}ui/carousel/carousel.jsx`,
        directionUrl: `/@fs/${repoRoot.replace(/^\//, "")}lib/direction.jsx`,
        count, dir, style, opts,
      },
    )

  await test("api.scrollNext() twice in a row moves two slides", async () => {
    await mountProbe(5)
    try {
      const third = await slideOffset("c-probe", 2)
      await page.evaluate(() => { window.__probe.api.scrollNext(); window.__probe.api.scrollNext() })
      await waitForScrollAt("c-probe", third)
      near(await scrollLeftOf("c-probe"), third, 2, "on the third slide")
      await page.waitForFunction(() => window.__probe.api.selectedScrollSnap() === 2, null, { timeout: 2000 }).catch(() => {})
      eq(await page.evaluate(() => window.__probe.api.selectedScrollSnap()), 2, "the api reports the third slide")
    } finally {
      await page.evaluate(() => window.__probe.unmount())
    }
  })

  await test("loop: centered slides recentre on the slide in the middle", async () => {
    await mountProbe(10, { loop: true, align: "center", style: { flex: "0 0 25%" } })
    try {
      /** Index of the real slide in the middle of the track, -1 for a clone or mid-scroll. */
      const centerReal = () => page.evaluate(() => {
        const content = document.querySelector('[data-pg="c-probe"] .carousel-content')
        const middle = (n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2 }
        return [...content.querySelectorAll(".carousel-item:not([data-carousel-clone])")]
          .findIndex((n) => Math.abs(middle(n) - middle(content)) < 1)
      })
      await page.waitForFunction(() => document.querySelectorAll('[data-pg="c-probe"] [data-carousel-clone]').length > 2)
      await page.waitForTimeout(400)
      const from = await centerReal()
      eq(from >= 0, true, "starts with a real slide in the middle")
      await pressAll("c-probe", times(10 - from, "ArrowRight"))
      await page.waitForTimeout(2000)
      eq(await centerReal(), 0, "past the last slide: the real first one, not its clone")
      await pressAll("c-probe", ["ArrowLeft"])
      await page.waitForTimeout(1500)
      eq(await centerReal(), 9, "back to the real last one")
    } finally {
      await page.evaluate(() => window.__probe.unmount())
    }
  })

  await test("rtl loop: quick ArrowLefts over a lap all count", async () => {
    await mountProbe(5, { dir: "rtl", loop: true })
    try {
      await page.waitForFunction(() => document.querySelectorAll('[data-pg="c-probe"] [data-carousel-clone]').length > 2)
      await startOnReal("c-probe", 0)
      const moved = await pressAll("c-probe", times(8, "ArrowLeft"))
      eq(moved < 198, true, `the last press came before the first landed (moved ${moved})`)
      await waitForRealAtEdge("c-probe", 3)
      eq(await realAtEdge("c-probe"), 3, "8 nexts over five slides")
    } finally {
      await page.evaluate(() => window.__probe.unmount())
    }
  })

  await test("a step after its target slide was removed counts from the nearest slide", async () => {
    await mountProbe(6)
    try {
      const second = await slideOffset("c-probe", 1)
      await pressAll("c-probe", times(5, "ArrowRight"))
      await page.evaluate(async () => {
        const content = document.querySelector('[data-pg="c-probe"] .carousel-content')
        window.__probe.render(3)
        while (content.children.length !== 3) await new Promise(requestAnimationFrame)
        content.scrollTo({ left: 0 })
      })
      near(await scrollLeftOf("c-probe"), 0, 2, "held at the first slide")
      await pressAll("c-probe", ["ArrowRight"])
      await waitForScrollAt("c-probe", second)
      await page.waitForTimeout(400)
      near(await scrollLeftOf("c-probe"), second, 2, "on the second slide")
    } finally {
      await page.evaluate(() => window.__probe.unmount())
    }
  })

  await test("reduced motion: each press moves one slide and leaves nothing over", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      await startOnReal("c-loop", 4)
      for (const want of [0, 1]) {
        await pressAll("c-loop", ["ArrowRight"])
        await waitForRealAtEdge("c-loop", want)
        eq(await realAtEdge("c-loop"), want, `one press: on slide ${want + 1}`)
      }
      await page.waitForTimeout(400)
      eq(await realAtEdge("c-loop"), 1, "no step left over")
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" })
    }
  })

  await test("Previous and Next inside a form leave it unsubmitted", async () => {
    // The form attribute ties each button to a form outside the React tree, so the docs page needs no form of its own.
    await page.evaluate(() => {
      const form = document.createElement("form")
      form.id = "carousel-nav-form"
      window.__carouselSubmits = 0
      form.addEventListener("submit", (e) => { e.preventDefault(); window.__carouselSubmits++ })
      const plain = document.createElement("button")
      plain.id = "carousel-nav-form-plain"
      plain.textContent = "plain"
      form.append(plain)
      document.body.append(form)
      for (const b of document.querySelectorAll('[data-pg="c-basic"] .carousel-nav')) b.setAttribute("form", form.id)
    })
    try {
      await page.locator("#carousel-nav-form-plain").click()
      eq(await page.evaluate(() => window.__carouselSubmits), 1, "a button with no type submits the form")

      await el("c-basic", ".carousel-next").click()
      eq(await page.evaluate(() => window.__carouselSubmits), 1, "Next adds no submit")
      eq(await el("c-basic", ".carousel-previous").getAttribute("type"), "button", "Previous is type=button")
    } finally {
      await page.evaluate(() => {
        document.getElementById("carousel-nav-form").remove()
        for (const b of document.querySelectorAll('[data-pg="c-basic"] .carousel-nav')) b.removeAttribute("form")
        delete window.__carouselSubmits
      })
      await resetScroll("c-basic")
    }
  })

  await test("a drag frame still pending at unmount throws nothing", async () => {
    await mountProbe(5)
    const errors = []
    const onError = (err) => errors.push(err.message)
    page.on("pageerror", onError)
    try {
      await page.evaluate(async () => {
        const track = document.querySelector('[data-pg="c-probe"] .carousel-content')
        track.setPointerCapture = () => {}
        const send = (type, clientX) =>
          track.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", button: 0, buttons: 1, clientX, clientY: 0 }))
        send("pointerdown", 300)
        send("pointermove", 240)
        window.__probe.unmount()
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      await page.waitForTimeout(100)
      eq(errors.join(" | "), "", "no uncaught error from the drag's frame")
    } finally {
      page.off("pageerror", onError)
    }
  })

  await openRoute(page, baseUrl, "carousel")
  const mount = mounter({ page, repoRoot })

  await test("a select listener reads the slide just reached, once per move, under StrictMode too", async () => {
    await mount(["ui/carousel/carousel.jsx"], ({ React, h, kit, log, probe }) => () => {
      const setApi = React.useCallback((api) => {
        if (probe.api) return
        probe.api = api
        api.on("select", () => log.push([api.selectedScrollSnap(), api.canScrollPrev()]))
      }, [])
      return h(React.StrictMode, null, h(kit.Carousel, { setApi }, h(kit.CarouselContent, null, [1, 2, 3].map((n) => h(kit.CarouselItem, { key: n }, h("div", { style: { height: 60 } }, n))))))
    }, async ({ log }) => {
      await page.evaluate(() => window.__probe.api.scrollNext())
      await page.waitForFunction(() => window.__probe.log.length > 0)
      await page.waitForTimeout(500)
      eq(await log(), "[[1,true]]")
    })
  })

  await test("arrows a field or a widget inside a slide uses leave the slide alone", async () => {
    await mount(["ui/carousel/carousel.jsx"], ({ h, kit }) => () =>
      h("div", null, ["horizontal", "vertical"].map((orientation) =>
        h(kit.Carousel, { key: orientation, orientation, id: orientation }, h(kit.CarouselContent, { style: { height: 90 } },
          h(kit.CarouselItem, null,
            h("input", { defaultValue: "abc" }),
            h("textarea", { defaultValue: "abc", rows: 1 }),
            h("select", { defaultValue: "b" }, ["a", "b", "c"].map((v) => h("option", { key: v }, v))),
            h("p", { contentEditable: true, suppressContentEditableWarning: true }, "abc"),
            h("div", { role: "slider", "aria-valuenow": 1, tabIndex: 0, onKeyDown: (e) => e.preventDefault() }),
            h("button", { type: "button" }, "Plain")),
          [2, 3].map((n) => h(kit.CarouselItem, { key: n }, h("div", { style: { height: 90 } }, n))))))),
    async ({ at }) => {
      const scrolled = (id) => at(`#${id} .carousel-content`).evaluate((el) => Math.round(el.scrollLeft + el.scrollTop))
      const press = async (id, sel, key) => {
        await at(`#${id} ${sel}`).focus()
        return at(`#${id} ${sel}`).evaluate((el, key) =>
          el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })), key)
      }

      await at("#horizontal input").focus()
      await at("#horizontal input").evaluate((el) => el.setSelectionRange(1, 1))
      await page.keyboard.press("ArrowRight")
      eq(await at("#horizontal input").evaluate((el) => el.selectionStart), 2, "the caret moves")
      await page.keyboard.press("ArrowLeft")
      eq(await at("#horizontal input").evaluate((el) => el.selectionStart), 1, "and back")

      for (const [id, key] of [["horizontal", "ArrowRight"], ["vertical", "ArrowDown"]]) {
        for (const sel of ["input", "textarea", "select", "p"])
          eq(await press(id, sel, key), true, `${id} ${sel}: the browser keeps the arrow`)
        await press(id, "[role=slider]", key)
        await page.waitForTimeout(300)
        eq(await scrolled(id), 0, `${id}: the slide stays`)

        await at(`#${id} button:text("Plain")`).focus()
        await page.keyboard.press(key)
        await page.waitForFunction((id) => {
          const el = document.querySelector(`#probe #${id} .carousel-content`)
          return el.scrollLeft + el.scrollTop > 50
        }, id)
      }
    })
  })
}

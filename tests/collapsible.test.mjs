// Samples the Collapsible root's box height every frame across one toggle, and
// reports the two frames the animation does not control: the frame the content
// mounts on, and the frame after it unmounts. Both must be layout no-ops — see
// the spacing-contract tests at the bottom of this file.
//
// Linux WebKit can start a new animation's clock before the first frame that
// paints the node, so the mount frame reads part of the opening animation as
// well as any residue. `holdClock` stretches --motion-medium to 1000s until the
// node has painted once, which keeps that progress under 0.2px for a second.
async function boundarySteps(page, index, triggerSelector, { holdClock = false } = {}) {
  return page.evaluate(
    async ({ index, triggerSelector, holdClock }) => {
      const root = document.querySelectorAll(".collapsible")[index]
      const content = () => root.querySelector(".collapsible-content")
      const frames = []
      let raf
      const sample = () => {
        const node = content()
        frames.push({
          root: root.getBoundingClientRect().height,
          content: node ? node.getBoundingClientRect().height : null,
        })
        if (node) root.style.removeProperty("--motion-medium")
        raf = requestAnimationFrame(sample)
      }
      if (holdClock) root.style.setProperty("--motion-medium", "1000s")
      sample()
      root.querySelector(triggerSelector).click()
      await new Promise((resolve) => setTimeout(resolve, 1400))
      cancelAnimationFrame(raf)
      root.style.removeProperty("--motion-medium")

      const mounted = frames.flatMap((frame, i) => (frame.content === null ? [] : i))
      const first = mounted[0]
      const last = mounted.at(-1)
      return {
        // Present only for the direction that crosses that boundary.
        mount:
          first > 0
            ? { step: frames[first].root - frames[first - 1].root, content: frames[first].content }
            : null,
        unmount:
          last < frames.length - 1
            ? { step: frames[last + 1].root - frames[last].root, content: frames[last].content }
            : null,
      }
    },
    { index, triggerSelector, holdClock },
  )
}

export default async function run({ page, baseUrl, test, eq, near }) {
  await page.goto(`${baseUrl}/#collapsible`)
  await page.waitForSelector(".collapsible")

  const first = page.locator(".collapsible").first()
  const trigger = first.locator('[aria-label="Toggle"]')

  await test("initial state: closed", async () => {
    eq(await trigger.getAttribute("aria-expanded"), "false")
    eq(await trigger.getAttribute("data-state"), "closed")
    eq(await first.getAttribute("data-state"), "closed")
    eq(await first.locator(".collapsible-content").count(), 0)
  })

  await test("click opens and shows content", async () => {
    eq(await trigger.getAttribute("aria-expanded"), "false")
    await trigger.click()
    eq(await trigger.getAttribute("aria-expanded"), "true")
    eq(await first.getAttribute("data-state"), "open")
    const content = first.locator(".collapsible-content")
    await content.waitFor({ state: "attached" })
    eq(await content.getAttribute("data-state"), "open")
  })

  await test("click again closes content", async () => {
    eq(await trigger.getAttribute("data-state"), "open")
    await trigger.click()
    eq(await trigger.getAttribute("aria-expanded"), "false")
    eq(await trigger.getAttribute("data-state"), "closed")
    await page.waitForSelector('.collapsible:first-of-type .collapsible-content', { state: "detached", timeout: 3000 }).catch(() => {})
    // data-state goes to closed; presence unmounts after animation
    eq(await first.getAttribute("data-state"), "closed")
  })

  await test("trigger aria-controls points to content id", async () => {
    await trigger.click()
    await page.waitForSelector('.collapsible-content[data-state="open"]')
    const controlsId = await trigger.getAttribute("aria-controls")
    const content = first.locator(".collapsible-content")
    eq(await content.getAttribute("id"), controlsId)
    await trigger.click()
  })

  await test("defaultOpen starts expanded", async () => {
    const second = page.locator(".collapsible").nth(1)
    eq(await second.getAttribute("data-state"), "open")
    const t = second.locator(".collapsible-trigger")
    eq(await t.getAttribute("aria-expanded"), "true")
    eq(await second.locator(".collapsible-content").isVisible(), true)
  })

  // Remounts the page through a hash route and reads the first frame that
  // paints the open content: open on first render means no opening animation.
  // Pinned to no-preference, since reduced motion has no animation to skip.
  await test("defaultOpen is open at first paint", async () => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const first = await page.evaluate(async () => {
      const until = async (ready) => {
        while (!ready()) await new Promise((resolve) => requestAnimationFrame(resolve))
      }
      location.hash = "#badge"
      await until(() => !document.querySelector(".collapsible"))
      // WebKit applies an emulated media change at the next rendering update.
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await new Promise((resolve) => requestAnimationFrame(resolve))
      let frame = null
      const sample = () => {
        const content = document.querySelectorAll(".collapsible")[1]?.querySelector(".collapsible-content")
        if (!content) return requestAnimationFrame(sample)
        frame = {
          content: content.getBoundingClientRect().height,
          inner: content.firstElementChild.getBoundingClientRect().height,
        }
      }
      requestAnimationFrame(sample)
      location.hash = "#collapsible"
      await until(() => frame)
      return frame
    })
    eq(first.inner > 0, true, `content has a body (${first.inner}px)`)
    near(first.content, first.inner, 0.51, "content height at its first painted frame")
  })

  // A consumer's own infinite animation rides along on the content: skipping
  // the kit's opening must leave it running and the mount intact.
  await test("defaultOpen mounts with a consumer's infinite animation", async () => {
    const result = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const until = async (ready) => {
        while (!ready()) await frame()
      }
      const style = document.createElement("style")
      style.textContent = `
        @keyframes probe-pulse { from { outline-color: rgb(255, 0, 0) } to { outline-color: rgb(0, 0, 255) } }
        .collapsible-content[data-state="open"] {
          animation: collapsible-down var(--motion-medium) var(--motion-ease),
            probe-pulse 1s infinite;
        }`
      document.head.appendChild(style)
      try {
        location.hash = "#badge"
        await until(() => !document.querySelector(".collapsible"))
        location.hash = "#collapsible"
        const deadline = performance.now() + 3000
        const content = () => document.querySelectorAll(".collapsible")[1]?.querySelector(".collapsible-content")
        await until(() => content() || performance.now() > deadline)
        const node = content()
        if (!node) return null
        const result = {
          content: node.getBoundingClientRect().height,
          inner: node.firstElementChild.getBoundingClientRect().height,
        }
        const colours = new Set()
        for (let i = 0; i < 6; i++) {
          colours.add(getComputedStyle(node).outlineColor)
          await new Promise((resolve) => setTimeout(resolve, 60))
        }
        return { ...result, colours: [...colours] }
      } finally {
        style.remove()
      }
    })
    if (!result) throw new Error("defaultOpen content never mounted")
    eq(result.colours.length > 1, true, `consumer animation moves (${result.colours})`)
    eq(result.inner > 0, true, `content has a body (${result.inner}px)`)
    near(result.content, result.inner, 0.51, "content height with the consumer animation")
  })

  // The opening skipped at mount must leave the exit animation in place: the
  // content shrinks through intermediate heights before it unmounts.
  await test("defaultOpen can be closed", async () => {
    const second = page.locator(".collapsible").nth(1)
    const t = second.locator(".collapsible-trigger")
    eq(await t.getAttribute("data-state"), "open")
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const heights = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      // WebKit applies an emulated media change at the next rendering update.
      await frame()
      await frame()
      const root = document.querySelectorAll(".collapsible")[1]
      const full = root.querySelector(".collapsible-content").getBoundingClientRect().height
      const heights = []
      const deadline = performance.now() + 3000
      // A documented subtree override: a 1s exit leaves frames to sample even
      // on a runner that paints every 50ms.
      root.style.setProperty("--motion-medium", "1000ms")
      root.querySelector(".collapsible-trigger").click()
      while (root.querySelector(".collapsible-content") && performance.now() < deadline) {
        heights.push(root.querySelector(".collapsible-content").getBoundingClientRect().height)
        await frame()
      }
      root.style.removeProperty("--motion-medium")
      return {
        full,
        unmounted: !root.querySelector(".collapsible-content"),
        between: heights.filter((h) => h > 0.5 && h < full - 0.5).length,
      }
    })
    eq(await t.getAttribute("aria-expanded"), "false")
    eq(await second.getAttribute("data-state"), "closed")
    eq(heights.full > 0, true, `content was open (${heights.full}px)`)
    eq(heights.unmounted, true, "content unmounts after its exit animation")
    eq(heights.between > 0, true, "frames between open and closed heights")
  })

  // E2: the content used to carry its own padding and sit in a flex `gap`, so
  // `height: 0` bottomed out at 8px and the last 8px vanished in one frame when
  // usePresence unmounted the node — a visible jump at the tail of close and
  // the head of open. Both demos now put spacing on an inner wrapper instead.
  // Motion item, so pin no-preference rather than inherit the machine's.
  await page.emulateMedia({ reducedMotion: "no-preference" })

  const demos = [
    { index: 0, trigger: '[aria-label="Toggle"]', label: "default" },
    { index: 1, trigger: ".collapsible-trigger", label: "defaultOpen" },
  ]
  for (const demo of demos) {
    for (const direction of ["open", "close"]) {
      await test(`${demo.label} ${direction}: no layout step at the presence boundary`, async () => {
        // Let the previous toggle's animation and unmount finish first.
        await page.waitForTimeout(700)
        const { mount, unmount } = await boundarySteps(page, demo.index, demo.trigger, {
          holdClock: direction === "open",
        })
        const boundary = direction === "open" ? mount : unmount
        if (!boundary) throw new Error(`no ${direction} boundary frame captured`)
        // The animation's own endpoint must be a genuinely zero-height box:
        // any residue here is padding the border-box floor refuses to collapse.
        near(boundary.content, 0, 0.51, `content height at the ${direction} boundary frame`)
        // And mounting or unmounting a zero-height child must cost the root
        // nothing: any step here is a gap slot the child still occupied.
        near(boundary.step, 0, 0.51, `root box step across the ${direction} boundary`)
      })
    }
  }
  // E3: scrollHeight is integer-rounded, so fractional content used to land
  // the animation endpoint up to half a pixel away from the natural box. The
  // measured var must carry the fraction.
  await test("fractional content height reaches the animation endpoint exactly", async () => {
    await page.waitForTimeout(700)
    const result = await page.evaluate(async () => {
      const root = document.querySelectorAll(".collapsible")[0]
      const trigger = root.querySelector('[aria-label="Toggle"]')
      root.classList.add("e3-probe")
      const style = document.createElement("style")
      style.textContent =
        '.e3-probe .collapsible-content::after { content: ""; display: block; height: 0.4px; }'
      document.head.appendChild(style)
      if (root.querySelector(".collapsible-content")) trigger.click() // close first
      await new Promise((r) => setTimeout(r, 700))
      trigger.click() // open — the mount effect measures with the probe applied
      await new Promise((r) => setTimeout(r, 700))
      const node = root.querySelector(".collapsible-content")
      const rect = node.getBoundingClientRect().height
      const varPx = parseFloat(node.style.getPropertyValue("--collapsible-content-height"))
      trigger.click() // restore closed
      root.classList.remove("e3-probe")
      style.remove()
      return { rect, varPx }
    })
    eq(
      Math.abs(result.rect - Math.round(result.rect)) > 0.1,
      true,
      `probe produced a fractional height (${result.rect})`
    )
    near(result.varPx, result.rect, 0.01, "measured var matches the natural fractional box")
  })

  await page.emulateMedia({ reducedMotion: null })
}

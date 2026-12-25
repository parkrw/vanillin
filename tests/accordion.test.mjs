export default async function run({ page, baseUrl, test, eq, near }) {
  await page.goto(`${baseUrl}/#accordion`)
  await page.waitForSelector(".accordion")

  const single = page.locator(".accordion").first()

  await test("default value opens one item", async () => {
    const trigger = single.locator('.accordion-trigger:has-text("Is it accessible?")')
    eq(await trigger.getAttribute("aria-expanded"), "true")
    eq(await trigger.getAttribute("data-state"), "open")
    const contentId = await trigger.getAttribute("aria-controls")
    const content = page.locator(`#${contentId}`)
    eq(await content.getAttribute("role"), "region")
    eq(await content.isVisible(), true)
  })

  // Remounts the page through a hash route and reads the first frame that
  // paints the open panels: open on first render means no opening animation.
  // Pinned to no-preference, since reduced motion has no animation to skip.
  await test("default value is open at first paint", async () => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const panels = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const until = async (ready) => {
        while (!ready()) await frame()
      }
      location.hash = "#badge"
      await until(() => !document.querySelector(".accordion"))
      // WebKit applies an emulated media change at the next rendering update.
      await frame()
      await frame()
      let panels = null
      const sample = () => {
        const contents = [...document.querySelectorAll(".accordion .accordion-content")]
        if (!contents.length) return requestAnimationFrame(sample)
        panels = contents.map((content) => ({
          content: content.getBoundingClientRect().height,
          inner: content.firstElementChild.getBoundingClientRect().height,
        }))
      }
      requestAnimationFrame(sample)
      location.hash = "#accordion"
      await until(() => panels)
      return panels
    })
    await page.emulateMedia({ reducedMotion: null })
    // The single demo's first item and both of the multiple demo's.
    eq(panels.length >= 3, true, `open panels at first paint (${panels.length})`)
    panels.forEach(({ content, inner }, i) => {
      eq(inner > 0, true, `panel ${i} has content (${inner}px)`)
      near(content, inner, 0.51, `panel ${i} height at its first painted frame`)
    })
  })

  // The skipped opening is a first-render matter only: once the panel has
  // closed and unmounted, opening it again animates.
  await test("a default-open panel animates when reopened", async () => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const result = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      await frame()
      await frame()
      const root = document.querySelector(".accordion")
      const trigger = [...root.querySelectorAll(".accordion-trigger")].find((t) =>
        t.textContent.includes("Is it accessible?"),
      )
      const content = () => document.getElementById(trigger.getAttribute("aria-controls"))
      const full = content().getBoundingClientRect().height
      const deadline = performance.now() + 3000
      trigger.click()
      while (content() && performance.now() < deadline) await frame()
      const unmounted = !content()
      const heights = []
      // A documented subtree override: a 1s opening leaves frames to sample
      // even on a runner that paints every 50ms.
      root.style.setProperty("--motion-medium", "1000ms")
      trigger.click()
      while (performance.now() < deadline) {
        const node = content()
        if (node) heights.push(node.getBoundingClientRect().height)
        if (node && Math.abs(heights.at(-1) - full) < 0.5) break
        await frame()
      }
      root.style.removeProperty("--motion-medium")
      return { full, unmounted, heights }
    })
    await page.emulateMedia({ reducedMotion: null })
    eq(result.full > 0, true, `panel was open (${result.full}px)`)
    eq(result.unmounted, true, "panel unmounted after closing")
    eq(
      result.heights.some((h) => h > 0.5 && h < result.full - 0.5),
      true,
      `frames between closed and open heights (${result.heights.map((h) => h.toFixed(1))})`,
    )
  })

  // A consumer's own infinite animation rides along on the content: skipping
  // the kit's opening must leave it running and the mount intact.
  await test("default value mounts with a consumer's infinite animation", async () => {
    const result = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const until = async (ready) => {
        while (!ready()) await frame()
      }
      const style = document.createElement("style")
      style.textContent = `
        @keyframes probe-pulse { from { outline-color: rgb(255, 0, 0) } to { outline-color: rgb(0, 0, 255) } }
        .accordion-content[data-state="open"] {
          animation: accordion-down var(--motion-medium) var(--motion-ease),
            probe-pulse 1s infinite;
        }`
      document.head.appendChild(style)
      try {
        location.hash = "#badge"
        await until(() => !document.querySelector(".accordion"))
        location.hash = "#accordion"
        const deadline = performance.now() + 3000
        const content = () => document.querySelector(".accordion .accordion-content")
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
    if (!result) throw new Error("default-open panel never mounted")
    eq(result.colours.length > 1, true, `consumer animation moves (${result.colours})`)
    eq(result.inner > 0, true, `panel has content (${result.inner}px)`)
    near(result.content, result.inner, 0.51, "panel height with the consumer animation")
  })

  await test("other items start closed", async () => {
    const trigger = single.locator('.accordion-trigger:has-text("Is it styled?")')
    eq(await trigger.getAttribute("aria-expanded"), "false")
    eq(await trigger.getAttribute("data-state"), "closed")
  })

  await test("single: opening one closes the other", async () => {
    const accessible = single.locator('.accordion-trigger:has-text("Is it accessible?")')
    const styled = single.locator('.accordion-trigger:has-text("Is it styled?")')
    eq(await accessible.getAttribute("data-state"), "open")
    await styled.click()
    await styled.waitFor({ state: "attached" })
    // wait for state to transition
    while (await styled.getAttribute("data-state") !== "open") {
      await page.waitForTimeout(16)
    }
    eq(await styled.getAttribute("aria-expanded"), "true")
    eq(await accessible.getAttribute("aria-expanded"), "false")
  })

  await test("single collapsible: clicking the open item closes it", async () => {
    const styled = single.locator('.accordion-trigger:has-text("Is it styled?")')
    eq(await styled.getAttribute("data-state"), "open")
    await styled.click()
    eq(await styled.getAttribute("aria-expanded"), "false")
    eq(await styled.getAttribute("data-state"), "closed")
  })

  await test("multiple: several items open independently", async () => {
    const multi = page.locator(".accordion").nth(1)
    const a = multi.locator('.accordion-trigger:has-text("Can I open several")')
    const b = multi.locator('.accordion-trigger:has-text("Do they stay open")')
    eq(await a.getAttribute("aria-expanded"), "true")
    eq(await b.getAttribute("aria-expanded"), "true")
    const c = multi.locator('.accordion-trigger:has-text("Keyboard navigation")')
    eq(await c.getAttribute("aria-expanded"), "false")
    await c.click()
    eq(await c.getAttribute("aria-expanded"), "true")
    eq(await a.getAttribute("aria-expanded"), "true", "a still open")
    eq(await b.getAttribute("aria-expanded"), "true", "b still open")
  })

  await test("arrow keys navigate between triggers", async () => {
    const first = single.locator('.accordion-trigger:has-text("Is it accessible?")')
    await first.focus()
    await page.keyboard.press("ArrowDown")
    eq(
      await page.evaluate(() => document.activeElement.textContent.includes("Is it styled?")),
      true
    )
    await page.keyboard.press("End")
    eq(
      await page.evaluate(() => document.activeElement.textContent.includes("Is it animated?")),
      true
    )
    await page.keyboard.press("Home")
    eq(
      await page.evaluate(() => document.activeElement.textContent.includes("Is it accessible?")),
      true
    )
  })

  await test("disabled item cannot be toggled", async () => {
    const disabled = page.locator('.pg-section:has(h3:has-text("Disabled")) .accordion')
    const trigger = disabled.locator('.accordion-trigger:has-text("Disabled")')
    eq(await trigger.isDisabled(), true)
  })

  await test("a trigger's text aligns to the start edge in either direction", async () => {
    const read = (trigger) =>
      trigger.evaluate((el) => {
        const range = document.createRange()
        range.selectNode(el.firstChild)
        const text = range.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        const { direction, textAlign } = getComputedStyle(el)
        return { direction, textAlign, leftGap: text.left - box.left, rightGap: box.right - text.right }
      })
    const ltr = await read(single.locator(".accordion-trigger").first())
    eq(ltr.direction, "ltr", "counter-precondition")
    eq(["start", "left"].includes(ltr.textAlign), true, ltr.textAlign)
    eq(ltr.leftGap < 10 && ltr.rightGap > 50, true, JSON.stringify(ltr))
    const rtl = await read(page.locator('[data-pg="accordion-rtl"] .accordion-trigger'))
    eq(rtl.direction, "rtl", "precondition")
    eq(["start", "right"].includes(rtl.textAlign), true, rtl.textAlign)
    eq(rtl.rightGap < 10 && rtl.leftGap > 50, true, JSON.stringify(rtl))
  })
}

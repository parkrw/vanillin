import { firstFrame } from "./helpers/first-frame.mjs"
import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near, repoRoot }) {
  await page.goto(`${baseUrl}/#navigation-menu`)
  const { armFirstFrame, expectFirstFrameInPlace, nearViewportBottom } = firstFrame({ page, eq, near })

  // ----------------------------------------------------------------
  //  Helpers — per-item popover mode (viewport={false}, data-pg="nm")
  // ----------------------------------------------------------------
  const waitOpen = (pg) =>
    page.waitForSelector(`[data-pg="${pg}"]:popover-open`)
  const waitAllClosed = () =>
    page.waitForFunction(() => {
      const panels = document.querySelectorAll('[data-pg="nm"] .navigation-menu-content')
      return (
        panels.length > 0 &&
        [...panels].every(
          (el) => !el.matches(":popover-open") && el.dataset.state === "closed"
        )
      )
    })
  const openCount = () =>
    page.evaluate(
      () => document.querySelectorAll('[data-pg="nm"] .navigation-menu-content:popover-open').length
    )
  const cleanup = async () => {
    await page.mouse.move(0, 0)
    await page.keyboard.press("Escape")
    await page.evaluate(() => document.activeElement?.blur())
    await waitAllClosed()
  }

  const learnTrigger = page.locator('[data-pg="nm-trigger-learn"]')
  const ctrlChanges = () =>
    page.evaluate(() => Number(document.querySelector('[data-pg="nm-ctrl-changes"]').textContent))
  const componentsTrigger = page.locator('[data-pg="nm-trigger-components"]')

  await test("hovering a second trigger switches with a single panel open", async () => {
    await learnTrigger.hover()
    await waitOpen("nm-content-learn")
    await componentsTrigger.hover()
    await waitOpen("nm-content-components")
    await page.waitForFunction(() =>
      !document
        .querySelector('[data-pg="nm-content-learn"]')
        .matches(":popover-open")
    )
    eq(await openCount(), 1, "exactly one panel open after switch")
    await cleanup()
  })

  await test("pointer into content keeps it open; link click closes", async () => {
    await learnTrigger.hover()
    await waitOpen("nm-content-learn")
    await page.locator('[data-pg="nm-link-intro"]').hover()
    await page.waitForTimeout(250) // > closeDelay (100)
    eq(await openCount(), 1, "stays open while pointer is over content")
    await page.locator('[data-pg="nm-link-intro"]').click()
    await waitAllClosed()
    await cleanup()
  })

  await test("click toggles open and closed", async () => {
    await page.waitForTimeout(350)
    await learnTrigger.click()
    await waitOpen("nm-content-learn")
    await learnTrigger.click()
    await waitAllClosed()
    await cleanup()
  })

  await test("outside click closes and syncs state", async () => {
    await page.waitForTimeout(350)
    await learnTrigger.click()
    await waitOpen("nm-content-learn")
    await page.locator("h2").click()
    await waitAllClosed()
    eq(await learnTrigger.getAttribute("aria-expanded"), "false", "aria-expanded false")
    await cleanup()
  })

  await test("ArrowDown opens and focuses first link, arrows cycle, Esc refocuses trigger", async () => {
    await learnTrigger.focus()
    await page.keyboard.press("ArrowDown")
    await waitOpen("nm-content-learn")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-link-intro"
    )

    await page.keyboard.press("ArrowDown")
    const second = await page.evaluate(
      () => document.activeElement?.querySelector("div")?.textContent
    )
    eq(second, "Installation", "ArrowDown moves to second link")
    await page.keyboard.press("ArrowUp")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-link-intro"
    )

    await page.keyboard.press("Escape")
    await waitAllClosed()
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-trigger-learn"
    )
    await cleanup()
  })

  await test("ArrowRight/Left move focus along the list", async () => {
    await learnTrigger.focus()
    await page.keyboard.press("ArrowRight")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-trigger-components"
    )
    await page.keyboard.press("ArrowRight")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-link-docs"
    )
    await page.keyboard.press("ArrowLeft")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-trigger-components"
    )
    await page.evaluate(() => document.activeElement?.blur())
  })

  await test("bare link with navigationMenuTriggerStyle renders as styled anchor", async () => {
    const docsLink = page.locator('[data-pg="nm-link-docs"]')
    eq(await docsLink.evaluate((el) => el.tagName), "A", "renders <a>")
    eq(
      await docsLink.evaluate((el) => el.classList.contains("navigation-menu-trigger")),
      true,
      "has trigger class"
    )
  })

  await test("controlled value/onValueChange", async () => {
    const readout = page.locator('[data-pg="nm-ctrl-state"]')
    eq(await readout.textContent(), "none", "initially none")
    await page.locator('[data-pg="nm-ctrl-trigger"]').click()
    await page.waitForFunction(
      () =>
        document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "one"
    )
    await page.keyboard.press("Escape")
    await page.waitForFunction(
      () =>
        document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "none"
    )
    await cleanup()
  })

  await test("Escape closes a click-opened menu while <body> holds focus", async () => {
    // Safari does not focus a clicked button, so Escape arrives at <body>.
    const bodyFocused = () =>
      page.evaluate(() => {
        document.activeElement?.blur()
        return document.activeElement === document.body
      })

    await page.waitForTimeout(350)
    await page.locator('[data-pg="nm-ctrl-trigger"]').click()
    await page.waitForFunction(
      () => document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "one"
    )
    eq(await bodyFocused(), true, "viewport: precondition: <body> holds focus")
    const before = await ctrlChanges()
    await page.keyboard.press("Escape")
    await page.waitForFunction(
      () => document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "none"
    )
    eq((await ctrlChanges()) - before, 1, "viewport: one onValueChange for the Escape")

    await page.waitForTimeout(350)
    await learnTrigger.click()
    await waitOpen("nm-content-learn")
    eq(await bodyFocused(), true, "per-item: precondition: <body> holds focus")
    await page.keyboard.press("Escape")
    await waitAllClosed()
    await cleanup()
  })

  await test("Escape on the trigger reports one onValueChange", async () => {
    // The trigger's own handler closes it; the document listener must not
    // close it a second time.
    const trigger = page.locator('[data-pg="nm-ctrl-trigger"]')
    await page.waitForTimeout(350)
    await trigger.click()
    await page.waitForFunction(
      () => document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "one"
    )
    await trigger.focus()
    const before = await ctrlChanges()
    await page.keyboard.press("Escape")
    await page.waitForFunction(
      () => document.querySelector('[data-pg="nm-ctrl-state"]').textContent === "none"
    )
    eq((await ctrlChanges()) - before, 1, "one onValueChange for the Escape")
    await cleanup()
  })

  // ================================================================
  //  Viewport mode tests (data-pg="nm-vp")
  // ================================================================

  const vpLearn = page.locator('[data-pg="nm-vp-trigger-learn"]')
  const vpComp = page.locator('[data-pg="nm-vp-trigger-comp"]')

  const vpWaitOpen = (pg) =>
    page.waitForFunction(
      (sel) => {
        const el = document.querySelector(`[data-pg="${sel}"]`)
        return el && el.dataset.state === "open"
      },
      pg
    )
  const vpWaitClosed = () =>
    page.waitForFunction(() => {
      const vp = document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport')
      return vp && vp.dataset.state === "closed"
    })
  const vpCleanup = async () => {
    await page.mouse.move(0, 0)
    await page.keyboard.press("Escape")
    await page.evaluate(() => document.activeElement?.blur())
    await vpWaitClosed()
  }

  await test("viewport: single viewport element is reused across items", async () => {
    const vpCount = await page.evaluate(
      () => document.querySelectorAll('[data-pg="nm-vp"] .navigation-menu-viewport').length
    )
    eq(vpCount, 1, "exactly one viewport element")
  })

  await test("viewport: content teleports into viewport; source item stays mounted", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    // Content panel is inside the viewport element.
    const insideViewport = await page.evaluate(() => {
      const vp = document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport')
      const content = document.querySelector('[data-pg="nm-vp-content-learn"]')
      return vp && content && vp.contains(content)
    })
    eq(insideViewport, true, "content is inside viewport")

    // The source NavigationMenuItem li is still in the DOM.
    const itemMounted = await page.evaluate(() => {
      const item = document.querySelector('[data-pg="nm-vp-trigger-learn"]')
      return item && item.closest(".navigation-menu-item") !== null
    })
    eq(itemMounted, true, "source item is still mounted")

    await vpCleanup()
  })

  await test("viewport: hover opens, hover-switch morphs, leave closes", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    // Viewport is visible.
    const vpOpen = await page.evaluate(() =>
      document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport').dataset.state
    )
    eq(vpOpen, "open", "viewport open")

    // Switch to components.
    await vpComp.hover()
    await vpWaitOpen("nm-vp-content-comp")

    // Learn panel is now closed.
    const learnState = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.state
    )
    eq(learnState, "closed", "learn panel closed after switch")

    // Move away — viewport closes.
    await page.mouse.move(0, 0)
    await vpWaitClosed()
  })

  await test("viewport: data-motion matches traversal direction (LTR)", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    // Switch forward (learn -> components).
    await vpComp.hover()
    await vpWaitOpen("nm-vp-content-comp")

    const compMotion = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-comp"]')?.dataset.motion
    )
    eq(compMotion, "from-end", "forward switch: entering content from-end")

    const learnMotion = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.motion
    )
    eq(learnMotion, "to-start", "forward switch: exiting content to-start")

    // Switch backward (components -> learn).
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    const learnMotion2 = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.motion
    )
    eq(learnMotion2, "from-start", "backward switch: entering content from-start")

    const compMotion2 = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-comp"]')?.dataset.motion
    )
    eq(compMotion2, "to-end", "backward switch: exiting content to-end")

    await vpCleanup()
  })

  await test("viewport: first open has no data-motion (no morph)", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    const motion = await page.evaluate(
      () => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.motion
    )
    eq(motion, undefined, "no data-motion on first open")

    await vpCleanup()
  })

  await test("viewport: outside click closes", async () => {
    await page.waitForTimeout(350)
    await vpLearn.click()
    await vpWaitOpen("nm-vp-content-learn")
    await page.locator("h2").click()
    await vpWaitClosed()
    eq(
      await vpLearn.getAttribute("data-state"),
      "closed",
      "trigger state closed after outside click"
    )
  })

  await test("viewport: Escape closes and refocuses trigger", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    // Move focus into the content.
    const link = page.locator('[data-pg="nm-vp-link-intro"]')
    await link.focus()

    await page.keyboard.press("Escape")
    await vpWaitClosed()
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-vp-trigger-learn"
    )
  })

  await test("viewport: ArrowDown opens and focuses first link", async () => {
    await vpLearn.focus()
    await page.keyboard.press("ArrowDown")
    await vpWaitOpen("nm-vp-content-learn")
    await page.waitForFunction(
      () => document.activeElement?.dataset.pg === "nm-vp-link-intro"
    )
    await vpCleanup()
  })

  await test("viewport: data-motion inverts under RTL", async () => {
    // Set RTL on <html> to match the popover RTL gotcha configuration.
    await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
    try {
      await vpLearn.hover()
      await vpWaitOpen("nm-vp-content-learn")

      // Switch forward in DOM order (learn -> components).
      // In RTL this is visually right-to-left, so direction inverts.
      await vpComp.hover()
      await vpWaitOpen("nm-vp-content-comp")

      const compMotion = await page.evaluate(
        () => document.querySelector('[data-pg="nm-vp-content-comp"]')?.dataset.motion
      )
      eq(compMotion, "from-start", "RTL forward switch: entering content from-start (inverted)")

      const learnMotion = await page.evaluate(
        () => document.querySelector('[data-pg="nm-vp-content-learn"]')?.dataset.motion
      )
      eq(learnMotion, "to-end", "RTL forward switch: exiting content to-end (inverted)")

      await vpCleanup()
    } finally {
      await page.evaluate(() => document.documentElement.removeAttribute("dir"))
    }
  })

  await test("viewport: no size animation under reduced motion", async () => {
    const viewportTransition = () =>
      page.evaluate(
        () =>
          getComputedStyle(document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport'))
            .transitionDuration
      )
    const contentAnimationName = () =>
      page.evaluate(
        () => getComputedStyle(document.querySelector('[data-pg="nm-vp-content-learn"]')).animationName
      )

    // Both assertions below are satisfied by motion that was never wired up.
    // Catch the real thing animating at no-preference first.
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")
    const liveTransition = await viewportTransition()
    const liveAnimation = await contentAnimationName()
    await vpCleanup()
    eq(
      liveTransition.split(",").some((d) => parseFloat(d.trim()) > 0),
      true,
      "precondition: viewport transitions at no-preference",
    )
    eq(liveAnimation !== "none", true, "precondition: content animates at no-preference")

    await page.emulateMedia({ reducedMotion: "reduce" })
    try {
      await vpLearn.hover()
      await vpWaitOpen("nm-vp-content-learn")

      const vpTransition = await viewportTransition()
      // Under reduced motion, transition is suppressed (0s or none).
      const allZero = vpTransition.split(",").every(
        (d) => parseFloat(d.trim()) === 0
      )
      eq(allZero, true, "viewport transition suppressed under reduced motion")

      eq(await contentAnimationName(), "none", "content animation suppressed under reduced motion")

      await vpCleanup()
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" })
    }
  })

  await test("viewport: indicator offset tracks active trigger", async () => {
    const indicator = page.locator('[data-pg="nm-vp"] .navigation-menu-indicator')

    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")

    // Indicator should be visible and positioned at the learn trigger.
    const indState = await indicator.getAttribute("data-state")
    eq(indState, "open", "indicator is open")

    const pos1 = await page.evaluate(() => {
      const ind = document.querySelector('[data-pg="nm-vp"] .navigation-menu-indicator')
      return ind?.style.getPropertyValue("--indicator-offset")
    })
    const learnOffset = await page.evaluate(() => {
      const trigger = document.querySelector('[data-pg="nm-vp-trigger-learn"]')
      return trigger?.offsetLeft + "px"
    })
    eq(pos1, learnOffset, "indicator offset matches learn trigger")

    // Switch to components.
    await vpComp.hover()
    await vpWaitOpen("nm-vp-content-comp")

    const pos2 = await page.evaluate(() => {
      const ind = document.querySelector('[data-pg="nm-vp"] .navigation-menu-indicator')
      return ind?.style.getPropertyValue("--indicator-offset")
    })
    const compOffset = await page.evaluate(() => {
      const trigger = document.querySelector('[data-pg="nm-vp-trigger-comp"]')
      return trigger?.offsetLeft + "px"
    })
    eq(pos2, compOffset, "indicator offset matches components trigger")

    // Indicator width matches trigger width.
    const indWidth = await page.evaluate(() => {
      const ind = document.querySelector('[data-pg="nm-vp"] .navigation-menu-indicator')
      return ind?.style.getPropertyValue("--indicator-width")
    })
    const compWidth = await page.evaluate(() => {
      const trigger = document.querySelector('[data-pg="nm-vp-trigger-comp"]')
      return trigger?.offsetWidth + "px"
    })
    eq(indWidth, compWidth, "indicator width matches trigger width")

    await vpCleanup()
  })

  // The viewport panel is the one overlay in the kit that is not in the Popover
  // API top layer, so it is the only one whose paint order depends on a
  // z-index. Without it the panel paints in DOM order and the *next* navigation
  // menu on the page draws its triggers straight through the open panel.
  await test("viewport: open panel paints over a later sibling menu", async () => {
    await vpLearn.hover()
    await vpWaitOpen("nm-vp-content-learn")
    // The morph sizes the viewport from JS, so wait for a measured box.
    await page.waitForFunction(() => {
      const vp = document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport')
      return vp && vp.getBoundingClientRect().height > 8
    })

    const probe = await page.evaluate(() => {
      const vp = document.querySelector('[data-pg="nm-vp"] .navigation-menu-viewport')
      const laterRow = document.querySelector('[data-pg="nm"] .navigation-menu-list')
      const panel = vp.getBoundingClientRect()
      const row = laterRow.getBoundingClientRect()

      const x = Math.max(panel.left, row.left) + Math.min(panel.right, row.right)
      const y = Math.max(panel.top, row.top) + Math.min(panel.bottom, row.bottom)
      const overlap = {
        width: Math.min(panel.right, row.right) - Math.max(panel.left, row.left),
        height: Math.min(panel.bottom, row.bottom) - Math.max(panel.top, row.top),
      }
      if (overlap.width <= 0 || overlap.height <= 0) return { overlap }

      const at = [x / 2, y / 2]
      const hit = document.elementFromPoint(at[0], at[1])
      return {
        overlap,
        at,
        onTop: hit === vp || vp.contains(hit),
        hitBy: hit ? String(hit.className) || hit.tagName : null,
      }
    })

    // Guard the premise: if the two menus stop overlapping, this test silently
    // stops measuring anything, so fail rather than pass green.
    eq(
      probe.overlap.width > 0 && probe.overlap.height > 0,
      true,
      `fixture premise: open panel must overlap the later menu's trigger row (got ${probe.overlap.width}x${probe.overlap.height})`
    )
    eq(probe.onTop, true, `panel is topmost at ${probe.at} (hit: ${probe.hitBy})`)

    await vpCleanup()
  })

  await test("viewport={false}: per-item panels are popovers, not in a shared viewport", async () => {
    // The data-pg="nm" section uses viewport={false}.
    const hasPopover = await page.evaluate(() => {
      const content = document.querySelector('[data-pg="nm-content-learn"]')
      return content?.getAttribute("popover")
    })
    eq(hasPopover, "auto", "per-item content has popover=auto")

    const viewportInSection = await page.evaluate(() => {
      const nav = document.querySelector('[data-pg="nm"]')
      return nav?.querySelector(".navigation-menu-viewport")
    })
    eq(viewportInSection, null, "no viewport element in per-item mode")
  })

  await test("viewport={false}: per-item panel is anchored below its trigger", async () => {
    const trigger = page.locator('[data-pg="nm"] .navigation-menu-trigger').first()
    await trigger.click()
    const content = page.locator('[data-pg="nm-content-learn"]:popover-open')
    await content.waitFor({ timeout: 5000 })
    eq(await content.getAttribute("data-side"), "bottom", "data-side is bottom")
    const triggerBox = await trigger.boundingBox()
    const contentBox = await content.boundingBox()
    eq(contentBox.y >= triggerBox.y + triggerBox.height - 2, true, "panel is below the trigger")
    await page.mouse.click(0, 0)
    await page.waitForTimeout(300)
  })

  await test("first frame is already in place, flipped above when there is no room below", async () => {
    await nearViewportBottom(learnTrigger, async () => {
      await armFirstFrame('[data-pg="nm-content-learn"]')
      await learnTrigger.click()
      const steady = await expectFirstFrameInPlace('[data-pg="nm-content-learn"]')
      eq(steady.side, "top", "flipped above the trigger")
      await cleanup()
    })
  })

  await openRoute(page, baseUrl, "navigation-menu")
  const mount = mounter({ page, repoRoot })

  const siteMenu = ({ h, kit }) => () => [
    h(kit.NavigationMenu, { key: 1, delayDuration: 0 },
      h(kit.NavigationMenuList, null, ["one", "two"].map((id) =>
        h(kit.NavigationMenuItem, { key: id, value: id }, h(kit.NavigationMenuTrigger, { id }, id),
          h(kit.NavigationMenuContent, null, h(kit.NavigationMenuLink, { href: "#navigation-menu", id: `${id}-link` }, "Link"))))),
      h(kit.NavigationMenuViewport)),
    h("button", { key: 2, id: "after" }, "After"),
  ]
  const active = () => page.evaluate(() => document.activeElement.id)

  await test("a panel closes when focus moves past the menu", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], siteMenu, async ({ at }) => {
      await at("#one").focus()
      await page.keyboard.press("Enter")
      eq(await at("#one").getAttribute("aria-expanded"), "true", "precondition: open")
      await at("#one-link").focus()
      eq(await at("#one").getAttribute("aria-expanded"), "true", "focus inside keeps it")
      await at("#after").focus()
      eq(await at("#one").getAttribute("aria-expanded"), "false", "focus outside closes it")
      eq(await active(), "after", "and focus stays where it went")
    })
  })

  await test("ArrowDown on an open trigger enters its panel, and a later hover takes no focus", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], siteMenu, async ({ at }) => {
      await at("#one").focus()
      await page.keyboard.press("Enter")
      await page.keyboard.press("ArrowDown")
      eq(await active(), "one-link")
      await page.keyboard.press("Escape")
      await at("#after").focus()
      await at("#one").hover()
      await page.waitForFunction(() => document.querySelector("#one").getAttribute("aria-expanded") === "true")
      await page.waitForTimeout(60)
      eq(await active(), "after")
      await page.mouse.move(0, 0)
    })
  })

  await test("a per-item panel closes when focus moves past the menu", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], ({ h, kit }) => () => [
      h(kit.NavigationMenu, { key: 1, viewport: false },
        h(kit.NavigationMenuList, null,
          h(kit.NavigationMenuItem, { value: "one" },
            h(kit.NavigationMenuTrigger, { id: "one" }, "One"),
            h(kit.NavigationMenuContent, null, h(kit.NavigationMenuLink, { href: "#navigation-menu", id: "one-link" }, "Link"))))),
      h("button", { key: 2, id: "after" }, "After"),
    ], async ({ at }) => {
      await at("#one").focus()
      await page.keyboard.press("Enter")
      await at("#one-link").focus()
      eq(await at("#one").getAttribute("aria-expanded"), "true", "precondition: open with focus inside")
      await at("#after").focus()
      await page.waitForTimeout(60)
      eq(await at("#one").getAttribute("aria-expanded"), "false")
    })
  })

  await test("a menu that switches between a shared and a per-item panel opens in both, and the ref follows", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], ({ React, h, kit, probe }) => () => {
      const [viewport, setViewport] = React.useState(true)
      probe.panel = React.useRef(null)
      return [
        h(kit.NavigationMenu, { key: 1, viewport },
          h(kit.NavigationMenuList, null,
            h(kit.NavigationMenuItem, { value: "one" },
              h(kit.NavigationMenuTrigger, { id: "one" }, "One"),
              h(kit.NavigationMenuContent, { id: "panel", ref: probe.panel }, h(kit.NavigationMenuLink, { href: "#navigation-menu", id: "one-link" }, "Link")))),
          viewport && h(kit.NavigationMenuViewport, { id: "shared" })),
        h("button", { key: 2, id: "flip", onClick: () => setViewport((now) => !now) }, "Flip"),
      ]
    }, async ({ at }) => {
      for (const shared of [true, false, true]) {
        eq(await at("#one").count(), 1, "the tree is alive")
        await at("#one").focus()
        await page.keyboard.press("Enter")
        await at("#one-link").waitFor({ state: "visible" })
        eq(await at("#shared #panel").count(), shared ? 1 : 0, "the panel is in the shared viewport or its own popover")
        eq(await at("#panel").evaluate((el) => el === window.__probe.panel.current), true, "the ref holds the panel on screen")
        await page.keyboard.press("Escape")
        await at('#one[aria-expanded="false"]').waitFor()
        await at("#flip").evaluate((el) => el.click())
        await page.waitForTimeout(60)
      }

      await at("#one").focus()
      await page.keyboard.press("Enter")
      await at("#one-link").waitFor({ state: "visible" })
      const before = await at("#shared").count()
      await at("#flip").evaluate((el) => el.click())
      await page.waitForTimeout(60)
      eq(await at("#shared").count(), 1 - before, "precondition: the mode changed under an open panel")
      eq(await at("#one").getAttribute("aria-expanded"), "true")
      eq(await at("#one-link").isVisible(), true, "an open panel stays open across the switch")
    })
  })

  const authored = ({ h, kit }) => () =>
    [["class", { className: "probe-grid" }], ["style", { style: { display: "grid" } }]].map(([id, look]) =>
      h("div", { key: id }, h("style", null, ".probe-grid { display: grid }"),
        h(kit.NavigationMenu, { viewport: false }, h(kit.NavigationMenuList, null,
          h(kit.NavigationMenuItem, null, h(kit.NavigationMenuTrigger, { id: `${id}-open` }, "Open"),
            h(kit.NavigationMenuContent, { id: `${id}-panel`, ...look }, h("input", { id: `${id}-inside` }))))),
        h("input", { id: `${id}-after` })))
  const authoredReads = (id, display, opacity) =>
    page.waitForFunction(([id, display, opacity]) => {
      const now = getComputedStyle(document.getElementById(id))
      return now.display === display && now.opacity === opacity
    }, [`${id}-panel`, display, opacity], { timeout: 5000 })
  const authoredMidFade = (id) =>
    page.waitForFunction((id) => {
      const { opacity, display } = getComputedStyle(document.getElementById(id))
      return opacity > 0 && opacity < 1 && display === "grid"
    }, `${id}-panel`, { timeout: 5000 })
  const slowly = async (fn) => {
    await page.evaluate(() => document.documentElement.style.setProperty("--motion-scale", "10"))
    try {
      await fn()
    } finally {
      await page.evaluate(() => document.documentElement.style.removeProperty("--motion-scale"))
    }
  }

  await test("a closed per-item panel is gone, whatever display its author sets, and reopens with its entry fade", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], authored, async ({ at }) => {
      for (const id of ["class", "style"]) {
        const tabLandsOn = async () => {
          await at(`#${id}-open`).focus()
          await page.keyboard.press("Tab")
          return page.evaluate(() => document.activeElement.id)
        }
        await authoredReads(id, "none", "0")
        eq(await tabLandsOn(), `${id}-after`, `${id}: before the first open`)
        await at(`#${id}-open`).click()
        await authoredReads(id, "grid", "1")
        const middle = await at(`#${id}-panel`).evaluate((el) => {
          const box = el.getBoundingClientRect()
          return [box.x + box.width / 2, box.y + box.height / 2]
        })
        const hit = () =>
          page.evaluate(([id, [x, y]]) => document.getElementById(id).contains(document.elementFromPoint(x, y)), [`${id}-panel`, middle])
        eq(await hit(), true, `${id}: precondition: open, the panel is under that point`)
        await page.keyboard.press("Escape")
        await authoredReads(id, "none", "0")
        eq(await hit(), false, `${id}: closed, it is not`)
        eq(await tabLandsOn(), `${id}-after`, `${id}: closed again`)
        await slowly(async () => {
          await at(`#${id}-open`).click()
          await authoredMidFade(id)
        })
        await authoredReads(id, "grid", "1")
        await page.keyboard.press("Escape")
        await authoredReads(id, "none", "0")
      }
    })
  })

  await test("a per-item panel with its author's display still fades out", async () => {
    await mount(["ui/navigation-menu/navigation-menu.jsx"], authored, async ({ at }) => {
      for (const id of ["class", "style"]) {
        await at(`#${id}-open`).click()
        await authoredReads(id, "grid", "1")
        await slowly(async () => {
          await page.keyboard.press("Escape")
          await authoredMidFade(id)
        })
        await authoredReads(id, "none", "0")
      }
    })
  }, { unsupported: { webkit: "a popover drops to display: none at once, so no exit fade runs" } })

  await test("a shared-panel menu with no NavigationMenuViewport warns once, on its first open", async () => {
    await page.evaluate(() => {
      window.__warned = []
      window.__warn = console.warn
      console.warn = (...args) => window.__warned.push(args.join(" "))
    })
    const warned = () => page.evaluate(() => window.__warned.filter((text) => text.includes("NavigationMenuViewport")).length)
    try {
      await mount(["ui/navigation-menu/navigation-menu.jsx"], ({ React, h, kit }) => () => {
        const menu = (id, props, after) =>
          h(kit.NavigationMenu, { key: id, ...props },
            h(kit.NavigationMenuList, null, ["one", "two"].map((item) =>
              h(kit.NavigationMenuItem, { key: item, value: item },
                h(kit.NavigationMenuTrigger, { id: `${id}-${item}` }, item),
                h(kit.NavigationMenuContent, null, "Panel")))),
            after)
        return h(React.StrictMode, null,
          menu("shared", { defaultValue: "one" }, h(kit.NavigationMenuViewport)),
          menu("own", { viewport: false }),
          menu("bare"))
      }, async ({ at }) => {
        const press = async (id) => {
          await at(`#${id}`).focus()
          await page.keyboard.press("Enter")
          await at(`#${id}[aria-expanded="true"]`).waitFor()
        }
        await press("shared-two")
        await press("own-one")
        eq(await warned(), 0, "silent with a viewport, open from the start too, and under viewport={false}")
        await press("bare-one")
        await press("bare-two")
        eq(await warned(), 1, "once")
        eq(await page.evaluate(() => window.__warned.some((text) => text.includes("viewport={false}"))), true, "and names both fixes")
      })
    } finally {
      await page.evaluate(() => {
        console.warn = window.__warn
      })
    }
  })
}

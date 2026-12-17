import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  await openRoute(page, baseUrl, "wizard")

  const wz = (pg) => page.locator(`[data-pg="${pg}"]`)
  const rail = (pg, label) => wz(pg).locator(".stepper-step", { hasText: label })
  const shown = (pg) => wz(pg).locator(".wizard-panel:not([hidden])").getAttribute("aria-label")
  const footer = (pg) => wz(pg).locator(".dialog-footer button")
  const footerNames = (pg) => footer(pg).evaluateAll((els) => els.map((b) => b.textContent))
  const button = (pg, name) => wz(pg).locator(".dialog-footer button", { hasText: name })
  const readout = (pg) => page.locator(`[data-pg="${pg}-readout"]`)
  const refusals = async (pg) => Number(await readout(pg).getAttribute("data-refusals"))
  const nameField = (pg) => page.locator(`#${pg}-name`)
  const waitShown = (pg, label) =>
    page.waitForFunction(
      ([pg, label]) => document.querySelector(`[data-pg="${pg}"] .wizard-panel:not([hidden])`)?.getAttribute("aria-label") === label,
      [pg, label],
    )
  // Playwright's click refuses an aria-disabled target, so held controls are pressed from the keyboard.
  const pressHeld = async (locator) => {
    await locator.focus()
    await page.keyboard.press("Enter")
  }
  const description = (locator) =>
    locator.evaluate((el) => {
      const ids = el.getAttribute("aria-describedby")
      return ids ? ids.split(" ").map((id) => document.getElementById(id)?.textContent ?? "(missing)").join(" ") : null
    })

  await test("the first render marks the first step current, names its panel and steals no focus", async () => {
    eq(await rail("wz-default", "Name").getAttribute("aria-current"), "step")
    eq(await shown("wz-default"), "Name")
    const panel = await wz("wz-default").locator(".wizard-panel:not([hidden])").evaluate((el) => ({
      tag: el.tagName,
      state: el.dataset.state,
      focused: el.contains(document.activeElement),
    }))
    eq(JSON.stringify(panel), JSON.stringify({ tag: "SECTION", state: "active", focused: false }))
    eq(await page.evaluate(() => !!document.activeElement?.closest(".wizard")), false, "no wizard on the page took focus")
    eq(await wz("wz-default").locator(".wizard-panel").count(), 2, "kept panels mount hidden, the review panel does not")
  })

  await test("a held Continue stays focusable and says why, and Enter in its field moves nothing but tells the owner", async () => {
    const next = button("wz-default", "Continue")
    eq(await next.getAttribute("aria-disabled"), "true")
    eq(await next.evaluate((el) => el.disabled), false, "held, not disabled")
    eq(await description(next), "Name the server first.")
    eq(await wz("wz-default").locator(".wizard-reason").isVisible(), true)
    eq(await refusals("wz-default"), 0, "precondition: nothing refused yet")
    await nameField("wz-default").press("Enter")
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-default-readout"]').dataset.refusals === "1")
    eq(await readout("wz-default").textContent(), "Held at name, asked for size.")
    eq(await shown("wz-default"), "Name")
    await pressHeld(next)
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-default-readout"]').dataset.refusals === "2")
    eq(await shown("wz-default"), "Name")
  })

  await test("a step ahead of a held one is held with the holder's reason, and a press on it stays on the holder", async () => {
    const review = rail("wz-default", "Review")
    eq(await review.getAttribute("aria-disabled"), "true")
    eq(await review.getAttribute("data-state"), "upcoming")
    eq(await description(review), "Name the server first.")
    await pressHeld(review)
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-default-readout"]').dataset.refusals === "3")
    eq(await readout("wz-default").textContent(), "Held at name, asked for review.")
    eq(await shown("wz-default"), "Name")
  })

  await test("an Enter that ends an IME composition is canceled, and a plain Enter is not", async () => {
    const pressed = (init) =>
      nameField("wz-default").evaluate((el, init) => {
        const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })
        el.dispatchEvent(event)
        return event.defaultPrevented
      }, init)
    eq(await pressed({ isComposing: true }), true, "isComposing")
    eq(await pressed({ keyCode: 229 }), true, "keyCode 229")
    eq(await pressed({}), false, "counter-precondition: a plain Enter keeps its default")
  })

  await test("Enter in a field moves on once the step passes, and focuses the new panel", async () => {
    await nameField("wz-default").fill("web-1")
    eq(await button("wz-default", "Continue").getAttribute("aria-disabled"), null, "precondition: Continue is free")
    eq(await wz("wz-default").locator(".wizard-reason").count(), 0)
    await nameField("wz-default").press("Enter")
    await waitShown("wz-default", "Size")
    eq(await rail("wz-default", "Size").getAttribute("aria-current"), "step")
    eq(await rail("wz-default", "Name").getAttribute("data-state"), "done")
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Size")
    eq(await page.evaluate(() => document.activeElement?.className), "wizard-panel")
  })

  await test("a kept panel stays mounted and hidden, holding what was typed, and paints nothing", async () => {
    const name = await nameField("wz-default").evaluate((el) => {
      const section = el.closest("section")
      return { hidden: section.hidden, state: section.dataset.state, display: getComputedStyle(section).display, value: el.value }
    })
    eq(JSON.stringify(name), JSON.stringify({ hidden: true, state: "inactive", display: "none", value: "web-1" }))
    eq(await wz("wz-default").locator(".wizard-panel:not([hidden])").evaluate((el) => getComputedStyle(el).display), "grid", "counter-precondition: the shown panel is a grid")
  })

  await test("native constraint validation never holds a step", async () => {
    const cpus = page.locator("#wz-default-cpus")
    await cpus.fill("0")
    eq(await cpus.evaluate((el) => el.validity.valid), false, "precondition: the field fails its min")
    await button("wz-default", "Continue").click()
    await waitShown("wz-default", "Review")
    await button("wz-default", "Back").click()
    await waitShown("wz-default", "Size")
    await cpus.fill("2")
  })

  await test("Back steps back, and the first step offers Cancel in its place", async () => {
    eq(JSON.stringify(await footerNames("wz-default")), JSON.stringify(["Back", "Continue"]))
    await button("wz-default", "Back").click()
    await waitShown("wz-default", "Name")
    eq(await nameField("wz-default").inputValue(), "web-1")
    eq(JSON.stringify(await footerNames("wz-default")), JSON.stringify(["Cancel", "Continue"]))
    await button("wz-default", "Cancel").click()
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-default-readout"]').textContent === "Canceled.")
    eq(await shown("wz-default"), "Name", "Cancel moves no step")
  })

  await test("the second click of a double click presses nothing", async () => {
    await button("wz-default", "Continue").dblclick()
    await waitShown("wz-default", "Size")
    await page.waitForTimeout(100)
    eq(await shown("wz-default"), "Size", "one step, not two")
  })

  await test("a done step is a jump back, and a step ahead is a jump once every step before it passes", async () => {
    await rail("wz-default", "Name").click()
    await waitShown("wz-default", "Name")
    eq(await rail("wz-default", "Review").getAttribute("aria-disabled"), null, "precondition: Name and Size pass")
    await rail("wz-default", "Review").click()
    await waitShown("wz-default", "Review")
    eq(JSON.stringify(await footerNames("wz-default")), JSON.stringify(["Back", "Create"]))
  })

  await test("the last step submits under its own label", async () => {
    await button("wz-default", "Create").click()
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-default-readout"]').textContent === "Created web-1.")
    eq(await shown("wz-default"), "Review")
  })

  await test("each press sends, even from an owner that does not re-render", async () => {
    await page.evaluate(() => {
      window.__wzSends = 0
      document.addEventListener("wz-upload", () => window.__wzSends++)
    })
    const send = page.locator('[data-pg="wz-single"] .dialog-footer button', { hasText: "Upload" })
    await send.click()
    await page.waitForFunction(() => window.__wzSends === 1)
    await page.waitForTimeout(50)
    await send.click()
    await page.waitForFunction(() => window.__wzSends === 2)
  })

  await test("a double click on Back steps back once and never reaches Cancel in its slot", async () => {
    eq(await shown("wz-default"), "Review", "precondition: on the last step")
    await button("wz-default", "Back").dblclick()
    await waitShown("wz-default", "Size")
    await page.waitForTimeout(100)
    eq(await shown("wz-default"), "Size", "one step back, not two")
    eq(await readout("wz-default").textContent(), "Created web-1.", "precondition")
    await button("wz-default", "Back").dblclick()
    await waitShown("wz-default", "Name")
    await page.waitForTimeout(100)
    eq(await readout("wz-default").textContent(), "Created web-1.", "Cancel did not fire")
    eq(await shown("wz-default"), "Name")
  })

  await test("a step behind that can no longer be passed reads as in error with its reason, and the submit lands on it", async () => {
    const size = rail("wz-held", "Size")
    eq(await rail("wz-held", "Review").getAttribute("aria-current"), "step", "precondition: on Review")
    eq(await size.getAttribute("data-state"), "error")
    eq(await size.getAttribute("aria-disabled"), null)
    eq(await description(size), "Over the vCPU quota.")
    eq(await rail("wz-held", "Name").getAttribute("data-state"), "done", "counter-precondition: a passing step behind is done")
    await button("wz-held", "Create").click()
    await waitShown("wz-held", "Size")
    eq(await readout("wz-held").textContent(), "Held at size, asked for review.")
    eq(await refusals("wz-held"), 1)
    eq(await page.locator('[data-pg="wz-held-step"]').textContent(), "The page holds step size.")
  })

  await test("a press on the blocked step itself, or on a step before it, refuses nothing", async () => {
    await rail("wz-held", "Name").click()
    await waitShown("wz-held", "Name")
    await rail("wz-held", "Size").click()
    await waitShown("wz-held", "Size")
    eq(await refusals("wz-held"), 1)
  })

  await test("a press past a blocked step lands on it and tells the owner each time", async () => {
    await rail("wz-held", "Name").click()
    await waitShown("wz-held", "Name")
    for (const n of [2, 3]) {
      await pressHeld(rail("wz-held", "Review"))
      await page.waitForFunction((n) => document.querySelector('[data-pg="wz-held-readout"]').dataset.refusals === String(n), n)
      eq(await shown("wz-held"), "Size")
      eq(await readout("wz-held").textContent(), "Held at size, asked for review.")
      await rail("wz-held", "Name").click()
      await waitShown("wz-held", "Name")
    }
  })

  await test("a step list that drops the shown step hands the owner the first, which holds when the step returns", async () => {
    await rail("wz-held", "Size").click()
    await waitShown("wz-held", "Size")
    await page.locator("#wz-quick").click()
    await waitShown("wz-held", "Name")
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-held-step"]').textContent === "The page holds step name.")
    eq(await wz("wz-held").locator(".stepper-step").count(), 2)
    await page.locator("#wz-quick").click()
    await page.waitForFunction(() => document.querySelectorAll('[data-pg="wz-held"] .stepper-step').length === 3)
    eq(await shown("wz-held"), "Name")
  })

  await test("a step list that drops the shown step leaves focus on the control that dropped it", async () => {
    await rail("wz-held", "Size").click()
    await waitShown("wz-held", "Size")
    await page.locator("#wz-quick").focus()
    await page.keyboard.press("Space")
    await waitShown("wz-held", "Name")
    await page.waitForTimeout(100)
    const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("aria-label"))
    await page.locator("#wz-quick").click()
    await page.waitForFunction(() => document.querySelectorAll('[data-pg="wz-held"] .stepper-step').length === 3)
    eq(focused, "wz-quick")
  })

  await test("a held last step tells the owner and sends nothing", async () => {
    await page.locator("#wz-quota").click()
    await page.locator("#wz-terms").click()
    try {
      await rail("wz-held", "Review").click()
      await waitShown("wz-held", "Review")
      const create = button("wz-held", "Create")
      eq(await create.getAttribute("aria-disabled"), "true")
      eq(await description(create), "Accept the terms first.")
      const before = await refusals("wz-held")
      await pressHeld(create)
      await page.waitForFunction((n) => document.querySelector('[data-pg="wz-held-readout"]').dataset.refusals === String(n), before + 1)
      eq(await readout("wz-held").textContent(), "Held at review, asked for review.")
      eq(await shown("wz-held"), "Review")
    } finally {
      await page.locator("#wz-terms").click()
      await page.locator("#wz-quota").click()
    }
  })

  await test("Continue past a step behind that cannot be passed lands on it and tells the owner", async () => {
    eq(await rail("wz-four", "Size").getAttribute("aria-current"), "step", "precondition: on Size")
    eq(await rail("wz-four", "Name").getAttribute("data-state"), "error", "precondition: Name cannot be passed")
    eq(await rail("wz-four", "Tags").getAttribute("aria-disabled"), "true", "precondition: the rail holds Tags")
    await button("wz-four", "Continue").click()
    await waitShown("wz-four", "Name")
    eq(await rail("wz-four", "Name").getAttribute("aria-current"), "step")
    eq(await refusals("wz-four"), 1)
    eq(await readout("wz-four").textContent(), "Held at name, asked for tags.")
  })

  await test("a step change from outside after a refused move leaves focus where it is", async () => {
    const pg = page.locator('[data-pg="wz-refuse"]')
    await pg.locator(".dialog-footer button", { hasText: "Continue" }).click()
    await page.waitForTimeout(100)
    eq(await pg.locator(".wizard-panel").getAttribute("aria-label"), "Name", "precondition: the owner refused the move")
    await page.locator("#wz-refuse-size").focus()
    await page.keyboard.press("Enter")
    await page.waitForFunction(() => document.querySelector('[data-pg="wz-refuse"] .wizard-panel')?.getAttribute("aria-label") === "Size")
    await page.waitForTimeout(100)
    eq(await page.evaluate(() => document.activeElement?.id), "wz-refuse-size")
  })

  await test("Create with the current step held and a step behind in error lands on the step behind", async () => {
    await page.locator("#wz-quota").click()
    await rail("wz-held", "Review").click()
    await waitShown("wz-held", "Review")
    await page.locator("#wz-quota").click()
    await page.locator("#wz-terms").click()
    try {
      eq(await rail("wz-held", "Size").getAttribute("data-state"), "error", "precondition: Size cannot be passed")
      eq(await button("wz-held", "Create").getAttribute("aria-disabled"), "true", "precondition: Review is held")
      const before = await refusals("wz-held")
      await pressHeld(button("wz-held", "Create"))
      await page.waitForFunction((n) => document.querySelector('[data-pg="wz-held-readout"]').dataset.refusals === String(n), before + 1)
      eq(await readout("wz-held").textContent(), "Held at size, asked for review.")
      eq(await shown("wz-held"), "Size")
    } finally {
      await page.locator("#wz-terms").click()
    }
  })

  await test("while busy the submit sends once, and Back, the submit and the rail hold", async () => {
    const sent = page.locator('[data-pg="wz-sent"]')
    eq(await sent.textContent(), "Sent 0 times.", "precondition")
    await wz("wz-send").evaluate((form) => {
      form.requestSubmit()
      form.requestSubmit()
    })
    eq(await sent.textContent(), "Sent 1 time.")
    eq(await wz("wz-send").getAttribute("data-state"), "busy")
    eq(await button("wz-send", "Back").isDisabled(), true)
    eq(await button("wz-send", "Creating").isDisabled(), true)
    eq(await rail("wz-send", "Name").getAttribute("aria-disabled"), "true")
    await pressHeld(rail("wz-send", "Name"))
    eq(await shown("wz-send"), "Review")
    eq(await sent.textContent(), "Sent 1 time.")
  })

  await test("a refusal shows above the footer as an alert, and the wizard frees again", async () => {
    const alert = wz("wz-send").locator('[role="alert"]')
    await alert.waitFor()
    eq(await alert.textContent(), "The name web-1 is taken.")
    eq(await wz("wz-send").getAttribute("data-state"), "idle")
    const gap = await alert.evaluate((el) => el.closest(".wizard").querySelector(".dialog-footer").getBoundingClientRect().top - el.getBoundingClientRect().bottom)
    eq(gap >= 0, true, `alert ends ${gap}px above the footer`)
    eq(await button("wz-send", "Create").isDisabled(), false)
  })

  await test("while busy, Cancel on the first step holds too", async () => {
    await rail("wz-send", "Name").click()
    await waitShown("wz-send", "Name")
    eq(await button("wz-send", "Cancel").isDisabled(), false, "precondition: Cancel is free")
    await page.locator("#wz-busy").click()
    try {
      await page.waitForFunction(() => document.querySelector('[data-pg="wz-send"]').dataset.state === "busy")
      eq(await button("wz-send", "Cancel").isDisabled(), true)
      eq(await button("wz-send", "Continue").isDisabled(), true)
    } finally {
      await page.locator("#wz-busy").click()
    }
  })

  await test("a className joins the wizard's and the panel's own class", async () => {
    eq(await wz("wz-actions").getAttribute("class"), "wizard pg-wizard-demo")
    eq(await nameField("wz-actions").evaluate((el) => el.closest("section").className), "wizard-panel pg-wizard-panel")
  })

  await test("a step change scrolls the wizard into view only when its top is off-screen", async () => {
    await rail("wz-default", "Name").click()
    await waitShown("wz-default", "Name")
    const top = () => wz("wz-default").evaluate((el) => el.getBoundingClientRect().top)
    const scrollTo = (y) => page.evaluate((y) => window.scrollBy({ top: y, behavior: "instant" }), y)
    await scrollTo((await top()) - 100)
    near(await top(), 100, 1, "precondition: the top is in view")
    await button("wz-default", "Continue").click()
    await waitShown("wz-default", "Size")
    await page.waitForTimeout(100)
    near(await top(), 100, 1, "the page stays where it is")
    await scrollTo((await top()) + 40)
    near(await top(), -40, 1, "precondition: the top is off-screen")
    await button("wz-default", "Back").click()
    await waitShown("wz-default", "Name")
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-pg="wz-default"]').getBoundingClientRect().top) < 1)
  })

  await test("in a dialog the panels scroll under a still rail and footer; on a page they do not", async () => {
    eq(await wz("wz-default").locator(".wizard-body").evaluate((el) => getComputedStyle(el).overflowY), "visible")
    const viewport = page.viewportSize()
    await page.setViewportSize({ width: viewport.width, height: 480 })
    try {
      await wz("wz-dialog").locator("button", { hasText: "New server" }).click()
      const dialog = page.locator("dialog.dialog[open]")
      await dialog.waitFor()
      await page.waitForFunction(() => document.querySelector("dialog.dialog[open]")?.getAnimations().length === 0)
      const geometry = () =>
        dialog.evaluate((d) => {
          const body = d.querySelector(".wizard-body")
          return {
            overflow: getComputedStyle(body).overflowY,
            scrolls: body.scrollHeight > body.clientHeight,
            dialogScrolls: d.scrollHeight > d.clientHeight,
            rail: d.querySelector(".wizard-rail").getBoundingClientRect().top,
            footer: d.querySelector(".dialog-footer").getBoundingClientRect().top,
            scrollTop: body.scrollTop,
          }
        })
      const before = await geometry()
      eq(before.overflow, "auto")
      eq(before.scrolls, true, "precondition: the panel overflows its body")
      eq(before.dialogScrolls, false, "the dialog itself does not scroll")
      await dialog.locator(".wizard-body").evaluate((body) => body.scrollBy({ top: 400, behavior: "instant" }))
      const after = await geometry()
      eq(after.scrollTop > 0, true, "precondition: the body scrolled")
      near(after.rail, before.rail, 0.5, "rail stays")
      near(after.footer, before.footer, 0.5, "footer stays")
      await page.locator("#wz-dialog-wizard-name").fill("db-1")
      await dialog.locator(".dialog-footer button", { hasText: "Continue" }).click()
      await waitShown("wz-dialog-wizard", "Size")
      eq((await geometry()).scrollTop, 0, "a step change brings the new panel to the top")
      eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Size")
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => !document.querySelector("dialog.dialog"))
    } finally {
      await page.setViewportSize(viewport)
    }
  })

  await test("rail actions sit beside the rail, ahead of the panel in the keyboard's path", async () => {
    eq(await wz("wz-actions").locator(".wizard-head > button", { hasText: "Save draft" }).count(), 1)
    await rail("wz-actions", "Name").focus()
    const path = []
    for (let i = 0; i < 6; i++) {
      path.push(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent ?? document.activeElement.textContent.replace(/^\d+/, "")))
      await page.keyboard.press("Tab")
    }
    eq(JSON.stringify(path), JSON.stringify(["Name", "Size", "Review", "Save draft", "Name", "Save now"]))
  })

  await test("a footer of its own replaces the buttons, and null draws none", async () => {
    eq(await wz("wz-actions").locator("button", { hasText: "Save now" }).count(), 1)
    eq(await wz("wz-actions").locator(".dialog-footer").count(), 0)
    eq(await wz("wz-actions").locator("button", { hasText: "Continue" }).count(), 0)
    eq(await wz("wz-bare").locator(".stepper-step").count(), 3, "precondition: the bare wizard rendered")
    eq(await wz("wz-bare").locator(".dialog-footer").count(), 0)
    eq(await wz("wz-bare").locator("button:not(.stepper-step)").count(), 0)
  })

  await test("an onKeyDown of the owner's still hears every key", async () => {
    await wz("wz-bare").evaluate((form) => {
      window.__wzEscapes = 0
      form.addEventListener("wz-escape", () => window.__wzEscapes++)
    })
    await nameField("wz-bare").press("Escape")
    await page.waitForFunction(() => window.__wzEscapes === 1)
  })

  await test("one step offers only its submit, and no steps draw nothing", async () => {
    eq(JSON.stringify(await page.locator('[data-pg="wz-single"] .dialog-footer button').evaluateAll((els) => els.map((b) => b.textContent))), JSON.stringify(["Upload"]))
    eq(await page.locator('[data-pg="wz-single"] .stepper-rule').count(), 0)
    eq(await page.locator('[data-pg="wz-empty"]').evaluate((el) => el.innerHTML), "")
  })

  await test("steps that arrive after mount show the first, steal no focus, and draw nothing once they run out", async () => {
    const late = wz("wz-late")
    eq(await late.locator(".wizard").count(), 0, "precondition: no steps, no wizard")
    await late.locator("button", { hasText: "Load steps" }).focus()
    await page.keyboard.press("Enter")
    await late.locator(".wizard").waitFor()
    eq(await late.locator(".wizard-panel:not([hidden])").getAttribute("aria-label"), "Name", "an id the list lacks shows the first step")
    eq(await late.locator(".stepper-step", { hasText: "Name" }).getAttribute("aria-current"), "step")
    await page.waitForTimeout(100)
    eq(await page.evaluate(() => document.activeElement?.textContent), "Clear steps", "focus stays on the button pressed")
    await late.locator(".stepper-step", { hasText: "Review" }).click()
    await late.locator(".wizard-panel[aria-label='Review']").waitFor()
    eq(JSON.stringify(await late.locator(".dialog-footer button").evaluateAll((els) => els.map((b) => b.textContent))), JSON.stringify(["Back", "Submit"]), "the default submitLabel")
    await late.locator("button", { hasText: "Clear steps" }).click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="wz-late"] .wizard'))
  })

  await test("steps that arrive a second time show the first step when the list lacks defaultStep", async () => {
    const late = wz("wz-late")
    await late.locator("button", { hasText: "Load steps" }).click()
    await late.locator(".wizard").waitFor()
    await late.locator(".stepper-step", { hasText: "Review" }).click()
    await late.locator(".wizard-panel[aria-label='Review']").waitFor()
    await late.locator("button", { hasText: "Clear steps" }).click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="wz-late"] .wizard'))
    await late.locator("button", { hasText: "Load steps" }).click()
    await late.locator(".wizard").waitFor()
    eq(await late.locator(".wizard-panel:not([hidden])").getAttribute("aria-label"), "Name")
    await late.locator("button", { hasText: "Clear steps" }).click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="wz-late"] .wizard'))
  })

  await test("steps that arrive after mount show the owner's step when the list has it", async () => {
    const late = wz("wz-late-owned")
    eq(await late.locator(".wizard").count(), 0, "precondition: no steps, no wizard")
    await late.locator("button", { hasText: "Load saved draft" }).click()
    await late.locator(".wizard").waitFor()
    await page.waitForTimeout(100)
    eq(await late.locator(".wizard-panel:not([hidden])").getAttribute("aria-label"), "Review")
    eq(await page.locator('[data-pg="wz-late-owned-step"]').textContent(), "The page holds step review.")
  })

  await test("steps that arrive a second time show the owner's step when the list has it", async () => {
    const late = wz("wz-late-owned")
    const held = page.locator('[data-pg="wz-late-owned-step"]')
    eq(await late.locator(".wizard-panel:not([hidden])").getAttribute("aria-label"), "Review", "precondition: the owner's step shows")
    await late.locator("button", { hasText: "Clear draft" }).click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="wz-late-owned"] .wizard'))
    eq(await held.textContent(), "The page holds step review.", "precondition: emptying moves no step")
    await late.locator("button", { hasText: "Load saved draft" }).click()
    await late.locator(".wizard").waitFor()
    await page.waitForTimeout(100)
    eq(await late.locator(".wizard-panel:not([hidden])").getAttribute("aria-label"), "Review")
    eq(await held.textContent(), "The page holds step review.")
  })

  await test("under dir=rtl the rail starts on the right and the footer's buttons sit at the inline end, on the left", async () => {
    const layout = (pg) =>
      wz(pg).evaluate((form) => {
        const steps = [...form.querySelectorAll(".stepper-step")].map((b) => b.getBoundingClientRect().left)
        const box = form.getBoundingClientRect()
        const buttons = [...form.querySelectorAll(".dialog-footer button")].map((b) => b.getBoundingClientRect())
        return {
          steps,
          row: buttons[0].top === buttons[1].top,
          cancelLeft: buttons[0].left,
          continueLeft: buttons[1].left,
          nearStart: Math.min(...buttons.map((b) => b.left)) - box.left,
          nearEnd: box.right - Math.max(...buttons.map((b) => b.right)),
        }
      })
    eq(JSON.stringify(await footerNames("wz-rtl")), JSON.stringify(["إلغاء", "Continue"]), "cancelLabel names Cancel")
    const rtl = await layout("wz-rtl")
    const ltr = await layout("wz-default")
    eq(rtl.steps[0] > rtl.steps[1] && rtl.steps[1] > rtl.steps[2], true, `rtl lefts ${rtl.steps}`)
    eq(ltr.steps[0] < ltr.steps[1], true, `counter-precondition: ltr lefts ${ltr.steps}`)
    eq(rtl.row && ltr.row, true, "precondition: the footer lays out in a row")
    eq(rtl.cancelLeft > rtl.continueLeft, true, "rtl: Continue sits left of Cancel")
    near(rtl.nearStart, 0, 1, "rtl: the buttons hug the left edge")
    near(ltr.nearEnd, 0, 1, "counter-precondition: ltr buttons hug the right edge")
  })

  const settle = () => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

  const contrast = (locator, token) =>
    locator.evaluate((el, token) => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      const rgba = (css) => {
        c.clearRect(0, 0, 1, 1)
        c.fillStyle = css
        c.fillRect(0, 0, 1, 1)
        return [...c.getImageData(0, 0, 1, 1).data]
      }
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const probe = document.createElement("span")
      el.appendChild(probe)
      probe.style.color = token
      const expected = getComputedStyle(probe).color
      probe.style.color = "var(--background)"
      const bg = getComputedStyle(probe).color
      probe.remove()
      const fg = getComputedStyle(el).color
      const [hi, lo] = [lum(rgba(fg)), lum(rgba(bg))].sort((a, b) => b - a)
      return { fg, expected, ratio: (hi + 0.05) / (lo + 0.05) }
    }, token)

  for (const dark of [false, true]) {
    const mode = dark ? "dark" : "light"
    await test(`${mode}: a held reason reads --muted-foreground and the alert --destructive, each clearing 4.5:1`, async () => {
      await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark)
      await settle()
      try {
        eq(await page.evaluate(() => document.documentElement.classList.contains("dark")), dark, "precondition: scheme applied")
        await rail("wz-held", "Size").click()
        await waitShown("wz-held", "Size")
        const reason = await contrast(wz("wz-held").locator(".wizard-reason"), "var(--muted-foreground)")
        const alert = await contrast(wz("wz-send").locator(".wizard-error"), "var(--destructive)")
        eq(reason.fg, reason.expected, "reason color")
        eq(alert.fg, alert.expected, "alert color")
        eq(reason.fg !== alert.fg, true, "counter-precondition: the two paint differently")
        eq(reason.ratio >= 4.5, true, `reason ${reason.ratio.toFixed(2)}:1`)
        eq(alert.ratio >= 4.5, true, `alert ${alert.ratio.toFixed(2)}:1`)
      } finally {
        await page.evaluate(() => document.documentElement.classList.remove("dark"))
        await settle()
      }
    })
  }
}

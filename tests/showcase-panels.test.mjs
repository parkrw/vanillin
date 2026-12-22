/*
 * The showcase panels have no docs-site route: they are built to mount inside
 * the console mock, which task 88 owns. They render from
 * site/showcase/panels/fixture.html, a page vite's dev server serves and the
 * production build ignores (it takes only the entries vite.config.js names).
 */

// Chromium takes the clipboard grants. WebKit knows neither permission, writes
// to the machine's own pasteboard and refuses readText to a script, so there
// an in-page stand-in holds what the kit wrote. Every later suite shares this
// page, so the stand-in is removed when this one ends.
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

async function suite({ page, baseUrl, test, eq, near }) {
  const FIXTURE = `${baseUrl}/showcase/panels/fixture.html`

  const dismissToasts = async () => {
    await page.evaluate(() => window.__toast?.dismiss())
    await page.waitForFunction(() => document.querySelectorAll(".toast").length === 0)
  }

  await page.goto(FIXTURE)
  await page.locator('[data-pg="panel-support"]').waitFor()

  // ── SupportPanel ──

  await test("support thread renders the seeded conversation", async () => {
    eq(await page.locator('[data-pg="support-message"]').count(), 5, "message count")
  })

  // Before the send test: sending clears the staged queue.
  await test("staged attachments can be removed and re-added", async () => {
    const files = page.locator('[data-pg="support-attachment"]')
    const before = await files.count()
    eq(before > 0, true, "starts with staged files")
    await page.locator('[aria-label="Remove health-check-config.yaml"]').click()
    eq(await files.count(), before - 1, "file removed")
    eq(await page.locator(".toast-title").first().textContent(), "Removed from draft", "remove toast")
    await dismissToasts()
    await page.locator('[aria-label="Attach file"]').click()
    eq(await files.count(), before, "file re-added")
    eq(await page.locator(".toast-title").first().textContent(), "Attached to draft", "attach toast")
    await dismissToasts()
  })

  await test("sending a draft appends it to the thread", async () => {
    const before = await page.locator('[data-pg="support-message"]').count()
    await page.locator('[data-pg="support-draft"]').fill("Watching through the deploy window.")
    await page.locator('[data-pg="support-send"]').click()
    const messages = page.locator('[data-pg="support-message"]')
    eq(await messages.count(), before + 1, "message appended")
    eq(
      (await messages.last().textContent()).includes("Watching through the deploy window."),
      true,
      "appended body"
    )
    eq(await page.locator('[data-pg="support-draft"]').inputValue(), "", "draft cleared")
    await dismissToasts()
  })

  await test("an empty draft is refused rather than appended", async () => {
    const before = await page.locator('[data-pg="support-message"]').count()
    await page.locator('[data-pg="support-draft"]').fill("   ")
    await page.locator('[data-pg="support-send"]').click()
    eq(await page.locator('[data-pg="support-message"]').count(), before, "nothing appended")
    eq(await page.locator(".toast-title").first().textContent(), "Nothing to send", "error toast")
    await page.locator('[data-pg="support-draft"]').fill("")
    await dismissToasts()
  })

  // ── Tickets table ──

  await test("tickets table renders a page of rows", async () => {
    const rows = page.locator('[data-pg="ticket-row"]')
    eq(await rows.count(), 6, "first page row count")
    eq((await rows.first().textContent()).includes("AC-4821"), true, "first ticket id")
    // The status cell pairs a dot with its own text, so the dot is decorative.
    eq(
      await page.locator('[data-pg="ticket-row"]').first().locator(".status-dot").count(),
      1,
      "status dot per row"
    )
  })

  await test("only the escalated ticket's dot rings", async () => {
    const rows = page.locator('[data-pg="ticket-row"]')
    eq(await rows.filter({ hasText: "Escalated" }).locator(".status-dot--ring").count(), 1, "escalated rings")
    eq(await rows.filter({ hasText: "Resolved" }).locator(".status-dot--ring").count(), 0, "resolved sits still")
    eq(await rows.locator(".status-dot--ring").count(), 1, "one ring on the page")
  })

  await test("a row action toasts", async () => {
    // Every row keeps its menu in the DOM, so scope to the one that is open.
    const reply = page.locator('[data-pg="ticket-action-reply"]:visible')
    await page.locator('[data-pg="ticket-actions"]').first().click()
    await reply.waitFor()
    await reply.click()
    await page.locator(".toast").first().waitFor()
    eq(await page.locator(".toast-title").first().textContent(), "Replying to AC-4821", "action toast")
    await dismissToasts()
  })

  await test("the tickets page: the arrows stop at each end and the count follows, with no size menu", async () => {
    const pager = page.locator('[data-pg="panel-support"] .data-table-pagination')
    const place = pager.locator(".data-table-page-size")
    const filter = page.locator('[aria-label="Filter tickets"]')
    const reads = async () => {
      const arrows = await pager.getByRole("button").evaluateAll((els) => els.map((el) => `${el.getAttribute("aria-label")} ${el.disabled ? "off" : "on"}`).join())
      const rows = await page.locator('[data-pg="ticket-row"]').count()
      return [await place.textContent(), await pager.locator(".data-table-selection-count").textContent(), arrows, rows].join(" | ")
    }
    const first = "1 / 2 · 6 rows | Showing 6 of 10 tickets | Previous page off,Next page on | 6"
    eq(await reads(), first, "the arrows are the only buttons")
    await pager.getByLabel("Next page").click()
    await place.filter({ hasText: "2 / 2" }).waitFor()
    eq(await reads(), "2 / 2 · 6 rows | Showing 4 of 10 tickets | Previous page on,Next page off | 4")
    await pager.getByLabel("Previous page").click()
    await place.filter({ hasText: "1 / 2" }).waitFor()
    eq(await reads(), first)

    await filter.fill("snapshot")
    await place.filter({ hasText: "1 / 1" }).waitFor()
    eq(await reads(), "1 / 1 · 6 rows | Showing 1 of 10 tickets | Previous page off,Next page off | 1", "one page")
    await filter.fill("no such ticket")
    await page.waitForFunction(() => !document.querySelector('[data-pg="ticket-row"]'))
    eq(await reads(), "1 / 1 · 6 rows | Showing 0 of 10 tickets | Previous page off,Next page off | 0", "no rows")
    await filter.fill("")
    await place.filter({ hasText: "1 / 2" }).waitFor()
  })

  await test("the tickets pager keeps one row, inside its card, at 390 and 1440", async () => {
    const viewport = page.viewportSize()
    try {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForFunction((w) => document.documentElement.getBoundingClientRect().width === w, width)
        const m = await page.locator('[data-pg="panel-support"] .data-table-pagination').evaluate((root) => {
          const box = (el) => el.getBoundingClientRect().toJSON()
          return {
            text: box(root.querySelector(".data-table-selection-count")),
            nav: box(root.querySelector(".data-table-page-nav")),
            root: box(root),
            card: box(root.closest(".card")),
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          }
        })
        eq(m.text.right <= m.nav.left, true, `${width}: the count ends (${m.text.right}) before the arrows start (${m.nav.left})`)
        near(m.text.top + m.text.height / 2, m.nav.top + m.nav.height / 2, 1, `${width}: one row`)
        near(m.root.height, m.nav.height, 1, `${width}: nothing wraps under the arrows`)
        eq(m.root.left >= m.card.left && m.nav.right <= m.card.right, true, `${width}: inside the card`)
        eq(m.sideways, 0, `${width}: no sideways scroll`)
      }
    } finally {
      await page.setViewportSize(viewport)
    }
  })

  await test("the tickets filter narrows the table", async () => {
    await page.locator('[aria-label="Filter tickets"]').fill("snapshot")
    const rows = page.locator('[data-pg="ticket-row"]')
    eq(await rows.count(), 1, "one match")
    eq((await rows.first().textContent()).includes("AC-4818"), true, "matched ticket")
    await page.locator('[aria-label="Filter tickets"]').fill("")
    eq(await rows.count(), 6, "filter cleared")
  })

  // ── ProfilePanel + OrganizationPanel ──

  await test("the two settings panels render five cards between them", async () => {
    for (const hook of ["profile", "preferences", "organization", "api", "contacts"]) {
      eq(await page.locator(`[data-pg="settings-${hook}"]`).count(), 1, `${hook} card`)
    }
    eq(
      (await page.locator('[data-pg="settings-profile"]').textContent()).includes("ops@acme.cloud"),
      true,
      "profile email"
    )
    eq(
      await page.locator('[data-pg="panel-profile"] [data-pg="settings-contacts"]').count(),
      0,
      "contacts belong to the organization panel"
    )
    eq(await page.locator('[data-pg="settings-contacts"] tbody tr').count(), 5, "one row per contact")
  })

  await test("the API key is a secret CopyField: masked, revealable, copies the real value", async () => {
    const field = page.locator('[data-pg="settings-key-value"]')
    const value = field.locator(".copy-field-value")
    const reveal = field.locator(".copy-field-reveal")
    eq(await field.getAttribute("data-secret"), "masked", "masked by default")
    eq(/^•+$/.test(await value.textContent()), true, "paints only dots")
    await reveal.click()
    eq(await value.textContent(), "ak_demo_0000000000000000000000", "revealed placeholder")
    await reveal.click()
    eq(await field.getAttribute("data-secret"), "masked", "hidden again")
    await field.locator(".copy-field-btn").click()
    eq(
      await page.evaluate(() => navigator.clipboard.readText()),
      "ak_demo_0000000000000000000000",
      "the clipboard gets the real key while the field paints dots"
    )
    await page.locator(".toast").first().waitFor()
    eq(await page.locator(".toast-title").first().textContent(), "API key copied", "onCopy toast")
    await dismissToasts()
  })

  await test("a preference switch toasts and does not persist", async () => {
    const toggle = page.locator("#ackp-notify-digest")
    eq(await toggle.getAttribute("aria-checked"), "false", "starts off")
    await toggle.click()
    eq(await toggle.getAttribute("aria-checked"), "true", "toggled on")
    eq(await page.locator(".toast-title").first().textContent(), "Weekly digest on", "switch toast")
    await dismissToasts()
    await page.reload()
    await page.locator('[data-pg="panel-profile"]').waitFor()
    eq(await page.locator("#ackp-notify-digest").getAttribute("aria-checked"), "false", "not persisted")
  })

  // ── StatusShowcase ──

  await test("every status widget exposes progressbar semantics", async () => {
    const widgets = page.locator('[data-pg="status-widget"]')
    const count = await widgets.count()
    eq(count, 8, "widget count")
    for (let i = 0; i < count; i++) {
      const meter = widgets.nth(i).locator('[role="progressbar"]')
      eq(await meter.count(), 1, `widget ${i} has one progressbar`)
      const now = Number(await meter.getAttribute("aria-valuenow"))
      eq(now >= 0 && now <= 100, true, `widget ${i} aria-valuenow in range`)
      eq(await meter.getAttribute("aria-valuemax"), "100", `widget ${i} aria-valuemax`)
    }
    eq(await page.locator('[data-kind="ring"] .ackp-ring').count(), 4, "rings drawn")
  })

  await test("widgets sweep at distinct durations", async () => {
    const durations = await page.locator('[data-pg="status-widget"]').evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).animationDuration)
    )
    eq(durations.length, 8, "one duration per widget")
    eq(new Set(durations).size > 1, true, `durations vary: ${durations.join(",")}`)
    eq(
      durations.every((value) => Number.parseFloat(value) > 0),
      true,
      "every widget animates"
    )
  })

  await test("the readout tracks the sweep", async () => {
    const readout = page.locator('[data-pg="status-readout"]').first()
    const first = await readout.textContent()
    await page.waitForFunction(
      (before) => document.querySelector('[data-pg="status-readout"]').textContent !== before,
      first
    )
    const later = await readout.textContent()
    eq(/^\d+%$/.test(later), true, `readout format: ${later}`)
    const meter = page.locator('[data-pg="status-widget"] [role="progressbar"]').first()
    eq(await meter.getAttribute("aria-valuetext"), later, "aria mirrors the readout")
  })

  await test("live dots breathe: org status, the open incident, every widget", async () => {
    eq(await page.locator(".ackp-org-foot .status-dot--ring").count(), 1, "org status rings")
    eq(await page.locator(".ackp-thread-title .status-dot--ring").count(), 1, "incident title rings")
    const dots = page.locator(".ackp-widget-dot.status-dot--ring")
    eq(await dots.count(), 8, "every widget dot rings")
    const loops = await dots.evaluateAll((els) => els.map((el) => `${el.dataset.status}:${getComputedStyle(el).animationName}`))
    const expected = (status) => (status === "error" ? "status-dot-alarm" : "status-dot-ring-pulse")
    eq(
      loops.every((l) => l === `${l.split(":")[0]}:${expected(l.split(":")[0])}`),
      true,
      `widget dots breathe, the error one on the alarm beat: ${loops.join(",")}`,
    )
    eq(loops.some((l) => l.startsWith("error:")), true, "precondition: one widget is an error")
  })

  await test("reduced motion parks the sweep on a static value", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.reload()
    await page.locator('[data-pg="panel-status"]').waitFor()
    const widget = page.locator('[data-pg="status-widget"]').first()
    eq(await widget.evaluate((node) => getComputedStyle(node).animationName), "none", "loop stopped")
    const dot = widget.locator(".status-dot--ring")
    eq(await dot.evaluate((node) => getComputedStyle(node).animationName), "none", "ring loop stopped")
    eq(await dot.evaluate((node) => getComputedStyle(node).boxShadow !== "none"), true, "static halo stays")
    const readout = widget.locator('[data-pg="status-readout"]')
    await page.waitForFunction(
      () => document.querySelector('[data-pg="status-readout"]').textContent !== "0%"
    )
    const parked = await readout.textContent()
    eq(/^\d+%$/.test(parked), true, `parked readout: ${parked}`)
    await page.waitForTimeout(150)
    eq(await readout.textContent(), parked, "value holds still")
    await page.emulateMedia({ reducedMotion: null })
  })

  await test("no CloudKey branding survives in the panels", async () => {
    await page.reload()
    await page.locator('[data-pg="panel-support"]').waitFor()
    const text = await page.locator("body").textContent()
    eq(/cloudkey/i.test(text), false, "no CloudKey wording")
  })
}

import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await openRoute(page, baseUrl, "confirm")

  const dialog = page.locator("dialog.confirm")
  const opened = () => page.waitForSelector('dialog.confirm[data-state="open"]')
  const closed = () => page.waitForSelector("dialog.confirm", { state: "detached" })
  const answer = (pg) => page.locator(`[data-pg="${pg}-answer"]`).textContent()
  const waitAnswer = (pg, text) =>
    page
      .waitForFunction(([pg, text]) => document.querySelector(`[data-pg="${pg}-answer"]`)?.textContent === text, [pg, text])
      .catch(() => {})
  const ask = async (pg, label) => {
    await page.locator(`[data-pg="${pg}"] > button:has-text("${label}")`).click()
    await opened()
  }
  const button = (name) => dialog.getByRole("button", { name, exact: true })
  const field = () => dialog.locator("input")
  const focusedText = async () => {
    await page.waitForFunction(() => document.activeElement?.closest("dialog.confirm")).catch(() => {})
    return page.evaluate(() => document.activeElement?.textContent.trim() ?? null)
  }
  const labelled = (label) => dialog.getByLabel(label, { exact: true }).evaluate((el) => el === el.closest("dialog").querySelector("input"))
  const pressEnter = (init) =>
    field().evaluate((el, init) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }))
    }, init)

  await test("nothing is shown until something asks", async () => {
    eq(await dialog.count(), 0, "no dialog")
    eq(await answer("cf-confirm"), "answer: none")
  })

  await test("confirm is an alertdialog named by its title, and Confirm resolves true", async () => {
    await ask("cf-confirm", "Archive project")
    eq(await dialog.getAttribute("role"), "alertdialog")
    eq(await focusedText(), "Cancel", "opens on the least destructive button")
    eq(await dialog.evaluate((el) => document.getElementById(el.getAttribute("aria-labelledby"))?.textContent), "Archive this project?")
    await button("Confirm").click()
    await closed()
    await waitAnswer("cf-confirm", "answer: true")
    eq(await answer("cf-confirm"), "answer: true")
  })

  await test("the message keeps its line breaks", async () => {
    await ask("cf-confirm", "Archive project")
    const lines = await dialog.locator(".confirm-message").evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return { whiteSpace: getComputedStyle(el).whiteSpace, tops: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, text: el.textContent }
    })
    eq(lines.text.includes("\n\n"), true, "precondition: the message holds a blank line")
    eq(lines.whiteSpace, "pre-line")
    eq(lines.tops >= 2, true, `painted on ${lines.tops} lines`)
    await button("Cancel").click()
    await closed()
  })

  for (const [how, leave] of [
    ["Cancel", () => button("Cancel").click()],
    ["Escape", () => page.keyboard.press("Escape")],
    ["an outside click", () => page.mouse.click(5, 5)],
  ]) {
    await test(`${how} resolves false`, async () => {
      await ask("cf-confirm", "Archive project")
      await button("Confirm").click()
      await closed()
      await waitAnswer("cf-confirm", "answer: true")
      eq(await answer("cf-confirm"), "answer: true", "precondition: the last answer was true")
      await ask("cf-confirm", "Archive project")
      await leave()
      await closed()
      await waitAnswer("cf-confirm", "answer: false")
      eq(await answer("cf-confirm"), "answer: false")
    })
  }

  await test("a second ask settles the first as false and stays open for its own answer", async () => {
    await ask("cf-confirm", "Archive project")
    await page.locator('[data-pg="cf-confirm"] > button').evaluate((el) => el.click())
    await waitAnswer("cf-confirm", "answer: false")
    eq(await answer("cf-confirm"), "answer: false", "the first ask settled")
    eq(await dialog.getAttribute("data-state"), "open", "the second ask is showing")
    await button("Confirm").click()
    await closed()
    await waitAnswer("cf-confirm", "answer: true")
    eq(await answer("cf-confirm"), "answer: true")
  })

  await test("an ask during the closing animation reopens and answers once", async () => {
    await ask("cf-confirm", "Archive project")
    await button("Confirm").click()
    const state = await page.evaluate(() => {
      const el = document.querySelector("dialog.confirm")
      const closing = el?.dataset.state
      document.querySelector('[data-pg="cf-confirm"] > button').click()
      return closing
    })
    eq(state, "closed", "precondition: asked again while the dialog was still closing")
    await waitAnswer("cf-confirm", "answer: true")
    eq(await answer("cf-confirm"), "answer: true", "the first ask answered true")
    await opened()
    await page.keyboard.press("Escape")
    await closed()
    await waitAnswer("cf-confirm", "answer: false")
    eq(await answer("cf-confirm"), "answer: false", "the second ask answered false")
  })

  for (const [how, leave] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["Confirm", () => button("Confirm").click()],
  ]) {
    await test(`${how} returns focus to the opener when opening left focus on <body>`, async () => {
      const opener = page.locator('[data-pg="cf-confirm"] > button')
      const start = await opener.evaluate((el) => {
        document.activeElement?.blur()
        const bodyHeld = document.activeElement === document.body
        el.click()
        return { bodyHeld, focused: document.activeElement === el }
      })
      await opened()
      eq(start.bodyHeld, true, "precondition: <body> held focus as it opened")
      eq(start.focused, false, "precondition: the click did not focus the opener")
      await leave()
      await closed()
      await page.waitForFunction(() => document.activeElement !== document.body).catch(() => {})
      eq(await page.evaluate(() => document.activeElement?.textContent.trim() ?? null), "Archive project")
    })
  }

  await test("a typed confirmation holds a destructive button until the text matches", async () => {
    await ask("cf-typed", "Delete account")
    const go = button("Delete account")
    eq(await field().evaluate((el) => document.activeElement === el), true, "the field takes focus")
    eq(await labelled("Type ann@example.com to confirm"), true, "the default typed label names the field")
    eq(await go.isDisabled(), true, "empty")
    await field().fill("ann@example.co")
    eq(await go.isDisabled(), true, "near miss")
    await field().fill("  ann@example.com ")
    eq(await go.isDisabled(), false, "trimmed match")
    const paint = await go.evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--destructive)"
      el.append(probe)
      const token = getComputedStyle(probe).color
      probe.remove()
      return { token, background: getComputedStyle(el).backgroundColor }
    })
    eq(paint.background, paint.token, "painted with --destructive")
    await go.click()
    await closed()
    await waitAnswer("cf-typed", "answer: true")
    eq(await answer("cf-typed"), "answer: true")
  })

  await test("Enter in a typed confirmation neither confirms nor submits the form around it", async () => {
    await ask("cf-typed", "Delete account")
    eq(await field().inputValue(), "", "a second ask starts with an empty field")
    await field().fill("ann@example.com")
    eq(await page.locator('[data-pg="cf-typed"] dialog').count(), 1, "precondition: the dialog sits inside the form")
    await field().press("Enter")
    await page.waitForTimeout(100)
    eq(await dialog.getAttribute("data-state"), "open", "still open")
    eq(await page.locator('[data-pg="cf-typed-submits"]').textContent(), "submitted 0")
    await page.keyboard.press("Escape")
    await closed()
    await waitAnswer("cf-typed", "answer: false")
    eq(await answer("cf-typed"), "answer: false")
  })

  await test("a required prompt holds its button, caps its length and says why under the field", async () => {
    await ask("cf-prompt", "Refund order")
    const go = button("Confirm")
    eq(await labelled("Reason"), true, "the label names the field")
    eq(await field().getAttribute("maxlength"), "200")
    eq(await go.isDisabled(), true, "empty")
    await field().fill("   ")
    eq(await go.isDisabled(), true, "blank")
    await field().fill("42")
    eq(await go.isDisabled(), true, "refused by validate")
    const described = await field().evaluate((el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent)
    eq(described, "Write a reason, not a number")
    eq(await field().getAttribute("aria-invalid"), "true")
    await field().fill("  card expired  ")
    eq(await dialog.locator(".confirm-error").count(), 0, "message gone")
    eq(await go.isDisabled(), false, "ready")
    await pressEnter({})
    await page.waitForTimeout(100)
    eq(await dialog.getAttribute("data-state"), "open", "Enter in a danger prompt answers nothing")
    await go.click()
    await closed()
    await waitAnswer("cf-prompt", 'answer: "card expired"')
    eq(await answer("cf-prompt"), 'answer: "card expired"')
  })

  await test("a dismissed prompt resolves null", async () => {
    await ask("cf-prompt", "Refund order")
    await field().fill("typed then thought better")
    await button("Cancel").click()
    await closed()
    await waitAnswer("cf-prompt", "answer: null")
    eq(await answer("cf-prompt"), "answer: null")
  })

  await test("a prompt starts from its value, takes any length and answers on Enter except mid-composition", async () => {
    const opener = page.locator('[data-pg="cf-rename"] > button')
    eq(await opener.textContent(), "Rename web-01", "precondition")
    await ask("cf-rename", "Rename")
    eq(await labelled("Name"), true, "the label names the field")
    eq(await field().inputValue(), "web-01")
    eq(await field().getAttribute("maxlength"), null)
    await field().fill(" チーム ")
    await pressEnter({ isComposing: true })
    await pressEnter({ keyCode: 229 })
    await page.waitForTimeout(100)
    eq(await dialog.getAttribute("data-state"), "open", "composition Enters answer nothing")
    await pressEnter({})
    await closed()
    eq(await opener.textContent(), "Rename チーム")
  })

  await test("an optional prompt answered blank resolves the empty string, not null", async () => {
    await ask("cf-rename", "Rename")
    await field().fill("   ")
    eq(await button("Rename").isDisabled(), false, "precondition: blank is allowed")
    await button("Rename").click()
    await closed()
    await waitAnswer("cf-rename", 'answer: ""')
    eq(await answer("cf-rename"), 'answer: ""')
  })

  await test("leaving a clean form asks nothing; an edited one asks, and Keep editing stays", async () => {
    const left = page.locator('[data-pg="cf-guard-left"]')
    eq(await left.textContent(), "left 0", "precondition")
    await page.locator('[data-pg="cf-guard"] > button').click()
    await page.waitForFunction(() => document.querySelector('[data-pg="cf-guard-left"]')?.textContent === "left 1").catch(() => {})
    eq(await left.textContent(), "left 1", "clean form left")
    eq(await dialog.count(), 0, "nothing asked")
    await page.locator('[data-pg="cf-guard"] > input').fill("draft")
    await ask("cf-guard", "Close editor")
    eq(await dialog.evaluate((el) => document.getElementById(el.getAttribute("aria-labelledby"))?.textContent), "Discard your changes?")
    eq(await dialog.locator(".confirm-message").textContent(), "The note you typed is lost.")
    eq(await focusedText(), "Keep editing", "opens on Keep editing, not Discard")
    await button("Keep editing").click()
    await closed()
    eq(await left.textContent(), "left 1", "stayed")
    await ask("cf-guard", "Close editor")
    await button("Discard").click()
    await closed()
    await page.waitForFunction(() => document.querySelector('[data-pg="cf-guard-left"]')?.textContent === "left 2").catch(() => {})
    eq(await left.textContent(), "left 2", "left")
  })

  await test("the footer mirrors in RTL", async () => {
    const order = async (pg, label) => {
      await ask(pg, label)
      const out = await dialog.evaluate((el) => {
        const [cancel, go] = [...el.querySelectorAll(".dialog-footer button")].map((b) => b.getBoundingClientRect())
        return { dir: getComputedStyle(el).direction, row: getComputedStyle(el.querySelector(".dialog-footer")).flexDirection, confirmFirst: go.right <= cancel.left }
      })
      await page.keyboard.press("Escape")
      await closed()
      return out
    }
    const ltr = await order("cf-confirm", "Archive project")
    eq(ltr.dir, "ltr", "precondition")
    eq(ltr.row, "row", "precondition: the footer lays out as a row")
    eq(ltr.confirmFirst, false, "LTR: Confirm sits right of Cancel")
    const rtl = await order("cf-rtl", "Archive project")
    eq(rtl.dir, "rtl")
    eq(rtl.confirmFirst, true, "RTL: Confirm sits left of Cancel")
  })

  await test("typedLabel replaces the typed field's label", async () => {
    const label = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useConfirm } = await import(url)
      let askFn
      function Owner() {
        const [ask, dialog] = useConfirm()
        askFn = ask
        return dialog
      }
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "confirm-label-" })
      root.render(h(Owner))
      await new Promise((resolve) => setTimeout(resolve, 60))
      askFn({ title: "Drop table?", typed: "orders", typedLabel: "Table name" })
      await new Promise((resolve) => setTimeout(resolve, 60))
      const input = host.querySelector("dialog input")
      const text = input ? [...input.labels].map((l) => l.textContent).join() : null
      root.unmount()
      host.remove()
      return text
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/confirm/confirm.jsx`)
    eq(label, "Table name")
  })

  await test("an unanswered ask settles when its owner unmounts", async () => {
    const result = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useConfirm, usePrompt } = await import(url)
      const tick = () => new Promise((resolve) => setTimeout(resolve, 60))
      const probe = async (useAsk) => {
        let askFn
        function Owner() {
          const [ask, dialog] = useAsk()
          askFn = ask
          return dialog
        }
        const host = document.createElement("div")
        document.body.appendChild(host)
        const root = createRoot(host, { identifierPrefix: "confirm-probe-" })
        root.render(h(Owner))
        await tick()
        let settled = "pending"
        askFn({ title: "Probe", label: "Probe" }).then((value) => (settled = value))
        await tick()
        const shown = host.querySelector("dialog")?.open ?? false
        root.unmount()
        host.remove()
        await tick()
        return { shown, settled }
      }
      return { confirm: await probe(useConfirm), prompt: await probe(usePrompt) }
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/confirm/confirm.jsx`)
    eq(result.confirm.shown, true, "precondition: the confirm was showing")
    eq(result.confirm.settled, false, "confirm settles false")
    eq(result.prompt.shown, true, "precondition: the prompt was showing")
    eq(result.prompt.settled, null, "prompt settles null")
  })
}

export default async function run({ page, baseUrl, test, eq }) {
  await page.goto(`${baseUrl}/#alert-dialog`)

  const trigger = page.locator('button:has-text("Delete account")')
  const dialog = page.locator(".alert-dialog")

  // Safari does not focus a clicked button, so the dialog opens while <body>
  // holds focus. element.click() opens it the same way in Chrome.
  const clickWithBodyFocused = (button) =>
    button.evaluate((el) => {
      document.activeElement?.blur()
      const bodyHeld = document.activeElement === document.body
      let focused = false
      const onFocus = () => { focused = true }
      el.addEventListener("focus", onFocus)
      el.click()
      el.removeEventListener("focus", onFocus)
      return { bodyHeld, focused }
    })
  const focusNow = () =>
    page.evaluate(() => ({
      onBody: document.activeElement === document.body,
      text: document.activeElement?.textContent.trim() ?? null,
    }))

  await test("opens with alertdialog role and no X button", async () => {
    await trigger.click()
    await page.waitForSelector('.alert-dialog[data-state="open"]')
    eq(await dialog.getAttribute("role"), "alertdialog")
    eq(await dialog.evaluate((el) => el.matches(":modal")), true, "modal")
    eq(await dialog.locator(".dialog-close").count(), 0, "no X")
  })

  await test("title and description are wired via aria", async () => {
    const [title, description] = await dialog.evaluate((el) => [
      document.getElementById(el.getAttribute("aria-labelledby"))?.textContent,
      document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    ])
    eq(title, "Are you absolutely sure?", "labelledby")
    eq(
      description,
      "This action cannot be undone. This will permanently delete your account.",
      "describedby"
    )
  })

  await test("backdrop click does not close", async () => {
    await page.mouse.click(5, 5)
    await page.waitForTimeout(100)
    eq(await dialog.getAttribute("data-state"), "open")
  })

  await test("Escape closes", async () => {
    await page.keyboard.press("Escape")
    await page.waitForSelector(".alert-dialog", { state: "detached" })
  })

  await test("Cancel closes", async () => {
    await trigger.click()
    await page.waitForSelector('.alert-dialog[data-state="open"]')
    await dialog.locator('button:has-text("Cancel")').click()
    await page.waitForSelector(".alert-dialog", { state: "detached" })
  })

  await test("Action closes", async () => {
    await trigger.click()
    await page.waitForSelector('.alert-dialog[data-state="open"]')
    await dialog.locator('button:has-text("Continue")').click()
    await page.waitForSelector(".alert-dialog", { state: "detached" })
  })

  for (const [how, close] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["Cancel", () => dialog.locator('button:has-text("Cancel")').click()],
  ]) {
    await test(`${how} returns focus to the trigger when opening left focus on <body>`, async () => {
      const opened = await clickWithBodyFocused(trigger)
      await page.waitForSelector('.alert-dialog[data-state="open"]')
      eq(opened.bodyHeld, true, "precondition: <body> held focus as it opened")
      eq(opened.focused, false, "precondition: the click did not focus the trigger")
      await close()
      await page.waitForSelector(".alert-dialog", { state: "detached" })
      // Focus returns in an effect cleanup, which can run a task after the overlay leaves the page.
      await page.waitForFunction(() => document.activeElement !== document.body).catch(() => {})
      const after = await focusNow()
      eq(after.onBody, false, "focus did not drop to <body>")
      eq(after.text, "Delete account", "focus returned to the trigger")
    })
  }

  await test("Cancel and Action inside a form do not submit it; its submit button does", async () => {
    const form = page.locator('[data-pg="ad-form"]')
    const formDialog = form.locator(".alert-dialog")
    const saves = form.locator('[data-pg="ad-saves"]')
    eq(await saves.textContent(), "saved 0 times", "precondition: no saves yet")
    for (const label of ["Keep editing", "Discard"]) {
      await form.locator('button:has-text("Discard changes")').click()
      await page.waitForSelector('[data-pg="ad-form"] .alert-dialog[data-state="open"]')
      eq(await formDialog.evaluate((el) => el.closest("form") !== null), true, `precondition: the dialog sits inside the form (${label})`)
      await formDialog.locator(`button:has-text("${label}")`).click()
      await page.waitForSelector('[data-pg="ad-form"] .alert-dialog', { state: "detached" })
      eq(await saves.textContent(), "saved 0 times", `${label} did not submit`)
    }
    await form.locator('button:has-text("Save")').click()
    await page.waitForFunction(() => document.querySelector('[data-pg="ad-saves"]')?.textContent === "saved once").catch(() => {})
    eq(await saves.textContent(), "saved once", "the form still submits")
  })

  for (const [slug, selectors] of [
    ["copy-field", [".copy-field-btn", ".copy-field-reveal"]],
    ["data-table", [".data-table-sort-btn", ".data-table-group-toggle", ".data-table-facet-trigger", ".data-table-page-nav button"]],
    ["attachment", [".attachment-action", ".attachment-trigger"]],
    ["input-group", [".input-group-btn"]],
  ]) {
    await test(`${slug}: kit buttons are type="button", so they cannot submit an enclosing form`, async () => {
      await page.goto(`${baseUrl}/#${slug}`)
      await page.waitForSelector(selectors[0])
      for (const selector of selectors) {
        const types = await page.locator(selector).evaluateAll((els) => els.map((el) => el.type))
        eq(types.length > 0, true, `precondition: the ${slug} page renders ${selector}`)
        eq(types.filter((type) => type !== "button").join(","), "", `${selector} types other than button`)
      }
    })
  }
}

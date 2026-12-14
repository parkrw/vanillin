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
}

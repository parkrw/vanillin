export default async function run({ page, baseUrl, test, eq }) {
  await page.goto(`${baseUrl}/#avatar`)
  const row = page.locator('[data-pg="avatar-swap"]')
  await row.waitFor()
  const toggle = row.locator('[data-pg="avatar-swap-toggle"]')
  const readState = (el) => {
    const img = el.querySelector(".avatar-image")
    if (!img) return "fallback"
    return img.complete && img.naturalWidth > 0 ? "loaded" : "pending"
  }
  const settle = async (want) => {
    const deadline = Date.now() + 5000
    let state = await row.evaluate(readState)
    while (state !== want && Date.now() < deadline) {
      await page.waitForTimeout(50)
      state = await row.evaluate(readState)
    }
    return state
  }

  await test("a working src shows after an earlier src failed to load", async () => {
    eq(await settle("fallback"), "fallback", "precondition: the broken src leaves the initials")
    eq(await row.locator(".avatar-fallback").textContent(), "CN")

    await toggle.click()
    eq(await settle("loaded"), "loaded", "the new src renders an image that loaded")
  })

  await test("switching back to the failed src shows the initials again", async () => {
    await toggle.click()
    eq(await settle("fallback"), "fallback")
  })
}

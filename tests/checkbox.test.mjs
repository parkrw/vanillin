import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#checkbox`)
  await page.waitForSelector(".checkbox")

  const terms = page.locator("#terms")

  await test("initial state: unchecked", async () => {
    eq(await terms.getAttribute("role"), "checkbox")
    eq(await terms.getAttribute("aria-checked"), "false")
    eq(await terms.getAttribute("data-state"), "unchecked")
  })

  await test("click toggles checked", async () => {
    eq(await terms.getAttribute("data-state"), "unchecked")
    await terms.click()
    eq(await terms.getAttribute("aria-checked"), "true")
    eq(await terms.getAttribute("data-state"), "checked")
    await terms.click()
    eq(await terms.getAttribute("aria-checked"), "false")
    eq(await terms.getAttribute("data-state"), "unchecked")
  })

  await test("defaultChecked starts checked", async () => {
    const checked = page.locator('[aria-label="Checked by default"]')
    eq(await checked.getAttribute("aria-checked"), "true")
    eq(await checked.getAttribute("data-state"), "checked")
  })

  await test("disabled checkbox cannot be clicked", async () => {
    const disabled = page.locator('[aria-label="Disabled"]')
    eq(await disabled.isDisabled(), true)
    eq(await disabled.getAttribute("data-state"), "unchecked")
  })

  await test("disabled + checked", async () => {
    const dc = page.locator('[aria-label="Disabled checked"]')
    eq(await dc.isDisabled(), true)
    eq(await dc.getAttribute("data-state"), "checked")
  })

  await test("controlled mode syncs label", async () => {
    const cb = page.locator("#newsletter")
    const label = page.locator('label[for="newsletter"]')
    eq(await cb.getAttribute("data-state"), "checked")
    eq((await label.textContent()).includes("yes"), true)
    await cb.click()
    eq(await cb.getAttribute("data-state"), "unchecked")
    eq((await label.textContent()).includes("no"), true)
    await cb.click()
    eq(await cb.getAttribute("data-state"), "checked")
  })

  await test("aria-invalid is forwarded", async () => {
    const invalid = page.locator('[aria-label="Invalid"]')
    eq(await invalid.getAttribute("aria-invalid"), "true")
  })

  await openRoute(page, baseUrl, "checkbox")
  const mount = mounter({ page, repoRoot })

  await test("a named checkbox submits with its form only while checked and enabled", async () => {
    await mount(["ui/checkbox/checkbox.jsx"], ({ h, kit }) => () =>
      h("div", null,
        h("form", { id: "sent" },
          h(kit.Checkbox, { id: "terms", name: "terms" }),
          h(kit.Checkbox, { name: "news", value: "weekly", defaultChecked: true }),
          h(kit.Checkbox, { name: "blank", value: "", defaultChecked: true }),
          h(kit.Checkbox, { id: "held", name: "held", checked: false }),
          h(kit.Checkbox, { name: "mixed", checked: "indeterminate" }),
          h(kit.Checkbox, { name: "off", defaultChecked: true, disabled: true }),
          h("fieldset", { disabled: true }, h(kit.Checkbox, { name: "fenced", defaultChecked: true })),
          h(kit.Checkbox, { defaultChecked: true })),
        h(kit.Checkbox, { name: "outside", form: "sent", defaultChecked: true })),
    async ({ at }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      eq(await sent(), '[["news","weekly"],["blank",""],["outside","on"]]')
      await at("#held").click()
      await at("#terms").click()
      eq(await sent(), '[["terms","on"],["news","weekly"],["blank",""],["outside","on"]]', "checked")
      await at("#terms").click()
      eq(await sent(), '[["news","weekly"],["blank",""],["outside","on"]]', "unchecked again")
    })
  })

  await test("a form reset returns an uncontrolled checkbox to its default, unless it is canceled or the value is owned", async () => {
    await mount(["ui/checkbox/checkbox.jsx"], ({ React, h, kit, probe }) => () => {
      const [owned, setOwned] = React.useState(false)
      probe.cancel = true
      return h("div", null,
        h("form", { id: "sent", onReset: (event) => probe.cancel && event.preventDefault() },
          h(kit.Checkbox, { id: "terms", name: "terms" }),
          h(kit.Checkbox, { id: "news", name: "news", defaultChecked: true }),
          h(kit.Checkbox, { id: "owned", name: "owned", checked: owned, onCheckedChange: setOwned }),
          h("button", { type: "reset" }, "Reset")),
        h(kit.Checkbox, { id: "outside", name: "outside", form: "sent" }))
    }, async ({ at }) => {
      const sent = () => at("form").evaluate((form) => JSON.stringify([...new FormData(form)]))
      for (const id of ["terms", "news", "owned", "outside"]) await at(`#${id}`).press("Space")
      eq(await sent(), '[["terms","on"],["owned","on"],["outside","on"]]', "precondition: every control moved")
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["terms","on"],["owned","on"],["outside","on"]]', "a canceled reset changes nothing")
      await page.evaluate(() => (window.__probe.cancel = false))
      await at("[type=reset]").click()
      await page.waitForTimeout(80)
      eq(await sent(), '[["news","on"],["owned","on"]]', "defaults return; an owned value stays its owner's")
      eq(await at("#terms").getAttribute("aria-checked"), "false", "the control shows it too")
    })
  })
}

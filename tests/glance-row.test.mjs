import { openRoute } from "./route.mjs"

const KEY = "vanillin-demo:glance"

export default async function run({ page, baseUrl, test, eq, near }) {
  await openRoute(page, baseUrl, "glance-row")
  const clear = () => page.evaluate((key) => localStorage.removeItem(key), KEY)
  const reopen = async () => {
    await page.reload()
    await openRoute(page, baseUrl, "glance-row")
  }
  await clear()
  await reopen()

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const tab = (id, name) => pg(id).getByRole("tab", { name, exact: true })
  const selected = (id) => pg(id).locator('[role="tab"][aria-selected="true"]').textContent()
  const show = async (id, name) => {
    await tab(id, name).click()
    await page.waitForFunction(
      ([id, name]) => document.querySelector(`[data-pg="${id}"] [aria-selected="true"]`)?.textContent === name,
      [id, name],
    )
  }
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))))
  const heightOf = (id, part) => pg(id).locator(part).evaluate((el) => el.getBoundingClientRect().height)
  const resize = async (id, width) => {
    await pg(id).evaluate((el, width) => {
      el.style.inlineSize = width
      el.style.flexShrink = "0"
    }, width)
    await frames()
  }
  const json = JSON.stringify

  try {
    await test("the first view opens under tabs named by the label", async () => {
      eq(await pg("gr-default").getByRole("tablist", { name: "Overview" }).count(), 1)
      eq(await selected("gr-default"), "Usage")
      eq(await pg("gr-default").getByRole("tabpanel").getByText("vCPU").count(), 1)
      eq(await pg("gr-default").locator(".glance-row-tools").count(), 0)
    })

    await test("a chosen view is stored and opens after a reload; an unknown one opens the first", async () => {
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), null, "precondition: nothing stored")
      await show("gr-default", "Spend")
      eq(await page.evaluate((key) => localStorage.getItem(key), KEY), "spend")
      await reopen()
      eq(await selected("gr-default"), "Spend")
      await page.evaluate((key) => localStorage.setItem(key, "gone"), KEY)
      await reopen()
      eq(await selected("gr-default"), "Usage")
      await clear()
    })

    await test("arrow keys switch views", async () => {
      await tab("gr-default", "Usage").focus()
      await page.keyboard.press("ArrowRight")
      eq(await selected("gr-default"), "Spend")
      await page.keyboard.press("ArrowLeft")
      eq(await selected("gr-default"), "Usage")
    })

    await test("a controlled row follows its value and stores nothing", async () => {
      const stored = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))
      const was = await stored()
      eq(await selected("gr-controlled"), "Spend")
      await pg("gr-show-usage").click()
      eq(await selected("gr-controlled"), "Usage")
      await show("gr-controlled", "Spend")
      eq(await stored(), was)
    })

    const ranges = () =>
      pg("gr-ranged").getByRole("group", { name: "Range" }).getByRole("button").evaluateAll((els) =>
        els.map((el) => `${el.textContent}${el.disabled ? " off" : ""}${el.getAttribute("aria-pressed") === "true" ? " on" : ""}`),
      )
    const drawn = () => pg("gr-ranged").getByRole("tabpanel").textContent()

    await test("a view draws the range picked, else the nearest wider one, else its widest", async () => {
      eq(await drawn(), "Traffic over 1h")
      eq(json(await ranges()), json(["1h on", "1d", "7d", "30d off"]))
      await show("gr-ranged", "Cost")
      eq(await drawn(), "Cost over 7d")
      eq(json(await ranges()), json(["1h off", "1d off", "7d on", "30d"]))
      await show("gr-ranged", "Traffic")
      eq(await drawn(), "Traffic over 1h", "the pick returns")
      await show("gr-ranged", "Cost")
      await pg("gr-ranged").getByRole("button", { name: "30d" }).click()
      eq(await drawn(), "Cost over 30d")
      await show("gr-ranged", "Traffic")
      eq(await drawn(), "Traffic over 7d")
    })

    await test("a view with no ranges disables them all and keeps the pick pressed", async () => {
      await show("gr-ranged", "Owners")
      eq(json(await ranges()), json(["1h off", "1d off", "7d off", "30d off on"]))
    })

    await test("a range's tooltip gives its full name", async () => {
      await show("gr-ranged", "Traffic")
      await pg("gr-ranged").getByRole("button", { name: "1d" }).focus()
      eq(await pg("gr-ranged").locator(".tooltip:popover-open").textContent(), "1 day")
      await page.evaluate(() => document.activeElement.blur())
    })

    await test("the tab line holds the shown view's tools and actions, then the row's", async () => {
      const line = () =>
        pg("gr-tables").locator(".glance-row-tools").evaluate((el) =>
          [...el.querySelectorAll("input, button")].map((c) => c.getAttribute("aria-label") ?? c.textContent),
        )
      eq(await selected("gr-tables"), "Disks", "defaultValue")
      eq(json(await line()), json(["Search disks", "Export"]))
      await show("gr-tables", "Machines")
      await pg("gr-tables").getByLabel("Search machines").waitFor()
      eq(json(await line()), json(["Search machines", "New machine", "Export"]))
      eq(await pg("gr-tables").locator(".glance-row-body input").count(), 0)
    })

    await test("the row keeps its tallest height across a filter and a shorter view, until its width changes", async () => {
      await resize("gr-tables", "700px")
      await show("gr-tables", "Machines")
      await frames()
      const tall = await heightOf("gr-tables", ".glance-row-view")
      await pg("gr-tables").getByLabel("Search machines").fill("db-01")
      await frames()
      eq((await heightOf("gr-tables", ".glance-row-body")) < tall - 50, true, "precondition: the content shrank")
      near(await heightOf("gr-tables", ".glance-row-view"), tall, 1)
      await show("gr-tables", "Disks")
      await frames()
      near(await heightOf("gr-tables", ".glance-row-view"), tall, 1)
      await resize("gr-tables", "720px")
      const own = await heightOf("gr-tables", ".glance-row-body")
      eq(own < tall - 50, true)
      near(await heightOf("gr-tables", ".glance-row-view"), own, 1)
    })

    await test("a narrow row takes the height of the view it shows", async () => {
      await resize("gr-tables", "400px")
      await show("gr-tables", "Machines")
      await frames()
      const tall = await heightOf("gr-tables", ".glance-row-view")
      await show("gr-tables", "Disks")
      await frames()
      eq((await heightOf("gr-tables", ".glance-row-view")) < tall - 50, true)
    })

    await test("from 64rem a view's cards are at least the row's height; below it they keep their own", async () => {
      const card = () => pg("gr-default").locator(".card").first().evaluate((el) => el.getBoundingClientRect().height)
      await resize("gr-default", "63rem")
      eq((await card()) < 280, true, "counter-precondition")
      await resize("gr-default", "64rem")
      near(await card(), 290, 1)
    })

    await test("one view draws no tabs and keeps its tools and actions", async () => {
      eq(await pg("gr-one").getByRole("tablist").count(), 0)
      eq(await pg("gr-one").getByRole("tabpanel").count(), 0)
      eq(await pg("gr-one").locator(".glance-row-tools input, .glance-row-tools button").count(), 2)
      eq(await pg("gr-one").locator("tbody tr").count(), 6)
    })

    await test("the tools end the line in both directions", async () => {
      const gaps = (id) =>
        pg(id).evaluate((el) => {
          const row = el.getBoundingClientRect()
          const tools = el.querySelector(".glance-row-tools").getBoundingClientRect()
          return { left: tools.left - row.left, right: row.right - tools.right }
        })
      const ltr = await gaps("gr-ranged")
      near(ltr.right, 0, 1)
      eq(ltr.left > 50, true)
      const rtl = await gaps("gr-rtl")
      near(rtl.left, 0, 1)
    })
  } finally {
    await clear()
  }
}

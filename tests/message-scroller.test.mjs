import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

const settle = (page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )

export default async function run({ page, baseUrl, test, eq, near, repoRoot }) {
  await page.goto(`${baseUrl}/#message-scroller`)
  await page.waitForSelector(".message-scroller")

  const frame = page.locator(".message-scroller")
  const viewport = page.locator(".message-scroller-viewport")
  const append = page.locator('button[aria-label="Append message"]')
  const distanceFromEnd = () =>
    viewport.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)

  await test("starts pinned to the live edge", async () => {
    eq((await distanceFromEnd()) < 2, true, "at bottom")
    eq(await frame.getAttribute("data-state"), "following")
  })

  await test("appending while at end keeps view pinned", async () => {
    await append.click()
    await page.waitForFunction(() => {
      const el = document.querySelector(".message-scroller-viewport")
      return el.scrollHeight - el.scrollTop - el.clientHeight < 2
    })
    eq(await frame.getAttribute("data-state"), "following")
  })

  await test("wheel-up releases follow", async () => {
    await viewport.hover()
    const landing = Math.max(0, (await viewport.evaluate((el) => el.scrollTop)) - 300)
    await page.mouse.wheel(0, -300)
    // The wheel listener flips the state at once; the scroll lands later. On
    // WebKit it is a smooth scroll of about 200ms, so leaving the end is not
    // landing: the next test read scrollTop mid-glide on CI. Wait for the
    // whole 300px, which Chrome and both WebKits move.
    await page.waitForFunction((landing) => {
      const el = document.querySelector(".message-scroller-viewport")
      return (
        document.querySelector(".message-scroller").dataset.state === "released" &&
        Math.abs(el.scrollTop - landing) < 1
      )
    }, landing)
    await settle(page)
    eq(await frame.getAttribute("data-state"), "released")
    near(await viewport.evaluate((el) => el.scrollTop), landing, 1, "landed 300px up")
    eq((await distanceFromEnd()) > 2, true, "scrolled away")
  })

  await test("append after release does not move scroll", async () => {
    const before = await viewport.evaluate((el) => el.scrollTop)
    await append.click()
    await settle(page)
    near(await viewport.evaluate((el) => el.scrollTop), before, 1, "scrollTop")
    eq(await frame.getAttribute("data-state"), "released")
  })

  await test("prepend preserves visual position", async () => {
    const anchorTop = () =>
      page.evaluate(() => {
        const vp = document.querySelector(".message-scroller-viewport")
        const items = [...vp.querySelectorAll(".message-scroller-item")]
        const item = items.find((el) => el.getBoundingClientRect().bottom > vp.getBoundingClientRect().top)
        return { id: item.dataset.messageId, top: item.getBoundingClientRect().top }
      })
    const before = await anchorTop()
    await page.locator('button[aria-label="Prepend messages"]').click()
    await settle(page)
    const after = await page.evaluate((id) => {
      const el = document.querySelector(`.message-scroller-item[data-message-id="${id}"]`)
      return el.getBoundingClientRect().top
    }, before.id)
    near(after, before.top, 1, "anchor item top")
  })

  const button = page.locator(".message-scroller-button")

  await test("scroll button is active while content is below", async () => {
    eq(await button.getAttribute("data-active"), "true")
    eq(await button.isDisabled(), false)
  })

  await test("button click returns to bottom and re-engages follow", async () => {
    await button.click()
    // scrollToEnd() sets following=true synchronously (render 1), but the
    // scrollable hook driving button data-active updates on the async scroll
    // event (render 2).  Wait for both to settle.
    await page.waitForFunction(() => {
      const root = document.querySelector(".message-scroller")
      const btn = document.querySelector(".message-scroller-button")
      return root.dataset.state === "following" && btn.dataset.active === "false"
    })
    eq((await distanceFromEnd()) < 2, true, "at bottom")
    eq(await button.getAttribute("data-active"), "false")
    eq(await button.isDisabled(), true)
    await append.click()
    await settle(page)
    eq((await distanceFromEnd()) < 2, true, "still pinned after append")
  })

  await test("visibility hook reports on-screen message ids", async () => {
    await settle(page)
    const ids = (await page.locator('output[aria-label="Visible messages"]').textContent()).split(" ")
    const last = await page.evaluate(
      () => [...document.querySelectorAll(".message-scroller-item")].at(-1).dataset.messageId
    )
    eq(ids.includes(last), true, "newest visible")
    eq(ids.includes("m1"), false, "scrolled-out id absent")
    eq(await page.locator('output[aria-label="Current anchor"]').textContent(), ids[0], "anchor = first visible")
  })

  await test("scrollable hook flags direction with content", async () => {
    eq(
      await page.locator('output[aria-label="Scrollable"]').textContent(),
      "start:true end:false",
      "at bottom"
    )
  })

  await openRoute(page, baseUrl, "message-scroller")
  const mount = mounter({ page, repoRoot })

  await test("a followed list keeps its newest message in view when the viewport shrinks", async () => {
    await mount(["ui/message-scroller/message-scroller.jsx"], ({ React, h, kit, probe }) => () => {
      const [height, setHeight] = React.useState(300)
      probe.setHeight = setHeight
      return h(kit.MessageScrollerProvider, null, h(kit.MessageScroller, { style: { height } },
        h(kit.MessageScrollerViewport, null, h(kit.MessageScrollerContent, null, Array.from({ length: 20 }, (_, i) => h("p", { key: i, style: { height: 40, margin: 0 } }, i))))))
    }, async ({ at }) => {
      const below = () => at(".message-scroller-viewport").evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))
      eq(await below(), 0, "precondition: at the end")
      await page.evaluate(() => window.__probe.setHeight(160))
      await page.waitForFunction(() => document.querySelector("#probe .message-scroller-viewport").clientHeight < 200)
      await page.waitForTimeout(80)
      eq(await below(), 0, "still at the end")
    })
  })
}

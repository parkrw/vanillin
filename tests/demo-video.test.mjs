import { readFileSync } from "node:fs"

const RELEASE_URL = "https://github.com/parkrw/vanillin/releases/download/v0.1.0/vanillin-demo-v4.mp4"

export default async function run({ page, baseUrl, test, eq }) {
  // A checkout has no demo.mp4 and a developer may have fetched one, so every
  // request for it is answered here: a three-second clip, or a 404.
  const clip = readFileSync(new URL("./fixtures/demo-clip.mp4", import.meta.url))
  let serve = "clip"
  const requested = []
  const answer = (route) => {
    requested.push(new URL(route.request().url()).pathname)
    if (serve === "missing") return route.fulfill({ status: 404, body: "" })
    // WebKit plays media only from a server that honours byte ranges.
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "")
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Number(range[2]) : clip.length - 1
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/mp4",
        "accept-ranges": "bytes",
        ...(range ? { "content-range": `bytes ${start}-${end}/${clip.length}` } : {}),
      },
      body: clip.subarray(start, end + 1),
    })
  }
  await page.route("**/demo.mp4", answer)
  try {
    await suite({ page, baseUrl, test, eq, requested, setServe: (next) => { serve = next } })
  } finally {
    await page.unroute("**/demo.mp4", answer)
  }
}

async function suite({ page, baseUrl, test, eq, requested, setServe }) {
  await page.setViewportSize({ width: 1280, height: 720 })
  const dialog = page.locator('[data-pg="demo-dialog"]')
  const video = page.locator(".pg-demo-video")
  const playing = () =>
    page.waitForFunction(() => {
      const el = document.querySelector(".pg-demo-video")
      return el && !el.paused && el.currentTime > 0.2
    }, null, { timeout: 5000 })

  await test("the hero's Watch the demo button opens the video in a dialog and plays it with sound", async () => {
    await page.goto(`${baseUrl}/#home`)
    const button = page.locator('[data-pg="demo-hero"]')
    await button.waitFor()
    eq(await dialog.count(), 0, "precondition: no dialog before the click")
    eq(requested.length, 0, "precondition: the video is not fetched before the click")
    await button.click()
    await playing()
    eq(await dialog.evaluate((el) => el.matches(":modal")), true, "dialog is modal")
    eq(await video.evaluate((el) => new URL(el.currentSrc).pathname), "/demo.mp4")
    eq(await video.evaluate((el) => el.muted), false, "sound is on")
    eq(await page.locator(".pg-demo-missing").count(), 0, "no fallback while the video loads")
    eq(requested[0], "/demo.mp4")
  })

  await test("Escape closes the dialog and takes the player out of the page", async () => {
    eq(await video.count(), 1, "precondition: the player is showing")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await page.locator("video").count(), 0, "no video element left to keep playing")
  })

  await test("Demo is the navbar's fourth item, level with the other three, and opens the video from a docs page", async () => {
    await page.goto(`${baseUrl}/#button`)
    const items = page.locator(".pg-topnav .navigation-menu-list > li")
    await items.first().waitFor()
    eq((await items.allInnerTexts()).map((text) => text.trim()).join("|"), "Get started|Components|Docs|Demo")
    const boxes = await page.locator(".pg-topnav .navigation-menu-list > li > :first-child").evaluateAll((els) =>
      els.map((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return `y${rect.y} h${rect.height} ${style.fontSize}/${style.fontWeight}`
      })
    )
    eq(boxes[3], boxes[2], "Demo's box and type against Docs'")
    eq(await dialog.count(), 0, "precondition: no dialog before the click")
    await page.locator('[data-pg="demo-nav"]').click()
    await playing()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  })

  await test("a video that does not load is replaced by a link to the release", async () => {
    setServe("missing")
    await page.locator('[data-pg="demo-nav"]').click()
    const link = page.locator(".pg-demo-missing a")
    await link.waitFor()
    eq(await link.getAttribute("href"), RELEASE_URL)
    eq(await video.count(), 0, "the dead player is gone")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  })
}

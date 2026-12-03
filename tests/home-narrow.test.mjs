const SECTIONS = { 1: "pg-sb", 2: "pg-ss", 3: "pg-sd", 4: "pg-sl" }
const WIDTHS = [390, 768, 1024, 1440]

export default async function run({ page, baseUrl, test, eq }) {
  // Elements inside the home page whose right edge passes the viewport, outside
  // any sideways-scrolling container. The site's top nav sits outside `.pg-hd`
  // and is not this page's to judge.
  const escapes = () =>
    page.evaluate(() => {
      const viewport = document.documentElement.clientWidth
      const inScroller = (el) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (["auto", "scroll"].includes(getComputedStyle(p).overflowX)) return true
        }
        return false
      }
      return [...document.querySelectorAll(".pg-hd *")]
        .filter((el) => {
          const rect = el.getBoundingClientRect()
          return rect.width > 1 && rect.right > viewport + 1 && !inScroller(el)
        })
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ")[0]} +${Math.round(el.getBoundingClientRect().right - viewport)}`)
    })

  // Text cut short with an ellipsis: the narrow layout squeezed it.
  const truncated = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".pg-hd > :nth-child(3) *")]
        .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ")[0]} "${el.textContent}"`),
    )

  for (const [id, rootClass] of Object.entries(SECTIONS)) {
    await test(`#home-${id}: nothing passes the viewport or truncates at 390, 768, 1024 and 1440`, async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${baseUrl}/#home-${id}`)
      const root = page.locator(".pg-hd > :nth-child(3)")
      await root.waitFor()
      eq(await root.evaluate((el, cls) => el.classList.contains(cls), rootClass), true, `section ${rootClass} is on the page`)
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(250)
        const box = await root.boundingBox()
        eq(box.height > 200, true, `${width}: section height ${box.height}`)
        eq(box.x + box.width <= width + 1, true, `${width}: section right edge ${box.x + box.width}`)
        eq((await escapes()).join(" | "), "", `${width}: escapes`)
        eq((await truncated()).join(" | "), "", `${width}: truncated`)
      }
    })
  }

  await test("hero buttons stay above the install command where the circuit shows", async () => {
    await page.goto(`${baseUrl}/#home-1`)
    for (const width of [1024, 1200]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(150)
      const ctas = await page.locator(".pg-hd-ctas").boundingBox()
      const pill = await page.locator(".pg-hd-circuit-bus").boundingBox()
      eq(ctas.y + ctas.height < pill.y, true, `${width}: buttons end ${ctas.y + ctas.height}, command starts ${pill.y}`)
    }
  })

  await test("the five live keys are at least 24px square and a shown label stays inside its key", async () => {
    await page.goto(`${baseUrl}/#home-4`)
    await page.locator(".pg-sl-keyboard").waitFor()
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(150)
      const keys = await page.locator(".pg-sl-key--live").evaluateAll((els) =>
        els.map((key) => {
          const label = key.querySelector("span")
          const keyRect = key.getBoundingClientRect()
          const labelRect = label.getBoundingClientRect()
          return {
            name: label.textContent,
            w: keyRect.width,
            h: keyRect.height,
            shown: labelRect.width > 1,
            inside: labelRect.right <= keyRect.right - parseFloat(getComputedStyle(key).borderRightWidth) + 0.5,
            accessibleText: key.textContent,
          }
        }),
      )
      eq(keys.length, 5, `${width}: live keys`)
      for (const key of keys) {
        eq(key.w >= 24 && key.h >= 24, true, `${width}: ${key.name} key ${key.w}x${key.h}`)
        eq(!key.shown || key.inside, true, `${width}: ${key.name} label inside its key`)
        eq(key.accessibleText.includes(key.name), true, `${width}: ${key.name} keeps its name`)
      }
      // Labels show from 768 up; below that the letter stands alone.
      eq(keys.every((key) => key.shown), width >= 768, `${width}: labels shown`)
    }
  })

  await page.setViewportSize({ width: 1280, height: 720 })
}

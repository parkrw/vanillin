const SECTIONS = [".pg-ha", ".pg-sb", ".pg-ss", ".pg-sd", ".pg-sl", ".pg-hd-all"]
const WIDTHS = [320, 360, 390, 768, 1024, 1440]

export default async function run({ page, baseUrl, test, eq }) {
  // Elements inside the home page whose right edge passes the viewport, outside
  // any sideways-scrolling container: names the culprit when the page scrolls.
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

  // Text cut short with an ellipsis: the narrow layout squeezed it. The hero's
  // install field is left out; the install command test below holds it whole.
  const truncated = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(":is(.pg-ha, .pg-sb, .pg-ss, .pg-sd, .pg-sl, .pg-hd-all) *")]
        .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ")[0]} "${el.textContent}"`),
    )

  await test("#home: the page never scrolls sideways, and nothing passes the viewport or truncates, from 320 to 1440", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${baseUrl}/#home`)
    for (const section of SECTIONS) await page.locator(section).waitFor()
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(250)
      // A chart redraws at its new width a ResizeObserver callback and a render later.
      for (let i = 0; i < 20 && (await escapes()).length; i++) await page.waitForTimeout(100)
      eq(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${width}: sideways scroll`)
      for (const section of SECTIONS) {
        const box = await page.locator(section).evaluate((el) => {
          const r = el.getBoundingClientRect()
          return { height: r.height, right: r.right }
        })
        eq(box.height > 200, true, `${width}: ${section} height ${box.height}`)
        eq(box.right <= width + 1, true, `${width}: ${section} right edge ${box.right}`)
      }
      eq((await escapes()).join(" | "), "", `${width}: escapes`)
      eq((await truncated()).join(" | "), "", `${width}: truncated`)
    }
  })

  await test("at 1025, the narrowest four columns, each command in the agents grid stays inside its card", async () => {
    await page.setViewportSize({ width: 1025, height: 900 })
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".pg-ha-grid")).gridTemplateColumns.split(" ").length === 4)
    const spills = await page.evaluate(() =>
      [...document.querySelectorAll(".pg-ha-grid code")]
        .filter((code) => {
          const card = code.closest("li")
          return code.getBoundingClientRect().right > card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight) + 1
        })
        .map((code) => code.textContent),
    )
    eq(spills.join(" | "), "", "commands past their card")
  })

  await test("hero buttons stay above the install command where the circuit shows", async () => {
    await page.goto(`${baseUrl}/#home`)
    // The circuit drops out at 64rem and below, and the install command moves under the buttons.
    // 1440 is where the larger hero type starts, and 1536 where the page stops widening.
    for (const width of [1040, 1200, 1439, 1440, 1536, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(150)
      eq(await page.locator(".pg-hd-circuit").evaluate((el) => getComputedStyle(el).display), "block", `${width}: precondition: circuit shown`)
      const ctas = await page.locator(".pg-hd-ctas").boundingBox()
      const pill = await page.locator(".pg-hd-circuit-bus").boundingBox()
      eq(ctas.y + ctas.height < pill.y, true, `${width}: buttons end ${ctas.y + ctas.height}, command starts ${pill.y}`)
      const text = await page.locator(".pg-hd-install .copy-field-text").evaluate((el) => `${el.scrollWidth}/${el.clientWidth}`)
      const [full, shown] = text.split("/").map(Number)
      eq(full <= shown, true, `${width}: install command cut short, ${text}`)
    }
  })

  await test("the install command stays on the page when the copy field's styles load after the home page's", async () => {
    await page.locator(".pg-hd-install").waitFor()
    // The production build links the kit's stylesheets after home.css; the dev server puts them before it.
    const moved = await page.evaluate(() => {
      const late = [...document.querySelectorAll("style")].find((el) => /^\.copy-field \{/m.test(el.textContent)).cloneNode(true)
      late.id = "late-copy-field"
      document.head.append(late)
      return document.head.lastElementChild === late
    })
    eq(moved, true, "precondition: the copy field's styles come last")
    try {
      for (const width of [390, 507, 1024]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(150)
        const strip = await page.locator(".pg-hd-strip").boundingBox()
        const pill = await page.locator(".pg-hd-install").boundingBox()
        eq(`${pill.x} ${pill.width}`, `${strip.x} ${strip.width}`, `${width}: install command lines up with the circuit above it`)
      }
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.waitForTimeout(150)
      eq(await page.locator(".pg-hd-install").evaluate((el) => getComputedStyle(el).position), "absolute", "1440: install command sits on the circuit")
    } finally {
      await page.evaluate(() => document.getElementById("late-copy-field").remove())
    }
  })

  await test("the install command is one compact pill with even insets, shown whole, at every width", async () => {
    await page.goto(`${baseUrl}/#home`)
    await page.locator(".pg-hd-install").waitFor()
    for (const width of [360, 390, 640, 800, 1024, 1025, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(150)
      const pill = await page.locator(".pg-hd-install").evaluate((el) => {
        const box = el.getBoundingClientRect()
        const value = el.querySelector(".copy-field-value").getBoundingClientRect()
        const button = el.querySelector(".copy-field-btn").getBoundingClientRect()
        const text = el.querySelector(".copy-field-text")
        return {
          width: box.width,
          insets: [value.top - box.top, value.left - box.left, box.bottom - value.bottom, box.right - button.right],
          cut: text.scrollWidth - text.clientWidth,
        }
      })
      eq(pill.width <= 480, true, `${width}: pill is ${pill.width} wide`)
      eq(Math.max(...pill.insets) - Math.min(...pill.insets) <= 1, true, `${width}: insets ${pill.insets.join(", ")}`)
      eq(pill.cut <= 0, true, `${width}: command cut short by ${pill.cut}px`)
    }
  })

  const liveKeysHold = async (wideText) => {
    await page.goto(`${baseUrl}/#home`)
    await page.locator(".pg-sl-keyboard").waitFor()
    if (wideText) await page.addStyleTag({ content: "* { letter-spacing: 0.06em !important; }" })
    for (const width of [390, 768, 1024, 1440]) {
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
  }

  await test("the five live keys are at least 24px square and a shown label stays inside its key", () => liveKeysHold(false))

  // CI's Linux fonts set "Command" wider than macOS's do; letter-spacing widens
  // every face alike, so a label that fits only on narrow metrics fails here too.
  await test("a shown key label stays inside its key when its text runs wider", () => liveKeysHold(true))

  await test("from 320 to 481 the studio's cards stay inside its stage at every density and the largest radius, in both directions", async () => {
    await page.setViewportSize({ width: 320, height: 900 })
    await page.goto("about:blank")
    await page.goto(`${baseUrl}/#home`)
    await page.locator(".pg-ss-card").first().waitFor()
    eq(
      await page.evaluate(() => [...document.querySelectorAll("style")].some((el) => el.textContent.includes("letter-spacing: 0.06em !important"))),
      false,
      "precondition: the wide-text style from the previous test is gone",
    )
    await page.locator('.pg-ss-controls [role="slider"]').focus()
    await page.keyboard.press("End")
    eq(await page.locator(".pg-ss-controls .pg-hd-num").textContent(), "20px", "precondition: largest radius")
    try {
      const found = []
      for (const dir of ["ltr", "rtl"]) {
        await page.evaluate((value) => { document.documentElement.dir = value }, dir)
        for (const [density, value] of [["Compact", "compact"], ["Comfy", "comfortable"], ["Roomy", "spacious"]]) {
          await page.locator('.pg-ss-controls [role="radiogroup"][aria-label="Density"]').getByText(density, { exact: true }).click()
          eq(await page.locator(".pg-ss-stage").getAttribute("data-density"), value, `precondition: ${density} reached the stage`)
          for (const width of [320, 360, 385, 410, 430, 480, 481]) {
            await page.setViewportSize({ width, height: 900 })
            await page.waitForTimeout(250)
            const spills = await page.evaluate(() => {
              const stage = document.querySelector(".pg-ss-stage").getBoundingClientRect()
              const outside = (inner, outer) => inner.left < outer.left - 0.5 || inner.right > outer.right + 0.5
              const cards = [...document.querySelectorAll(".pg-ss-card")]
              const spilled = cards.flatMap((card, index) => {
                const box = card.getBoundingClientRect()
                const parts = [...card.querySelectorAll("button, input, [role=radiogroup], table")].filter((el) => el.getBoundingClientRect().width > 1)
                return [
                  ...(outside(box, stage) ? [`card ${index} ${Math.round(box.left)}-${Math.round(box.right)}`] : []),
                  ...parts.filter((el) => outside(el.getBoundingClientRect(), box)).map((el) => `card ${index} ${el.tagName.toLowerCase()}`),
                ]
              })
              if (outside(stage, { left: 0, right: document.documentElement.clientWidth })) spilled.push("stage")
              return cards.length === 3 ? spilled : [`${cards.length} cards`]
            })
            for (const spill of spills) found.push(`${dir} ${density} ${width}: ${spill}`)
          }
        }
      }
      eq(found.join(" | "), "", "past the stage")
    } finally {
      await page.evaluate(() => document.documentElement.removeAttribute("dir"))
      await page.goto("about:blank")
    }
  })

  await page.setViewportSize({ width: 1280, height: 720 })
}

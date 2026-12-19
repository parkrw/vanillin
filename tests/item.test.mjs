import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  await openRoute(page, baseUrl, "item")

  const demo = (pg) => page.locator(`[data-pg="${pg}"]`)
  const row = (title) => page.locator("label.item").filter({ has: page.getByText(title, { exact: true }) })
  const control = (title) => row(title).locator(".item-control > button")
  const state = (title) => control(title).getAttribute("data-state")
  const rect = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    })
  const settled = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
  const styles = async (locator) => {
    await settled()
    return locator.evaluate((el) => {
      const s = getComputedStyle(el)
      return { background: s.backgroundColor, color: s.color, cursor: s.cursor, shadow: s.boxShadow, wrap: s.overflowWrap, display: s.display }
    })
  }
  const token = (name) =>
    page.evaluate((name) => {
      const probe = document.createElement("span")
      probe.style.color = `var(${name})`
      document.body.append(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    }, name)
  const presses = async (title, press) => {
    await control(title).evaluate((el) => {
      window.itemPresses = 0
      window.itemPressed = () => window.itemPresses++
      el.addEventListener("click", window.itemPressed)
    })
    try {
      await press()
      return await page.evaluate(() => window.itemPresses)
    } finally {
      await control(title).evaluate((el) => el.removeEventListener("click", window.itemPressed))
    }
  }
  const PADDING = { position: { x: 4, y: 4 } }
  const targets = (title, description) => ({
    title: () => row(title).getByText(title, { exact: true }).click(),
    description: () => row(title).getByText(description).click({ position: { x: 4, y: 8 } }),
    padding: () => row(title).click(PADDING),
    control: () => control(title).click(),
  })

  await test("item: a press anywhere on a radio row selects it once", async () => {
    for (const [name, press] of Object.entries(targets("Weekly", "Runs on Sunday at 02:00"))) {
      await control("Daily").click()
      eq(await state("Weekly"), "unchecked", `precondition, ${name}`)
      eq(await presses("Weekly", press), 1, name)
      eq(await state("Weekly"), "checked", name)
      eq(await state("Daily"), "unchecked", name)
    }
  })

  await test("item: a press anywhere on a switch or checkbox row toggles it once", async () => {
    for (const [title, description] of [["Encrypt backups", "Restoring one needs your key"], ["Accept the terms", "Covers storage and restores."]]) {
      let want = "unchecked"
      eq(await state(title), want, title)
      for (const [name, press] of Object.entries(targets(title, description))) {
        want = want === "checked" ? "unchecked" : "checked"
        eq(await presses(title, press), 1, `${title}, ${name}`)
        eq(await state(title), want, `${title}, ${name}`)
      }
    }
  })

  await test("item: a link inside a control row leaves the control alone", async () => {
    const before = await state("Accept the terms")
    const link = row("Accept the terms").locator("a")
    await link.evaluate((el) => el.addEventListener("click", () => (window.itemLink = true), { once: true }))
    eq(await presses("Accept the terms", () => link.click()), 0)
    eq(await page.evaluate(() => window.itemLink), true, "precondition: the link took the press")
    eq(await state("Accept the terms"), before)
  })

  await test("item: with another button first, htmlFor sends the press to the control", async () => {
    const before = await state("Encrypt backups")
    await row("Encrypt backups").evaluate((el) => {
      const help = document.createElement("button")
      help.textContent = "Help"
      el.prepend(help)
      el.querySelector(".switch").id = "item-encrypt-switch"
    })
    try {
      eq(await presses("Encrypt backups", () => row("Encrypt backups").click(PADDING)), 0, "counter: without it the first button takes the press")
      await row("Encrypt backups").evaluate((el) => (el.htmlFor = "item-encrypt-switch"))
      eq(await presses("Encrypt backups", () => row("Encrypt backups").click(PADDING)), 1)
      eq(await state("Encrypt backups"), before === "checked" ? "unchecked" : "checked")
    } finally {
      await row("Encrypt backups").evaluate((el) => {
        el.querySelector("button").remove()
        el.removeAttribute("for")
        el.querySelector(".switch").removeAttribute("id")
      })
    }
  })

  await test("item: a press on an indeterminate checkbox row checks it", async () => {
    eq(await state("All volumes"), "indeterminate")
    await row("All volumes").click(PADDING)
    eq(await state("All volumes"), "checked")
    await row("All volumes").click(PADDING)
    eq(await state("All volumes"), "unchecked")
  })

  await test("item: a disabled control's row does nothing and shows it", async () => {
    for (const title of ["Hourly", "Replicate offsite", "Email me each report"]) {
      eq(await control(title).evaluate((el) => el.matches(":disabled")), true, `precondition: ${title}`)
      const rest = await styles(row(title))
      eq(await presses(title, async () => {
        // locator.click waits for a label's control to be enabled
        await row(title).scrollIntoViewIfNeeded()
        for (const part of [row(title), row(title).locator(".item-title"), control(title)]) {
          const r = await rect(part)
          await page.mouse.click(r.left + 5, r.top + 5)
        }
      }), 0, title)
      eq(await state(title), "unchecked", title)
      const hovered = await styles(row(title))
      eq(hovered.cursor, "not-allowed", title)
      eq(hovered.background, rest.background, title)
    }
  })

  await test("item: an enabled control row takes the pointer and the link row's hover fill, light and dark", async () => {
    try {
      for (const scheme of ["light", "dark"]) {
        await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), scheme === "dark")
        const link = page.locator("a.item").first()
        await link.hover()
        const want = (await styles(link)).background
        eq(want, await token("--accent"), `${scheme}: the link row fills with the accent`)
        const rest = await styles(row("Encrypt backups"))
        eq(rest.background === want, false, `${scheme}: no fill at rest`)
        await row("Encrypt backups").hover(PADDING)
        const hovered = await styles(row("Encrypt backups"))
        eq(hovered.background, want, scheme)
        eq(hovered.cursor, "pointer", scheme)
        eq((await styles(row("Encrypt backups").locator(".item-title"))).color, await token("--foreground"), scheme)
        eq((await styles(row("Encrypt backups").locator(".item-description"))).color, await token("--muted-foreground"), scheme)
      }
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
      await page.mouse.move(0, 0)
    }
  })

  await test("item: the title names the control and the description describes it", async () => {
    for (const [role, title, description] of [
      ["radio", "Weekly", "Runs on Sunday at 02:00"],
      ["switch", "Encrypt backups", "Restoring one needs your key"],
      ["checkbox", "Accept the terms", "Covers storage and restores. Read them"],
    ]) {
      const named = demo("item-control").getByRole(role, { name: title, exact: true })
      eq(await named.count(), 1, title)
      eq(await named.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent), description)
    }
  })

  await test("item: a control row holds only inline elements", async () => {
    eq(await page.locator("label.item div, label.item p").count(), 0)
    eq(await demo("item-control").locator("label.item span.item-description").count(), 4, "precondition: the parts render as spans")
    eq(await page.locator("div.item div.item-content > div.item-description").count() > 0, true, "elsewhere they stay divs")
  })

  await test("item: the keyboard works the control, and the ring stays on it", async () => {
    await control("Daily").click()
    await page.keyboard.press("ArrowDown")
    eq(await state("Weekly"), "checked")
    eq(await control("Weekly").evaluate((el) => el === document.activeElement), true)
    eq((await styles(control("Weekly"))).shadow.includes(await token("--ring")), true, "the radio draws the ring")
    eq((await styles(row("Weekly"))).shadow, "none")
    await page.keyboard.press("ArrowUp")
    eq(await state("Daily"), "checked")

    for (const title of ["Encrypt backups", "Accept the terms"]) {
      const before = await state(title)
      await control(title).focus()
      eq(await presses(title, () => page.keyboard.press("Space")), 1, title)
      eq(await state(title), before === "checked" ? "unchecked" : "checked", title)
    }
  })

  await test("item: at 16rem the control stays beside the title where actions wrap", async () => {
    const narrow = demo("item-control-narrow")
    const [box, title, toggle] = await Promise.all([row("archive_2026_12_nightly_full_us-central"), narrow.locator("label .item-title"), narrow.locator(".switch")].map(rect))
    near(box.width, 256, 0.5)
    eq(toggle.top < title.bottom && toggle.bottom > title.top, true, "on the title's line")
    eq(toggle.left >= title.right, true, "after the title")
    near(toggle.width, 32, 0.5, "the control keeps its width")
    near(toggle.right, box.right - 13, 0.5, "inside the row's padding and border")
    const text = await narrow.locator("label .item-title").evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const r = range.getBoundingClientRect()
      return { right: r.right, height: r.height }
    })
    eq(text.right <= toggle.left, true, "the long title wraps short of the control")
    eq(text.height > 25, true, "precondition: the title is too long for one line")
    const [content, actions] = await Promise.all([rect(narrow.locator("div.item .item-content")), rect(narrow.locator(".item-actions"))])
    eq(actions.top >= content.bottom, true, "counter: actions take their own line")
  })

  await test("item: the checkbox mark keeps its size in the slot", async () => {
    if ((await state("Accept the terms")) !== "checked") await control("Accept the terms").click()
    const mark = await rect(control("Accept the terms").locator("svg"))
    near(mark.width, 14, 0.1)
    near(mark.height, 14, 0.1)
    near((await rect(page.locator(".item-media svg").first())).width, 16, 0.1, "counter: ItemMedia sizes its icon")
  })

  await test("item: right to left, a leading control sits right and a trailing one left", async () => {
    const sides = async (pg, selector) => {
      const button = demo(pg).locator(selector)
      const [box, r] = await Promise.all([rect(button.locator("xpath=ancestor::label")), rect(button)])
      return { left: r.left - box.left, right: box.right - r.right }
    }
    near((await sides("item-control-rtl", ".checkbox")).right, 13, 0.5)
    near((await sides("item-control-rtl", ".switch")).left, 13, 0.5)
    near((await sides("item-control", '.checkbox[aria-labelledby="item-terms"]')).left, 13, 0.5, "counter: left to right")
    near((await sides("item-control", ".switch")).right, 13, 0.5, "counter: left to right")
  })

  await test("item: plain, link and button items keep their cursor, wrapping and fill", async () => {
    const plain = page.locator("div.item").first()
    await plain.hover()
    const div = await styles(plain)
    eq(JSON.stringify([div.cursor, div.wrap, div.display, div.background]), JSON.stringify(["auto", "normal", "flex", "rgba(0, 0, 0, 0)"]))
    const button = await page.evaluateHandle(() => {
      const el = document.createElement("button")
      el.className = "item"
      el.textContent = "Open"
      document.querySelector('[data-pg="item-control"]').append(el)
      return el
    })
    try {
      await button.hover()
      const s = await styles(page.locator("button.item"))
      eq(s.background, await token("--accent"))
      eq(s.wrap, "normal")
    } finally {
      await button.evaluate((el) => el.remove())
      await page.mouse.move(0, 0)
    }
  })
}

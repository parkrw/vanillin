import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near, repoRoot }) {
  await page.goto(`${baseUrl}/#tabs`)
  await page.waitForSelector(".tabs")

  const tablist = page.locator('[role="tablist"]').first()
  const account = tablist.locator('[role="tab"]:has-text("Account")')
  const password = tablist.locator('[role="tab"]:has-text("Password")')

  await test("initial state: account tab selected", async () => {
    eq(await account.getAttribute("aria-selected"), "true")
    eq(await account.getAttribute("data-state"), "active")
    eq(await password.getAttribute("aria-selected"), "false")
    eq(await password.getAttribute("data-state"), "inactive")
  })

  await test("tab panel is visible and wired via aria", async () => {
    const panelId = await account.getAttribute("aria-controls")
    const panel = page.locator(`#${panelId}`)
    eq(await panel.getAttribute("role"), "tabpanel")
    eq(await panel.isVisible(), true)
    eq(await panel.getAttribute("aria-labelledby"), await account.getAttribute("id"))
  })

  await test("clicking a tab switches content", async () => {
    const accountPanelId = await account.getAttribute("aria-controls")
    eq(await page.locator(`#${accountPanelId}`).isVisible(), true)
    await password.click()
    eq(await password.getAttribute("data-state"), "active")
    eq(await account.getAttribute("data-state"), "inactive")
    const passwordPanelId = await password.getAttribute("aria-controls")
    eq(await page.locator(`#${passwordPanelId}`).isVisible(), true)
    eq(await page.locator(`#${accountPanelId}`).count(), 0)
  })

  await test("arrow keys rove focus and activate tabs", async () => {
    await account.click()
    eq(await account.getAttribute("data-state"), "active")
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement.textContent), "Password")
    eq(await password.getAttribute("data-state"), "active")
    await page.keyboard.press("ArrowLeft")
    eq(await page.evaluate(() => document.activeElement.textContent), "Account")
    eq(await account.getAttribute("data-state"), "active")
  })

  await test("roving tabindex: active tab has tabIndex 0, others -1", async () => {
    eq(await account.evaluate((el) => el.tabIndex), 0)
    eq(await password.evaluate((el) => el.tabIndex), -1)
  })

  await test("disabled trigger is skipped by arrow keys", async () => {
    const disabledList = page.locator('.pg-section:has(h3:has-text("Disabled")) [role="tablist"]')
    const active = disabledList.locator('[role="tab"]:has-text("Active")')
    const disabled = disabledList.locator('[role="tab"]:has-text("Disabled")')
    eq(await disabled.isDisabled(), true)
    await active.click()
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement.textContent), "Active", "wraps past disabled")
  })

  await test("tabpanel has tabIndex 0 for keyboard access", async () => {
    const panelId = await account.getAttribute("aria-controls")
    eq(await page.locator(`#${panelId}`).getAttribute("tabindex"), "0")
  })

  const underline = page.locator('[data-pg="tabs-underline"]')
  const list = underline.locator(".tabs-list")
  const tab = (name) => list.locator('[role="tab"]', { hasText: name })
  const style = (locator, prop) => locator.evaluate((el, p) => getComputedStyle(el)[p], prop)
  const rect = (locator) => locator.evaluate((el) => el.getBoundingClientRect().toJSON())
  const settled = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
  const tokenColour = (token) =>
    underline.evaluate((el, t) => {
      const probe = el.appendChild(document.createElement("span"))
      probe.style.color = `var(${t})`
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    }, token)
  const clear = "rgba(0, 0, 0, 0)"
  // Painted colours at points of a screenshot; a negative coordinate counts from the far edge.
  const painted = async (locator, points) => {
    const png = (await locator.screenshot()).toString("base64")
    return page.evaluate(
      async ({ png, points }) => {
        const img = new Image()
        img.src = `data:image/png;base64,${png}`
        await img.decode()
        const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height })
        const ctx = canvas.getContext("2d")
        ctx.drawImage(img, 0, 0)
        return points.map(([x, y]) =>
          [...ctx.getImageData(x < 0 ? img.width + x : x, y < 0 ? img.height + y : y, 1, 1).data.slice(0, 3)].join(),
        )
      },
      { png, points },
    )
  }

  await test("underline: no track or pill, and only the active tab has a line", async () => {
    eq((await style(tablist, "backgroundColor")) !== clear, true, "precondition: the default list has a track")
    eq(await style(list, "backgroundColor"), clear)
    eq(await style(list, "borderRadius"), "0px")
    eq(await style(tab("Overview"), "backgroundColor"), clear)
    eq(await style(tab("Overview"), "boxShadow"), "none")
    eq(await style(tab("Overview"), "borderRadius"), "0px")
    const lines = () =>
      list.locator('[role="tab"]').evaluateAll((els) => els.map((el) => getComputedStyle(el).borderBlockEndColor).join(" | "))
    const primary = await tokenColour("--primary")
    eq(await lines(), [primary, clear, clear, clear].join(" | "))
    const [line, above] = await painted(tab("Overview"), [[10, -2], [10, -6]])
    eq(line !== above, true, `the line paints (${line} on ${above})`)

    await tab("Deployments").click()
    await settled()
    eq(await lines(), [clear, primary, clear, clear].join(" | "), "the line follows the active tab")
    await tab("Overview").click()
    await settled()
  })

  await test("underline: hover darkens a tab, a disabled tab stays dim and is skipped", async () => {
    const [rest, strong] = [await tokenColour("--muted-foreground"), await tokenColour("--foreground")]
    eq(await style(tab("Deployments"), "color"), rest, "precondition: muted at rest")
    const hover = async (name) => {
      const { x, y, width, height } = await rect(tab(name))
      await page.mouse.move(x + width / 2, y + height / 2)
      await settled()
      return style(tab(name), "color")
    }
    eq(await hover("Deployments"), strong)
    eq(await hover("Usage"), rest)
    eq(Number(await style(tab("Usage"), "opacity")) < 1, true, "dimmed")
    await page.mouse.move(0, 0)
    await tab("Deployments").click()
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement.textContent), "Settings", "skips the disabled tab")
    await tab("Overview").click()
  })

  await test("underline: tabs keep their own width in a list wider than they are", async () => {
    const before = await rect(tab("Overview"))
    await underline.evaluate((el) => (el.style.width = "100%"))
    await list.evaluate((el) => (el.style.width = "100%"))
    try {
      const [bar, last] = [await rect(list), await rect(tab("Settings"))]
      eq(bar.right - last.right > 50, true, "precondition: the list has room to spare")
      near((await rect(tab("Overview"))).width, before.width, 0.5)
    } finally {
      await list.evaluate((el) => (el.style.width = ""))
      await underline.evaluate((el) => (el.style.width = ""))
    }
  })

  await test("underline: a list too narrow for its tabs scrolls, and the line and focus ring stay whole", async () => {
    await underline.evaluate((el) => (el.style.maxWidth = "160px"))
    try {
      eq(await list.evaluate((el) => el.scrollWidth > el.clientWidth), true, "precondition: the tabs do not fit")
      eq((await rect(list)).width <= 160, true, "the list stays inside its parent")
      const settings = tab("Settings")
      await settings.evaluate((el) => el.scrollIntoView({ inline: "end", block: "nearest" }))
      const points = [[1, 15], [-2, 15], [15, 1], [15, -4]]
      const rest = await painted(settings, points)
      await tab("Overview").click()
      await settled()
      const [line] = await painted(tab("Overview"), [[15, -2]])
      await page.keyboard.press("End")
      await settled()
      eq(await page.evaluate(() => document.activeElement.textContent), "Settings", "precondition: focus reached the last tab")
      const [bar, box] = [await rect(list), await rect(settings)]
      eq(box.left >= bar.left - 1 && box.right <= bar.right + 1, true, "focus scrolled the tab into view")
      const ring = await painted(settings, [...points, [15, -2]])
      eq(new Set(ring.slice(0, 4)).size, 1, `one ring on all four sides (${ring.join(" | ")})`)
      eq(points.every((_, i) => ring[i] !== rest[i]), true, "the ring was not there before focus")
      eq(line !== ring[0], true, "precondition: the line and the ring differ in colour")
      eq(ring[4], line, "the line shows below the ring")
    } finally {
      await tab("Overview").click()
      await underline.evaluate((el) => (el.style.maxWidth = "100%"))
    }
  })

  await test("underline: the list keeps its height in a Tabs shorter than its panel", async () => {
    const panel = underline.locator(".tabs-content")
    const full = (await rect(list)).height
    await underline.evaluate((el) => (el.style.height = "120px"))
    await panel.evaluate((el) => (el.firstElementChild.style.height = "400px"))
    try {
      eq(full >= 24, true, "precondition: the list starts at full height")
      eq((await rect(underline)).height, 120, "precondition: the Tabs is height-limited")
      eq((await rect(panel)).height >= 400, true, "precondition: the panel does not fit")
      near((await rect(list)).height, full, 0.5, "the list is not squeezed")
    } finally {
      await panel.evaluate((el) => (el.firstElementChild.style.height = ""))
      await underline.evaluate((el) => (el.style.height = ""))
    }
  })

  await test("underline: the first tab starts at the right in RTL", async () => {
    await underline.evaluate((el) => (el.dir = "rtl"))
    try {
      near((await rect(tab("Overview"))).right, (await rect(list)).right, 0.5)
      eq((await rect(tab("Settings"))).left < (await rect(tab("Overview"))).left, true)
    } finally {
      await underline.evaluate((el) => el.removeAttribute("dir"))
    }
  })

  await test("underline: the line and labels keep their contrast in light and dark", async () => {
    const ratios = () =>
      list.evaluate((el) => {
        const ctx = document.createElement("canvas").getContext("2d")
        const luminance = (css) => {
          ctx.fillStyle = css
          ctx.fillRect(0, 0, 1, 1)
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => {
            const s = v / 255
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const page = luminance(getComputedStyle(document.body).backgroundColor)
        const ratio = (css) => {
          const l = luminance(css)
          return (Math.max(l, page) + 0.05) / (Math.min(l, page) + 0.05)
        }
        const [active, rest] = [...el.children].map((tab) => getComputedStyle(tab))
        return { dark: page < 0.5, line: ratio(active.borderBlockEndColor), active: ratio(active.color), rest: ratio(rest.color) }
      })
    const root = page.locator("html")
    for (const dark of [false, true]) {
      await root.evaluate((el, on) => el.classList.toggle("dark", on), dark)
      await settled()
      const r = await ratios()
      eq(r.dark, dark, "precondition: the scheme applies")
      eq(r.line >= 3 && r.active >= 4.5 && r.rest >= 4.5, true, JSON.stringify(r))
    }
    await root.evaluate((el) => el.classList.remove("dark"))
    await settled()
  })

  await test("underline: a tab is never under 24px tall", async () => {
    const root = (name, value) =>
      page.evaluate(([n, v]) => document.documentElement.style.setProperty(n, v), [name, value])
    const height = async () => (await rect(tab("Overview"))).height
    const normal = await height()
    for (const token of ["--density-scale", "--control-scale"]) {
      for (const scale of ["0.75", "1.25"]) {
        await root(token, scale)
        const h = await height()
        await root(token, "")
        eq(h >= 24, true, `${h}px at ${token} ${scale}`)
        if (token === "--control-scale") eq(h !== normal, true, "precondition: the scale applies")
      }
    }
  })

  await openRoute(page, baseUrl, "tabs")
  const mount = mounter({ page, repoRoot })

  await test("one click on a controlled tab reports one change", async () => {
    await mount(["ui/tabs/tabs.jsx"], ({ React, h, kit, log }) => () => {
      const [value, setValue] = React.useState("a")
      return h(kit.Tabs, { value, onValueChange: (next) => { log.push(next); setValue(next) } },
        h(kit.TabsList, null, ["a", "b"].map((v) => h(kit.TabsTrigger, { key: v, value: v }, v))))
    }, async ({ at, log }) => {
      await at("[role=tab]").nth(1).click()
      eq(await log(), '["b"]')
      await page.keyboard.press("ArrowLeft")
      eq(await log(), '["b","a"]', "arrows still activate")
    })
  })

  await test("one click on a controlled tab is reported once when the owner declines it", async () => {
    await mount(["ui/tabs/tabs.jsx"], ({ h, kit, log }) => () =>
      h(kit.Tabs, { value: "a", onValueChange: (next) => log.push(next) },
        h(kit.TabsList, null, ["a", "b"].map((v) => h(kit.TabsTrigger, { key: v, value: v }, v)))),
    async ({ at, log }) => {
      await at("[role=tab]").nth(1).click()
      eq(await log(), '["b"]')
      await at("[role=tab]").nth(1).click()
      eq(await log(), '["b","b"]', "a second click asks again")
      await page.keyboard.press("Enter")
      eq(await log(), '["b","b","b"]', "and so does Enter")
    })
  })

  await test("a click on the active tab of a controlled Tabs asks the owner once", async () => {
    await mount(["ui/tabs/tabs.jsx"], ({ h, kit, log }) => () =>
      h(kit.Tabs, { value: "a", onValueChange: (next) => log.push(next) },
        h(kit.TabsList, null, ["a", "b"].map((v) => h(kit.TabsTrigger, { key: v, value: v }, v)))),
    async ({ at, log }) => {
      await at("[role=tab]").first().click()
      eq(await log(), '["a"]')
      await at("[role=tab]").first().click()
      eq(await log(), '["a","a"]', "a second click asks again")
    })
  })

  await test("a tab whose focus the caller prevents is not activated by it", async () => {
    await mount(["ui/tabs/tabs.jsx"], ({ h, kit, log }) => () =>
      h(kit.Tabs, { defaultValue: "a", onValueChange: (next) => log.push(next) },
        h(kit.TabsList, null, ["a", "b"].map((v) => h(kit.TabsTrigger, { key: v, value: v, onFocus: (event) => event.preventDefault() }, v)))),
    async ({ at, log }) => {
      await at("[role=tab]").first().focus()
      await page.keyboard.press("ArrowRight")
      eq(await page.evaluate(() => document.activeElement.textContent), "b", "precondition: focus moved")
      eq(await log(), "[]")
      await page.keyboard.press("Enter")
      eq(await log(), '["b"]', "a click still activates it")
    })
  })

  await test("Enter after a press released off the tab asks the owner again", async () => {
    await mount(["ui/tabs/tabs.jsx"], ({ h, kit, log }) => () =>
      h(kit.Tabs, { value: "a", onValueChange: (next) => log.push(next) },
        h(kit.TabsList, null, ["a", "b"].map((v) => h(kit.TabsTrigger, { key: v, value: v }, v)))),
    async ({ at, log }) => {
      const box = await at("[role=tab]").nth(1).boundingBox()
      const x = box.x + box.width / 2
      await page.mouse.move(x, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(x, box.y + 300)
      await page.mouse.up()
      // Safari leaves focus where it was after a press on a button.
      await at("[role=tab]").nth(1).focus()
      eq(await log(), '["b"]', "precondition: the press or its focus asked once")
      await page.keyboard.press("Enter")
      eq(await log(), '["b","b"]', "Enter asks again")
    })
  })
}

import { openRoute } from "./route.mjs"

const PLACE = "Dallas, second hall, row three — racks 14 to 22 and the overflow cage"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "page-header")

  const header = (pg) => page.locator(`[data-pg="${pg}"]`)
  const rects = (pg) =>
    header(pg).evaluate((el) => {
      const box = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
      }
      return {
        header: box(el),
        titles: box(el.querySelector(".page-header-titles")),
        title: box(el.querySelector(".page-header-title")),
        subtitle: box(el.querySelector(".page-header-subtitle")),
        end: box(el.querySelector(".page-header-end")),
      }
    })
  const placeOf = (name) =>
    page.getByRole("button", { name, exact: true }).evaluate((el) => ({
      inHeader: !!el.closest(".page-header-end"),
      inBody: !!el.closest('[data-pg="ph-portal-body"]'),
      group: !!el.closest(".page-header-actions"),
    }))

  await test("page-header: the title is the header's one h1, with the subtitle under it", async () => {
    const h = header("ph-default")
    eq(await h.evaluate((el) => el.tagName), "HEADER")
    eq(await h.evaluate((el) => el.className), "page-header")
    eq(await h.locator("h1").count(), 1)
    eq(await h.locator("h1").textContent(), "Billing")
    const r = await rects("ph-default")
    eq(r.subtitle.top >= r.title.bottom - 1, true, `subtitle top ${r.subtitle.top}, title bottom ${r.title.bottom}`)
    near(r.subtitle.left, r.title.left, 1)
    const color = await h.locator(".page-header-subtitle").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--muted-foreground)"
      el.append(probe)
      const want = getComputedStyle(probe).color
      probe.remove()
      return { got: getComputedStyle(el).color, want, title: getComputedStyle(el.previousElementSibling).color }
    })
    eq(color.got, color.want)
    eq(color.got === color.title, false, "counter-precondition: the title is not muted")
  })

  await test("page-header: actions sit at the inline end of the title's row", async () => {
    const r = await rects("ph-default")
    near(r.end.right, r.header.right, 1)
    eq(r.end.left > r.titles.left + r.title.width, true, "the actions start past the title")
    eq(r.end.top < r.title.bottom, true, "the actions share the title's row")
    eq(await header("ph-default").locator(".page-header-end h1").count(), 0)
  })

  await test("page-header: a header with no subtitle or actions renders neither", async () => {
    const h = header("ph-bare")
    eq(await h.locator(".page-header-subtitle").count(), 0)
    eq(await h.locator(".page-header-end").count(), 0)
    const bare = await rects("ph-bare")
    near(bare.titles.width, bare.header.width, 1)
    const full = await rects("ph-default")
    eq(full.titles.width < full.header.width - 20, true, "counter-precondition: actions take room beside the titles")
  })

  await test("page-header: actions rendered below the header land in its end, after its own", async () => {
    eq(JSON.stringify(await placeOf("Back up now")), JSON.stringify({ inHeader: true, inBody: false, group: true }))
    eq(await header("ph-portal-body").locator("button").count(), 0)
    const order = await header("ph-portal").locator(".page-header-end button").allTextContents()
    eq(JSON.stringify(order), JSON.stringify(["Schedule", "Back up now"]))
    const box = await header("ph-portal").evaluate((el) => {
      const h = el.querySelector(".page-header").getBoundingClientRect()
      const b = [...el.querySelectorAll("button")].find((x) => x.textContent === "Back up now").getBoundingClientRect()
      return { inside: b.top >= h.top && b.bottom <= h.bottom && b.right <= h.right + 1, right: h.right - b.right }
    })
    eq(box.inside, true)
    near(box.right, 0, 1)
  })

  await test("page-header: with the header gone, actions stay where they are written, and return with it", async () => {
    const toggle = page.locator('[data-pg="ph-portal-toggle"]')
    await toggle.click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="ph-portal"] .page-header'))
    eq(JSON.stringify(await placeOf("Back up now")), JSON.stringify({ inHeader: false, inBody: true, group: true }))
    await toggle.click()
    await page.waitForFunction(() => document.querySelector('[data-pg="ph-portal"] .page-header-end .page-header-actions'))
    eq(JSON.stringify(await placeOf("Back up now")), JSON.stringify({ inHeader: true, inBody: false, group: true }))
    eq(await page.getByRole("button", { name: "Back up now", exact: true }).count(), 1)
  })

  await test("page-header: actions that mount before the header still land in it", async () => {
    const h = header("ph-before")
    eq(await h.locator(".page-header-end button").allTextContents().then((t) => JSON.stringify(t)), JSON.stringify(["New client"]))
    eq(await h.locator(":scope > .page-header-actions").count(), 0)
  })

  await test("page-header: when every action is withheld, the header's end takes no room", async () => {
    const h = header("ph-before")
    const end = h.locator(".page-header-end")
    const titlesWidth = () => h.locator(".page-header-titles").evaluate((el) => el.getBoundingClientRect().width)
    const headerWidth = await h.locator(".page-header").evaluate((el) => el.getBoundingClientRect().width)
    eq(await end.evaluate((el) => getComputedStyle(el).display), "flex", "precondition: a filled end is shown")
    eq((await titlesWidth()) < headerWidth - 20, true, "precondition: the action takes room")
    await page.locator('[data-pg="ph-before-toggle"]').click()
    await page.waitForFunction(() => !document.querySelector('[data-pg="ph-before"] .page-header-actions button'))
    eq(await end.evaluate((el) => getComputedStyle(el).display), "none")
    near(await titlesWidth(), headerWidth, 1)
    await page.locator('[data-pg="ph-before-toggle"]').click()
    await page.waitForFunction(() => document.querySelector('[data-pg="ph-before"] .page-header-end .page-header-actions button'))
    eq(await end.evaluate((el) => getComputedStyle(el).display), "flex")
  })

  await test("page-header: an action that renders nothing leaves the end taking no room", async () => {
    const h = header("ph-gated")
    eq(await h.locator(".page-header-end .page-header-actions").count(), 1, "precondition: the gated group landed in the header")
    eq(await h.locator(".page-header-end .page-header-actions").evaluate((el) => el.hasChildNodes()), false, "precondition: it rendered nothing")
    const m = await h.evaluate((el) => ({
      display: getComputedStyle(el.querySelector(".page-header-end")).display,
      header: el.querySelector(".page-header").getBoundingClientRect().width,
      titles: el.querySelector(".page-header-titles").getBoundingClientRect().width,
    }))
    eq(m.display, "none")
    near(m.titles, m.header, 1)
  })

  await test("page-header: a caller's class and attributes reach the header and its actions", async () => {
    const h = header("ph-portal")
    eq(await h.locator(".page-header").evaluate((el) => el.className), "page-header pg-ph-backups")
    const group = h.locator(".page-header-end .page-header-actions")
    eq(await group.evaluate((el) => el.className), "page-header-actions pg-ph-backup-actions")
    eq(await group.getAttribute("data-pg"), "ph-portal-actions")
  })

  await test("page-header: a caller's ref on PageHeaderActions keeps its actions visible in the header", async () => {
    const m = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { PageHeader, PageHeaderActions, PageHeaderProvider } = await import(url)
      const mount = async (extra) => {
        const host = document.createElement("div")
        document.body.appendChild(host)
        const root = createRoot(host)
        let caller = null
        const props = extra ? { ref: (el) => { caller = el } } : {}
        root.render(
          h(PageHeaderProvider, null,
            h(PageHeader, { title: "Ref" }),
            h(PageHeaderActions, props, h("button", null, "Go"))))
        await new Promise((resolve) => setTimeout(resolve, 60))
        const button = host.querySelector("button")
        const out = {
          refSet: caller !== null,
          inHeader: !!button?.closest(".page-header-end"),
          endHidden: host.querySelector(".page-header-end").hidden,
          width: button.getBoundingClientRect().width,
        }
        root.unmount()
        host.remove()
        return out
      }
      return { plain: await mount(false), withRef: await mount(true) }
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/page-header/page-header.jsx`)
    eq(m.plain.endHidden, false, "counter-precondition: without a ref the action shows")
    eq(m.plain.width > 0, true, "counter-precondition: without a ref the action takes room")
    eq(m.withRef.refSet, true, "precondition: the caller's ref attached")
    eq(m.withRef.inHeader, true, "precondition: the action moved into the header")
    eq(m.withRef.endHidden, false)
    eq(m.withRef.width > 0, true)
  })

  await test("page-header: without a provider, actions render where they are written", async () => {
    const m = await header("ph-orphan").evaluate((el) => {
      const button = el.querySelector("button")
      return { group: button.parentElement.className, host: button.parentElement.parentElement === el, inHeader: !!button.closest(".page-header") }
    })
    eq(JSON.stringify(m), JSON.stringify({ group: "page-header-actions", host: true, inHeader: false }))
  })

  await test("page-header: the subtitle reads the muted token in the dark scheme too", async () => {
    const read = () =>
      header("ph-default").locator(".page-header-subtitle").evaluate((el) => {
        const probe = document.createElement("span")
        probe.style.color = "var(--muted-foreground)"
        el.append(probe)
        const want = getComputedStyle(probe).color
        probe.remove()
        return { got: getComputedStyle(el).color, want }
      })
    const settled = () => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
    const light = await read()
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    try {
      await settled()
      const dark = await read()
      eq(dark.got, dark.want)
      eq(dark.got === light.got, false, "counter-precondition: the scheme flip changed the color")
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
      await settled()
    }
  })

  await test("page-header: actionsOn subtitle draws the actions after the subtitle, under the title", async () => {
    const h = header("ph-subtitle")
    eq(await h.locator(":scope > .page-header-end").count(), 0)
    const row = h.locator(".page-header-subtitle-row")
    eq(await row.evaluate((el) => el.firstElementChild.textContent), PLACE)
    eq(await row.evaluate((el) => el.lastElementChild.className), "page-header-end")
    eq(await row.locator('button[aria-label="Rename Managed vDC"]').count(), 0)
    const r = await rects("ph-subtitle")
    eq(r.end.top >= r.title.bottom - 1, true, "the actions sit below the title")
    near(r.end.right, r.header.right, 1)
    near(r.subtitle.top + r.subtitle.height / 2, r.end.top + r.end.height / 2, 2)
  })

  await test("page-header: a clipped subtitle ends in an ellipsis and shows whole on focus", async () => {
    const text = header("ph-subtitle").locator(".truncate-text")
    const m = await text.evaluate((el) => ({ clipped: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).textOverflow }))
    eq(m.clipped, true)
    eq(m.overflow, "ellipsis")
    eq(await header("ph-default").locator(".truncate").count(), 0, "counter-precondition: off the subtitle row a subtitle is plain")
    await header("ph-subtitle").locator(".truncate").focus()
    await page.waitForFunction((text) => [...document.querySelectorAll(".truncate-tooltip")].some((el) => el.textContent === text && el.matches(":popover-open")), PLACE)
    await header("ph-subtitle").locator(".truncate").blur()
  })

  await test("page-header: a title action shares the title's row", async () => {
    const m = await header("ph-subtitle").evaluate((el) => {
      const h1 = el.querySelector("h1").getBoundingClientRect()
      const button = el.querySelector('button[aria-label="Rename Managed vDC"]').getBoundingClientRect()
      return { row: el.querySelector("h1").parentElement.className, h1: h1.top + h1.height / 2, button: button.top + button.height / 2, after: button.left >= h1.right }
    })
    eq(m.row, "page-header-title-row")
    near(m.button, m.h1, 2)
    eq(m.after, true)
    eq(await header("ph-default").locator(".page-header-title-row").count(), 0)
  })

  await test("page-header: a composed subtitle keeps its parts, unclipped; no subtitle keeps actions at the end", async () => {
    const sub = header("ph-composed").locator(".page-header-subtitle")
    eq(await sub.evaluate((el) => el.tagName), "P")
    eq(await sub.locator(".truncate-text").count(), 0)
    eq(JSON.stringify(await sub.locator("span").allTextContents()), JSON.stringify(["Dallas", "4 machines"]))
    const none = header("ph-subtitle-none")
    eq(await none.locator(".page-header-subtitle-row").count(), 0)
    eq(await none.locator(":scope > .page-header-end").textContent(), "Ask")
  })

  await test("page-header: the titles narrow before the actions wrap under them", async () => {
    const box = header("ph-resize")
    const at = async (px) => {
      await box.evaluate((el, px) => (el.style.inlineSize = `${px}px`), px)
      return box.evaluate((el) => {
        const h = el.querySelector(".page-header")
        const titles = el.querySelector(".page-header-titles").getBoundingClientRect()
        const end = el.querySelector(".page-header-end").getBoundingClientRect()
        const basis = parseFloat(getComputedStyle(el.querySelector(".page-header-titles")).flexBasis)
        return { titles: titles.width, titlesBottom: titles.bottom, endTop: end.top, endWidth: end.width, gap: parseFloat(getComputedStyle(h).columnGap), basis }
      })
    }
    const wide = await at(900)
    const floor = wide.basis + wide.gap + wide.endWidth
    const squeezed = await at(Math.round(floor + 24))
    eq(squeezed.titles < wide.titles, true, `titles ${squeezed.titles} under ${wide.titles}`)
    eq(squeezed.endTop < squeezed.titlesBottom, true, "the actions still share the row")
    const wrapped = await at(Math.round(floor - 24))
    eq(wrapped.endTop >= wrapped.titlesBottom, true, "the actions wrap under the titles")
    await box.evaluate((el) => (el.style.inlineSize = "100%"))
  })

  await test("page-header: a long unbroken title beside a title action stays inside the header", async () => {
    const m = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { PageHeader } = await import(url)
      const mount = async (withAction) => {
        const host = document.createElement("div")
        host.style.inlineSize = "320px"
        document.body.appendChild(host)
        const root = createRoot(host)
        root.render(h(PageHeader, { title: "Productioneastdatacenterprimarydatabasecluster", titleAction: withAction ? h("button", null, "Rename") : undefined }))
        await new Promise((resolve) => setTimeout(resolve, 60))
        const header = host.querySelector(".page-header").getBoundingClientRect().right
        const out = { header, h1: host.querySelector("h1").getBoundingClientRect().right, button: host.querySelector("button")?.getBoundingClientRect().right ?? null }
        root.unmount()
        host.remove()
        return out
      }
      return { plain: await mount(false), withAction: await mount(true) }
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/page-header/page-header.jsx`)
    eq(m.plain.h1 <= m.plain.header + 1, true, `counter-precondition: without a title action the title wraps, right ${m.plain.h1}`)
    eq(m.withAction.h1 <= m.withAction.header + 1, true, `title right ${m.withAction.h1}, header right ${m.withAction.header}`)
    eq(m.withAction.button <= m.withAction.header + 1, true, `title action right ${m.withAction.button}, header right ${m.withAction.header}`)
  })

  await test("page-header: right to left puts the title at the right and the actions at the left", async () => {
    const r = await rects("ph-rtl")
    near(r.end.left, r.header.left, 1)
    near(r.titles.right, r.header.right, 1)
    const m = await header("ph-rtl").evaluate((el) => {
      const h1 = el.querySelector("h1").getBoundingClientRect()
      const button = el.querySelector(".page-header-title-row button").getBoundingClientRect()
      return button.right <= h1.left
    })
    eq(m, true, "the title action follows the title to its left")
  })
}

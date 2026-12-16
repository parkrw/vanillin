import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "facts")

  const list = (pg) => page.locator(`[data-pg="${pg}"]`)
  const pairs = (pg) =>
    list(pg).evaluate((dl) =>
      [...dl.querySelectorAll(":scope > .facts-item")].map((item) => [
        item.querySelector(":scope > dt").textContent,
        item.querySelector(":scope > dd").textContent,
      ]),
    )
  // Resolves a token the way the element's own cascade would, so light-dark() and --text-scale match.
  const resolve = (locator, prop, value) =>
    locator.evaluate(
      (el, [prop, value]) => {
        const probe = document.createElement("span")
        probe.style.setProperty(prop, value)
        el.append(probe)
        const out = getComputedStyle(probe).getPropertyValue(prop)
        probe.remove()
        return out
      },
      [prop, value],
    )
  const styles = (locator, props) =>
    locator.evaluate((el, props) => {
      const cs = getComputedStyle(el)
      return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]))
    }, props)

  await test("each fact is a term over its definition inside a dl named by its label", async () => {
    const dl = list("facts-default")
    eq(await dl.evaluate((el) => el.tagName), "DL")
    eq(await dl.getAttribute("aria-label"), "Server")
    eq(await page.getByLabel("Server", { exact: true }).first().evaluate((el) => el.dataset.pg), "facts-default")
    eq(JSON.stringify(await pairs("facts-default")), JSON.stringify([
      ["Status", "Running"], ["Region", "Dallas"], ["Plan", "4 vCPU, 8 GB"], ["Restarts", "0"],
    ]))
  })

  await test("a node value renders inside its definition", async () => {
    eq(await list("facts-default").locator(".badge").evaluate((el) => el.parentElement.tagName), "DD")
  })

  await test("null and false items are skipped, the rest keep their order", async () => {
    eq(JSON.stringify(await pairs("facts-missing")), JSON.stringify([["Status", "Open"], ["Priority", "High"]]))
  })

  await test("an empty-string or zero item from `cond && fact` is skipped", async () => {
    eq(JSON.stringify(await pairs("facts-falsy")), JSON.stringify([["Status", "Open"]]))
  })

  await test("a fact keeps its own value when an earlier fact drops out", async () => {
    const factsUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/facts/facts.jsx`
    const [before, after] = await page.evaluate(async (factsUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const Component = reactModule.Component ?? reactModule.default.Component
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Facts } = await import(factsUrl)
      const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
      class Seen extends Component {
        constructor(props) {
          super(props)
          this.state = { first: props.start }
        }
        render() {
          return h("span", null, this.state.first)
        }
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const pairs = () =>
        [...host.querySelectorAll(".facts-item")].map((el) => [el.querySelector("dt").textContent, el.querySelector("dd").textContent])
      const render = async (withA) => {
        root.render(h(Facts, { items: [withA && { label: "A", value: h(Seen, { start: "a" }) }, { label: "B", value: h(Seen, { start: "b" }) }] }))
        await settle()
        return pairs()
      }
      const out = [await render(true), await render(false)]
      root.unmount()
      host.remove()
      return out
    }, factsUrl)
    eq(JSON.stringify(before), JSON.stringify([["A", "a"], ["B", "b"]]), "precondition: each fact shows its own value")
    eq(JSON.stringify(after), JSON.stringify([["B", "b"]]))
  })

  await test("an empty, missing or all-null items list renders nothing", async () => {
    const host = list("facts-empty")
    eq(await host.count(), 1, "the empty fixture is on the page")
    eq(await host.evaluate((el) => el.innerHTML), "")
  })

  await test("labels sit small, muted and uppercase over values at body size", async () => {
    const dl = list("facts-default")
    const term = dl.locator("dt").first()
    const value = dl.locator("dd").nth(1)
    const t = await styles(term, ["font-size", "color", "text-transform"])
    eq(t["font-size"], await resolve(dl, "font-size", "var(--text-xs)"))
    eq(t.color, await resolve(dl, "color", "var(--muted-foreground)"))
    eq(t["text-transform"], "uppercase")
    const body = await page.evaluate(() => getComputedStyle(document.body).fontSize)
    eq((await styles(value, ["font-size"]))["font-size"], await resolve(dl, "font-size", "var(--text-md)"))
    eq((await styles(value, ["font-size"]))["font-size"] !== t["font-size"], true, "value and label differ in size")
    near(parseFloat((await styles(value, ["font-size"]))["font-size"]), parseFloat(body), 0.01, "value at the body's size")
  })

  await test("the label color follows the dark scheme", async () => {
    const term = list("facts-default").locator("dt").first()
    const light = (await styles(term, ["color"])).color
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    try {
      const dark = (await styles(term, ["color"])).color
      eq(dark, await resolve(list("facts-default"), "color", "var(--muted-foreground)"))
      eq(dark !== light, true, "the color changed with the scheme")
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
    }
  })

  await test("a verbatim list keeps each label's case and spacing", async () => {
    const term = list("facts-verbatim").locator("dt").first()
    const s = await styles(term, ["text-transform", "letter-spacing"])
    eq(JSON.stringify(s), JSON.stringify({ "text-transform": "none", "letter-spacing": "normal" }))
    eq(await term.evaluate((el) => el.innerText), "{{brand}}")
    const plain = await styles(list("facts-default").locator("dt").first(), ["letter-spacing"])
    eq(plain["letter-spacing"] !== "normal", true, "a default label is tracked out")
  })

  await test("a ruled strip draws a hairline in the border token above, with margins; unruled drops both", async () => {
    const ruled = list("facts-default")
    const props = ["border-top-style", "border-top-width", "border-top-color", "padding-top", "margin-top", "margin-bottom"]
    const r = await styles(ruled, props)
    eq(r["border-top-style"], "solid")
    eq(r["border-top-width"], await resolve(ruled, "border-top-width", "var(--border-width)"))
    eq(r["border-top-color"], await resolve(ruled, "border-top-color", "var(--border)"))
    eq(r["padding-top"], await resolve(ruled, "padding-top", "var(--space-3)"))
    eq(r["margin-top"], await resolve(ruled, "margin-top", "var(--space-4)"))
    eq(r["margin-bottom"], r["margin-top"])
    eq(parseFloat(r["margin-top"]) > 0 && parseFloat(r["padding-top"]) > 0, true, "the ruled strip has space to drop")
    const u = await styles(list("facts-unruled"), props)
    eq(JSON.stringify([u["border-top-style"], u["padding-top"], u["margin-top"], u["margin-bottom"]]),
      JSON.stringify(["none", "0px", "0px", "0px"]))
  })

  await test("a wide fact spans the row while its neighbours share one", async () => {
    const rects = await list("facts-wide").evaluate((dl) => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width } }
      return { dl: box(dl), items: [...dl.children].map(box) }
    })
    const [phone, email, address] = rects.items
    near(phone.y, email.y, 1, "the narrow facts share a row")
    eq(phone.w < rects.dl.w / 2 + 1, true, `a narrow fact is at most half the strip (${phone.w} of ${rects.dl.w})`)
    near(address.w, rects.dl.w, 1, "the wide fact spans the strip")
    eq(address.y > phone.y, true, "the wide fact starts its own row")
  })

  await test("a list's class lands on the dl beside its block and modifier classes", async () => {
    eq(await list("facts-unruled").getAttribute("class"), "facts facts--unruled invoice-facts")
    eq(await list("facts-verbatim").getAttribute("class"), "facts facts--verbatim")
  })

  await test("an item's class lands on its fact beside the base classes", async () => {
    eq(JSON.stringify(await list("facts-wide").evaluate((dl) => [...dl.children].map((el) => el.className))),
      JSON.stringify(["facts-item", "facts-item", "facts-item facts-item--wide contact-address"]))
  })

  await test("a narrow strip stacks its facts and wraps a long value without scrolling sideways", async () => {
    const m = await list("facts-narrow").evaluate((dl) => {
      const [host, zone] = dl.children
      const value = host.querySelector("dd")
      const line = parseFloat(getComputedStyle(value).lineHeight) || parseFloat(getComputedStyle(value).fontSize) * 1.2
      return {
        frame: dl.parentElement.getBoundingClientRect().width,
        dl: dl.getBoundingClientRect().width,
        scroll: dl.scrollWidth,
        client: dl.clientWidth,
        stacked: zone.getBoundingClientRect().y > host.getBoundingClientRect().bottom - 1,
        lines: value.getBoundingClientRect().height / line,
        valueWidth: value.getBoundingClientRect().width,
      }
    })
    near(m.frame, 160, 1, "the fixture frame is narrow")
    eq(m.stacked, true, "the second fact moves to its own row")
    eq(m.scroll <= m.client, true, `no sideways overflow (${m.scroll} > ${m.client})`)
    eq(m.valueWidth <= m.dl + 0.5, true, "the value stays inside the strip")
    eq(m.lines >= 2, true, `the long value wraps (${m.lines.toFixed(2)} lines)`)
    const unwrapped = await list("facts-narrow").evaluate((dl) => {
      const value = dl.querySelector("dd")
      value.style.overflowWrap = "normal"
      const width = value.scrollWidth > value.clientWidth
      value.style.overflowWrap = ""
      return width
    })
    eq(unwrapped, true, "without overflow-wrap the unbroken value would overflow")
  })

  await test("right to left, the first fact sits at the right edge and its label is start-aligned there", async () => {
    const m = await list("facts-rtl").evaluate((dl) => {
      const r = (el) => el.getBoundingClientRect()
      const [first, second] = dl.children
      const range = document.createRange()
      range.selectNodeContents(first.querySelector("dt"))
      const text = range.getBoundingClientRect()
      return {
        dir: getComputedStyle(dl).direction,
        dlRight: r(dl).right,
        firstLeft: r(first).left,
        firstRight: r(first).right,
        secondRight: r(second).right,
        textLeft: text.left,
        textRight: text.right,
      }
    })
    eq(m.dir, "rtl")
    near(m.firstRight, m.dlRight, 1, "the first fact hugs the inline start, on the right")
    eq(m.secondRight < m.firstRight, true, "the second fact sits to its left")
    eq(m.textLeft - m.firstLeft > 10, true, "the label text is narrower than its fact, so its side is measurable")
    near(m.textRight, m.firstRight, 1, "the label text starts at the right edge")
    const ltr = await list("facts-default").evaluate((dl) => {
      const [first, second] = dl.children
      const range = document.createRange()
      range.selectNodeContents(first.querySelector("dt"))
      return {
        order: first.getBoundingClientRect().x < second.getBoundingClientRect().x,
        textLeft: range.getBoundingClientRect().left,
        firstLeft: first.getBoundingClientRect().left,
      }
    })
    eq(ltr.order, true, "left to right, the first fact sits at the left")
    near(ltr.textLeft, ltr.firstLeft, 1, "left to right, the label text starts at the left edge")
  })
}

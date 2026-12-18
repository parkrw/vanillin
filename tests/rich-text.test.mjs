import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "rich-text")

  const body = (pg) => page.locator(`[data-pg="${pg}"]`)
  const styles = (locator, props) =>
    locator.evaluate((el, props) => {
      const cs = getComputedStyle(el)
      return props.map((p) => cs.getPropertyValue(p))
    }, props)
  const rect = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    })
  // Renders <RichText {...props}> in a detached root and hands back what it put in the document.
  const render = (props, width = 300) =>
    page.evaluate(
      async ([url, props, width]) => {
        const reactModule = await import("/@id/react")
        const h = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { RichText } = await import(url)
        const host = document.createElement("div")
        host.style.inlineSize = `${width}px`
        document.body.append(host)
        const root = createRoot(host)
        root.render(h(RichText, props))
        while (!host.firstChild) await new Promise(requestAnimationFrame)
        const el = host.firstChild
        const out = {
          text: el.textContent,
          html: el.innerHTML,
          className: el.className,
          id: el.id,
          dir: el.dir,
          tags: [...el.children].map((child) => child.tagName),
          elements: el.querySelectorAll("*").length,
          overflow: el.scrollWidth - el.clientWidth,
          height: el.getBoundingClientRect().height,
        }
        root.unmount()
        host.remove()
        return out
      },
      [`/@fs/${repoRoot.replace(/^\//, "")}ui/rich-text/rich-text.jsx`, props, width],
    )
  const row = async (left, top, width) => {
    const shot = await page.screenshot({ clip: { x: Math.floor(left), y: Math.floor(top), width, height: 1 } })
    return page.evaluate(
      async ([b64, width]) => {
        const img = new Image()
        img.src = `data:image/png;base64,${b64}`
        await img.decode()
        const canvas = document.createElement("canvas")
        canvas.width = width
        canvas.height = 1
        const ctx = canvas.getContext("2d")
        ctx.drawImage(img, 0, 0, width, 1)
        const { data } = ctx.getImageData(0, 0, width, 1)
        return Array.from({ length: width }, (_, x) => data.slice(x * 4, x * 4 + 3).join(","))
      },
      [shot.toString("base64"), width],
    )
  }

  await test("each mark renders as its element and paints as one", async () => {
    const line = body("rt-default").locator("p").first()
    eq(JSON.stringify(await line.evaluate((p) => [...p.children].map((el) => [el.tagName, el.textContent]))),
      JSON.stringify([["STRONG", "older"], ["EM", "pinned"], ["U", "reboot"], ["S", "reinstall"]]))
    const [weight, fontStyle, decoration] = await styles(line, ["font-weight", "font-style", "text-decoration-line"])
    eq(JSON.stringify([weight, fontStyle, decoration]), JSON.stringify(["400", "normal", "none"]), "precondition: the line itself is plain")
    eq(Number((await styles(line.locator("strong"), ["font-weight"]))[0]) > 400, true)
    eq((await styles(line.locator("em"), ["font-style"]))[0], "italic")
    eq((await styles(line.locator("u"), ["text-decoration-line"]))[0], "underline")
    eq((await styles(line.locator("s"), ["text-decoration-line"]))[0], "line-through")
  })

  await test("code sits in mono on a tint of the text color", async () => {
    const code = body("rt-default").locator("code")
    eq(await code.textContent(), "dracut -f")
    const [font, background] = await styles(code, ["font-family", "background-color"])
    eq(font !== (await styles(body("rt-default"), ["font-family"]))[0], true, "the font differs from the body's")
    const box = await rect(code)
    await code.scrollIntoViewIfNeeded()
    const at = await rect(code)
    const pixels = await row(at.left - 6, (at.top + at.bottom) / 2, 10)
    eq(box.width > 0 && pixels[0] !== pixels[8], true, `the tint paints (${background}; ${pixels.join(" | ")})`)
  })

  await test("an empty line keeps its height", async () => {
    const heights = await body("rt-default").evaluate((el) => [...el.children].map((p) => p.getBoundingClientRect().height))
    eq(heights.length, 3)
    eq(heights[1] >= 20, true, `the empty line is ${heights[1]}px`)
  })

  await test("neighboring lines of one kind join into one block", async () => {
    eq(JSON.stringify(await body("rt-blocks").evaluate((el) => [...el.children].map((child) => [child.tagName, child.children.length]))),
      JSON.stringify([["P", 0], ["UL", 2], ["OL", 2], ["UL", 2], ["BLOCKQUOTE", 2]]))
    eq(JSON.stringify(await body("rt-blocks").locator("ol > li").evaluateAll((items) => items.map((li) => li.value))), "[3,4]")
    eq((await styles(body("rt-blocks").locator(".rich-text-list").first(), ["list-style-type"]))[0], "disc")
  })

  await test("a nine-digit number stays inside the body", async () => {
    const list = body("rt-numbers").locator("ol")
    await list.scrollIntoViewIfNeeded()
    const box = await rect(list)
    const item = await rect(list.locator("li").nth(1))
    const outside = await row(box.left - 16, (item.top + item.bottom) / 2, 16)
    const inside = []
    for (let y = item.top + 4; y < item.bottom - 4; y++) inside.push(...(await row(box.left, y, Math.floor(item.left - box.left))))
    eq(new Set(inside).size > 1, true, "precondition: the number paints in the list's padding")
    eq(new Set(outside).size, 1, `nothing paints past the edge (${outside.join(" | ")})`)
    const short = await rect(body("rt-blocks").locator("ol > li").first())
    eq(item.left - box.left > short.left - (await rect(body("rt-blocks"))).left, true, "a longer number gets a wider gutter")
  })

  await test("checklist boxes show their state, take their item's name and cannot be changed", async () => {
    const boxes = body("rt-blocks").getByRole("checkbox")
    const states = () => boxes.evaluateAll((els) => els.map((el) => [el.getAttribute("aria-checked"), el.disabled]))
    const before = JSON.stringify([["true", true], ["false", true]])
    eq(JSON.stringify(await states()), before)
    eq(await body("rt-blocks").getByRole("checkbox", { name: "backups verified", exact: true }).count(), 1)
    eq(await body("rt-blocks").getByRole("checkbox", { name: "failover tested", exact: true }).count(), 1)
    await boxes.nth(1).click({ force: true })
    await boxes.nth(1).evaluate((el) => el.click())
    eq(JSON.stringify(await states()), before)
    eq(await body("rt-blocks").locator(".rich-text-checklist").getAttribute("role"), "list")
  })

  await test("a checkbox is centered on its first line, at the touch-target floor too", async () => {
    const item = body("rt-blocks").locator(".rich-text-check").first()
    const offset = () =>
      item.evaluate((li) => {
        const box = li.querySelector(".checkbox").getBoundingClientRect()
        const text = li.querySelector(".rich-text-check-text").getBoundingClientRect()
        return { size: box.height, off: box.top + box.height / 2 - (text.top + parseFloat(getComputedStyle(li).lineHeight) / 2) }
      })
    const plain = await offset()
    near(plain.off, 0, 0.75)
    await body("rt-blocks").evaluate((el) => el.setAttribute("data-density", "compact"))
    try {
      const dense = await offset()
      eq(dense.size > plain.size, true, "precondition: the floor enlarged the box")
      near(dense.off, 0, 0.75)
    } finally {
      await body("rt-blocks").evaluate((el) => el.removeAttribute("data-density"))
    }
  })

  await test("a web link opens in a new tab without an opener or a referrer; a mail link does not", async () => {
    const links = await body("rt-links").locator("a").evaluateAll((els) =>
      els.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]),
    )
    eq(JSON.stringify(links), JSON.stringify([
      ["guide", "https://example.com/a", "_blank", "noopener noreferrer"],
      ["mail", "mailto:ops@example.com", null, null],
    ]))
  })

  await test("an address with any other scheme stays as typed text", async () => {
    eq(await body("rt-links").evaluate((el) => el.textContent),
      "guide mail [run](javascript:alert(1)) [mixed](JaVaScRiPt:alert) [data](data:text/html,x) [path](/settings)")
  })

  await test("a link takes the text color and an underline", async () => {
    const link = body("rt-bubble").locator("a")
    const [color, decoration] = await styles(link, ["color", "text-decoration-line"])
    eq(color, (await styles(body("rt-bubble"), ["color"]))[0])
    eq(color !== (await styles(body("rt-links"), ["color"]))[0], true, "precondition: the bubble has its own text color")
    eq(decoration, "underline")
  })

  await test("text without the format shows as stored, spaces and line breaks included", async () => {
    const el = body("rt-plain")
    eq(await el.evaluate((node) => node.textContent), "**not bold**\n\n  - not a list   <b>not markup</b>")
    eq(await el.evaluate((node) => node.childElementCount), 0)
    const collapsed = await el.evaluate((node) => {
      const height = node.getBoundingClientRect().height
      node.style.whiteSpace = "normal"
      const flat = node.getBoundingClientRect().height
      node.style.whiteSpace = ""
      return { height, flat }
    })
    near(collapsed.height, collapsed.flat * 3, 1, "three lines, where collapsed whitespace gives one")
  })

  await test("markup in a formatted body is text", async () => {
    const markup = "<b>x</b><img src=x onerror=alert(1)>"
    const out = await render({ text: markup, format: "md" })
    eq(out.text, markup)
    eq(out.elements, 1, "only the line's own paragraph")
  })

  await test("null text renders an empty body in either format", async () => {
    for (const format of [undefined, "md"]) {
      const out = await render({ text: null, format })
      eq(out.text, "", String(format))
    }
  })

  await test("className and other props land on the root, and dir can be set", async () => {
    const out = await render({ text: "a", className: "mine", id: "rt-id", dir: "rtl" })
    eq(JSON.stringify([out.className, out.id, out.dir]), JSON.stringify(["rich-text mine", "rt-id", "rtl"]))
    eq((await render({ text: "a" })).dir, "auto")
  })

  await test("empty items keep their line's height", async () => {
    const one = (await render({ text: "a", format: "md" })).height
    const out = await render({ text: "- \n1. \n- [ ] \n> ", format: "md" })
    eq(JSON.stringify(out.tags), JSON.stringify(["UL", "OL", "UL", "BLOCKQUOTE"]))
    near(out.height, one * 4, 2)
  })

  await test("a long unbroken word breaks inside a narrow bubble", async () => {
    const frame = await rect(body("rt-bubble-frame"))
    const content = body("rt-bubble-frame").locator(".bubble-content")
    const code = body("rt-bubble").locator("code")
    eq(await code.evaluate((el) => el.getClientRects().length) > 1, true, "precondition: the code is longer than a line")
    eq((await rect(content)).right <= frame.right + 0.5, true)
    eq(await content.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
    for (const prefix of ["", "- ", "12. ", "- [ ] ", "> "])
      eq((await render({ text: prefix + "w".repeat(200), format: "md" }, 120)).overflow, 0, JSON.stringify(prefix))
  })

  await test("code, links and the quote bar follow the dark scheme", async () => {
    const read = async () => [
      (await styles(body("rt-links").locator("a").first(), ["color"]))[0],
      (await styles(body("rt-default").locator("code"), ["background-color"]))[0],
      (await styles(body("rt-blocks").locator("blockquote"), ["border-inline-start-color"]))[0],
    ]
    const light = await read()
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    try {
      const dark = await read()
      eq(dark[0], (await styles(body("rt-links"), ["color"]))[0])
      for (const [i, part] of ["link", "code", "quote bar"].entries()) eq(dark[i] !== light[i], true, `${part}: ${light[i]} to ${dark[i]}`)
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
    }
  })

  await test("an Arabic body mirrors its quote bar, lists and checklist inside an English page", async () => {
    const rtl = body("rt-rtl")
    eq(await rtl.evaluate((el) => getComputedStyle(el.parentElement).direction), "ltr", "precondition: the page reads left to right")
    eq((await styles(rtl, ["direction"]))[0], "rtl")
    eq((await styles(body("rt-blocks"), ["direction"]))[0], "ltr", "an English body beside it does not")
    const box = await rect(rtl)
    const item = await rect(rtl.locator(".rich-text-list li").first())
    eq(item.right < box.right - 10, true, "the list's gutter is on the right")
    near(item.left, box.left, 1)
    const check = await rect(rtl.locator(".checkbox"))
    near(check.right, box.right, 1)

    const barSides = async (pg) => {
      const quote = body(pg).locator("blockquote")
      await quote.scrollIntoViewIfNeeded()
      const q = await rect(quote)
      const y = (q.top + q.bottom) / 2
      const left = await row(Math.ceil(q.left) - 2, y, 6)
      const right = await row(Math.floor(q.right) - 4, y, 6)
      return { left: new Set(left).size > 1, right: new Set(right).size > 1 }
    }
    eq(JSON.stringify(await barSides("rt-blocks")), JSON.stringify({ left: true, right: false }))
    eq(JSON.stringify(await barSides("rt-rtl")), JSON.stringify({ left: false, right: true }))
  })
}

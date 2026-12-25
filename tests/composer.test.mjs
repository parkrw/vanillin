import { readFileSync } from "node:fs"
import { join } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, engine, test, eq, near }) {
  await page.evaluate(() => sessionStorage.clear()).catch(() => {})
  await openRoute(page, baseUrl, "composer")
  const at = (path) => `/@fs/${repoRoot.replace(/^\//, "")}${path}`
  const keys = page.keyboard
  const chord = (await page.evaluate(async (url) => (await import(url)).sendKeys(), at("ui/shortcuts/shortcuts.jsx"))).split("+")[0]
  const same = (actual, expected, label) => eq(JSON.stringify(actual), JSON.stringify(expected), label)

  // Mounts <Composer> in its own root. window.__cp records every send and holds each answer until the test gives it.
  const mount = (options = {}) =>
    page.evaluate(
      async ([url, filesUrl, options]) => {
        const react = await import("/@id/react")
        const { createElement: h, Activity, StrictMode, useRef } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const createRoot = dom.createRoot ?? dom.default.createRoot
        const { Composer } = await import(url)
        const { useStagedAttachments } = await import(filesUrl)
        const { answer = "accept", upload, max, strict, dir, width = 560, draft, handlers = [], stops = [], ...props } = options
        if (draft) sessionStorage.setItem(draft.key, typeof draft.value === "string" ? draft.value : JSON.stringify(draft.value))
        const host = document.createElement("div")
        host.id = "cp-probe"
        host.style.cssText = `position: fixed; z-index: 99; inset-block-start: 80px; left: 20px; inline-size: ${width}px; background: var(--background)`
        if (dir) host.dir = dir
        document.body.append(host)
        const state = { sent: [], answers: [], uploads: {}, escaped: [], host, root: createRoot(host), props }
        state.onEscape = (event) => state.escaped.push(String(event.reason))
        addEventListener("unhandledrejection", state.onEscape)
        const onSend = (message) => {
          state.sent.push(message)
          if (answer === "accept") return true
          if (answer === "refuse") return false
          if (answer === "reject") return Promise.reject(new Error("offline"))
          if (answer === "throw") throw new Error("offline")
          return new Promise((resolve, reject) => state.answers.push({ resolve, reject }))
        }
        state.calls = []
        for (const name of handlers)
          props[name] = (event) => {
            state.calls.push(name)
            if (stops.includes(name)) event.preventDefault()
          }
        const send = (file) => new Promise((resolve, reject) => (state.uploads[file.name] = { resolve, reject }))
        function App({ extra }) {
          const files = useStagedAttachments(send, { max })
          state.ref = useRef(null)
          return h(Composer, { label: "Reply", placeholder: "Write here", ref: state.ref, onSend, files: upload ? files : undefined, ...state.props, ...extra })
        }
        const draw = (mode, extra) => {
          const shown = h(Activity, { mode }, h(App, { extra }))
          state.root.render(strict ? h(StrictMode, null, shown) : shown)
        }
        state.render = (extra) => draw("visible", extra)
        state.show = (mode) => draw(mode)
        window.__cp = state
        state.render()
        while (!host.querySelector(".composer-box")) await new Promise(requestAnimationFrame)
      },
      [at("ui/composer/composer.jsx"), at("ui/attachment-input/attachment-input.jsx"), options],
    )
  const unmount = () =>
    page.evaluate(async () => {
      for (const pending of window.__cp?.answers.splice(0) ?? []) pending.resolve(false)
      await new Promise((resolve) => setTimeout(resolve))
      window.__cp?.root.unmount()
      window.__cp?.host.remove()
      if (window.__cp) removeEventListener("unhandledrejection", window.__cp.onEscape)
      delete window.__cp
      sessionStorage.clear()
    })
  const withComposer = async (options, fn) => {
    await mount(options)
    try {
      await fn()
    } finally {
      await page.evaluate(() => document.querySelector("dialog.confirm[open]")?.close())
      await unmount()
    }
  }
  const probe = page.locator("#cp-probe")
  const box = probe.locator(".composer-box")
  const tool = (name) => probe.getByRole("toolbar").getByRole("button", { name, exact: true })
  const sendButton = probe.locator(".composer-send")
  const type = (text) => keys.type(text)
  const press = async (...names) => {
    for (const name of names) await keys.press(name)
  }
  const sent = () => page.evaluate(() => window.__cp.sent)
  const settle = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)))
  const rerender = async (extra) => {
    await page.evaluate((extra) => window.__cp.render(extra), extra)
    await settle()
  }
  const answer = async (how, value) => {
    await page.evaluate(([how, value]) => window.__cp.answers.shift()[how](how === "reject" ? new Error(value) : value), [how, value])
    await settle()
  }
  const held = (key = "k") => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)), key)
  const isHeld = async () => (await sendButton.getAttribute("aria-disabled")) === "true"
  const pressed = () => probe.locator('.composer-tool[aria-pressed="true"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))
  const shows = async (names, label) => {
    await page
      .waitForFunction((names) => JSON.stringify([...document.querySelectorAll('#cp-probe .composer-tool[aria-pressed="true"]')].map((el) => el.getAttribute("aria-label"))) === JSON.stringify(names), names, { timeout: 2000 })
      .catch(() => {})
    same(await pressed(), names, label)
  }
  // What the box would send now, read through a real send the caller refuses.
  const body = async () => {
    await page.evaluate(() => (window.__cp.sent.length = 0))
    await box.press(`${chord}+Enter`)
    await settle()
    return (await sent())[0]?.body
  }
  const select = (selector, from, to, end = selector) =>
    page.evaluate(
      ([selector, from, end, to]) => {
        const textOf = (selector) => document.createTreeWalker(document.querySelector(`#cp-probe .composer-box ${selector}`), NodeFilter.SHOW_TEXT).nextNode()
        document.querySelector("#cp-probe .composer-box").focus()
        getSelection().setBaseAndExtent(textOf(selector), from, textOf(end), to)
      },
      [selector, from, end, to ?? from],
    )
  // A DataTransfer built in the page, since Playwright cannot hand a File across.
  const transfer = (type, { html, text, files = [] } = {}, selector = ".composer-box") =>
    page.evaluate(
      ([type, html, text, files, selector]) => {
        const data = new DataTransfer()
        if (html !== undefined) data.setData("text/html", html)
        if (text !== undefined) data.setData("text/plain", text)
        for (const name of files) data.items.add(new File(["x"], name, { type: "image/png" }))
        const target = document.querySelector(`#cp-probe ${selector}`)
        const rect = target.getBoundingClientRect()
        const init = { bubbles: true, cancelable: true }
        const event =
          type === "paste"
            ? new ClipboardEvent(type, { ...init, clipboardData: data })
            : new DragEvent(type, { ...init, dataTransfer: data, clientX: rect.left + 20, clientY: rect.top + 18 })
        return target.dispatchEvent(event)
      },
      [type, html, text, files, selector],
    )
  const styles = (locator, props, pseudo) =>
    locator.evaluate((el, [props, pseudo]) => props.map((prop) => getComputedStyle(el, pseudo).getPropertyValue(prop)), [props, pseudo])

  await test("an empty box names itself, shows what to write, and holds Send", async () => {
    await withComposer({}, async () => {
      same(await probe.getByRole("toolbar", { name: "Formatting" }).getByRole("button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label"))),
        ["Bold", "Italic", "Underline", "Strikethrough", "Bulleted list", "Numbered list", "Checklist", "Link", "Code", "Quote"])
      const field = probe.getByRole("textbox", { name: "Reply" })
      eq(await field.getAttribute("aria-multiline"), "true")
      eq((await styles(field, ["content"], "::before"))[0].includes("Write here"), true, "the placeholder paints")
      eq(await isHeld(), true)
      await sendButton.click({ force: true })
      await box.press(`${chord}+Enter`)
      eq((await sent()).length, 0, "an empty box sends nothing")
      await box.click()
      await type("hi")
      eq((await styles(field, ["content"], "::before"))[0].includes("Write here"), false, "typing clears the placeholder")
      eq(await isHeld(), false)
      await press("Backspace", "Backspace")
      eq((await styles(field, ["content"], "::before"))[0].includes("Write here"), true, "and emptying the box brings it back")
      eq(await isHeld(), true)
      await type("   ")
      eq(await isHeld(), true, "spaces alone are nothing to send")
    })
  })

  await test("each mark from its key or its button paints and is written", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("plain ")
      await press(`${chord}+b`)
      await type("bold")
      await press(`${chord}+b`)
      await type(" ")
      await press(`${chord}+i`)
      await type("it")
      await press(`${chord}+i`)
      await type(" ")
      await press(`${chord}+u`)
      await type("under")
      await press(`${chord}+u`)
      await type(" ")
      await tool("Strikethrough").click()
      await type("gone")
      await tool("Strikethrough").click()
      await type(" end")
      eq(await body(), "plain **bold** *it* ++under++ ~~gone~~ end")
      const paint = (selector) => styles(box.locator(selector).first(), ["font-weight", "font-style", "text-decoration-line"])
      same(await paint("div"), ["400", "normal", "none"], "precondition: the line is plain")
      eq(Number((await paint("b, strong"))[0]) > 400, true)
      eq((await paint("i, em"))[1], "italic")
      eq((await paint("u"))[2], "underline")
      eq((await paint("s, strike"))[2], "line-through")
    })
  })

  await test("the toolbar shows the marks at the caret, and a mark pressed there until the caret moves", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "**bo** *it*\n1. num\n- dot\n- [ ] task\n> said [a](https://a.example) `cd`", format: "md" } } }, async () => {
      await select("strong", 1)
      await shows(["Bold"])
      await select("em", 1)
      await shows(["Italic"])
      await select("ol li", 1)
      await shows(["Numbered list"])
      await select("ul li", 1)
      await shows(["Bulleted list"])
      await select("li[data-checked]", 1)
      await shows(["Checklist"])
      await select("blockquote a", 0, 1)
      await shows(["Link", "Quote"])
      await select("blockquote code", 1)
      await shows(["Code", "Quote"])
      await select("ol li", 1)
      await tool("Bold").click()
      await shows(["Bold", "Numbered list"], "pressed at a caret")
      await press("ArrowRight")
      await shows(["Numbered list"], "and let go once the caret moves")
    })
  })

  await test("a tool pressed by mouse or from the keyboard acts on the selection and hands focus back", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("one two")
      await select("div", 0, 3)
      await tool("Bold").click()
      eq(await box.evaluate((el) => document.activeElement === el && getSelection().toString()), "one")
      await page.evaluate(() => getSelection().setBaseAndExtent(document.querySelector("#cp-probe .composer-box div").lastChild, 1, document.querySelector("#cp-probe .composer-box div").lastChild, 4))
      await settle()
      eq(await probe.locator('.composer-tool[tabindex="0"]').count(), 1, "the toolbar is one Tab stop")
      await probe.locator('.composer-tool[tabindex="0"]').focus()
      await press("Home", "ArrowRight", "Enter")
      eq(await box.evaluate((el) => document.activeElement === el), true)
      eq(await body(), "**one** *two*")
    })
  })

  await test("each list is typed item by item, and Enter on an empty item leaves it", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      for (const name of ["Bulleted list", "Numbered list", "Checklist"]) {
        await tool(name).click()
        await type("a")
        await press("Enter")
        await type("b")
        await press("Enter", "Enter")
        await shows([], `${name} is left`)
      }
      await type("out")
      eq(await body(), "- a\n- b\n1. a\n2. b\n- [ ] a\n- [ ] b\nout")
      same(await box.locator("ul, ol").evaluateAll((lists) => lists.map((list) => getComputedStyle(list.querySelector("li")).listStyleType)), ["disc", "decimal", "none"])
    })
  })

  await test("Checklist turns a bulleted list into one and back, and each list button takes its list off", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await tool("Bulleted list").click()
      await type("a")
      await press("Enter")
      await type("b")
      await tool("Checklist").click()
      eq(await body(), "- [ ] a\n- [ ] b")
      await tool("Bulleted list").click()
      eq(await body(), "- a\n- b")
      await press("ControlOrMeta+a")
      await tool("Numbered list").click()
      eq(await body(), "1. a\n2. b")
      await press("ControlOrMeta+a")
      await tool("Checklist").click()
      eq(await body(), "- [ ] a\n- [ ] b")
      await press("ControlOrMeta+a")
      await tool("Checklist").click()
      eq(await body(), "a\nb")
    })
  })

  await test("a bullet made beside a checklist leaves the checklist's marks alone", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "- [x] done\nnext", format: "md" } } }, async () => {
      await select("div", 1)
      await tool("Bulleted list").click()
      eq(await body(), "- [x] done\n- next")
      await tool("Checklist").click()
      eq(await body(), "- [x] done\n- [ ] next")
    })
  })

  for (const dir of ["ltr", "rtl"]) {
    await test(`${dir}: a press on an item's box checks it, a press on its words does not, and neither moves focus in`, async () => {
      const words = dir === "rtl" ? "مهمة" : "task"
      await withComposer({ dir, answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: `- [ ] ${words}`, format: "md" } } }, async () => {
        const item = box.locator("li")
        const spot = await item.evaluate((li) => {
          const rect = li.getBoundingClientRect()
          const rtl = getComputedStyle(li).direction === "rtl"
          return { rtl, y: rect.top + 10, gutter: rtl ? rect.right + 14 : rect.left - 14, words: rtl ? rect.right - 8 : rect.left + 8 }
        })
        eq(spot.rtl, dir === "rtl", "precondition: the item reads in this direction")
        const before = await styles(item, ["background-color"], "::before")
        await page.mouse.click(spot.gutter, spot.y)
        eq((await held()).text, `- [x] ${words}`)
        eq(await item.getAttribute("aria-description"), "Checked")
        eq((await styles(item, ["background-color"], "::before"))[0] !== before[0], true, "the box fills")
        eq(await box.evaluate((el) => document.activeElement === el), false)
        await page.mouse.click(spot.words, spot.y)
        eq((await held()).text, `- [x] ${words}`, "the words only take the caret")
        await press(`${chord}+Shift+Enter`)
        eq((await held()).text, `- [ ] ${words}`, "the chord unchecks the item at the caret")
        eq(await probe.locator(".composer-notice").textContent(), "Not checked")
        eq((await sent()).length, 0, "and sends nothing")
      })
    })
  }

  await test("an item added after a checked one starts unchecked, and Enter before its words keeps it checked", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "- [x] done", format: "md" } } }, async () => {
      await select("li", 4)
      await press("Enter")
      await type("new")
      eq(await body(), "- [x] done\n- [ ] new")
      await select("li", 0)
      await press("Enter")
      eq(await body(), "- [ ] \n- [x] done\n- [ ] new")
    })
  })

  await test("Quote goes on and off, replaces a list, and Enter on an empty quote line leaves it", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("said")
      await tool("Quote").click()
      eq(await body(), "> said")
      eq(parseFloat((await styles(box.locator("blockquote"), ["border-inline-start-width"]))[0]) > 0, true, "the bar paints")
      await press("Enter")
      await type("twice")
      await press("Enter", "Enter")
      await type("reply")
      eq(await body(), "> said\n> twice\nreply")
      await tool("Bulleted list").click()
      await tool("Quote").click()
      eq(await body(), "> said\n> twice\n> reply")
      await tool("Numbered list").click()
      eq(await body(), "> said\n> twice\n1. reply")
      await select("blockquote", 1)
      await tool("Quote").click()
      eq(await body(), "said\n> twice\n1. reply")
    })
  })

  await test("Code starts at a caret and is stepped out of, wraps a selection, and comes off again", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("run ")
      await tool("Code").click()
      await shows(["Code"])
      await type("ls -l")
      await tool("Code").click()
      await type(" now")
      eq(await body(), "run `ls -l` now")
      await press("ControlOrMeta+a", "Backspace")
      await type("run ")
      await tool("Code").click()
      await type("ls -l")
      await press("Enter")
      await shows([], "a new line starts as words")
      await type("then")
      eq(await body(), "run `ls -l`\nthen")
      eq((await styles(box.locator("code"), ["font-family"]))[0] !== (await styles(box, ["font-family"]))[0], true)
      await select("code", 2)
      await tool("Code").click()
      eq(await body(), "run ls -l\nthen")
      eq(await box.locator("code").count(), 0)
      await press("ControlOrMeta+a", "Backspace")
      await type("say hello *there*")
      await select("", 4, 9)
      await tool("Code").click()
      eq(await body(), "say `hello` \\*there\\*")
      await tool("Code").click()
      eq(await body(), "say hello \\*there\\*")
    })
  })

  await test("Code over two lines wraps each, and a selection of spaces stays as it was", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("cd tmp")
      await press("Enter")
      await type("ls now")
      await select("div:first-child", 0, 2, "div:last-child")
      await tool("Code").click()
      eq(await body(), "`cd tmp`\n`ls` now")
      await tool("Code").click()
      eq(await body(), "cd tmp\nls now", "and comes off both")
      await press("ControlOrMeta+a", "Backspace")
      await type("a  b")
      await page.evaluate(() => {
        const text = document.createTreeWalker(document.querySelector("#cp-probe .composer-box"), NodeFilter.SHOW_TEXT).nextNode()
        getSelection().setBaseAndExtent(text, 1, text, 3)
      })
      await tool("Code").click()
      eq((await body()).replaceAll("`", ""), "a  b")
    })
  })

  const linkDialog = page.locator("dialog.confirm[open]")
  const address = page.getByRole("textbox", { name: "Address" })
  const openLink = async () => {
    await tool("Link").click()
    await linkDialog.waitFor()
  }
  const dialogGone = () => page.waitForFunction(() => !document.querySelector("dialog.confirm")).then(settle)

  await test("Link wraps the selection once its address is given, and typing carries on in the box", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("see docs")
      await select("div", 4, 8)
      await openLink()
      await address.fill("https://example.com/docs")
      await press("Enter")
      await dialogGone()
      eq(await box.evaluate((el) => document.activeElement === el && getSelection().toString()), "docs", "the selection is back")
      await press("ArrowRight")
      await type(" ok")
      eq(await body(), "see [docs](https://example.com/docs) ok")
      same(await box.locator("a").evaluate((a) => [a.target, a.rel]), ["_blank", "noopener noreferrer"])
      eq(parseFloat((await styles(box.locator("a"), ["border-block-end-width"]))[0]) > 0, true, "the link is underlined")
    })
  })

  await test("the link dialog names an address it refuses and holds Save", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await openLink()
      eq(await linkDialog.getByRole("button", { name: "Save" }).isDisabled(), true, "nothing to save yet")
      for (const bad of ["javascript:alert(1)", "data:text/html,x", "/settings"]) {
        await address.fill(bad)
        eq((await linkDialog.locator(".confirm-error").textContent()).startsWith(`${bad} cannot be linked`), true)
        eq(await linkDialog.getByRole("button", { name: "Save" }).isDisabled(), true, bad)
      }
      await address.fill("mailto:ops@example.com")
      eq(await linkDialog.locator(".confirm-error").count(), 0)
      await linkDialog.getByRole("button", { name: "Save" }).click()
      await dialogGone()
      eq(await body(), "[mailto:ops@example.com](mailto:ops@example.com)", "with nothing selected the address is the text")
      eq(await box.locator("a").getAttribute("target"), null)
    })
  })

  await test("Link on a link edits its address, an emptied address takes it off, and Cancel puts the caret back", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "go [here](https://a.example/) now", format: "md" } } }, async () => {
      await select("a", 2)
      await openLink()
      eq(await address.inputValue(), "https://a.example/")
      await address.fill("https://b.example/")
      await press("Enter")
      await dialogGone()
      eq(await body(), "go [here](https://b.example/) now")
      await openLink()
      await press("Escape")
      await dialogGone()
      await type("X")
      eq(await body(), "go [heXre](https://b.example/) now")
      await openLink()
      await address.fill("")
      await press("Enter")
      await dialogGone()
      eq(await body(), "go heXre now")
    })
  })

  await test("a link answered after the box moved to another draft changes nothing there", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k2", value: { owner: null, text: "second", format: "md" } } }, async () => {
      await box.click()
      await type("first")
      await openLink()
      await address.fill("https://example.com")
      await rerender({ draftKey: "k2" })
      await press("Enter")
      await dialogGone()
      eq(await box.textContent(), "second")
      eq((await held("k2")).text, "second")
    })
  })

  const HOSTILE = `<meta charset="utf-8"><style>p{color:red}</style><script>window.__pwned = "script"</script>
    <p onclick="window.__pwned = 'click'" class="evil" id="evil" style="position:fixed">Hi <b onmouseover="window.__pwned = 'over'">there</b><img src="/nope.png" onerror="window.__pwned = 'img'"></p>
    <svg onload="window.__pwned = 'svg'"><text>vector</text></svg><iframe srcdoc="<script>parent.__pwned = 'frame'</script>"></iframe>
    <p><a href="javascript:window.__pwned='link'">run</a> <a href="JaVa&#10;ScRiPt:window.__pwned='link'">mixed</a> <a href="data:text/html,x">data</a> <a href="https://ok.example/a" onclick="window.__pwned='a'" ping="https://spy.example">fine</a></p>
    <form action="https://spy.example"><input value="field"><button>Press</button></form><span style="display:none">hidden</span>`

  for (const way of ["paste", "drop"]) {
    await test(`hostile markup by ${way} arrives rebuilt: no script runs and nothing of the original is in the box`, async () => {
      await withComposer({ answer: "refuse" }, async () => {
        await box.click()
        // Every node the box ever receives, so markup put in and taken out again is seen too.
        await page.evaluate(() => {
          delete window.__pwned
          window.__seen = []
          const note = (node) => node.nodeType === 1 && window.__seen.push(node, ...node.querySelectorAll("*"))
          window.__watch = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach(note)))
          window.__watch.observe(document.querySelector("#cp-probe .composer-box"), { childList: true, subtree: true })
        })
        eq(await transfer(way, { html: HOSTILE, text: "fallback" }), false, "the browser's own insert is stopped")
        await settle()
        const seen = await page.evaluate(() => {
          window.__watch.disconnect()
          return {
            pwned: window.__pwned ?? null,
            tags: [...new Set(window.__seen.map((el) => el.localName))].sort(),
            attributes: [...new Set(window.__seen.flatMap((el) => el.getAttributeNames()))].filter((name) => name !== "style").sort(),
            links: [...document.querySelectorAll("#cp-probe .composer-box a")].map((a) => a.getAttribute("href")),
          }
        })
        eq(seen.tags.length > 0, true, "precondition: something was inserted")
        eq(seen.pwned, null)
        same(seen.tags.filter((tag) => !["a", "b", "br", "div", "span", "strong"].includes(tag)), [])
        same(seen.attributes, ["href", "rel", "target"])
        same(seen.links, ["https://ok.example/a"])
        eq(await body(), "Hi **there**\nrun mixed data [fine](https://ok.example/a)")
      })
    })
  }

  await test("markup copied and pasted with the keys keeps its formatting, at the caret", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("ab")
      await press("ArrowLeft")
      await page.evaluate(() => {
        const source = document.createElement("textarea")
        source.id = "cp-source"
        source.value = "x"
        source.style.cssText = "position: fixed; z-index: 100; top: 0; left: 0"
        source.addEventListener("copy", (event) => {
          event.clipboardData.setData("text/html", '<p>one <b>two</b> <img src="x" onerror="window.__pwned = 1"></p>')
          event.clipboardData.setData("text/plain", "one two")
          event.preventDefault()
        })
        document.body.append(source)
      })
      try {
        await page.locator("#cp-source").focus()
        await press("ControlOrMeta+a", "ControlOrMeta+c")
        await page.evaluate(() => {
          window.__cp.ref.current.focus()
          document.addEventListener("paste", (event) => (window.__carried = event.clipboardData.types.includes("text/html")), { capture: true, once: true })
        })
        await press("ControlOrMeta+v")
        await settle()
        // Headless WebKit on Linux hands a paste only the plain text.
        const carried = await page.evaluate(() => window.__carried)
        eq(carried || engine === "webkit", true, "precondition: the markup came across")
        eq(await body(), carried ? "aone **two**b" : "aone twob")
        eq(await page.evaluate(() => window.__pwned ?? null), null)
      } finally {
        await page.evaluate(() => document.querySelector("#cp-source").remove())
      }
    })
  })

  await test("undo takes a paste back out", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await transfer("paste", { html: "<ul><li>pasted</li></ul>" })
      await settle()
      eq(await box.locator("li").count(), 1, "precondition: it went in")
      await press("ControlOrMeta+z")
      eq(await box.locator("li").count(), 0)
      eq(await isHeld(), true, "and the box knows it is empty")
    })
  })

  await test("code pasted at either end of a line stays code", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("then")
      await select("", 0)
      await transfer("paste", { html: "<code>cd</code>" })
      await box.evaluate((el) => {
        getSelection().selectAllChildren(el)
        getSelection().collapseToEnd()
      })
      await transfer("paste", { html: "<p>a <code>ls</code></p><p><code>pwd</code></p>" })
      eq(await body(), "`cd`thena `ls`\n`pwd`")
    })
  })

  await test("plain text is pasted as typed, line by line, and its markers stay text", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await transfer("paste", { text: "2 * 3 * 4\n- not a list\n<b>raw</b>" })
      eq(await body(), "2 \\* 3 \\* 4\n\\- not a list\n<b>raw</b>")
      eq(await box.locator("b, li").count(), 0)
    })
  })

  await test("text dragged inside the box moves, and with Ctrl it is copied", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      const drag = (ctrlKey) =>
        page.evaluate((ctrlKey) => {
          const el = document.querySelector("#cp-probe .composer-box")
          const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
          const range = document.createRange()
          range.setStart(text, 0)
          const left = range.getBoundingClientRect()
          const at = text.data.indexOf("MOVE")
          el.focus()
          getSelection().setBaseAndExtent(text, at, text, at + 4)
          const data = new DataTransfer()
          data.setData("text/plain", "MOVE")
          const init = { bubbles: true, cancelable: true, dataTransfer: data, ctrlKey, clientX: left.left + 1, clientY: left.top + 8 }
          text.parentElement.dispatchEvent(new DragEvent("dragstart", init))
          text.parentElement.dispatchEvent(new DragEvent("drop", init))
        }, ctrlKey)
      await box.click()
      await type("start MOVE end")
      await drag(false)
      eq(await body(), "MOVEstart  end")
      await press("ControlOrMeta+a", "Backspace")
      await type("start MOVE end")
      await drag(true)
      eq(await body(), "MOVEstart MOVE end")
    })
  })

  await test("pasted documents keep the marks, lists, tables and code the dialect has", async () => {
    const cases = [
      ['<b style="font-weight:normal" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700">Bold</span><span> and </span><span style="font-style:italic">slanted</span><span style="text-decoration:underline"> under</span><span style="text-decoration:line-through">gone</span></p></b>', "**Bold** and *slanted* ++under++~~gone~~"],
      ["<h2>Title</h2><p>an <img src=x> image</p>", "**Title**\nan image"],
      ["<p>\n  one\n   two  </p>\n<p>  three <b> four </b> five</p>", "one two\nthree **four** five"],
      ["<pre>ls  -l\ncd /tmp</pre>", "`ls  -l`\n`cd /tmp`"],
      ['<span style="white-space: pre-wrap">one </span>', "one "],
      ['<p>one </p><p style="white-space: pre"> two </p>', "one\n two "],
      ["a <br><br> b", "a\n\nb"],
      ['<ul><li><input type="checkbox" checked disabled> shipped</li><li><input type="checkbox" disabled> next</li></ul>', "- [x] shipped\n- [ ] next"],
      ['<ul><li><button role="checkbox" aria-checked="true"></button><span>read</span></li></ul>', "- [x] read"],
      ["<ul><li>outer<ul><li>inner</li></ul></li><li>next</li></ul>", "- outer\n- inner\n- next"],
      ['<ol start="4"><li>four</li><li value="9">nine</li><li>ten</li></ol>', "4. four\n9. nine\n10. ten"],
      ["<table><tr><td><p>name</p></td><td>size</td></tr><tr><td>web</td><td>8</td></tr></table>", "name\tsize\nweb\t8"],
      ["<blockquote><p>said</p><p>twice</p></blockquote>", "> said\n> twice"],
      ['<p>a<span hidden>b</span><span style="visibility:hidden">c</span></p>', "a"],
      ['<a href="/settings">path</a> <a href="mailto:a@b.example">mail</a>', "path [mail](mailto:a@b.example)"],
      ["<p></p><script>x</script>", ""],
    ]
    const read = await page.evaluate(
      async ([url, cases]) => {
        const { readHtml, writeLines } = await import(url)
        return cases.map(([html]) => writeLines(readHtml(html)))
      },
      [at("ui/composer/composer-dom.js"), cases],
    )
    cases.forEach(([html, expected], index) => eq(read[index], expected, html))
  })

  await test("a stored message loads and reads back unchanged, and a numbered list renumbers when an item goes", async () => {
    const stored = [
      "That fixed it, **thank you**. `dracut -f`",
      "- [x] web-02 on *8 vCPU*",
      "- [ ] web-03",
      "",
      "3. reboot",
      "4. check",
      "> quoted [link](https://x.example/a%20b)",
      "- ++under++ and ~~strike~~",
    ].join("\n")
    const read = await page.evaluate(
      async ([url, stored]) => {
        const { buildLines, readLines, writeLines } = await import(url)
        const into = (text) => {
          const root = document.createElement("div")
          root.append(buildLines(text))
          return root
        }
        const list = into("1. a\n2. b\n3. c\n7. g")
        list.querySelectorAll("li")[1].remove()
        return [writeLines(readLines(into(stored))), writeLines(readLines(list))]
      },
      [at("ui/composer/composer-dom.js"), stored],
    )
    same(read, [stored, "1. a\n2. c\n7. g"])
  })

  await test("a numbered item split from one with its own number takes the next", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "1. a\n7. g", format: "md" } } }, async () => {
      await select("li:last-child", 1)
      await press("Enter")
      await type("h")
      eq(await body(), "1. a\n7. g\n8. h")
    })
  })

  await test("a paste of text and an image keeps the text, and an image alone is attached", async () => {
    await withComposer({ upload: true }, async () => {
      await box.click()
      await transfer("paste", { text: "A1", files: ["cell.png"] })
      eq(await box.textContent(), "A1")
      eq(await probe.locator(".attachment").count(), 0)
      eq(await transfer("paste", { files: ["shot.png"] }), false)
      eq(await transfer("paste", { html: '<img src="x">', files: ["web.png"] }), false)
      await settle()
      same(await probe.locator(".attachment-title").allTextContents(), ["shot.png", "web.png"])
      eq(await box.textContent(), "A1")
    })
  })

  for (const [name, options] of [["takes none", {}], ["is full", { upload: true, max: 0 }]]) {
    for (const formatting of [true, false]) {
      await test(`a file dropped or pasted on a ${formatting ? "formatted" : "plain"} box that ${name} goes nowhere, and the page stays`, async () => {
        await withComposer({ ...options, formatting }, async () => {
          eq(await transfer("dragover", { files: ["shot.png"] }), false)
          eq(await transfer("drop", { files: ["shot.png"] }), false, "the browser does not open the file")
          await transfer("paste", { files: ["shot.png"] })
          eq(await box.evaluate((el) => el.querySelector("img") === null && (el.value ?? el.textContent)), "")
          eq(await probe.locator(".attachment").count(), 0)
          eq(await isHeld(), true)
          eq(await probe.locator(".composer").getAttribute("data-dragging"), null)
        })
      })
    }
  }

  await test("a file dragged over a box that takes files marks it, and a drop attaches it", async () => {
    await withComposer({ upload: true, accept: ".png" }, async () => {
      const composer = probe.locator(".composer")
      eq((await styles(composer, ["outline-style"]))[0], "none", "precondition: unmarked")
      await transfer("dragenter", { files: ["shot.png"] })
      eq((await styles(composer, ["outline-style"]))[0], "dashed")
      await transfer("drop", { files: ["shot.png", "run.exe"] })
      eq((await styles(composer, ["outline-style"]))[0], "none")
      same(await probe.locator(".attachment-title").allTextContents(), ["shot.png"])
    })
  })

  await test("Send waits for every upload, then carries the ids and clears the files", async () => {
    await withComposer({ upload: true }, async () => {
      const chooser = page.waitForEvent("filechooser")
      await probe.getByRole("button", { name: "Attach files" }).click()
      await (await chooser).setFiles([{ name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") }])
      await box.click()
      await type("log")
      eq(await isHeld(), true, "held while it uploads")
      await box.press(`${chord}+Enter`)
      eq((await sent()).length, 0)
      await page.evaluate(() => window.__cp.uploads["a.png"].resolve({ id: "f1" }))
      await settle()
      eq(await isHeld(), false)
      await sendButton.click()
      await settle()
      same(await sent(), [{ body: "log", format: "md", attachmentIds: ["f1"] }])
      eq(await probe.locator(".attachment").count(), 0)
      eq(await box.textContent(), "")
    })
  })

  await test("a refused upload holds Send until its card is removed", async () => {
    await withComposer({ upload: true }, async () => {
      await transfer("drop", { files: ["bad.png"] })
      await box.click()
      await type("log")
      await page.evaluate(() => window.__cp.uploads["bad.png"].reject(new Error("too large")))
      await probe.getByText("too large").waitFor()
      eq(await isHeld(), true)
      await probe.getByRole("button", { name: "Remove bad.png" }).click()
      eq(await isHeld(), false)
    })
  })

  await test("a file added while a send is on its way stays for the next one", async () => {
    await withComposer({ upload: true, answer: "wait" }, async () => {
      await transfer("drop", { files: ["one.png"] })
      await page.evaluate(() => window.__cp.uploads["one.png"].resolve({ id: "f1" }))
      await box.click()
      await type("first")
      await press(`${chord}+Enter`)
      await transfer("drop", { files: ["two.png"] })
      await answer("resolve", true)
      same(await probe.locator(".attachment-title").allTextContents(), ["two.png"])
    })
  })

  for (const formatting of [true, false]) {
    const kind = formatting ? "formatted" : "plain"
    const format = formatting ? { format: "md" } : {}

    await test(`${kind}: an accepted send empties the box and its draft, and typing carries on`, async () => {
      await withComposer({ formatting, draftKey: "k", draftOwner: "u1" }, async () => {
        await box.click()
        await type("go *now*")
        eq((await held()).text, formatting ? "go \\*now\\*" : "go *now*", "held as it is typed")
        await press("Enter")
        eq((await sent()).length, 0, "Enter alone writes a line")
        await press(`${chord}+Enter`)
        await settle()
        same(await sent(), [{ body: formatting ? "go \\*now\\*" : "go *now*", ...format, attachmentIds: [] }])
        eq(await held(), null)
        await type("next")
        eq((await held()).text, "next")
      })
    })

    for (const how of ["refuse", "reject", "throw"]) {
      await test(`${kind}: a send the caller ${how}s keeps the text, the files and the draft, and nothing escapes`, async () => {
        await withComposer({ formatting, upload: true, answer: how, draftKey: "k" }, async () => {
          await transfer("drop", { files: ["one.png"] })
          await page.evaluate(() => window.__cp.uploads["one.png"].resolve({ id: "f1" }))
          await box.click()
          await type("kept")
          await press(`${chord}+Enter`)
          await settle()
          eq((await sent()).length, 1, "precondition: it was sent")
          eq(await box.evaluate((el) => el.value ?? el.textContent), "kept")
          eq((await held()).text, "kept")
          eq(await probe.locator(".attachment").count(), 1)
          same(await page.evaluate(() => window.__cp.escaped), [])
          eq(await isHeld(), false, "and it can be sent again")
        })
      })
    }

    await test(`${kind}: a second send on the way does nothing, and text typed meanwhile stays`, async () => {
      await withComposer({ formatting, answer: "wait", draftKey: "k" }, async () => {
        await box.click()
        await type("first")
        await press(`${chord}+Enter`, `${chord}+Enter`)
        await sendButton.click({ force: true })
        eq((await sent()).length, 1)
        eq(await sendButton.textContent(), "Sending")
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type(" more")
        await answer("resolve", true)
        eq(await sendButton.textContent(), "Send")
        eq(await box.evaluate((el) => el.value ?? el.textContent), "first more")
        eq((await held()).text, "first more")
      })
    })

    await test(`${kind}: a box gone before its answer lets the draft go, unless more was typed`, async () => {
      for (const [more, left] of [["", null], [" more", "sent more"]]) {
        await withComposer({ formatting, answer: "wait", draftKey: "k" }, async () => {
          await box.click()
          await type("sent")
          await press(`${chord}+Enter`)
          await type(more)
          await page.evaluate(() => window.__cp.root.render(null))
          await settle()
          eq(await box.count(), 0, "precondition: gone")
          await answer("resolve", true)
          eq((await held())?.text ?? null, left)
          same(await page.evaluate(() => window.__cp.escaped), [])
        })
      }
    })

    await test(`${kind}: an answer that lands after a switch to another draft leaves that draft alone`, async () => {
      await withComposer({ formatting, answer: "wait", draftKey: "k", draft: { key: "k2", value: { owner: null, text: "same" } } }, async () => {
        await box.click()
        await type("same")
        await press(`${chord}+Enter`)
        await rerender({ draftKey: "k2" })
        await answer("resolve", true)
        eq(await box.evaluate((el) => el.value ?? el.textContent), "same")
        eq((await held("k2")).text, "same")
        eq(await held("k"), null, "the sent draft is let go")
      })
    })

    await test(`${kind}: an answer that lands after a switch away and back empties the sent box`, async () => {
      await withComposer({ formatting, answer: "wait", draftKey: "k" }, async () => {
        await box.click()
        await type("same")
        await press(`${chord}+Enter`)
        await rerender({ draftKey: "k2" })
        await rerender({ draftKey: "k" })
        eq(await box.evaluate((el) => el.value ?? el.textContent), "same", "precondition: the held draft came back")
        await answer("resolve", true)
        eq(await held("k"), null, "precondition: the send was accepted")
        eq(await box.evaluate((el) => el.value ?? el.textContent), "")
      })
    })

    await test(`${kind}: focus() after a switch lands at the end of the other draft`, async () => {
      await withComposer({ formatting, draftKey: "k", draft: { key: "k2", value: { owner: null, text: "second", format: "md" } } }, async () => {
        await box.click()
        await type("first")
        await box.evaluate((el) => el.blur())
        await rerender({ draftKey: "k2" })
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type("!")
        eq(await box.evaluate((el) => el.value ?? el.textContent), "second!")
      })
    })

    await test(`${kind}: a draft comes back for its owner alone`, async () => {
      const value = { owner: "u2", text: "theirs" }
      await withComposer({ formatting, draftKey: "k", draftOwner: "u1", draft: { key: "k", value } }, async () => {
        eq(await box.evaluate((el) => el.value ?? el.textContent), "")
        same(await held(), value, "and stays held")
        await rerender({ draftOwner: "u2" })
        eq(await box.evaluate((el) => el.value ?? el.textContent), "theirs")
        await rerender({ draftOwner: "u1" })
        eq(await box.evaluate((el) => el.value ?? el.textContent), "", "and leaves with its owner")
        await box.click()
        await type(" ")
        same(await held(), value, "a space is no draft, so theirs is not let go")
        await type("mine")
        eq((await held()).owner, "u1", "words take the key over")
      })
    })

    await test(`${kind}: storage that throws, or holds something else, leaves the editor working`, async () => {
      await withComposer({ formatting, draftKey: "k", draft: { key: "k", value: "{not json" } }, async () => {
        await page.evaluate(() => {
          window.__storage = [Storage.prototype.getItem, Storage.prototype.setItem, Storage.prototype.removeItem]
          for (const name of ["getItem", "setItem", "removeItem"])
            Storage.prototype[name] = () => {
              throw new DOMException("full", "QuotaExceededError")
            }
        })
        try {
          await box.click()
          await type("works")
          await press(`${chord}+Enter`)
          await settle()
          eq((await sent())[0]?.body, "works")
          eq(await box.evaluate((el) => el.value ?? el.textContent), "")
        } finally {
          await page.evaluate(() => ([Storage.prototype.getItem, Storage.prototype.setItem, Storage.prototype.removeItem] = window.__storage))
        }
      })
    })

    await test(`${kind}: past the limit the box is invalid, says by how much and holds Send`, async () => {
      await withComposer({ formatting, maxLength: 5 }, async () => {
        const border = () => styles(probe.locator(".composer"), ["border-top-color"])
        await box.click()
        await type("abcde")
        eq(await box.getAttribute("aria-invalid"), null)
        eq(await isHeld(), false, "the limit itself is fine")
        await settle()
        const calm = await border()
        await type("f")
        const status = probe.locator(".composer-status")
        eq(await status.textContent(), "1 character over the limit")
        await type("gh")
        eq(await status.textContent(), "3 characters over the limit")
        eq(await box.getAttribute("aria-invalid"), "true")
        eq(await box.getAttribute("aria-describedby"), await status.getAttribute("id"))
        await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
        eq((await border())[0] !== calm[0], true, "the border changes")
        await press(`${chord}+Enter`)
        eq((await sent()).length, 0)
        await press("Backspace", "Backspace", "Backspace")
        eq(await status.textContent(), "")
        eq(await isHeld(), false)
      })
    })

    await test(`${kind}: focus() lands after the draft, then returns to the caret, and append() adds below`, async () => {
      await withComposer({ formatting, draftKey: "k", draft: { key: "k", value: { owner: null, text: "one\ntwo" } } }, async () => {
        const focus = () => page.evaluate(() => window.__cp.ref.current.focus())
        await focus()
        await type("!")
        eq((await held()).text, "one\ntwo!")
        await press("ArrowLeft")
        await box.evaluate((el) => el.blur())
        await focus()
        await type("?")
        eq((await held()).text, "one\ntwo?!")
        await page.evaluate(() => window.__cp.ref.current.append("*a*\nb"))
        eq((await held()).text, formatting ? "one\ntwo?!\n\n\\*a\\*\nb" : "one\ntwo?!\n\n*a*\nb")
        await press("ControlOrMeta+a", "Backspace")
        await page.evaluate(() => window.__cp.ref.current.append("alone"))
        eq((await held()).text, "alone")
      })
    })

    // One evaluate, so nothing renders between the call and the key.
    await test(`${kind}: a key pressed right after append() lands after the appended text`, async () => {
      await withComposer({ formatting, draftKey: "k", draft: { key: "k", value: { owner: null, text: "one" } } }, async () => {
        await page.evaluate(() => {
          window.__cp.ref.current.focus()
          window.__cp.ref.current.append("two")
          document.execCommand("insertText", false, "!")
        })
        eq((await held()).text, formatting ? "one!\n\ntwo" : "one\n\ntwo!")
      })
    })

    await test(`${kind}: a key pressed right after a send is accepted starts the next message`, async () => {
      await withComposer({ formatting, answer: "wait", draftKey: "k" }, async () => {
        await box.click()
        await type("first")
        await box.press(`${chord}+Enter`)
        await page.evaluate(async () => {
          window.__cp.answers.shift().resolve(true)
          for (let i = 0; i < 50 && sessionStorage.getItem("k"); i++) await null
          document.execCommand("insertText", false, "next")
        })
        eq((await held()).text, "next")
      })
    })

    await test(`${kind}: keys pressed while an IME is composing are its own`, async () => {
      await withComposer({ formatting }, async () => {
        await box.click()
        await type("go")
        const fire = (init) =>
          box.evaluate((el, [init, mod]) => el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, [mod]: true, ...init })), [init, chord === "Meta" ? "metaKey" : "ctrlKey"])
        eq(await fire({ key: "Enter", isComposing: true }), true)
        eq(await fire({ key: "Enter", keyCode: 229 }), true)
        eq(await fire({ key: "b", isComposing: true }), true)
        eq((await sent()).length, 0)
        eq(await fire({ key: "Enter" }), false, "counter-precondition: the same chord sends otherwise")
        eq((await sent()).length, 1)
      })
    })
  }

  await test("plain: two appends in a row both land, and one made through a kept handle while the box is hidden joins the draft", async () => {
    await withComposer({ formatting: false, draftKey: "k" }, async () => {
      await page.evaluate(() => {
        window.__cp.handle = window.__cp.ref.current
        window.__cp.handle.append("one")
        window.__cp.handle.append("two")
        window.__cp.show("hidden")
      })
      await settle()
      eq(await page.evaluate(() => window.__cp.ref.current), null, "precondition: the hidden box let its handle go")
      await page.evaluate(() => window.__cp.handle.append("three"))
      eq((await held()).text, "one\n\ntwo\n\nthree")
      await page.evaluate(() => window.__cp.show("visible"))
      await settle()
      eq(await box.inputValue(), "one\n\ntwo\n\nthree", "and shows once the box does")
    })
  })

  await test("a box with no draft key holds nothing, and an emptied one lets its draft go", async () => {
    await withComposer({}, async () => {
      await box.click()
      await type("passing")
      eq(await page.evaluate(() => sessionStorage.length), 0)
      await rerender({ draftKey: "k" })
      await box.click()
      await type("a")
      eq((await held()).text, "a")
      await press("Backspace")
      eq(await held(), null)
    })
  })

  await test("a draft survives a switch between formatted and plain, rewritten only once typed in", async () => {
    await withComposer({ formatting: false, draftKey: "k", draft: { key: "k", value: { owner: null, text: "**hi** [a](https://a.example)", format: "md" } } }, async () => {
      eq(await box.inputValue(), "hi a (https://a.example)")
      eq((await held()).format, "md", "still as it was held")
      await box.click()
      await type("!")
      eq((await held()).format, undefined)
      await rerender({ formatting: true })
      eq(await box.textContent(), (await held()).text)
      eq(await box.locator("a, strong").count(), 0, "plain text is taken as typed")
    })
  })

  await test("a draft restores once under StrictMode", async () => {
    await withComposer({ strict: true, draftKey: "k", draft: { key: "k", value: { owner: null, text: "**hi**", format: "md" } } }, async () => {
      eq(await box.locator("strong").count(), 1)
      eq(await box.textContent(), "hi")
    })
  })

  await test("a plain body is sent and counted without the space around it", async () => {
    await withComposer({ formatting: false, maxLength: 4 }, async () => {
      await box.click()
      await type("  a  b  ")
      eq(await probe.locator(".composer-status").textContent(), "")
      eq(await body(), "a  b")
    })
  })

  await test("an Activity hide and show keeps the text, and the toolbar still follows the caret", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "**bo** it", format: "md" } } }, async () => {
      await select("strong", 2)
      await type("ld")
      for (const mode of ["hidden", "visible"]) {
        await page.evaluate((mode) => window.__cp.show(mode), mode)
        await settle()
      }
      eq(await box.textContent(), "bold it")
      await select("strong", 1)
      await shows(["Bold"])
    })
  })

  await test("the markers count toward the limit", async () => {
    await withComposer({ maxLength: 5 }, async () => {
      await box.click()
      await press(`${chord}+b`)
      await type("abc")
      eq(await probe.locator(".composer-status").textContent(), "2 characters over the limit")
    })
  })

  await test("the grip resizes a line at a time from the keys and by drag, never under minLines", async () => {
    await withComposer({ minLines: 3 }, async () => {
      const grip = probe.getByRole("separator", { name: "Message box height" })
      const height = () => box.evaluate((el) => el.getBoundingClientRect().height)
      const line = await box.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
      const opened = await height()
      near(opened, line * 3 + 16, 1)
      eq(await grip.getAttribute("aria-valuetext"), "3 lines")
      await grip.focus()
      await press("ArrowDown")
      near(await height(), opened, 0.5, "already at its least")
      await press("ArrowUp", "ArrowUp")
      near(await height(), opened + line * 2, 1)
      eq(await grip.getAttribute("aria-valuetext"), "5 lines")
      const spot = await grip.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      })
      await page.mouse.move(spot.x, spot.y)
      await page.mouse.down()
      await page.mouse.move(spot.x, spot.y - 30, { steps: 3 })
      await page.mouse.up()
      near(await height(), opened + line * 2 + 30, 1.5)
      await grip.focus()
      await press("Home")
      near(await height(), opened, 1)
      eq((await styles(grip, ["touch-action"]))[0], "none")
    })
  })

  await test("minLines sets the opening height in a plain box too, and a raised one lifts the box", async () => {
    await withComposer({ formatting: false, minLines: 4 }, async () => {
      const read = () => box.evaluate((el) => [el.getBoundingClientRect().height, parseFloat(getComputedStyle(el).lineHeight)])
      const [height, line] = await read()
      near(height, line * 4 + 16, 1)
      await rerender({ minLines: 8 })
      near((await read())[0], line * 8 + 16, 1)
    })
  })

  await test("rtl: an empty box reads from the page, and typed text from its own first letter", async () => {
    const direction = () => box.evaluate((el) => getComputedStyle(el).direction)
    for (const formatting of [true, false]) {
      await withComposer({ formatting, dir: "rtl" }, async () => {
        eq(await direction(), "rtl")
        await box.click()
        await type("abc")
        eq(await direction(), "ltr")
      })
      await withComposer({ formatting }, async () => {
        eq(await direction(), "ltr")
        await box.click()
        await type("مرحبا")
        eq(await direction(), "rtl")
      })
    }
  })

  await test("rtl: the toolbar and footer mirror", async () => {
    const order = () =>
      probe.evaluate((el) => {
        const left = (selector) => el.querySelector(selector).getBoundingClientRect().left
        return [left(".composer-tool:first-child") < left(".composer-tool:last-child"), left(".composer-attach") < left(".composer-send")]
      })
    await withComposer({ upload: true }, async () => same(await order(), [true, true], "counter-precondition: ltr"))
    await withComposer({ upload: true, dir: "rtl" }, async () => same(await order(), [false, false]))
  })

  await test("at a phone's width nothing spills, and every tool is at least 24px", async () => {
    await withComposer({ upload: true, width: 280, maxLength: 3 }, async () => {
      await box.click()
      await type("a-long-unbroken-word-that-has-to-wrap-inside-the-box")
      const read = await probe.evaluate((el) => {
        const edge = el.getBoundingClientRect()
        const parts = [...el.querySelectorAll(".composer, .composer-tool, .composer-footer > :not([hidden]), .composer-box")]
        return {
          spills: parts.filter((part) => part.getBoundingClientRect().right > edge.right + 0.5 || part.getBoundingClientRect().left < edge.left - 0.5).map((part) => part.className),
          scrolls: el.querySelector(".composer-box").scrollWidth - el.querySelector(".composer-box").clientWidth,
          small: [...el.querySelectorAll("button")].filter((button) => button.getBoundingClientRect().width < 24 || button.getBoundingClientRect().height < 24).length,
        }
      })
      same(read, { spills: [], scrolls: 0, small: 0 })
    })
  })

  await test("code that does not fit moves down whole, leaving no empty chip behind", async () => {
    await withComposer({ width: 240 }, async () => {
      await box.click()
      await type("Two things before the window: ")
      await tool("Code").click()
      await type("dracut")
      const read = await box.locator("code").evaluate((code) => [code.getClientRects().length, code.getBoundingClientRect().top > code.parentElement.getBoundingClientRect().top + 10])
      same(read, [1, true])
    })
  })

  await test("the composer's own words are the caller's to set", async () => {
    await withComposer({ upload: true, labels: { send: "Envoyer", attach: "Joindre", bold: "Gras", toolbar: "Mise en forme", linkAddress: "Adresse" } }, async () => {
      eq(await sendButton.textContent(), "Envoyer")
      eq(await probe.getByRole("button", { name: "Joindre" }).count(), 1)
      eq(await probe.getByRole("toolbar", { name: "Mise en forme" }).getByRole("button", { name: "Gras" }).count(), 1)
      eq(await probe.getByRole("button", { name: "Italic" }).count(), 1, "the rest keep their default")
      await box.click()
      await openLink()
      eq(await page.getByRole("textbox", { name: "Adresse" }).count(), 1)
      await press("Escape")
      await dialogGone()
    })
  })

  for (const scheme of ["light", "dark"]) {
    await test(`${scheme}: an unchecked box and the grip clear 3:1, and axe finds nothing`, async () => {
      await page.evaluate(readFileSync(join(repoRoot, "node_modules/axe-core/axe.min.js"), "utf-8"))
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), scheme === "dark")
      try {
        await withComposer({ upload: true, maxLength: 4, draftKey: "k", draft: { key: "k", value: { owner: null, text: "- [ ] a\n- [x] b [c](https://c.example) `d`\n> e", format: "md" } } }, async () => {
          await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
          const read = await probe.evaluate(async (el) => {
            const canvas = document.createElement("canvas")
            canvas.width = canvas.height = 1
            const ctx = canvas.getContext("2d", { willReadFrequently: true })
            const ground = getComputedStyle(document.body).backgroundColor
            const luminance = (...colors) => {
              ctx.clearRect(0, 0, 1, 1)
              for (const color of colors) {
                ctx.fillStyle = color
                ctx.fillRect(0, 0, 1, 1)
              }
              const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
              return 0.2126 * r + 0.7152 * g + 0.0722 * b
            }
            const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            const surface = getComputedStyle(el.querySelector(".composer")).backgroundColor
            const against = (color) => ratio(luminance(ground, surface, color), luminance(ground, surface))
            const result = await window.axe.run(el)
            return {
              check: against(getComputedStyle(el.querySelector("li"), "::before").borderTopColor),
              grip: against(getComputedStyle(el.querySelector(".composer-grip"), "::before").borderTopColor),
              violations: result.violations.filter((v) => v.id !== "region").map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`),
            }
          })
          same(read.violations, [])
          eq(read.check >= 3, true, `checkbox edge ${read.check.toFixed(2)}:1`)
          eq(read.grip >= 3, true, `grip ${read.grip.toFixed(2)}:1`)
        })
      } finally {
        await page.evaluate(() => document.documentElement.classList.remove("dark"))
      }
    })
  }

  await test("a link made beside a mailto link leaves its address alone", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "[mail](mailto:a@b.example) docs", format: "md" } } }, async () => {
      await page.evaluate(() => {
        const el = document.querySelector("#cp-probe .composer-box")
        const text = el.querySelector("div").lastChild
        el.focus()
        getSelection().setBaseAndExtent(text, 1, text, 5)
      })
      await openLink()
      await address.fill("https://x.example/docs")
      await press("Enter")
      await dialogGone()
      eq(await body(), "[mail](mailto:a@b.example) [docs](https://x.example/docs)")
    })
  })

  await test("an image pasted into a full formatted box is stopped", async () => {
    await withComposer({ upload: true, max: 0 }, async () => {
      await box.click()
      eq(await transfer("paste", { files: ["shot.png"] }), false, "the browser does not insert the image")
    })
  })

  await test("marks pressed at a caret add up, and a second press lets one go", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await press(`${chord}+b`, `${chord}+u`)
      await type("x")
      eq(await body(), "**++x++**")
    })
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await press(`${chord}+b`, `${chord}+b`)
      await type("x")
      eq(await body(), "x")
    })
  })

  await test("an answer that lands after a switch between formatted and plain empties the box", async () => {
    for (const formatting of [true, false]) {
      await withComposer({ answer: "wait", formatting, draftKey: "k" }, async () => {
        await box.click()
        await type("2 * 3")
        await press(`${chord}+Enter`)
        await rerender({ formatting: !formatting })
        eq(await box.evaluate((el) => el.value ?? el.textContent), "2 * 3", "precondition: the text came along")
        await answer("resolve", true)
        eq(await box.evaluate((el) => el.value ?? el.textContent), "")
        eq(await held(), null)
      })
    }
  })

  await test("a web link changed to an email address no longer opens a tab", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "[ops](https://a.example/)", format: "md" } } }, async () => {
      await select("a", 1)
      eq(await box.locator("a").getAttribute("target"), "_blank", "precondition")
      await openLink()
      await address.fill("mailto:ops@a.example")
      await press("Enter")
      await dialogGone()
      same(await box.locator("a").evaluate((a) => [a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]), ["mailto:ops@a.example", null, null])
    })
  })

  await test("an accepted send lets go of a draft held in the other format", async () => {
    await withComposer({ formatting: false, draftKey: "k", draft: { key: "k", value: { owner: null, text: "**hi**", format: "md" } } }, async () => {
      await box.click()
      await press(`${chord}+Enter`)
      await settle()
      eq((await sent())[0]?.body, "hi", "precondition: it was sent")
      eq(await box.inputValue(), "", "precondition: the box was emptied")
      same(await held(), null)
    })
  })

  await test("an accepted send lets go of a draft whose marks changed on the way", async () => {
    await withComposer({ answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("hello")
      await press(`${chord}+Enter`)
      await press("ControlOrMeta+a", `${chord}+b`)
      eq((await held()).text, "**hello**", "precondition: the mark was held")
      await answer("resolve", true)
      eq(await box.textContent(), "", "precondition: the box was emptied")
      same(await held(), null)
    })
  })

  await test("a send accepted while an Activity hides the box empties it", async () => {
    await withComposer({ answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("sent")
      await press(`${chord}+Enter`)
      eq((await sent()).length, 1, "precondition: it was sent")
      await page.evaluate(() => window.__cp.show("hidden"))
      await settle()
      await answer("resolve", true)
      same(await held(), null, "precondition: the send was accepted")
      await page.evaluate(() => window.__cp.show("visible"))
      await settle()
      eq(await box.textContent(), "")
      eq(await isHeld(), true)
    })
  })

  await test("Checklist over a bullet and a checked item keeps the check", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "- a\n- [x] b", format: "md" } } }, async () => {
      await select("li:first-child", 0, 1, "li:last-child")
      await tool("Checklist").click()
      eq(await body(), "- [ ] a\n- [x] b")
    })
  })

  await test("checking a second item is announced like the first", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "- [ ] a\n- [ ] b", format: "md" } } }, async () => {
      await select("li:first-child", 1)
      await press(`${chord}+Shift+Enter`)
      eq(await probe.locator(".composer-notice").textContent(), "Checked", "precondition: the first is announced")
      await page.evaluate(() => {
        window.__said = 0
        window.__ear = new MutationObserver(() => window.__said++)
        window.__ear.observe(document.querySelector("#cp-probe .composer-notice"), { childList: true, characterData: true, subtree: true })
      })
      await select("li:last-child", 1)
      await press(`${chord}+Shift+Enter`)
      await settle()
      eq((await held()).text, "- [x] a\n- [x] b", "precondition: the second is checked")
      eq(await page.evaluate(() => (window.__ear.disconnect(), window.__said > 0)), true)
    })
  })

  await test("an accepted send lets go of a plain draft that ended in a blank line", async () => {
    await withComposer({ formatting: false, draftKey: "k" }, async () => {
      await box.click()
      await type("hello")
      await press("Enter")
      eq((await held()).text, "hello\n", "precondition: held with its blank line")
      await rerender({ formatting: true })
      await box.press(`${chord}+Enter`)
      await settle()
      eq((await sent())[0]?.body, "hello", "precondition: it was sent")
      eq(await box.textContent(), "", "precondition: the box was emptied")
      same(await held(), null)
    })
  })

  await test("an address cleared after the send was accepted leaves the box empty", async () => {
    await withComposer({ answer: "wait", draftKey: "k", draft: { key: "k", value: { owner: null, text: "[here](https://a.example/)", format: "md" } } }, async () => {
      await select("a", 2)
      await press(`${chord}+Enter`)
      eq((await sent()).length, 1, "precondition: the send is on its way")
      await openLink()
      await answer("resolve", true)
      eq(await box.textContent(), "", "precondition: the box was emptied")
      await address.fill("")
      await press("Enter")
      await dialogGone()
      eq(await box.textContent(), "")
      same(await held(), null)
    })
  })

  await test("an image pasted beside empty text is attached", async () => {
    await withComposer({ upload: true }, async () => {
      await box.click()
      eq(await transfer("paste", { text: "", files: ["shot.png"] }), false, "the browser does not insert the image")
      await settle()
      same(await probe.locator(".attachment-title").allTextContents(), ["shot.png"])
    })
  })

  await test("files staged for one draft do not go out with another", async () => {
    await withComposer({ upload: true, draftKey: "k" }, async () => {
      await transfer("drop", { files: ["one.png"] })
      await page.evaluate(() => window.__cp.uploads["one.png"].resolve({ id: "f1" }))
      await settle()
      await rerender({ draftKey: "k2" })
      await box.click()
      await type("other")
      await press(`${chord}+Enter`)
      await settle()
      same(await sent(), [{ body: "other", format: "md", attachmentIds: [] }])
    })
  })

  await test("a box opened again before its answer empties once the send is accepted", async () => {
    await withComposer({ answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("sent")
      await press(`${chord}+Enter`)
      await page.evaluate(() => window.__cp.root.render(null))
      await settle()
      await rerender()
      eq(await box.textContent(), "sent", "precondition: the held draft came back")
      await answer("resolve", true)
      same(await held(), null, "precondition: the send was accepted")
      eq(await box.textContent(), "")
    })
  })

  await test("a link is applied while another modal is open underneath", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await page.evaluate(() => {
        const open = (child) => {
          const dialog = document.createElement("dialog")
          dialog.className = "cp-stack"
          if (child) dialog.append(child)
          document.body.append(dialog)
          dialog.showModal()
        }
        open()
        open(window.__cp.host)
      })
      try {
        await box.click()
        await type("docs")
        await select("div", 0, 4)
        await openLink()
        await address.fill("https://example.com/docs")
        await press("Enter")
        await dialogGone()
        eq(await body(), "[docs](https://example.com/docs)")
      } finally {
        await page.evaluate(() => document.querySelectorAll(".cp-stack").forEach((el) => el.remove()))
      }
    })
  })

  await test("an ordered list pasted three levels deep keeps each level's number", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await transfer("paste", { html: "<ol><li>a<ol><li>b<ol><li>c</li></ol></li></ol></li></ol>" })
      eq(await body(), "1. a\n1. b\n1. c")
    })
  })

  await test("another draft does not keep the last one's pressed tools", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "- a", format: "md" } } }, async () => {
      await select("ul li", 1)
      await shows(["Bulleted list"], "precondition")
      await box.evaluate((el) => {
        el.blur()
        getSelection().removeAllRanges()
      })
      await settle()
      await rerender({ draftKey: "k2" })
      eq(await box.textContent(), "", "precondition: the other draft is empty")
      same(await pressed(), [])
    })
  })

  await test("lines pasted into an item make items of their own: unchecked, and numbered on", async () => {
    for (const [text, expected] of [["- [x] a", "- [x] ab\n- [ ] c\n- [ ] d"], ["1. x\n7. a", "1. x\n7. ab\n8. c\n9. d"]]) {
      await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text, format: "md" } } }, async () => {
        await select("li:last-child", 1)
        await transfer("paste", { text: "b\nc\nd" })
        eq(await body(), expected)
      })
    }
  })



  for (const [text, name, typed, expected] of [
    ["hello", "Code", "ls", "hello`ls`"],
    ["- a", "Checklist", "", "- [ ] a"],
  ]) {
    await test(`${name} pressed before the box is visited acts on the draft's last line`, async () => {
      await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text, format: "md" } } }, async () => {
        eq(await box.evaluate((el) => document.activeElement === el), false, "precondition: never focused")
        await tool(name).click()
        if (typed) await type(typed)
        eq(await body(), expected)
      })
    })
  }

  await test("a tool pressed after a send, or with everything selected, acts inside the lines", async () => {
    await withComposer({}, async () => {
      await box.click()
      await type("one")
      await press(`${chord}+Enter`)
      await settle()
      await tool("Code").click()
      await type("ls")
      await press(`${chord}+Enter`)
      await settle()
      same((await sent()).map((message) => message.body), ["one", "`ls`"])
    })
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "- a\n- b", format: "md" } } }, async () => {
      await box.evaluate((el) => {
        el.focus()
        getSelection().selectAllChildren(el)
      })
      await shows(["Bulleted list"])
      await tool("Checklist").click()
      eq(await body(), "- [ ] a\n- [ ] b")
    })
  })

  await test("a file added to a send accepted while hidden does not go out with another draft", async () => {
    await withComposer({ upload: true, answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("first")
      await press(`${chord}+Enter`)
      eq((await sent()).length, 1, "precondition: it was sent")
      await transfer("drop", { files: ["two.png"] })
      await page.evaluate(() => window.__cp.uploads["two.png"].resolve({ id: "f2" }))
      await settle()
      await page.evaluate(() => window.__cp.show("hidden"))
      await settle()
      await answer("resolve", true)
      await rerender({ draftKey: "k2" })
      await box.click()
      await type("other")
      await press(`${chord}+Enter`)
      await settle()
      same((await sent())[1], { body: "other", format: "md", attachmentIds: [] })
    })
  })

  await test("a hidden box lets go of a draft another box sent", async () => {
    await mount({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "sent", format: "md" } } })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
      window.__first.show("hidden")
    })
    await settle()
    try {
      await withComposer({ draftKey: "k" }, async () => {
        eq(await box.textContent(), "sent", "precondition: both hold the draft")
        await box.press(`${chord}+Enter`)
        await settle()
        same(await held(), null, "precondition: the send was accepted")
        await page.evaluate(() => window.__first.show("visible"))
        await settle()
        eq(await page.locator("#cp-first .composer-box").textContent(), "")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  const withFullStorage = async (fn) => {
    await page.evaluate(() => {
      window.__setItem = Storage.prototype.setItem
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError")
      }
    })
    try {
      await fn()
    } finally {
      await page.evaluate(() => (Storage.prototype.setItem = window.__setItem))
    }
  }
  const sendUnheld = async () => {
    await page.evaluate(() => window.__cp.ref.current.focus())
    await type(" new")
    await press(`${chord}+Enter`)
    await settle()
    eq((await sent())[0]?.body, "old new", "precondition: it was sent")
  }
  // An owner of its own for each test: words that did not fit are kept in memory for the owner, past sessionStorage.clear().
  let owners = 0
  const old = () => ({ draftKey: "k", draftOwner: ++owners, draft: { key: "k", value: { owner: owners, text: "old", format: "md" } } })

  await test("an accepted send lets go of a draft whose last write did not fit", async () => {
    await withComposer(old(), () =>
      withFullStorage(async () => {
        await sendUnheld()
        eq(await box.textContent(), "", "precondition: the box was emptied")
        same(await held(), null)
      }),
    )
  })

  for (const [way, leave] of [
    ["closed", () => page.evaluate(() => window.__cp.root.render(null))],
    ["hidden", () => page.evaluate(() => window.__cp.show("hidden"))],
    ["on another draft", () => rerender({ draftKey: "k2" })],
  ]) {
    await test(`a box ${way} before its answer lets go of a draft whose last write did not fit`, async () => {
      await withComposer({ ...old(), answer: "wait" }, () =>
        withFullStorage(async () => {
          await sendUnheld()
          await leave()
          await settle()
          eq((await held())?.text, "old", "precondition: the last write did not fit")
          await answer("resolve", true)
          same(await held(), null)
        }),
      )
    })
  }

  await test("a box opened again shows the words that did not fit, and empties once their send is accepted", async () => {
    await withComposer({ ...old(), answer: "wait" }, () =>
      withFullStorage(async () => {
        await sendUnheld()
        await page.evaluate(() => window.__cp.root.render(null))
        await settle()
        await rerender()
        eq(await box.textContent(), "old new")
        await answer("resolve", true)
        same(await held(), null)
        eq(await box.textContent(), "")
      }),
    )
  })

  await test("storage the app clears takes words that did not fit with it", async () => {
    await withComposer(old(), () =>
      withFullStorage(async () => {
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type(" new")
        await page.evaluate(() => window.__cp.root.render(null))
        await rerender()
        eq(await box.textContent(), "old new", "precondition: they came back")
        await page.evaluate(() => {
          window.__cp.root.render(null)
          sessionStorage.clear()
        })
        await settle()
        await rerender()
        eq(await box.textContent(), "")
      }),
    )
  })

  await test("a draft written again after a send whose words did not fit is kept", async () => {
    await withComposer({ ...old(), answer: "wait" }, async () => {
      await withFullStorage(sendUnheld)
      for (const _ of " new") await press("Backspace")
      eq(await box.textContent(), "old", "precondition: the older words were typed back")
      await page.evaluate(() => window.__cp.root.render(null))
      await settle()
      await answer("resolve", true)
      eq((await held())?.text, "old")
    })
  })

  await test("a pasted list item keeps its own marks, and a hidden one is dropped", async () => {
    const read = await page.evaluate(
      async ([url, cases]) => {
        const { readHtml, writeLines } = await import(url)
        return cases.map((html) => writeLines(readHtml(html)))
      },
      [
        at("ui/composer/composer-dom.js"),
        ['<ul><li style="font-weight:700">Bold</li></ul>', "<ul><li hidden>secret</li><li>shown</li></ul>", '<ol><li>one</li><li style="display:none">secret</li><li>two</li></ol>'],
      ],
    )
    same(read, ["- **Bold**", "- shown", "1. one\n2. two"])
  })

  await test("an accepted send lets go of an older draft after a switch between formatted and plain", async () => {
    await withComposer(old(), () =>
      withFullStorage(async () => {
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type(" new")
        await rerender({ formatting: false })
        eq(await box.inputValue(), "old new", "precondition: the newer words came along")
        eq((await held())?.text, "old", "precondition: the last write did not fit")
        await box.press(`${chord}+Enter`)
        await settle()
        eq((await sent())[0]?.body, "old new", "precondition: it was sent")
        eq(await box.inputValue(), "", "precondition: the box was emptied")
        same(await held(), null)
      }),
    )
  })

  await test("a hidden box lets go of a sent draft when the next one is already held", async () => {
    await mount({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "sent", format: "md" } } })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
      window.__first.show("hidden")
    })
    await settle()
    try {
      await withComposer({ draftKey: "k" }, async () => {
        eq(await box.textContent(), "sent", "precondition: both hold the draft")
        await box.press(`${chord}+Enter`)
        await settle()
        same(await held(), null, "precondition: the send was accepted")
        await type("next")
        eq((await held()).text, "next", "precondition: a newer draft is held")
        await page.evaluate(() => window.__first.show("visible"))
        await settle()
        eq(await page.locator("#cp-first .composer-box").textContent(), "next")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("line breaks at either end of pasted text are kept", async () => {
    for (const text of ["\nb\nc", "\n\nb", "x\n", "x\r\ny\r\n\r\n", "\n\n\nx\n\n\n"]) {
      await withComposer({ answer: "refuse" }, async () => {
        await box.click()
        await type("as")
        await press("ArrowLeft")
        await transfer("paste", { text })
        await type("^")
        eq(await body(), `a${text.replaceAll("\r\n", "\n")}^s`)
      })
    }
  })

  await test("a space copied at the end of marked-up words is kept", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await type("two")
      await select("", 0)
      await transfer("paste", { html: "<span>one<span>&nbsp;</span></span>", text: "one " })
      eq(await body(), "one two")
    })
  })

  await test("code copied out of the box carries no invisible characters", async () => {
    await withComposer({}, async () => {
      await box.click()
      await tool("Code").click()
      await type("ls")
      await page.evaluate(() => {
        const out = document.createElement("textarea")
        out.id = "cp-out"
        out.style.cssText = "position: fixed; z-index: 100; top: 0; left: 0"
        document.body.append(out)
      })
      try {
        await press("ControlOrMeta+a", "ControlOrMeta+c")
        await page.locator("#cp-out").focus()
        await press("ControlOrMeta+v")
        eq(await page.locator("#cp-out").inputValue(), "ls")
      } finally {
        await page.evaluate(() => document.querySelector("#cp-out").remove())
      }
    })
  })

  for (const type of ["copy", "cut", "dragstart"]) {
    await test(`a ${type} beside code keeps its formatting and carries no invisible characters`, async () => {
      await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "x", format: "md" } } }, async () => {
        await box.click()
        await transfer("paste", { html: "<ol><li>run <b>now</b></li><li><code>ls</code></li></ol>" })
        eq(await box.evaluate((el) => /\u{feff}/u.test(el.textContent)), true, "precondition: the box holds some")
        await press("ControlOrMeta+a")
        const read = await box.evaluate(
          async (el, [url, type]) => {
            const { readHtml, writeLines } = await import(url)
            const data = new DataTransfer()
            const init = { bubbles: true, cancelable: true }
            el.querySelector("li").dispatchEvent(
              type === "dragstart" ? new DragEvent(type, { ...init, dataTransfer: data }) : new ClipboardEvent(type, { ...init, clipboardData: data }),
            )
            const [html, text] = [data.getData("text/html"), data.getData("text/plain")]
            return [/\u{feff}/u.test(html + text), writeLines(readHtml(html)), text.includes("ls"), el.textContent !== ""]
          },
          [at("ui/composer/composer-dom.js"), type],
        )
        same([read[0], read[1].split("\n").slice(-2), read[2], read[3]], [false, ["1. run **now**", "2. `ls`"], true, type !== "cut"])
      })
    })
  }

  await test("a cut and paste beside code keeps its spacing", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "a  b ", format: "md" } } }, async () => {
      await page.evaluate(() => window.__cp.ref.current.focus())
      await transfer("paste", { html: "<code>ls</code>" })
      eq(await body(), "a  b `ls`", "precondition: the box keeps both spaces")
      await press("ControlOrMeta+a")
      const left = await box.evaluate((el) => {
        const clipboardData = new DataTransfer()
        const fire = (type) => el.dispatchEvent(new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData }))
        fire("cut")
        const left = el.textContent
        fire("paste")
        return left
      })
      eq(left, "", "precondition: it was cut")
      eq(await body(), "a  b `ls`")
    })
  })

  await test("a selection dragged from an item's words onto its box leaves the check alone", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "- [ ] task", format: "md" } } }, async () => {
      const spot = await box.locator("li").evaluate((li) => {
        const rect = li.getBoundingClientRect()
        return { y: rect.top + 10, words: rect.left + 20, gutter: rect.left - 14 }
      })
      await page.mouse.move(spot.words, spot.y)
      await page.mouse.down()
      await page.mouse.move(spot.gutter, spot.y, { steps: 5 })
      await page.mouse.up()
      await settle()
      eq(await page.evaluate(() => getSelection().toString().length > 0), true, "precondition: the drag selected words")
      eq((await held()).text, "- [ ] task")
    })
  })

  await test("a pasted inherit keeps the mark around it", async () => {
    const read = await page.evaluate(async (url) => {
      const { readHtml, writeLines } = await import(url)
      return writeLines(readHtml('<p><b><span style="font-weight:inherit">x</span></b> <i><span style="font:inherit">y</span></i></p><pre><span style="white-space:inherit">a  b</span></pre>'))
    }, at("ui/composer/composer-dom.js"))
    eq(read, "**x** *y*\n`a  b`")
  })

  await test("Enter on a quote or list line emptied of code leaves it", async () => {
    for (const name of ["Quote", "Bulleted list"]) {
      await withComposer({}, async () => {
        await box.click()
        await tool(name).click()
        await tool("Code").click()
        await tool("Code").click()
        await shows([name])
        await press("Enter")
        await shows([], name)
      })
    }
  })

  await test("a quote and the line below it are cut and pasted back as they were", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "> said\nanswer", format: "md" } } }, async () => {
      await page.evaluate(() => window.__cp.ref.current.focus())
      await press("ControlOrMeta+a", "ControlOrMeta+x")
      await settle()
      eq(await box.textContent(), "", "precondition: it was cut")
      await transfer("paste", { html: "<blockquote>said</blockquote><div>answer</div>", text: "said\nanswer" })
      eq(await body(), "> said\nanswer")
    })
  })

  await test("markup pasted on an empty quote line joins the quote", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await tool("Quote").click()
      await transfer("paste", { html: "<b>said</b>" })
      eq(await body(), "> **said**")
    })
  })

  await test("a list with nothing in it is pasted as an empty list", async () => {
    await withComposer({}, async () => {
      await box.click()
      await transfer("paste", { html: "<ul><li></li></ul>" })
      eq(await box.locator("li").count(), 1)
      await shows(["Bulleted list"])
    })
  })

  await test("a box shown again takes up the newer draft another box left", async () => {
    await mount({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "hello", format: "md" } } })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
      window.__first.show("hidden")
    })
    await settle()
    try {
      await withComposer({ draftKey: "k" }, async () => {
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type(" more")
        eq((await held()).text, "hello more", "precondition: the newer draft is held")
        await page.evaluate(() => window.__cp.root.render(null))
        await settle()
        eq(await box.count(), 0, "precondition: the second box is gone")
        await page.evaluate(() => window.__first.show("visible"))
        await settle()
        eq(await page.locator("#cp-first .composer-box").textContent(), "hello more")
        await page.evaluate(() => window.__first.ref.current.focus())
        await type("!")
        eq((await held()).text, "hello more!")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("a space cut after code is pasted back with it", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "run  next", format: "md" } } }, async () => {
      await select("div", 4)
      await transfer("paste", { html: "<code>ls</code>" })
      eq(await body(), "run `ls` next", "precondition: a space follows the code")
      const carried = await box.evaluate((el) => {
        const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let tail = null
        while (texts.nextNode()) if (texts.currentNode.data.includes("next")) tail = texts.currentNode
        const range = document.createRange()
        range.setStartBefore(el.querySelector("code"))
        range.setEnd(tail, tail.data.indexOf("next"))
        el.focus()
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        const clipboardData = new DataTransfer()
        const fire = (type) => el.dispatchEvent(new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData }))
        fire("cut")
        const carried = new DOMParser().parseFromString(clipboardData.getData("text/html"), "text/html").body.textContent
        fire("paste")
        return carried.replace("\u{a0}", " ")
      })
      eq(carried, "ls ", "precondition: the cut carries the space")
      eq(await body(), "run `ls` next")
    })
  })

  await test("words pasted as markup beside an image are kept", async () => {
    await withComposer({ upload: true, answer: "refuse" }, async () => {
      await box.click()
      await transfer("paste", { html: "<p>quarterly <b>totals</b></p>", files: ["chart.png"] })
      await settle()
      eq(await probe.locator(".attachment").count(), 0)
      eq(await body(), "quarterly **totals**")
    })
  })

  await test("a pasted checklist keeps its checks when the role is on the item itself", async () => {
    const read = await page.evaluate(
      async ([url, html]) => {
        const { readHtml, writeLines } = await import(url)
        return writeLines(readHtml(html))
      },
      [
        at("ui/composer/composer-dom.js"),
        '<ul><li role="checkbox" aria-checked="true">done</li><li role="checkbox" aria-checked="false">next</li></ul>',
      ],
    )
    eq(read, "- [x] done\n- [ ] next")
  })

  await test("zero-width spaces the user wrote stay in the message", async () => {
    for (const formatting of [false, true]) {
      await withComposer({ formatting, answer: "refuse" }, async () => {
        await box.click()
        await keys.insertText("ភាសា\u{200b}ខ្មែរ")
        eq(await body(), "ភាសា\u{200b}ខ្មែរ", formatting ? "formatted" : "plain")
      })
    }
  })

  await test("a pasted reversed list keeps the numbers it showed", async () => {
    const read = await page.evaluate(async (url) => {
      const { readHtml, writeLines } = await import(url)
      return ["", ' start="9"'].map((start) => writeLines(readHtml(`<ol reversed${start}><li>c</li><li>b</li><li>a</li></ol>`)))
    }, at("ui/composer/composer-dom.js"))
    same(read, ["3. c\n2. b\n1. a", "9. c\n8. b\n7. a"])
  })

  await test("a pasted mark its own style turns off is not written", async () => {
    const read = await page.evaluate(async (url) => {
      const { readHtml, writeLines } = await import(url)
      return writeLines(readHtml('<p><u style="text-decoration:none">x</u> <s style="text-decoration:none">y</s> <u><span style="text-decoration:none">z</span></u> <b style="font-weight:inherit">w</b></p>'))
    }, at("ui/composer/composer-dom.js"))
    eq(read, "x y ++z++ w")
  })

  await test("Checklist over a bulleted and a numbered list paints no box the message lacks", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "- a\n1. b", format: "md" } } }, async () => {
      await box.evaluate((el) => {
        el.focus()
        getSelection().selectAllChildren(el)
      })
      await tool("Checklist").click()
      await settle()
      const painted = await box.locator("li[data-checked]").count()
      eq(painted > 0, true, "precondition: Checklist took")
      const written = (await body()).split("\n").filter((line) => line.startsWith("- [")).length
      eq(written, painted)
    })
  })

  await test("a hidden box lets go of a sent draft after another box sends a second one", async () => {
    await mount({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "sent", format: "md" } } })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
      window.__first.show("hidden")
    })
    await settle()
    try {
      await withComposer({ draftKey: "k" }, async () => {
        eq(await box.textContent(), "sent", "precondition: both hold the draft")
        await box.press(`${chord}+Enter`)
        await settle()
        await type("next")
        await press(`${chord}+Enter`)
        await settle()
        same((await sent()).map((message) => message.body), ["sent", "next"], "precondition: both were sent")
        same(await held(), null, "precondition: no draft is held")
        await page.evaluate(() => window.__first.show("visible"))
        await settle()
        eq(await page.locator("#cp-first .composer-box").textContent(), "")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("a visible box keeps its own words when its formatting changes", async () => {
    await mount({ draftKey: "k" })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
    })
    const first = page.locator("#cp-first .composer-box")
    try {
      await withComposer({ draftKey: "k" }, async () => {
        await page.evaluate(() => window.__first.ref.current.focus())
        await type("mine")
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type("theirs")
        eq(await first.textContent(), "mine", "precondition: the boxes do not follow each other")
        await page.evaluate(() => window.__first.render({ formatting: false }))
        await settle()
        eq(await first.inputValue(), "mine")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("an owner that goes from undefined to null is the same owner", async () => {
    await withComposer({ upload: true, draftKey: "k" }, async () => {
      await transfer("drop", { files: ["one.png"] })
      await page.evaluate(() => window.__cp.uploads["one.png"].resolve({ id: "f1" }))
      await settle()
      same(await probe.locator(".attachment-title").allTextContents(), ["one.png"], "precondition: it is staged")
      await rerender({ draftOwner: null })
      same(await probe.locator(".attachment-title").allTextContents(), ["one.png"])
    })
  })

  await test("a key that goes from undefined to null keeps the text", async () => {
    await withComposer({}, async () => {
      await box.click()
      await type("kept")
      await rerender({ draftKey: null })
      eq(await box.textContent(), "kept")
    })
  })

  await test("words a page stacked with display: block stay on their own lines when pasted", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      await transfer("paste", { html: '<span style="display: block">one</span><span style="display: block">two</span>', text: "one\ntwo" })
      eq(await body(), "one\ntwo")
    })
  })

  await test("a pasted pre-line paragraph keeps its breaks and drops the spaces the page collapsed", async () => {
    const read = await page.evaluate(
      async ([url, html]) => {
        const { readHtml, writeLines } = await import(url)
        return writeLines(readHtml(html))
      },
      [at("ui/composer/composer-dom.js"), '<p style="white-space: pre-line">\n    Dear Bob,\n    Thanks  again\n</p>'],
    )
    eq(read, "Dear Bob,\nThanks again")
  })

  await test("a pasted item whose value is no number keeps the number it showed", async () => {
    const read = await page.evaluate(
      async ([url, html]) => {
        const { readHtml, writeLines } = await import(url)
        return writeLines(readHtml(html))
      },
      [at("ui/composer/composer-dom.js"), '<ol><li value="">one</li><li>two</li></ol>'],
    )
    eq(read, "1. one\n2. two")
  })

  await test("pasted markup reads as the page showed it", async () => {
    const cases = [
      ['<a style="display:flex">one</a><span style="display:grid">two</span>', "one\ntwo"],
      ['<div style="display:inline">one</div><p style="display:inline-block"> two</p>', "one two"],
      ['<div style="display:contents">one</div><div style="display:inherit">two</div>', "one\ntwo"],
      ['<p style="white-space-collapse: preserve">a  b</p><p style="white-space: nowrap">c  \n d</p>', "a  b\nc d"],
      ['<pre><span style="white-space: normal">a  b</span></pre>', "`a b`"],
      ['<div style="white-space: pre-line">a  b\n\n c<p style="white-space: normal">d\ne</p></div>', "a b\n\nc\nd e"],
      ['<ol start="x"><li>a</li><li value="5th">b</li><li value="no">c</li></ol>', "1. a\n5. b\n6. c"],
      ['<ol reversed start=""><li>a</li><li>b</li></ol>', "2. a\n1. b"],
      ["<p><cite>a</cite> <var>b</var> <dfn>c</dfn></p><address>d</address>", "*a* *b* *c*\n*d*"],
      ["<table><tr><th>a</th><td>b</td></tr></table>", "**a**\tb"],
      ['<p>a <span style="visibility:hidden">b <span style="visibility:visible">c</span></span></p>', "a c"],
    ]
    const read = await page.evaluate(
      async ([url, cases]) => {
        const { readHtml, writeLines } = await import(url)
        return cases.map(([html]) => writeLines(readHtml(html)))
      },
      [at("ui/composer/composer-dom.js"), cases],
    )
    same(read, cases.map(([, expected]) => expected))
  })

  await test("the footer names the platform's send keys, and a touch screen leaves them out", async () => {
    const hint = probe.locator(".composer-keys")
    for (const [platform, names] of [
      ["MacIntel", ["⌘", "Enter"]],
      ["Linux x86_64", ["Ctrl", "Enter"]],
    ]) {
      await page.evaluate((platform) => {
        Object.defineProperty(navigator, "platform", { value: platform, configurable: true })
        Object.defineProperty(navigator, "userAgentData", { value: undefined, configurable: true })
      }, platform)
      try {
        await withComposer({}, async () => {
          same(await hint.locator(".kbd").allTextContents(), names, platform)
          eq(await hint.isVisible(), true, "counter-precondition: a mouse shows them")
        })
      } finally {
        await page.evaluate(() => {
          delete navigator.platform
          delete navigator.userAgentData
        })
      }
    }
    const context = await page.context().browser().newContext({ hasTouch: true })
    try {
      const phone = await context.newPage()
      await openRoute(phone, baseUrl, "composer")
      eq(await phone.evaluate(() => matchMedia("(pointer: coarse)").matches), true, "precondition: a touch screen")
      const composer = phone.locator(".composer").first()
      eq(await composer.locator(".composer-send").isVisible(), true, "precondition: the footer shows")
      eq(await composer.locator(".composer-keys").isVisible(), false)
    } finally {
      await context.close()
    }
  })

  await test("a typed space clears the placeholder", async () => {
    await withComposer({}, async () => {
      await box.click()
      await type(" ")
      eq(await box.evaluate((el) => el.textContent.length), 1, "precondition: the space went in")
      eq((await styles(box, ["content"], "::before"))[0].includes("Write here"), false)
    })
  })

  await test("the caller's own drag, drop and paste handlers run, and one that stops a file drop keeps it", async () => {
    const handlers = ["onDragEnter", "onDragOver", "onDragLeave", "onDrop", "onPaste"]
    await withComposer({ upload: true, handlers }, async () => {
      for (const type of ["dragenter", "dragover", "dragleave", "drop", "paste"]) await transfer(type, { files: ["a.png"] })
      same(await page.evaluate(() => window.__cp.calls), handlers)
      eq(await probe.locator(".attachment").count(), 2, "counter-precondition: the drop and the paste attach")
    })
    await withComposer({ upload: true, handlers, stops: ["onDrop", "onPaste"] }, async () => {
      for (const type of ["drop", "paste"]) await transfer(type, { files: ["a.png"] })
      eq(await probe.locator(".attachment").count(), 0)
    })
  })

  await test("rtl: a space typed first does not turn the box around", async () => {
    for (const formatting of [true, false]) {
      await withComposer({ formatting, dir: "rtl" }, async () => {
        await box.click()
        await type(" ")
        eq(await box.evaluate((el) => getComputedStyle(el).direction), "rtl")
      })
    }
  })

  await test("an accepted send keeps what another box on the draft typed meanwhile", async () => {
    await mount({ answer: "wait", draftKey: "k", draft: { key: "k", value: { owner: null, text: "hello", format: "md" } } })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
    })
    try {
      await withComposer({ draftKey: "k" }, async () => {
        await page.evaluate(() => document.querySelector("#cp-first .composer-send").click())
        eq(await page.evaluate(() => window.__first.sent.length), 1, "precondition: the first box's send is on its way")
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type(" more")
        eq((await held()).text, "hello more", "precondition: the second box wrote the newer draft")
        await page.evaluate(() => window.__first.answers.shift().resolve(true))
        await settle()
        eq((await held())?.text, "hello more")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("a hidden box keeps words of its own when another box's send cleared the draft", async () => {
    await mount({ draftKey: "k" })
    await page.evaluate(() => {
      window.__first = window.__cp
      window.__first.host.id = "cp-first"
    })
    const first = page.locator("#cp-first .composer-box")
    try {
      await withComposer({ draftKey: "k" }, async () => {
        await page.evaluate(() => window.__first.ref.current.focus())
        await type("mine")
        await page.evaluate(() => window.__cp.ref.current.focus())
        await type("theirs")
        await press(`${chord}+Enter`)
        await settle()
        eq((await sent())[0]?.body, "theirs", "precondition: only the second box's words were sent")
        eq(await first.textContent(), "mine", "precondition: the send left the first box alone")
        for (const mode of ["hidden", "visible"]) {
          await page.evaluate((mode) => window.__first.show(mode), mode)
          await settle()
        }
        eq(await first.textContent(), "mine")
      })
    } finally {
      await page.evaluate(() => {
        window.__first.root.unmount()
        window.__first.host.remove()
        removeEventListener("unhandledrejection", window.__first.onEscape)
        delete window.__first
      })
    }
  })

  await test("the same words typed again after a send outlast an Activity hide, held or not", async () => {
    for (const full of [false, true]) {
      await withComposer({ draftKey: "k" }, async () => {
        await page.evaluate((full) => {
          window.__setItem = Storage.prototype.setItem
          if (full)
            Storage.prototype.setItem = () => {
              throw new DOMException("full", "QuotaExceededError")
            }
        }, full)
        try {
          await box.click()
          await type("ok")
          await press(`${chord}+Enter`)
          await settle()
          eq(await box.textContent(), "", "precondition: it was sent")
          await type("ok")
          for (const mode of ["hidden", "visible"]) {
            await page.evaluate((mode) => window.__cp.show(mode), mode)
            await settle()
          }
          eq(await box.textContent(), "ok")
        } finally {
          await page.evaluate(() => (Storage.prototype.setItem = window.__setItem))
        }
      })
    }
  })

  await test("a box opened again before its answer does not send the same draft twice", async () => {
    await withComposer({ answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("sent")
      await press(`${chord}+Enter`)
      eq((await sent()).length, 1, "precondition: the send is on its way")
      await page.evaluate(() => window.__cp.root.render(null))
      await settle()
      eq(await box.count(), 0, "precondition: gone")
      await rerender()
      eq(await box.textContent(), "sent", "precondition: the held draft came back")
      await box.press(`${chord}+Enter`)
      await settle()
      eq((await sent()).length, 1, "the pending send is not repeated")
      eq(await sendButton.textContent(), "Sending")
      await answer("resolve", true)
      eq(await box.textContent(), "")
    })
  })

  await test("a send on its way holds its own draft alone", async () => {
    await withComposer({ answer: "wait", draftKey: "k" }, async () => {
      await box.click()
      await type("one")
      await press(`${chord}+Enter`)
      eq(await sendButton.textContent(), "Sending")
      await rerender({ draftKey: "k2" })
      eq(await sendButton.textContent(), "Send")
      await box.click()
      await type("two")
      await press(`${chord}+Enter`)
      same((await sent()).map((message) => message.body), ["one", "two"])
      await rerender({ draftKey: "k" })
      eq(await sendButton.textContent(), "Sending", "the first is still on its way")
      await answer("resolve", false)
      eq(await sendButton.textContent(), "Send")
      eq(await box.textContent(), "one", "refused, so it stays")
      await answer("resolve", true)
      eq(await held("k2"), null)
    })
  })

  await test("a link dragged inside the box takes nothing else with it", async () => {
    await withComposer({ answer: "refuse", draftKey: "k", draft: { key: "k", value: { owner: null, text: "abc [here](https://a.example/) end", format: "md" } } }, async () => {
      await select("div", 2)
      await page.evaluate(() => {
        const link = document.querySelector("#cp-probe .composer-box a")
        const rect = link.parentElement.getBoundingClientRect()
        const data = new DataTransfer()
        data.setData("text/html", link.outerHTML)
        data.setData("text/plain", link.href)
        const init = { bubbles: true, cancelable: true, dataTransfer: data, clientX: rect.right - 2, clientY: rect.top + 8 }
        link.dispatchEvent(new DragEvent("dragstart", init))
        link.parentElement.dispatchEvent(new DragEvent("drop", init))
      })
      eq(await body(), "abc [here](https://a.example/) end[here](https://a.example/)")
    })
  })

  for (const formatting of [true, false]) {
    await test(`${formatting ? "formatted" : "plain"}: undo never brings one draft's text into another`, async () => {
      await withComposer({ formatting, draftKey: "k", draft: { key: "k2", value: { owner: null, text: "theirs" } } }, async () => {
        await box.click()
        await type("secret one")
        await press("Enter")
        await type("secret two")
        await rerender({ draftKey: "k2" })
        await box.focus()
        for (let i = 0; i < 6; i++) await press("ControlOrMeta+z")
        eq(await box.evaluate((el) => (el.value ?? el.textContent).includes("secret")), false)
        eq((await held("k2")).text, "theirs")
      })
    })
  }

  await test("marks turned on one after another from the keyboard add up", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      for (const name of ["Bold", "Italic"]) {
        await tool(name).focus()
        await press("Enter")
      }
      await type("x")
      eq(await body(), "***x***")
    })
  })

  await test("a press on a link in the box opens nothing", async () => {
    await withComposer({ draftKey: "k", draft: { key: "k", value: { owner: null, text: "[here](https://a.example/)", format: "md" } } }, async () => {
      let opened = 0
      const count = () => opened++
      page.on("popup", count)
      const before = page.url()
      await box.locator("a").click()
      await box.locator("a").click()
      await settle()
      page.off("popup", count)
      eq(opened, 0)
      eq(page.url(), before)
      eq(await box.evaluate((el) => document.activeElement === el), true)
    })
  })

  await test("Backspace takes an empty quote or list line off", async () => {
    for (const name of ["Quote", "Bulleted list", "Checklist"]) {
      await withComposer({}, async () => {
        await box.click()
        await tool(name).click()
        await shows([name])
        await press("Backspace")
        await shows([], name)
      })
    }
  })

  await test("text appended to an empty box that has focus is typed on from its end", async () => {
    for (const formatting of [true, false]) {
      await withComposer({ formatting, draftKey: "k" }, async () => {
        await box.click()
        await page.evaluate(() => window.__cp.ref.current.append("Hi"))
        await settle()
        await type("!")
        eq((await held()).text, "Hi!")
      })
    }
  })

  await test("two thousand pasted lines land within two seconds, and keep their spacing", async () => {
    await withComposer({ answer: "refuse" }, async () => {
      await box.click()
      const took = await box.evaluate((el) => {
        const data = new DataTransfer()
        data.setData("text/plain", Array.from({ length: 2000 }, (_, i) => `12:00:${i} web-02 kernel: something happened here`).join("\n"))
        const started = performance.now()
        el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }))
        return performance.now() - started
      })
      eq(took < 2000, true, `${Math.round(took)}ms`)
      const lines = (await body()).split("\n")
      same([lines.length, lines[1999]], [2000, "12:00:1999 web-02 kernel: something happened here"])
      await press("ControlOrMeta+a", "Backspace")
      await type("ab")
      await press("ArrowLeft")
      await transfer("paste", { text: "1  2\n\n  3\t4\n" })
      eq(await body(), "a1  2\n\n  3\t4\nb")
    })
  })

  await test("the page's refused reply stays until it is accepted", async () => {
    const demo = page.locator('[data-pg="cp-refused"]')
    const field = demo.locator(".composer-box")
    await field.click()
    await type("please reopen")
    await demo.locator(".composer-send").click()
    await page.waitForFunction(() => document.querySelector('[data-pg="cp-refused"] .composer-send').textContent === "Send")
    eq(await field.textContent(), "please reopen")
    await demo.getByRole("checkbox").click()
    await demo.locator(".composer-send").click()
    await demo.getByLabel("Sent").getByText("please reopen").waitFor()
    eq(await field.textContent(), "")
  })
}

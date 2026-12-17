import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/shortcuts/shortcuts.jsx`
  await openRoute(page, baseUrl, "shortcuts")
  await page.mouse.move(1, 1)

  const pg = (id) => page.locator(`[data-pg="${id}"]`)
  const pressed = async () => (await pg("sc-pressed").textContent()).split(" ").filter(Boolean)
  const blur = () => page.evaluate(() => document.activeElement?.blur())
  // dispatchEvent answers false once a handler cancels the key, which is what stops the browser acting on it.
  const send = (init, selector) =>
    page.evaluate(
      ({ init, selector }) => {
        const { keyCode, ...rest } = init
        const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...rest })
        if (keyCode) Object.defineProperty(event, "keyCode", { get: () => keyCode })
        return (selector ? document.querySelector(selector) : document.body).dispatchEvent(event)
      },
      { init, selector },
    )
  const focused = () => page.evaluate(() => document.activeElement?.dataset.pg ?? document.activeElement?.tagName)

  await test("shortcuts: a letter runs from the page and from a focused checkbox, canceled", async () => {
    await blur()
    const before = (await pressed()).length
    await page.keyboard.press("j")
    eq((await pressed()).slice(before).join(" "), "j")
    await pg("sc-pick").focus()
    eq(await focused(), "sc-pick")
    eq(await send({ key: "x" }, '[data-pg="sc-pick"]'), false)
    eq((await pressed()).slice(before).join(" "), "j x")
    eq(await pg("sc-pick").getAttribute("aria-checked"), "false")
  })

  await test("shortcuts: a text field, a held modifier and a composition hold the letter", async () => {
    const before = (await pressed()).join(" ")
    await pg("sc-note").focus()
    await page.keyboard.type("jx")
    eq(await pg("sc-note").inputValue(), "jx")
    await pg("sc-note").fill("")
    await blur()
    for (const held of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }])
      eq(await send({ key: "j", ...held }), true, JSON.stringify(held))
    eq(await send({ key: "j", isComposing: true }), true)
    eq(await send({ key: "j", keyCode: 229 }), true)
    eq((await pressed()).join(" "), before)
    eq(await send({ key: "j" }), false)
  })

  await test("shortcuts: a non-Latin layout runs the physical key, a Latin one the printed key, and only repeat shortcuts repeat", async () => {
    const before = (await pressed()).length
    await blur()
    eq(await send({ key: "о", code: "KeyJ" }), false)
    eq(await send({ key: "j", code: "KeyC" }), false)
    eq(await send({ key: "c", code: "KeyJ" }), true)
    eq(await send({ key: "J" }), false)
    eq(await send({ key: "j", repeat: true }), false)
    eq(await send({ key: "x" }), false)
    eq(await send({ key: "x", repeat: true }), true)
    eq((await pressed()).slice(before).join(" "), "j j j j x")
  })

  await test("shortcuts: a Latin letter outside ASCII runs no shortcut, as on Turkish F where ö sits on KeyX", async () => {
    await blur()
    const before = (await pressed()).length
    eq(await send({ key: "ö", code: "KeyX" }), true)
    eq((await pressed()).length, before)
  })

  await test("shortcuts: every field and letter-reading widget keeps the letter, and a non-text control lets it through", async () => {
    const before = (await pressed()).length
    const got = await page.evaluate(() => {
      const cases = [
        ["contenteditable", () => Object.assign(document.createElement("div"), { contentEditable: "true", tabIndex: 0 })],
        ["select", () => document.createElement("select")],
        ...["text", "search", "number", "email"].map((type) => [`input ${type}`, () => Object.assign(document.createElement("input"), { type })]),
        ...["checkbox", "radio", "range", "button"].map((type) => [`input ${type}`, () => Object.assign(document.createElement("input"), { type })]),
        ...["menu", "menubar", "listbox", "tree", "grid", "textbox", "combobox", "searchbox"].map((role) => [
          `role ${role}`,
          () => {
            const host = document.createElement("div")
            host.setAttribute("role", role)
            host.append(document.createElement("button"))
            return host
          },
        ]),
      ]
      const out = {}
      for (const [name, make] of cases) {
        const node = make()
        document.querySelector('[data-pg="sc-default"]').append(node)
        const target = node.querySelector("button") ?? node
        target.focus()
        const focused = document.activeElement === target
        out[name] = focused && target.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }))
        node.remove()
      }
      return out
    })
    const passed = ["input checkbox", "input radio", "input range", "input button"]
    for (const [name, kept] of Object.entries(got)) eq(kept, !passed.includes(name), name)
    eq((await pressed()).length - before, passed.length)
  })

  await test("shortcuts: an open modal dialog holds every shortcut", async () => {
    await pg("sc-layer-open").click()
    await page.waitForFunction(() => document.querySelector('[data-pg="sc-layer"]')?.matches(":modal"))
    const before = (await pressed()).join(" ")
    await page.keyboard.press("j")
    eq(await send({ key: "x" }, '[data-pg="sc-layer"]'), true)
    eq((await pressed()).join(" "), before)
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => !document.querySelector('[data-pg="sc-layer"]'))
    await blur()
    await page.keyboard.press("j")
    eq((await pressed()).length, before.split(" ").filter(Boolean).length + 1)
  })

  await test("shortcuts: question mark lists every shortcut with its keys drawn, and Escape hands focus back", async () => {
    eq(await pg("sc-dialog").count(), 0)
    await pg("sc-pick").focus()
    eq(await send({ key: "?", shiftKey: true }, '[data-pg="sc-pick"]'), false)
    const dialog = pg("sc-dialog")
    await dialog.waitFor()
    eq(await dialog.evaluate((el) => el.matches(":modal")), true)
    eq(await dialog.locator(".dialog-title").textContent(), "Keyboard shortcuts")
    eq(
      JSON.stringify(await dialog.locator(".shortcuts-row").evaluateAll((rows) => rows.map((row) => [row.querySelector("dt").textContent, [...row.querySelectorAll("kbd")].map((kbd) => kbd.textContent)]))),
      JSON.stringify([["Next message", ["j"]], ["Previous message", ["k"]], ["Open message", ["o"]], ["Pick message", ["x"]], ["Show shortcuts", ["?", "h"]]]),
    )
    const [dt, dd] = await dialog.locator(".shortcuts-row").first().evaluate((row) =>
      [...row.children].map((el) => {
        const r = el.getBoundingClientRect()
        return { left: r.left, right: r.right }
      }),
    )
    eq(dt.left < dd.left, true)
    eq(await dialog.evaluate((el) => getComputedStyle(el).direction), "ltr")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    eq(await focused(), "sc-pick")
  })

  await test("shortcuts: under RTL the description leads from the right and the keys trail", async () => {
    await pg("sc-rtl-show").click()
    const dialog = pg("sc-rtl")
    await dialog.waitFor()
    eq(await dialog.evaluate((el) => getComputedStyle(el).direction), "rtl")
    const [dt, dd] = await dialog.locator(".shortcuts-row").first().evaluate((row) =>
      [...row.children].map((el) => {
        const r = el.getBoundingClientRect()
        return { left: r.left, right: r.right }
      }),
    )
    eq(dt.right > dd.right, true)
    eq(dd.left < dt.left, true)
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
  })

  await test("shortcuts: two shortcuts with one description each get their row", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { ShortcutsDialog } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      root.render(h(ShortcutsDialog, { open: true, onOpenChange: () => {}, shortcuts: [{ key: "j", description: "Move" }, { key: "k", description: "Move" }, { key: " ", description: "Play" }], "data-case": "twin" }))
      const dialog = await new Promise((resolve) => {
        const poll = () => document.querySelector('[data-case="twin"]')?.open ? resolve(document.querySelector('[data-case="twin"]')) : requestAnimationFrame(poll)
        poll()
      })
      const rows = [...dialog.querySelectorAll(".shortcuts-row")].map((row) => row.textContent)
      root.unmount()
      host.remove()
      return rows
    }, kitUrl)
    eq(JSON.stringify(got), JSON.stringify(["Movej", "Movek", "PlaySpace"]))
  })

  await test("shortcuts: defaultOpen opens an uncontrolled list, and a cancel closes it", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { ShortcutsDialog } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const until = (check) => new Promise((resolve) => {
        const poll = () => (check() ? resolve() : requestAnimationFrame(poll))
        poll()
      })
      const find = () => document.querySelector('[data-case="loose"]')
      root.render(h(ShortcutsDialog, { defaultOpen: true, shortcuts: [{ key: "j", description: "Next" }], "data-case": "loose" }))
      await until(() => find()?.open)
      const opened = find().matches(":modal")
      find().dispatchEvent(new Event("cancel", { cancelable: true }))
      await until(() => !find())
      root.unmount()
      host.remove()
      return { opened }
    }, kitUrl)
    eq(got.opened, true)
  })

  await test("shortcuts: a key one useShortcuts call handled runs in no other call binding it", async () => {
    const ran = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useShortcuts } = await import(kitUrl)
      const ran = []
      function Keys({ name }) {
        useShortcuts([{ key: "q", run: () => void ran.push(name) }])
        return null
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      root.render(h(Fragment, null, h(Keys, { name: "first" }), h(Keys, { name: "second" })))
      await new Promise((resolve) => setTimeout(resolve, 50))
      document.activeElement?.blur()
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "q", bubbles: true, cancelable: true }))
      root.unmount()
      host.remove()
      return ran
    }, kitUrl)
    eq(ran.length, 1)
  })

  await test("shortcuts: Enter and Space stay with the control holding focus, and run a shortcut only from the page", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { useShortcuts } = await import(kitUrl)
      const ran = []
      function Keys() {
        useShortcuts([{ key: ["Enter", " "], run: (event) => void ran.push(event.key) }])
        return h("button", { "data-case": "enter" }, "Act")
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      root.render(h(Keys))
      await new Promise((resolve) => {
        const poll = () => (document.querySelector('[data-case="enter"]') ? setTimeout(resolve, 50) : requestAnimationFrame(poll))
        poll()
      })
      const press = (target, key) => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      const button = document.querySelector('[data-case="enter"]')
      button.focus()
      const fromButton = [press(button, "Enter"), press(button, " ")]
      button.blur()
      const fromPage = [press(document.body, "Enter"), press(document.body, " ")]
      root.unmount()
      host.remove()
      return { fromButton, fromPage, ran }
    }, kitUrl)
    eq(JSON.stringify(got.fromButton), "[true,true]")
    eq(JSON.stringify(got.fromPage), "[false,false]")
    eq(JSON.stringify(got.ran), JSON.stringify(["Enter", " "]))
  })

  await test("shortcuts: send is Meta Enter on Apple platforms and Control Enter elsewhere, and nothing more", async () => {
    const got = await page.evaluate(async (kitUrl) => {
      const { sendKeys, isSendShortcut } = await import(kitUrl)
      const mac = { platform: "MacIntel" }
      const hinted = { platform: "", userAgentData: { platform: "macOS" } }
      const win = { platform: "Win32" }
      const enter = (mods) => ({ key: "Enter", ...mods })
      return [
        sendKeys(mac), sendKeys(hinted), sendKeys(win),
        isSendShortcut(enter({ metaKey: true }), mac),
        isSendShortcut(enter({ ctrlKey: true }), mac),
        isSendShortcut(enter({ ctrlKey: true }), win),
        isSendShortcut(enter({ ctrlKey: true, shiftKey: true }), win),
        isSendShortcut(enter({ ctrlKey: true, altKey: true }), win),
        isSendShortcut(enter({ ctrlKey: true, isComposing: true }), win),
        isSendShortcut(enter({}), win),
        isSendShortcut({ key: "a", ctrlKey: true }, win),
      ]
    }, kitUrl)
    eq(JSON.stringify(got), JSON.stringify(["Meta+Enter", "Meta+Enter", "Control+Enter", true, false, true, false, false, false, false, false]))
  })

  await test("shortcuts: the reply box sends on the platform chord and takes a plain Enter as a new line", async () => {
    const reply = pg("sc-reply")
    const chord = await reply.getAttribute("aria-keyshortcuts")
    eq(chord, await page.evaluate(async (kitUrl) => (await import(kitUrl)).sendKeys(), kitUrl))
    await reply.focus()
    await page.keyboard.type("hi")
    await page.keyboard.press("Enter")
    eq(await reply.inputValue(), "hi\n")
    eq(await pg("sc-sent").textContent(), "")
    await page.keyboard.press(chord)
    eq(await pg("sc-sent").textContent(), "hi\n")
    eq(await reply.inputValue(), "")
  })
}

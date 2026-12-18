import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await openRoute(page, baseUrl, "attachment-input")
  const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/attachment-input/attachment-input.jsx`
  const pg = (name) => `[data-pg="${name}"]`

  // Builds the DataTransfer in the page, since Playwright cannot hand a File across.
  const fire = (selector, type, { files = [], text } = {}) =>
    page.evaluate(
      ({ selector, type, files, text }) => {
        const data = new DataTransfer()
        if (text !== undefined) data.setData("text/plain", text)
        for (const [name, mime, body] of files) data.items.add(new File([body], name, { type: mime }))
        const init = { bubbles: true, cancelable: true }
        const event =
          type === "paste"
            ? new ClipboardEvent(type, { ...init, clipboardData: data })
            : new DragEvent(type, { ...init, dataTransfer: data })
        return document.querySelector(selector).dispatchEvent(event)
      },
      { selector, type, files, text },
    )
  const png = ["shot.png", "image/png", "png"]
  const log = ["syslog.log", "text/plain", "disk full"]
  const exe = ["setup.exe", "application/octet-stream", "mz"]
  const taken = (name) => page.locator(`${pg(name)} output`).textContent()
  const marked = (name) => page.locator(`${pg(name)} .attachment-input`).evaluate((el) => el.hasAttribute("data-dragging"))
  const field = (name) => `${pg(name)} textarea`
  const root = (name) => `${pg(name)} .attachment-input`

  await test("the button is a type=button named Attach files, and opens a hidden multiple picker with the accepted types", async () => {
    const button = page.locator(pg("attachment-input-accept")).getByRole("button", { name: "Attach files" })
    eq(await button.getAttribute("type"), "button")
    const input = page.locator(`${pg("attachment-input-accept")} input[type="file"]`)
    eq(JSON.stringify(await input.evaluate((el) => [el.hidden, el.multiple, el.accept, getComputedStyle(el).display])), JSON.stringify([true, true, ".png,.log", "none"]))
    const chooser = page.waitForEvent("filechooser")
    await button.click()
    eq(await (await chooser).element().evaluate((el) => el.closest("[data-pg]").dataset.pg), "attachment-input-accept")
  })

  await test("a picked file reaches the caller, and picking the same file again takes it again", async () => {
    const input = page.locator(`${pg("attachment-input-accept")} input[type="file"]`)
    eq(await taken("attachment-input-accept"), "", "precondition: nothing taken")
    await input.setInputFiles([{ name: "shot.png", mimeType: "image/png", buffer: Buffer.from("png") }])
    await input.setInputFiles([{ name: "shot.png", mimeType: "image/png", buffer: Buffer.from("png") }])
    eq(await taken("attachment-input-accept"), "shot.png,shot.png")
    eq(await input.evaluate((el) => el.value), "", "the picker is emptied after each pick")
  })

  await test("only a drag carrying files marks the target, and a drop takes the files and unmarks it", async () => {
    const before = await taken("attachment-input-accept")
    eq(await marked("attachment-input-accept"), false, "precondition: unmarked")
    eq(await fire(field("attachment-input-accept"), "dragenter", { text: "words" }), true, "a text drag is left to the browser")
    eq(await marked("attachment-input-accept"), false, "a text drag marks nothing")
    eq(await fire(field("attachment-input-accept"), "drop", { text: "words" }), true, "a text drop is left to the browser")
    eq(await fire(field("attachment-input-accept"), "dragenter", { files: [log] }), false)
    eq(await marked("attachment-input-accept"), true, "a file drag marks the target")
    eq(await fire(field("attachment-input-accept"), "dragover", { files: [log] }), false, "dragover is taken so the drop lands")
    eq(await fire(field("attachment-input-accept"), "drop", { files: [log] }), false, "the drop is taken")
    eq(await marked("attachment-input-accept"), false, "the drop unmarks")
    eq(await taken("attachment-input-accept"), `${before},syslog.log`)
  })

  await test("a drag that moves onto a wrapped control keeps the mark, and leaving the target unmarks it", async () => {
    await fire(root("attachment-input-accept"), "dragenter", { files: [log] })
    await fire(field("attachment-input-accept"), "dragenter", { files: [log] })
    await fire(root("attachment-input-accept"), "dragleave", { files: [log] })
    eq(await marked("attachment-input-accept"), true, "moving onto the field keeps the mark")
    await fire(field("attachment-input-accept"), "dragleave", { files: [log] })
    eq(await marked("attachment-input-accept"), false)
  })

  await test("accept matches extensions case-blind, MIME types exactly, a type/* family, and */* as anything", async () => {
    const taken = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { AttachmentInput } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const accepts = ["*/*", "image/*", "image/png", ".PNG, .log", ""]
      const names = Object.fromEntries(accepts.map((accept) => [accept, []]))
      const root = createRoot(host)
      root.render(h(Fragment, null, accepts.map((accept) =>
        h(AttachmentInput, { key: accept, accept: accept || undefined, onFiles: (files) => names[accept].push(...files.map((file) => file.name)) }, h("textarea", { "data-accept": accept })))))
      await new Promise((resolve) => setTimeout(resolve, 50))
      for (const accept of accepts) {
        const data = new DataTransfer()
        data.items.add(new File(["mz"], "setup.exe", { type: "application/octet-stream" }))
        data.items.add(new File(["x"], "shot.png", { type: "image/png" }))
        data.items.add(new File(["x"], "photo.jpg", { type: "image/jpeg" }))
        data.items.add(new File(["x"], "app.log", { type: "" }))
        host.querySelector(`textarea[data-accept="${accept}"]`).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }))
      }
      root.unmount()
      host.remove()
      return Object.fromEntries(Object.entries(names).map(([accept, list]) => [accept, list.join(",")]))
    }, kitUrl)
    eq(JSON.stringify(taken), JSON.stringify({
      "*/*": "setup.exe,shot.png,photo.jpg,app.log",
      "image/*": "shot.png,photo.jpg",
      "image/png": "shot.png",
      ".PNG, .log": "shot.png,app.log",
      "": "setup.exe,shot.png,photo.jpg,app.log",
    }))
  })

  await test("a caller's paste and drag handlers on AttachmentInput still run", async () => {
    const seen = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { AttachmentInput } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const seen = []
      const root = createRoot(host)
      const log = (name) => () => seen.push(name)
      root.render(h(AttachmentInput, { onFiles: () => {}, onPaste: log("paste"), onDrop: log("drop"), onDragEnter: log("dragenter"), onDragOver: log("dragover"), onDragLeave: log("dragleave") }, h("textarea")))
      await new Promise((resolve) => setTimeout(resolve, 50))
      const field = host.querySelector("textarea")
      const data = new DataTransfer()
      data.setData("text/plain", "hi")
      field.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }))
      for (const type of ["dragenter", "dragover", "dragleave", "drop"]) field.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
      root.unmount()
      host.remove()
      return seen.join(",")
    }, kitUrl)
    eq(seen, "paste,dragenter,dragover,dragleave,drop")
  })

  await test("a drop or paste a child or the caller has already handled is left alone", async () => {
    const taken = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { AttachmentInput } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const names = []
      const onFiles = (files) => names.push(...files.map((file) => file.name))
      const handled = (event) => event.preventDefault()
      const root = createRoot(host)
      root.render(
        h(
          Fragment,
          null,
          h(AttachmentInput, { onFiles }, h("textarea", { id: "child-handles", onDrop: handled, onPaste: handled })),
          h(AttachmentInput, { onFiles, onDrop: handled, onPaste: handled }, h("textarea", { id: "caller-handles" })),
          h(AttachmentInput, { onFiles }, h("textarea", { id: "nobody-handles" })),
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
      for (const id of ["child-handles", "caller-handles", "nobody-handles"]) {
        const field = host.querySelector(`#${id}`)
        for (const type of ["drop", "paste"]) {
          const data = new DataTransfer()
          data.items.add(new File(["x"], `${id}-${type}.png`, { type: "image/png" }))
          const init = { bubbles: true, cancelable: true }
          field.dispatchEvent(type === "drop" ? new DragEvent(type, { ...init, dataTransfer: data }) : new ClipboardEvent(type, { ...init, clipboardData: data }))
        }
      }
      root.unmount()
      host.remove()
      return names.join(",")
    }, kitUrl)
    eq(taken, "nobody-handles-drop.png,nobody-handles-paste.png")
  })

  await test("the button's name, the group's name, the uploading text, each remove name and the size format are the caller's to set", async () => {
    const read = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Fragment } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const { AttachmentInput, StagedAttachments } = await import(kitUrl)
      const host = document.createElement("div")
      document.body.append(host)
      const file = (name, size) => new File(["x".repeat(size)], name)
      const root = createRoot(host)
      root.render(
        h(
          Fragment,
          null,
          h(AttachmentInput, { label: "Joindre des fichiers" }, h("textarea")),
          h(StagedAttachments, {
            label: "Fichiers à envoyer",
            uploadingLabel: "Envoi",
            removeLabel: (name) => `Retirer ${name}`,
            formatSize: (bytes) => `${bytes} octets`,
            staged: [
              { key: "a", file: file("a.txt", 3), state: "uploading" },
              { key: "b", file: file("b.txt", 4), state: "done", id: "b" },
            ],
          }),
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
      const out = {
        button: host.querySelector(".attachment-input-trigger").getAttribute("aria-label"),
        group: host.querySelector('[role="group"]').getAttribute("aria-label"),
        descriptions: [...host.querySelectorAll(".attachment-description")].map((el) => el.textContent),
        removes: [...host.querySelectorAll(".attachment-action")].map((el) => el.getAttribute("aria-label")),
      }
      root.unmount()
      host.remove()
      return out
    }, kitUrl)
    eq(JSON.stringify(read), JSON.stringify({
      button: "Joindre des fichiers",
      group: "Fichiers à envoyer",
      descriptions: ["Envoi", "4 octets"],
      removes: ["Retirer a.txt", "Retirer b.txt"],
    }))
  })

  await test("files staged before an Activity hide and show stay listed after the next pick", async () => {
    const names = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Activity } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const kit = await import(kitUrl)
      const upload = (_file, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))
      function Composer() {
        const staged = kit.useStagedAttachments(upload, { max: 10 })
        return h(kit.AttachmentInput, { max: staged.room, onFiles: staged.add },
          h("textarea"),
          h("ul", null, staged.staged.map((item) => h("li", { key: item.key }, item.file.name))))
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const wait = () => new Promise((resolve) => setTimeout(resolve, 50))
      const show = (mode) => root.render(h(Activity, { mode }, h(Composer)))
      const drop = (name) => {
        const data = new DataTransfer()
        data.items.add(new File(["x"], name, { type: "text/plain" }))
        host.querySelector("textarea").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }))
      }
      show("visible"); await wait()
      drop("one.txt"); await wait()
      show("hidden"); await wait()
      show("visible"); await wait()
      drop("two.txt"); await wait()
      const out = [...host.querySelectorAll("li")].map((li) => li.textContent).join(",")
      root.unmount()
      host.remove()
      return out
    }, kitUrl)
    eq(names, "one.txt,two.txt")
  })

  await test("an upload a hide aborted starts again on show, and its answer lands", async () => {
    const read = await page.evaluate(async (kitUrl) => {
      const react = await import("/@id/react")
      const { createElement: h, Activity } = react.createElement ? react : react.default
      const dom = await import("/@id/react-dom/client")
      const createRoot = dom.createRoot ?? dom.default.createRoot
      const kit = await import(kitUrl)
      const sent = []
      const upload = (_file, { signal }) =>
        new Promise((resolve, reject) => {
          sent.push({ resolve, signal })
          signal.addEventListener("abort", () => reject(new Error("aborted")))
        })
      function Composer() {
        const staged = kit.useStagedAttachments(upload, { initial: [new File(["x"], "one.txt")] })
        return h("output", null, staged.staged.map((item) => `${item.file.name} ${item.state}`).join(","))
      }
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host)
      const wait = () => new Promise((resolve) => setTimeout(resolve, 50))
      const show = (mode) => root.render(h(Activity, { mode }, h(Composer)))
      show("visible"); await wait()
      show("hidden"); await wait()
      const hiddenAborted = sent[0].signal.aborted
      show("visible"); await wait()
      const live = sent.filter((one) => !one.signal.aborted)
      live[0]?.resolve({ id: "a1" })
      sent[0].resolve({ id: "stale" })
      await wait()
      const out = { hiddenAborted, sent: sent.length, live: live.length, text: host.querySelector("output").textContent }
      root.unmount()
      host.remove()
      return out
    }, kitUrl)
    eq(JSON.stringify(read), JSON.stringify({ hiddenAborted: true, sent: 2, live: 1, text: "one.txt done" }))
  })

  await test("a dropped or pasted file outside accept is not taken", async () => {
    const before = await taken("attachment-input-accept")
    eq(await fire(field("attachment-input-accept"), "drop", { files: [exe, log] }), false)
    eq(await fire(field("attachment-input-accept"), "paste", { files: [exe] }), false)
    eq(await taken("attachment-input-accept"), `${before},syslog.log`)
  })

  await test("a pasted image is taken, and a paste of text, or of text beside an image, is left to the field", async () => {
    const before = await taken("attachment-input-accept")
    eq(await fire(field("attachment-input-accept"), "paste", { text: "hello" }), true, "text alone")
    eq(await fire(field("attachment-input-accept"), "paste", { text: "A1", files: [png] }), true, "text beside an image")
    eq(await taken("attachment-input-accept"), before, "neither took a file")
    eq(await fire(field("attachment-input-accept"), "paste", { files: [png] }), false)
    eq(await taken("attachment-input-accept"), `${before},shot.png`)
    eq(await fire(field("attachment-input-accept"), "paste", { text: "", files: [png] }), false, "an empty text entry is no text")
    eq(await taken("attachment-input-accept"), `${before},shot.png,shot.png`)
  })

  await test("max caps the files one drop takes, and max 1 picks a single file", async () => {
    await fire(field("attachment-input-max-one"), "drop", { files: [png, log] })
    eq(await taken("attachment-input-max-one"), "shot.png")
    eq(await page.locator(`${pg("attachment-input-max-one")} input[type="file"]`).evaluate((el) => el.multiple), false)
  })

  for (const name of ["attachment-input-max-zero", "attachment-input-disabled"]) {
    await test(`${name.replace("attachment-input-", "")}: the button is off, and a drag, drop or paste of files is ignored`, async () => {
      eq(await page.locator(root("attachment-input-accept")).getAttribute("data-disabled"), null, "counter-precondition: an open input carries no data-disabled")
      eq(await page.locator(root(name)).getAttribute("data-disabled"), "")
      eq(await page.locator(pg(name)).getByRole("button", { name: "Attach files" }).isDisabled(), true)
      eq(await fire(field(name), "dragenter", { files: [log] }), true)
      eq(await marked(name), false)
      eq(await fire(field(name), "drop", { files: [log] }), true)
      eq(await fire(field(name), "paste", { files: [png] }), true)
      eq(await taken(name), "")
    })
  }

  const ringInk = async (name) => {
    const box = await page.locator(root(name)).evaluate((el) => {
      el.scrollIntoView({ block: "center" })
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width) }
    })
    const shot = await page.screenshot({ clip: { x: box.x, y: box.y - 8, width: box.width, height: 6 } })
    return page.evaluate(async (b64) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext("2d")
      ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const light = (i) => data[i] + data[i + 1] + data[i + 2]
      const base = light(0)
      let inked = 0
      for (let i = 0; i < data.length; i += 4) if (Math.abs(light(i) - base) > 60) inked += 1
      return inked / (data.length / 4)
    }, shot.toString("base64"))
  }
  const settle = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

  await test("a file drag paints a dashed ring outside the target, in both schemes", async () => {
    const name = "attachment-input-accept"
    try {
      for (const scheme of ["light", "dark"]) {
        await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), scheme === "dark")
        await settle()
        eq(await ringInk(name), 0, `${scheme}: precondition, no ink above an unmarked target`)
        await fire(field(name), "dragenter", { files: [log] })
        const style = await page.locator(root(name)).evaluate((el) => {
          const s = getComputedStyle(el)
          return [s.outlineStyle, parseFloat(s.outlineWidth) > 0, parseFloat(s.outlineOffset) > 0]
        })
        eq(JSON.stringify(style), JSON.stringify(["dashed", true, true]), scheme)
        const ink = await ringInk(name)
        eq(ink > 0.05, true, `${scheme}: a dashed band paints above the target, got ${ink}`)
        await fire(field(name), "dragleave", { files: [log] })
      }
    } finally {
      await page.evaluate(() => document.documentElement.classList.remove("dark"))
    }
  })

  await test("forced-colors: the drag ring takes Highlight", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      const name = "attachment-input-accept"
      await fire(field(name), "dragenter", { files: [log] })
      const [ring, highlight] = await page.locator(root(name)).evaluate((el) => {
        const probe = document.createElement("span")
        probe.style.color = "Highlight"
        el.append(probe)
        const pair = [getComputedStyle(el).outlineColor, getComputedStyle(probe).color]
        probe.remove()
        return pair
      })
      eq(ring, highlight)
      await fire(field(name), "dragleave", { files: [log] })
    } finally {
      await page.emulateMedia({ forcedColors: null })
    }
  })

  await test("rtl: the button sits at the inline start, on the right", async () => {
    const sides = (name) =>
      page.locator(root(name)).evaluate((el) => {
        const button = el.querySelector(".attachment-input-trigger").getBoundingClientRect()
        const field = el.querySelector("textarea").getBoundingClientRect()
        return button.left > field.right ? "right" : button.right < field.left ? "left" : "overlap"
      })
    eq(await sides("attachment-input-composer"), "left", "counter-precondition: ltr puts it on the left")
    eq(await sides("attachment-input-rtl"), "right")
  })

  await test("rtl: a file's size reads number then unit, inside a right-to-left card", async () => {
    const card = `${pg("attachment-input-rtl")} .attachment`
    await page.locator(`${pg("attachment-input-rtl")} input[type="file"]`).setInputFiles([{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }])
    await page.locator(`${card}[data-state="done"]`).waitFor({ timeout: 5000 })
    const read = await page.locator(card).evaluate((el) => {
      const text = el.querySelector(".attachment-description").firstChild.firstChild
      const box = (from, to) => {
        const range = document.createRange()
        range.setStart(text, from)
        range.setEnd(text, to)
        return range.getBoundingClientRect().left
      }
      return { dir: getComputedStyle(el).direction, text: text.data, numberFirst: box(0, 1) < box(text.data.length - 1, text.data.length) }
    })
    eq(read.dir, "rtl", "precondition: the card is right to left")
    eq(read.text.startsWith("5"), true, read.text)
    eq(read.numberFirst, true)
    await page.locator(card).getByRole("button", { name: "Remove notes.txt" }).click()
  })

  // Hook behavior runs in its own React root, where the test holds each upload's answer.
  const withProbe = async ({ max = 10, initial, strict = false }, fn) => {
    await page.evaluate(
      async ({ kitUrl, max, initial, strict }) => {
        const react = await import("/@id/react")
        const { createElement: h, Fragment, StrictMode } = react.createElement ? react : react.default
        const dom = await import("/@id/react-dom/client")
        const createRoot = dom.createRoot ?? dom.default.createRoot
        const kit = await import(kitUrl)
        window.__uploads = { pending: new Map(), sent: [] }
        const upload = (file, { signal }) =>
          new Promise((resolve, reject) => {
            if (file.name.startsWith("throw")) throw new Error("upload threw")
            const entry = { resolve, reject, signal }
            window.__uploads.pending.set(file.name, entry)
            window.__uploads.sent.push(entry)
            signal.addEventListener("abort", () => reject(new Error("aborted")))
          })
        const files = initial?.map(([name, body]) => new File([body], name, { type: "text/plain" }))
        function Composer() {
          const staged = kit.useStagedAttachments(upload, { max, initial: files })
          return h(
            Fragment,
            null,
            h(kit.AttachmentInput, { max: staged.room, onFiles: staged.add }, h("textarea", { "aria-label": "Reply" })),
            h(kit.StagedAttachments, { staged: staged.staged, onRemove: staged.remove }),
            h("output", { "aria-label": "Ready" }, staged.settled ? staged.ids.join(",") : "waiting"),
            h("button", { type: "button", onClick: staged.clear }, "Sent"),
          )
        }
        const host = document.createElement("div")
        host.id = "attachment-input-probe"
        document.body.append(host)
        window.__probe = { host, root: createRoot(host) }
        window.__probe.root.render(strict ? h(StrictMode, null, h(Composer)) : h(Composer))
        await new Promise((resolve) => setTimeout(resolve, 50))
      },
      { kitUrl, max, initial, strict },
    )
    try {
      await fn()
    } finally {
      await page.evaluate(() => {
        window.__probe?.root.unmount()
        window.__probe?.host.remove()
        delete window.__probe
      })
    }
  }
  const probe = page.locator("#attachment-input-probe")
  const pick = (...names) =>
    probe.locator('input[type="file"]').setInputFiles(names.map(([name, body = "x"]) => ({ name, mimeType: "text/plain", buffer: Buffer.from(body) })))
  const answer = (name, how, value) =>
    page.evaluate(([name, how, value]) => window.__uploads.pending.get(name)[how](how === "reject" ? new Error(value) : value), [name, how, value])
  const cards = () =>
    probe.locator(".attachment").evaluateAll((els) =>
      els.map((el) => [el.querySelector(".attachment-title").textContent, el.dataset.state, el.querySelector(".attachment-description").textContent].join(" ")))
  const ready = () => probe.getByLabel("Ready").textContent()
  const aborted = (name) => page.evaluate((name) => window.__uploads.pending.get(name).signal.aborted, name)
  const settled = (text) => page.waitForFunction((text) => document.querySelector("#attachment-input-probe output").textContent === text, text)

  await test("a picked file uploads at once, and is ready to send once its upload answers an id", async () => {
    await withProbe({}, async () => {
      await pick(["trace.log", "disk full"])
      eq(JSON.stringify(await cards()), JSON.stringify(["trace.log uploading Uploading"]))
      eq(await probe.locator(".attachment-description").getAttribute("aria-live"), "polite", "status changes are announced")
      eq(await ready(), "waiting")
      await answer("trace.log", "resolve", { id: "a1" })
      await settled("a1")
      eq(JSON.stringify(await cards()), JSON.stringify(["trace.log done 9\u00a0B"]))
    })
  })

  await test("a refused upload shows its reason and holds the send, and so does an answer with no id", async () => {
    await withProbe({}, async () => {
      await pick(["page.html"], ["blank.txt"])
      await answer("page.html", "reject", "only png files can be attached")
      await answer("blank.txt", "resolve", {})
      await probe.getByText("The upload answered no id").waitFor()
      eq(JSON.stringify(await cards()), JSON.stringify(["page.html error only png files can be attached", "blank.txt error The upload answered no id"]))
      eq(await ready(), "waiting")
    })
  })

  await test("removing a file still uploading cancels it, and its late answer adds nothing back", async () => {
    await withProbe({}, async () => {
      await pick(["one.txt"], ["two.txt"])
      eq(await aborted("one.txt"), false, "precondition: in flight")
      await probe.getByRole("button", { name: "Remove one.txt" }).click()
      eq(await aborted("one.txt"), true)
      eq(await aborted("two.txt"), false, "the other upload runs on")
      await answer("two.txt", "resolve", { id: "b2" })
      await answer("one.txt", "resolve", { id: "late" })
      await settled("b2")
      eq(JSON.stringify(await cards()), JSON.stringify(["two.txt done 1\u00a0B"]))
    })
  })

  await test("two files of one name are two entries, and removing one keeps the other", async () => {
    await withProbe({}, async () => {
      await pick(["same.txt", "a"])
      await pick(["same.txt", "bb"])
      eq((await cards()).length, 2)
      await probe.getByRole("button", { name: "Remove same.txt" }).first().click()
      eq(JSON.stringify(await cards()), JSON.stringify(["same.txt uploading Uploading"]))
    })
  })

  await test("an upload that throws at once shows its reason", async () => {
    await withProbe({}, async () => {
      await pick(["throw.txt"])
      await probe.getByText("upload threw").waitFor()
      eq(JSON.stringify(await cards()), JSON.stringify(["throw.txt error upload threw"]))
      eq(await ready(), "waiting")
    })
  })

  await test("an answer that lands after clear adds nothing back", async () => {
    await withProbe({}, async () => {
      await pick(["sent.txt"])
      await probe.getByRole("button", { name: "Sent", exact: true }).click()
      eq(await aborted("sent.txt"), true)
      await answer("sent.txt", "resolve", { id: "late" })
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)))
      eq((await cards()).length, 0)
      eq(await ready(), "")
    })
  })

  await test("the button keeps focus when the pick that fills the message turns it off, and then opens nothing", async () => {
    await withProbe({ max: 1 }, async () => {
      const button = probe.getByRole("button", { name: "Attach files" })
      await button.focus()
      await pick(["only.txt"])
      eq(await button.getAttribute("aria-disabled"), "true")
      eq(await button.evaluate((el) => document.activeElement === el), true)
      const opened = await probe.locator('input[type="file"]').evaluate((input) => {
        let count = 0
        input.addEventListener("click", () => count++)
        input.closest(".attachment-input").querySelector(".attachment-input-trigger").click()
        return count
      })
      eq(opened, 0)
    })
  })

  await test("a zero-byte file uploads and reads 0 B", async () => {
    await withProbe({}, async () => {
      await pick(["empty.txt", ""])
      await answer("empty.txt", "resolve", { id: "z" })
      await settled("z")
      eq(JSON.stringify(await cards()), JSON.stringify(["empty.txt done 0 B"]))
    })
  })

  await test("the button turns off once the message holds its most files, and clearing frees the room", async () => {
    await withProbe({ max: 2 }, async () => {
      const button = probe.getByRole("button", { name: "Attach files" })
      eq(await button.isDisabled(), false, "precondition: room left")
      await pick(["a.txt"], ["b.txt"], ["c.txt"])
      eq(JSON.stringify((await cards()).map((card) => card.split(" ")[0])), JSON.stringify(["a.txt", "b.txt"]))
      eq(await button.isDisabled(), true)
      await answer("a.txt", "resolve", { id: "a1" })
      await answer("b.txt", "resolve", { id: "b1" })
      await settled("a1,b1")
      await probe.getByRole("button", { name: "Sent", exact: true }).click()
      eq(await probe.getByRole("group", { name: "Files to send" }).count(), 0)
      eq(await ready(), "")
      eq(await button.isDisabled(), false)
    })
  })

  await test("nothing staged renders no group, and unmounting cancels every upload in flight", async () => {
    let watch
    await withProbe({}, async () => {
      eq(await probe.getByRole("group", { name: "Files to send" }).count(), 0)
      await pick(["slow.txt"])
      eq(await probe.getByRole("group", { name: "Files to send" }).count(), 1)
      watch = await page.evaluateHandle(() => window.__uploads.pending.get("slow.txt").signal)
      eq(await watch.evaluate((signal) => signal.aborted), false, "precondition: in flight")
    })
    eq(await watch.evaluate((signal) => signal.aborted), true)
  })

  await test("files handed in at mount start uploading at once, as many as the message holds", async () => {
    await withProbe({ max: 2, initial: [["a.log", "x"], ["b.log", "x"], ["c.log", "x"]] }, async () => {
      eq(JSON.stringify(await cards()), JSON.stringify(["a.log uploading Uploading", "b.log uploading Uploading"]))
      eq(await probe.getByRole("button", { name: "Attach files" }).isDisabled(), true)
    })
  })

  await test("a file handed in under StrictMode is listed once and sent by one live upload", async () => {
    await withProbe({ strict: true, initial: [["trace.log", "disk full"]] }, async () => {
      eq(await page.evaluate(() => window.__uploads.sent.filter((one) => !one.signal.aborted).length), 1)
      eq(JSON.stringify(await cards()), JSON.stringify(["trace.log uploading Uploading"]))
      await answer("trace.log", "resolve", { id: "a1" })
      await settled("a1")
    })
  })
}

import { readFileSync } from "node:fs"
import { openRoute } from "./route.mjs"
import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "attachment-viewer")

  const dialog = page.locator("dialog.attachment-viewer")
  const nb = String.fromCharCode(0xa0)
  const opened = () => page.waitForSelector('dialog.attachment-viewer[data-state="open"]')
  const closed = () => page.waitForSelector("dialog.attachment-viewer", { state: "detached" })
  const opener = (pg, name) => page.locator(`[data-pg="${pg}"] button[aria-label="Preview ${name}"]`)
  const open = async (pg, name) => {
    await opener(pg, name).click()
    await opened()
  }
  const close = async () => {
    await page.keyboard.press("Escape")
    await closed()
  }
  const button = (name) => dialog.getByRole("button", { name, exact: true })
  const shown = () => dialog.locator("h2").textContent()
  const described = () => dialog.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent)
  const waitDescribed = (text) =>
    page
      .waitForFunction((text) => {
        const el = document.querySelector("dialog.attachment-viewer")
        return document.getElementById(el?.getAttribute("aria-describedby"))?.textContent === text
      }, text)
      .catch(() => {})
  const waitShown = (name) =>
    page.waitForFunction((name) => document.querySelector("dialog.attachment-viewer h2")?.textContent === name, name).catch(() => {})
  const image = () => dialog.locator("img.attachment-viewer-image")
  const loadedImage = () =>
    page.waitForFunction(() => document.querySelector("dialog.attachment-viewer img")?.complete && document.querySelector("dialog.attachment-viewer img").naturalWidth > 0)
  const fit = () =>
    dialog.evaluate((el) => {
      const img = el.querySelector("img")
      const stage = el.querySelector(".attachment-viewer-stage")
      const box = img.getBoundingClientRect()
      const area = stage.getBoundingClientRect()
      return {
        width: box.width,
        natural: img.naturalWidth,
        inside: box.left >= area.left - 0.5 && box.right <= area.right + 0.5 && box.top >= area.top - 0.5 && box.bottom <= area.bottom + 0.5,
        scrolls: stage.scrollWidth > stage.clientWidth,
      }
    })
  const pressOnDialog = (key) =>
    dialog.evaluate((el, key) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })), key)

  const probe = (body) =>
    page.evaluate(
      async ({ url, body }) => {
        const reactModule = await import("/@id/react")
        const h = reactModule.createElement ?? reactModule.default.createElement
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { AttachmentViewer } = await import(url)
        const tick = () => new Promise((resolve) => setTimeout(resolve, 60))
        const host = document.createElement("div")
        document.body.appendChild(host)
        const root = createRoot(host, { identifierPrefix: "viewer-probe-" })
        const draw = (props) => root.render(h(AttachmentViewer, { onClose() {}, ...props }))
        try {
          return await new Function("draw", "host", "tick", `return (async () => { ${body} })()`)(draw, host, tick)
        } finally {
          root.unmount()
          host.remove()
        }
      },
      { url: `/@fs/${repoRoot.replace(/^\//, "")}ui/attachment-viewer/attachment-viewer.jsx`, body }
    )

  await test("an image opens fitted inside the stage, its bar naming its size, pixels and sender", async () => {
    await open("av-default", "console.png")
    eq(await dialog.evaluate((el) => el.matches(":modal")), true, "modal")
    eq(await shown(), "console.png", "the title names the file")
    eq(await dialog.getByRole("group", { name: "Scale" }).count(), 1, "precondition: an image offers the scale picker")
    await loadedImage()
    await waitDescribed(`412${nb}KiB · 1920 × 1080 · you`)
    eq(await described(), `412${nb}KiB · 1920 × 1080 · you`)
    const view = await fit()
    eq(view.natural, 1920, "precondition: the image is wider than the stage")
    eq(view.width < view.natural, true, `fitted to ${view.width}px`)
    eq(view.inside, true, "the whole image sits inside the stage")
    eq(view.scrolls, false, "a fitted image does not scroll")
  })

  await test("100% shows the image at its own pixels and scrolls, a second press keeps it, and Fit fits it again", async () => {
    await button("100%").click()
    let view = await fit()
    eq(view.width, 1920, "drawn at its own width")
    eq(view.scrolls, true, "the stage scrolls it")
    eq(await button("100%").getAttribute("aria-pressed"), "true")
    await button("100%").click()
    eq((await fit()).width, 1920, "pressing the pressed item leaves it at 100%")
    eq(await button("100%").getAttribute("aria-pressed"), "true")
    await button("Fit").click()
    view = await fit()
    eq(view.inside, true, "fitted again")
    eq(await button("Fit").getAttribute("aria-pressed"), "true")
  })

  await test("the stage is a Tab stop whose arrows pan an image at 100% instead of stepping files", async () => {
    await button("100%").click()
    const stage = dialog.locator(".attachment-viewer-stage")
    eq(await stage.evaluate((el) => el.scrollLeft), 0, "precondition: not panned")
    await stage.focus()
    eq(await stage.evaluate(async (el) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return el.scrollWidth > el.clientWidth
    }), true, "precondition: the image overflows the stage")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowDown")
    const at = await stage.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }))
    eq(at.left > 0, true, `panned across to ${at.left}`)
    eq(at.top > 0, true, `panned down to ${at.top}`)
    eq(await shown(), "console.png", "still the same file")
    eq(await stage.getAttribute("aria-label"), "Preview")
    await button("Fit").click()
  })

  await test("a step shows the new file's own pixels, never the last one's", async () => {
    const before = await button("Next file").evaluate(async (el) => {
      el.click()
      for (let i = 0; i < 5; i++) await Promise.resolve()
      const dialog = el.closest("dialog")
      return { name: dialog.querySelector("h2").textContent, meta: document.getElementById(dialog.getAttribute("aria-describedby")).textContent }
    })
    eq(before.name, "graph.webp", "precondition: the step committed")
    eq(before.meta, `2${nb}KiB · Dana K`, "no pixels until the new image loads")
    await loadedImage()
    await waitDescribed(`2${nb}KiB · 640 × 480 · Dana K`)
    eq(await described(), `2${nb}KiB · 640 × 480 · Dana K`)
    await button("Previous file").click()
    await waitShown("console.png")
  })

  await test("prev and next step across the previewable files and stop at each end, the pdf stepped over", async () => {
    eq(await button("Previous file").getAttribute("aria-disabled"), "true", "at the start")
    const names = [await shown()]
    for (let i = 0; i < 4; i++) {
      await pressOnDialog("ArrowRight")
      names.push(await shown())
    }
    eq(names.join(" "), "console.png graph.webp boot.log usage.csv usage.csv")
    eq(await button("Next file").getAttribute("aria-disabled"), "true", "at the end")
    eq(await button("Previous file").getAttribute("aria-disabled"), "false")
    await pressOnDialog("ArrowLeft")
    eq(await shown(), "boot.log")
    eq(await page.locator('[data-pg="av-default"] button[aria-label="Preview invoice.pdf"]').count(), 0, "a pdf offers no preview")
  })

  await test("the button that reaches an end keeps focus, and the arrows still step back from it", async () => {
    const next = button("Next file")
    await next.focus()
    await page.keyboard.press("Enter")
    await waitShown("usage.csv")
    eq(await next.evaluate((el) => document.activeElement === el && !el.disabled), true, "focus stays on Next")
    await page.keyboard.press("Enter")
    eq(await shown(), "usage.csv", "a press past the end does nothing")
    await page.keyboard.press("ArrowLeft")
    eq(await shown(), "boot.log")
  })

  await test("the arrows inside the scale picker move between Fit and 100%, not between files", async () => {
    await button("Previous file").click()
    await button("Previous file").click()
    await waitShown("console.png")
    await button("Fit").focus()
    await page.keyboard.press("ArrowRight")
    eq(await page.evaluate(() => document.activeElement?.textContent), "100%", "focus moved inside the group")
    eq(await shown(), "console.png", "still the same file")
  })

  await test("Escape and Close each close the viewer and return focus to the file it opened from", async () => {
    await close()
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Preview console.png", "Escape")
    await open("av-default", "console.png")
    await button("Close").click()
    await closed()
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Preview console.png", "Close")
  })

  await test("focus returns to the opener when its click left focus on <body>", async () => {
    const start = await opener("av-default", "console.png").evaluate((el) => {
      document.activeElement?.blur()
      const bodyHeld = document.activeElement === document.body
      el.click()
      return { bodyHeld, focused: document.activeElement === el }
    })
    await opened()
    eq(start.bodyHeld, true, "precondition: <body> held focus as it opened")
    eq(start.focused, false, "precondition: the click did not focus the opener")
    await close()
    eq(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Preview console.png")
  })

  await test("a viewer opened with no recent press leaves focus where it was", async () => {
    const result = await probe(`
      document.activeElement?.blur()
      await new Promise((resolve) => setTimeout(resolve, 1100))
      const file = { id: "quiet", name: "quiet.txt", type: "text/plain", size: 1 }
      draw({ attachments: [file], start: file, load: async () => new Blob(["q"]) })
      await tick()
      const open = !!host.querySelector("dialog[open]")
      return { open }
    `)
    eq(result.open, true, "precondition: the probe viewer opened")
    eq(await page.evaluate(() => document.activeElement === document.body), true, "no stale press takes focus")
  })

  await test("a text file shows its lines in monospace, with no scale to pick", async () => {
    await open("av-default", "usage.csv")
    const pre = dialog.locator("pre")
    await pre.waitFor()
    eq(await pre.textContent(), "day,gb\n1,12\n")
    const fonts = await pre.evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.fontFamily = "var(--font-mono)"
      el.append(probe)
      const token = getComputedStyle(probe).fontFamily
      probe.remove()
      return { token, used: getComputedStyle(el).fontFamily }
    })
    eq(fonts.used, fonts.token, "set in --font-mono")
    eq(await dialog.getByRole("group", { name: "Scale" }).count(), 0)
    await close()
  })

  await test("an empty text file says so", async () => {
    await open("av-edges", "empty.txt")
    await dialog.getByText("This file is empty.").waitFor()
    eq(await dialog.locator("pre").count(), 0)
    await close()
  })

  await test("a text file past 256 KB shows its head, cut on a whole character, and sends the rest to Download", async () => {
    await open("av-edges", "trace.log")
    await dialog.getByText("Download to see the rest.").waitFor()
    const head = await dialog.locator("pre").evaluate((el) => el.textContent)
    eq(head === "a" + "é".repeat(128 * 1024 - 1), true, `head is ${head.length} characters ending ${JSON.stringify(head.slice(-2))}`)
    eq(head.includes(String.fromCharCode(0xfffd)), false, "no replacement character")
    await close()
  })

  await test("a file that will not load says why, and Download says why too and saves nothing", async () => {
    await open("av-edges", "missing.png")
    const alert = dialog.getByRole("alert")
    await alert.waitFor()
    eq(await alert.textContent(), "attachment not found")
    eq(await image().count(), 0, "no image")
    const downloads = []
    const onDownload = (download) => downloads.push(download)
    page.on("download", onDownload)
    await button("Download").click()
    await page.waitForFunction(() => document.querySelectorAll("dialog.attachment-viewer [role=alert]").length === 2)
    eq(await dialog.locator(".attachment-viewer-failure").textContent(), "attachment not found")
    await page.waitForTimeout(300)
    page.off("download", onDownload)
    eq(downloads.length, 0, "nothing saved")
    await button("Next file").click()
    await waitShown("slow.png")
    eq(await dialog.locator(".attachment-viewer-failure").count(), 0, "the failure stays with its file")
    await button("Previous file").click()
    await waitShown("missing.png")
    eq(await dialog.locator(".attachment-viewer-failure").textContent(), "attachment not found", "and is back on it")
    await close()
  })

  await test("Download saves the file shown, under its name", async () => {
    await open("av-default", "console.png")
    await button("Next file").click()
    await button("Next file").click()
    await waitShown("boot.log")
    const [download] = await Promise.all([page.waitForEvent("download"), button("Download").click()])
    eq(download.suggestedFilename(), "boot.log")
    eq(await download.failure(), null, "the save finished")
    const text = readFileSync(await download.path(), "utf8")
    eq(text.startsWith("2026-12-16T09:00:00Z boot step 1 ok"), true, "the shown file's bytes")
    await close()
  })

  await test("one file to show offers no prev or next, and a file outside the gallery opens alone", async () => {
    await open("av-one", "graph.webp")
    eq(await button("Previous file").count(), 0)
    eq(await button("Next file").count(), 0)
    await close()
    await open("av-alone", "boot.log")
    eq(await shown(), "boot.log")
    eq(await button("Next file").count(), 0)
    await close()
  })

  await test("the viewer takes 80% of the window's width and 86% of its height", async () => {
    await open("av-default", "console.png")
    const size = await dialog.evaluate((el) => ({ width: el.offsetWidth, height: el.offsetHeight, vw: innerWidth, vh: innerHeight }))
    near(size.width, size.vw * 0.8, 1, "width")
    near(size.height, size.vh * 0.86, 1, "height")
    eq(size.vw * 0.8 > 512, true, "precondition: wider than the dialog's own 32rem cap")
  })

  await test("the stage and bar paint with tokens in both schemes", async () => {
    const paint = () =>
      dialog.evaluate((el) => {
        const probe = (host, prop) => {
          const span = document.createElement("span")
          span.style.color = `var(${prop})`
          host.append(span)
          const value = getComputedStyle(span).color
          span.remove()
          return value
        }
        const body = el.querySelector(".attachment-viewer-body")
        return {
          stage: getComputedStyle(body).backgroundColor,
          muted: probe(body, "--muted"),
          meta: getComputedStyle(el.querySelector(".attachment-viewer-meta")).color,
          mutedForeground: probe(el, "--muted-foreground"),
        }
      })
    const light = await paint()
    eq(light.stage, light.muted, "light stage is --muted")
    eq(light.meta, light.mutedForeground, "light meta is --muted-foreground")
    await close()
    await page.evaluate(() => document.documentElement.classList.add("dark"))
    await open("av-default", "console.png")
    await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition)).catch(() => {})
    const dark = await paint()
    eq(dark.stage, dark.muted, "dark stage is --muted")
    eq(dark.stage === light.stage, false, "precondition: the scheme changed the stage")
    eq(dark.meta, dark.mutedForeground, "dark meta is --muted-foreground")
    await close()
    await page.evaluate(() => document.documentElement.classList.remove("dark"))
  })

  await test("a narrow window wraps the bar, so Download and Close stay inside the pane", async () => {
    const original = page.viewportSize()
    await page.setViewportSize({ width: 375, height: 700 })
    try {
      await open("av-default", "console.png")
      const layout = await dialog.evaluate((el) => {
        const pane = el.getBoundingClientRect()
        const heading = el.querySelector(".attachment-viewer-heading").getBoundingClientRect()
        const tools = el.querySelector(".attachment-viewer-tools").getBoundingClientRect()
        const close = el.querySelector('[aria-label="Close"]').getBoundingClientRect()
        return { wrapped: tools.top >= heading.bottom - 0.5, inside: tools.left >= pane.left && close.right <= pane.right + 0.5 }
      })
      eq(layout.wrapped, true, "the tools drop below the name")
      eq(layout.inside, true, "Download and Close stay inside the pane")
      await close()
    } finally {
      await page.setViewportSize(original)
    }
  })

  await test("right to left, ArrowLeft steps to the next file, prev sits on the right, and the chevrons mirror", async () => {
    await open("av-rtl", "لقطة الشاشة.png")
    const layout = await dialog.evaluate((el) => ({
      dir: getComputedStyle(el).direction,
      prevRight: el.querySelector(".attachment-viewer-nav--prev").getBoundingClientRect().left > el.querySelector(".attachment-viewer-nav--next").getBoundingClientRect().left,
      flip: getComputedStyle(el.querySelector(".attachment-viewer-nav svg")).transform,
      bdi: el.querySelector("h2 > bdi")?.textContent,
    }))
    eq(layout.dir, "rtl", "precondition")
    eq(layout.prevRight, true, "Previous sits on the right")
    eq(layout.flip, "matrix(-1, 0, 0, 1, 0, 0)", "chevrons mirror")
    eq(layout.bdi, "لقطة الشاشة.png", "the name sits in a bdi")
    const facts = await dialog.evaluate((el) => {
      const text = el.querySelector(".attachment-viewer-meta > bdi").firstChild
      const left = (start, end) => {
        const range = document.createRange()
        range.setStart(text, start)
        range.setEnd(text, end)
        return range.getBoundingClientRect().left
      }
      return { text: text.textContent.slice(0, 6), sizeFirst: left(0, 2) < left(3, 6) }
    })
    eq(facts.text, `90${nb}KiB`, "precondition: the facts open with the size")
    eq(facts.sizeFirst, true, "the size reads 90 KiB, not KiB 90")
    await pressOnDialog("ArrowLeft")
    eq(await shown(), "console.png", "ArrowLeft is next")
    await pressOnDialog("ArrowRight")
    eq(await shown(), "لقطة الشاشة.png", "ArrowRight is back")
    await close()
    await open("av-default", "console.png")
    eq(await dialog.evaluate((el) => getComputedStyle(el.querySelector(".attachment-viewer-nav svg")).transform), "none", "counter: left to right does not mirror")
    await close()
  })

  await test("every object URL is revoked once its file is stepped past or the viewer closes", async () => {
    await page.evaluate(() => {
      window.__live = new Set()
      const create = URL.createObjectURL
      const revoke = URL.revokeObjectURL
      window.__restore = () => Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
      URL.createObjectURL = (blob) => {
        const url = create(blob)
        window.__live.add(url)
        return url
      }
      URL.revokeObjectURL = (url) => {
        window.__live.delete(url)
        revoke(url)
      }
    })
    await open("av-default", "console.png")
    await loadedImage()
    await button("Next file").click()
    await waitShown("graph.webp")
    await loadedImage()
    eq(await image().evaluate((el) => el.naturalWidth), 640, "precondition: the second image decoded")
    eq(await page.evaluate(() => window.__live.size), 1, "the stepped-past image was revoked")
    await Promise.all([page.waitForEvent("download"), button("Download").click()])
    await page.waitForFunction(() => window.__live.size === 1, null, { timeout: 2000 }).catch(() => {})
    eq(await page.evaluate(() => window.__live.size), 1, "the download's URL was revoked")
    await close()
    eq(await page.evaluate(() => window.__live.size), 0, "closing revokes the last one")

    await open("av-edges", "slow.png")
    eq(await dialog.locator(".attachment-viewer-message").textContent(), "Loading…", "precondition: still loading")
    await close()
    await page.waitForTimeout(600)
    eq(await page.evaluate(() => window.__live.size), 0, "a blob that lands after close leaves no live URL")
    await page.evaluate(() => window.__restore())
  })

  await test("an image the browser cannot decode says so, and a start with no preview opens alone and says so", async () => {
    const result = await probe(`
      const bad = { id: "bad", name: "bad.png", type: "image/png", size: 3 }
      draw({ attachments: [bad], start: bad, load: async () => new Blob(["not an image"], { type: "image/png" }) })
      for (let i = 0; i < 20 && !host.querySelector("[role=alert]"); i++) await tick()
      const broken = host.querySelector("[role=alert]")?.textContent
      const pdf = { id: "pdf", name: "invoice.pdf", type: "application/pdf", size: 4 }
      draw({ attachments: [pdf], start: pdf, load: async () => new Blob(["%PDF"]) })
      await tick()
      return {
        broken,
        image: !!host.querySelector("img"),
        message: host.querySelector(".attachment-viewer-message")?.textContent,
        nav: host.querySelectorAll(".attachment-viewer-nav").length,
        text: host.querySelector("pre")?.textContent ?? null,
      }
    `)
    eq(result.broken, "This image could not be shown. Download it to open it.")
    eq(result.image, false, "no broken image drawn")
    eq(result.message, "No preview for this file. Download it to open it.")
    eq(result.nav, 0, "alone")
    eq(result.text, null, "no preview drawn")
  })

  await test("a set that drops the shown file falls back to its first file", async () => {
    const result = await probe(`
      const a = { id: "a", name: "a.txt", type: "text/plain", size: 1 }
      const b = { id: "b", name: "b.txt", type: "text/plain", size: 1 }
      const load = async (file) => new Blob([file.id])
      draw({ attachments: [a, b], start: a, load })
      await tick()
      ;[...host.querySelectorAll("button")].find((el) => el.getAttribute("aria-label") === "Next file").click()
      await tick()
      const before = host.querySelector("h2").textContent
      draw({ attachments: [a], start: a, load })
      await tick()
      return { before, after: host.querySelector("h2").textContent, text: host.querySelector("pre")?.textContent }
    `)
    eq(result.before, "b.txt", "precondition: stepped to b")
    eq(result.after, "a.txt")
    eq(result.text, "a")
  })

  await test("the documented fetch recipe reports a 404 instead of showing its body", async () => {
    const result = await probe(`
      const file = { id: "nf", name: "notes.txt", type: "text/plain", size: 9 }
      const load = async (file) => {
        const response = new Response("Not Found", { status: 404 })
        if (!response.ok) throw new Error(\`\${file.name} did not load (\${response.status})\`)
        return response.blob()
      }
      draw({ attachments: [file], start: file, load })
      for (let i = 0; i < 10 && !host.querySelector("[role=alert], pre"); i++) await tick()
      return { alert: host.querySelector("[role=alert]")?.textContent ?? null, text: host.querySelector("pre")?.textContent ?? null }
    `)
    eq(result.alert, "notes.txt did not load (404)", "a 404 says the file did not load")
    eq(result.text, null, "the error body is not shown as the file")
  })

  await test("a set that drops the start file keeps the file shown", async () => {
    const result = await probe(`
      const a = { id: "a", name: "a.txt", type: "text/plain", size: 1 }
      const b = { id: "b", name: "b.txt", type: "text/plain", size: 1 }
      const c = { id: "c", name: "c.txt", type: "text/plain", size: 1 }
      const load = async (file) => new Blob([file.id])
      draw({ attachments: [a, b, c], start: a, load })
      await tick()
      ;[...host.querySelectorAll("button")].find((el) => el.getAttribute("aria-label") === "Next file").click()
      await tick()
      const before = host.querySelector("h2").textContent
      draw({ attachments: [b, c], start: a, load })
      await tick()
      return { before, after: host.querySelector("h2").textContent, nav: host.querySelectorAll(".attachment-viewer-nav").length, text: host.querySelector("pre")?.textContent }
    `)
    eq(result.before, "b.txt", "precondition: stepped to b")
    eq(result.after, "b.txt", "the shown file is still in the set")
    eq(result.nav, 2, "previous and next across b and c")
    eq(result.text, "b")
  })

  await test("className and other props reach the dialog", async () => {
    const result = await probe(`
      const file = { id: "p", name: "p.txt", type: "text/plain", size: 1 }
      draw({ attachments: [file], start: file, load: async () => new Blob(["p"]), className: "mine", "data-owner": "thread" })
      await tick()
      const dialog = host.querySelector("dialog")
      return { classes: dialog.className, owner: dialog.dataset.owner }
    `)
    eq(result.classes, "dialog attachment-viewer mine")
    eq(result.owner, "thread")
  })

  await test("a new load function on a later render does not load again", async () => {
    const result = await probe(`
      const file = { id: "probe", name: "probe.txt", type: "text/plain", size: 5 }
      draw({ attachments: [file], start: file, load: async () => new Blob(["probe"]) })
      await tick()
      const first = host.querySelector("pre")?.textContent
      draw({ attachments: [file], start: file, load: async () => new Blob(["reloaded"]) })
      await tick()
      return { first, text: host.querySelector("pre")?.textContent }
    `)
    eq(result.first, "probe", "precondition: the file loaded")
    eq(result.text, "probe", "the second load function's bytes never replace it")
  })

  await test("a preview that failed still downloads once the file comes back", async () => {
    const [download, result] = await Promise.all([
      page.waitForEvent("download"),
      probe(`
        const file = { id: "back", name: "back.txt", type: "text/plain", size: 4 }
        let refuse = true
        const load = async () => {
          if (refuse) throw new Error("attachment not found")
          return new Blob(["back"])
        }
        draw({ attachments: [file], start: file, load })
        await tick()
        const alert = host.querySelector("[role=alert]")?.textContent
        refuse = false
        ;[...host.querySelectorAll("button")].find((b) => b.textContent === "Download").click()
        await tick()
        return { alert }
      `),
    ])
    eq(result.alert, "attachment not found", "precondition: the preview failed")
    eq(download.suggestedFilename(), "back.txt")
    eq(readFileSync(await download.path(), "utf8"), "back")
  })

  await test("a rejection with no message gets a plain one, and a note with no size stands alone", async () => {
    const result = await probe(`
      const file = { id: "plain", name: "plain.txt", type: "text/plain", note: "Dana K" }
      draw({ attachments: [file], start: file, load: () => Promise.reject("gone") })
      for (let i = 0; i < 10 && !host.querySelector("[role=alert]"); i++) await tick()
      const dialog = host.querySelector("dialog")
      return {
        alert: host.querySelector("[role=alert]")?.textContent,
        meta: document.getElementById(dialog.getAttribute("aria-describedby"))?.textContent,
      }
    `)
    eq(result.alert, "This file could not be loaded.")
    eq(result.meta, "Dana K")
  })

  await openRoute(page, baseUrl, "attachment-viewer")
  const mount = mounter({ page, repoRoot })

  await test("no button in the viewer submits a form around it", async () => {
    await mount(["ui/attachment-viewer/attachment-viewer.jsx"], ({ h, kit, log }) => () => {
      const files = [{ id: 1, name: "a.txt", type: "text/plain" }, { id: 2, name: "b.txt", type: "text/plain" }]
      return h("form", { onSubmit: (event) => { event.preventDefault(); log.push("submit") } },
        h(kit.AttachmentViewer, { attachments: files, start: files[0], load: async () => new Blob(["x"]), onClose() {} }))
    }, async ({ at, log }) => {
      const buttons = at("dialog button")
      eq((await buttons.count()) >= 4, true, "precondition: Download, Close, Previous and Next are there")
      await at("dialog").getByRole("button", { name: "Next file" }).click()
      await at("dialog").getByRole("button", { name: "Previous file" }).click()
      await at("dialog").getByRole("button", { name: "Download" }).click()
      eq(await log(), "[]", "nothing was submitted")
    })
  })
}

import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#avatar`)
  const row = page.locator('[data-pg="avatar-swap"]')
  await row.waitFor()
  const toggle = row.locator('[data-pg="avatar-swap-toggle"]')
  const readState = (el) => {
    const img = el.querySelector(".avatar-image")
    if (!img) return "fallback"
    return img.complete && img.naturalWidth > 0 ? "loaded" : "pending"
  }
  const settle = async (want) => {
    const deadline = Date.now() + 5000
    let state = await row.evaluate(readState)
    while (state !== want && Date.now() < deadline) {
      await page.waitForTimeout(50)
      state = await row.evaluate(readState)
    }
    return state
  }

  await test("a working src shows after an earlier src failed to load", async () => {
    eq(await settle("fallback"), "fallback", "precondition: the broken src leaves the initials")
    eq(await row.locator(".avatar-fallback").textContent(), "CN")

    await toggle.click()
    eq(await settle("loaded"), "loaded", "the new src renders an image that loaded")
  })

  await test("switching back to the failed src shows the initials again", async () => {
    await toggle.click()
    eq(await settle("fallback"), "fallback")
  })

  await test("a status dot stays on the avatar's corner once its image has loaded", async () => {
    const avatar = page.locator('.pg-section:has(h3:text-is("Status Indicator")) .avatar:has(.avatar-image)').first()
    const read = () => avatar.evaluate((el) => {
      const img = el.querySelector(".avatar-image")
      return {
        loaded: img.complete && img.naturalWidth > 0,
        initials: el.querySelectorAll(".avatar-fallback").length,
        gap: el.nextElementSibling.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
      }
    })
    let state = await read()
    for (const deadline = Date.now() + 5000; !(state.loaded && state.initials === 0) && Date.now() < deadline; state = await read()) await page.waitForTimeout(50)
    eq(state.loaded, true, "precondition: the image loaded")
    eq(state.initials, 0, "precondition: the initials left")
    eq(Math.abs(state.gap) < 1, true, `the dot sits ${state.gap}px below the avatar`)
  })

  const mount = mounter({ page, repoRoot })
  const DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  await test("the initials leave the avatar once its image has loaded, and stay when it fails or there is none", async () => {
    await mount(["ui/avatar/avatar.jsx"], new Function(`return ({ h, kit }) => () => [${JSON.stringify(DOT)}, "data:image/png,", undefined].map((src, i) =>
      h(kit.Avatar, { key: i }, i < 2 && h(kit.AvatarImage, { src, alt: "Casey Nolan" }), h(kit.AvatarFallback, null, "CN")))`)(), async ({ at }) => {
      await page.waitForFunction(() => document.querySelector("#probe .avatar-image")?.naturalWidth > 0 && document.querySelectorAll("#probe .avatar-image").length === 1)
      await page.waitForFunction(() => document.querySelectorAll("#probe .avatar-fallback").length === 2, null, { timeout: 5000 })
      eq(JSON.stringify(await at(".avatar").evaluateAll((els) => els.map((el) => el.textContent))), JSON.stringify(["", "CN", "CN"]))
      const tops = await at(".avatar").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
      eq(Math.max(...tops) - Math.min(...tops) < 0.5, true, `on one line, loaded or not: ${tops}`)
    })
  })

  await test("a new src brings the initials back until it has loaded, and the caller's ref and handlers still run", async () => {
    let answer
    const held = new Promise((resolve) => (answer = resolve))
    const png = Buffer.from(DOT.split(",")[1], "base64")
    await page.route("**/held-avatar.png", async (route) => {
      await held
      await route.fulfill({ contentType: "image/png", body: png })
    })
    try {
      await mount(["ui/avatar/avatar.jsx"], new Function(`return ({ React, h, kit, log, probe }) => () => {
        const [src, setSrc] = React.useState(${JSON.stringify(DOT)})
        probe.setSrc = setSrc
        probe.image ??= React.createRef()
        return h(kit.Avatar, null, h(kit.AvatarImage, { src, alt: "Casey Nolan", ref: probe.image, onLoad: () => log.push("load"), onError: () => log.push("error") }), h(kit.AvatarFallback, null, "CN"))
      }`)(), async ({ at, log }) => {
        const initials = (n) => page.waitForFunction((n) => document.querySelectorAll("#probe .avatar-fallback").length === n, n, { timeout: 5000 })
        await initials(0)
        eq(await page.evaluate(() => window.__probe.image.current === document.querySelector("#probe .avatar-image")), true, "the caller's ref holds the image")
        await page.evaluate(() => window.__probe.setSrc("/held-avatar.png"))
        await initials(1)
        eq(await at(".avatar-image").count(), 1, "precondition: the new image is on its way")
        answer()
        await initials(0)
        await page.evaluate(() => window.__probe.setSrc("data:image/png,"))
        await initials(1)
        await page.waitForFunction(() => !document.querySelector("#probe .avatar-image"))
        await page.evaluate(() => window.__probe.setSrc(undefined))
        eq(await at(".avatar").textContent(), "CN")
        eq(await log(), JSON.stringify(["load", "load", "error"]))
      })
    } finally {
      answer()
      await page.unroute("**/held-avatar.png")
    }
  })

  await test("an image that loaded before hydration takes the initials with it, without a mismatch", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement: h } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    let html
    try {
      const { Avatar, AvatarImage, AvatarFallback } = await vite.ssrLoadModule("/ui/avatar/avatar.jsx")
      html = renderToString(h(Avatar, null, h(AvatarImage, { src: DOT, alt: "Casey Nolan" }), h(AvatarFallback, null, "CN")))
    } finally {
      await vite.close()
    }
    eq(html.includes(">CN<"), true, "precondition: the server sends the initials")
    const kitUrl = `/@fs/${repoRoot.replace(/^\//, "")}ui/avatar/avatar.jsx`
    const out = await page.evaluate(async ({ html, kitUrl, src }) => {
      const pick = (module) => (module.createElement || module.hydrateRoot ? module : module.default)
      const { createElement: h } = pick(await import("/@id/react"))
      const { hydrateRoot } = pick(await import("/@id/react-dom/client"))
      const { Avatar, AvatarImage, AvatarFallback } = await import(kitUrl)
      const host = document.createElement("div")
      host.innerHTML = html
      document.body.append(host)
      const image = host.querySelector("img")
      await image.decode()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const before = [image.complete, host.textContent]
      const errors = []
      const root = hydrateRoot(host, h(Avatar, null, h(AvatarImage, { src, alt: "Casey Nolan" }), h(AvatarFallback, null, "CN")), { onRecoverableError: (e) => errors.push(e.message) })
      const deadline = performance.now() + 3000
      while (host.textContent && performance.now() < deadline) await new Promise(requestAnimationFrame)
      const after = [host.textContent, host.querySelector("img") === image]
      root.unmount()
      host.remove()
      return { before, after, errors }
    }, { html, kitUrl, src: DOT })
    eq(JSON.stringify(out), JSON.stringify({ before: [true, "CN"], after: ["", true], errors: [] }))
  })
}

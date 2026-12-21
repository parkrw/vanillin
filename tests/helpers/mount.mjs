// Mounts a small React tree from the kit's own modules in the open page.
// Imported by suites; not a suite itself.
export function mounter({ page, repoRoot }) {
  return async function mount(paths, define, use) {
    await page.evaluate(
      async ({ urls, source }) => {
        const pick = (module) => (module.createElement || module.createRoot ? module : module.default)
        const React = pick(await import("/@id/react"))
        const { createRoot } = pick(await import("/@id/react-dom/client"))
        const kit = Object.assign({}, ...(await Promise.all(urls.map((url) => import(url)))))
        const host = document.createElement("div")
        host.id = "probe"
        host.style.cssText = "position:fixed;top:8px;left:8px;width:420px;padding:8px;z-index:9999;background:white"
        document.body.append(host)
        const log = []
        const root = createRoot(host, { identifierPrefix: "probe-" })
        window.__probe = {
          log,
          close() {
            root.unmount()
            host.remove()
            delete window.__probe
          },
        }
        const App = (0, eval)(`(${source})`)({ React, h: React.createElement, kit, log, probe: window.__probe })
        root.render(React.createElement(App))
        await new Promise((resolve) => setTimeout(resolve, 60))
      },
      { urls: paths.map((path) => `/@fs/${repoRoot.replace(/^\//, "")}${path}`), source: define.toString() }
    )
    try {
      await use({
        at: (selector) => page.locator(`#probe ${selector}`),
        log: () => page.evaluate(() => JSON.stringify(window.__probe.log)),
      })
    } finally {
      await page.evaluate(() => window.__probe?.close())
      // The top nav opens on hover and would cover the next suite's page.
      await page.mouse.move(0, 0)
    }
  }
}

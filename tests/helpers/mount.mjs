// Mounts a small React tree from the kit's own modules in the open page.
// Imported by suites; not a suite itself.
export function mounter({ page, repoRoot, timeout }) {
  const fsUrl = (path) => `/@fs/${repoRoot.replace(/^\//, "")}${path}`
  return async function mount(paths, define, use) {
    await page.evaluate(
      async ({ urls, source, untilUrl, timeout }) => {
        const pick = (module) => (module.createElement || module.createRoot ? module : module.default)
        const React = pick(await import("/@id/react"))
        const { createRoot } = pick(await import("/@id/react-dom/client"))
        const { until } = await import(untilUrl)
        const kit = Object.assign({}, ...(await Promise.all(urls.map((url) => import(url)))))
        const host = document.createElement("div")
        host.id = "probe"
        host.style.cssText = "position:fixed;top:8px;left:8px;width:420px;padding:8px;z-index:9999;background:white"
        document.body.append(host)
        const log = []
        const outer = window.__probe
        let committed = false
        let failure
        const root = createRoot(host, {
          identifierPrefix: "probe-",
          onUncaughtError(error) {
            failure ??= { error }
            reportError(error)
          },
        })
        window.__probe = {
          log,
          close() {
            root.unmount()
            host.remove()
            window.__probe = outer
          },
        }
        try {
          const App = (0, eval)(`(${source})`)({ React, h: React.createElement, kit, log, probe: window.__probe })
          // The effect runs once the tree commits, even one that draws nothing.
          const Probe = () => {
            React.useEffect(() => {
              committed = true
            }, [])
            return React.createElement(App)
          }
          root.render(React.createElement(Probe))
          await until(() => committed || failure, "the probe", timeout)
          // Observers and the state they set land in the frames after a commit,
          // and so does the report of an effect that threw during it.
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          if (failure) throw failure.error
        } catch (error) {
          window.__probe.close()
          throw error
        }
      },
      { urls: paths.map(fsUrl), source: define.toString(), untilUrl: fsUrl("tests/helpers/until.mjs"), timeout },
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

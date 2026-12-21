import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import { resolve } from "node:path"
const repoRoot = fileURLToPath(new URL(".", import.meta.url))
const DEFAULTS_CONFIG = "van.defaults.json"

// Imported through a runtime-computed URL, not a static specifier: esbuild
// bundles this config file, and build-theme.mjs's shebang is a syntax error
// anywhere but line 1 of a module.
const themeGenerator = new URL("./scripts/build-theme.mjs", import.meta.url).href
const buildDefaults = async () =>
  (await import(/* @vite-ignore */ themeGenerator)).buildDefaults({ root: repoRoot })

/*
 * styles/globals.css @imports the generated styles/defaults.css, so it has to
 * exist and be current before vite resolves any CSS. The generator is
 * deterministic and takes milliseconds, so regenerating on every dev boot and
 * build is cheaper than a stale-output bug; the file is still committed so a
 * plain `vite` in a fresh checkout works. Editing van.defaults.json rebuilds
 * it in dev.
 */
function vanillinDefaults() {
  return {
    name: "vanillin-defaults",
    buildStart: buildDefaults,
    configureServer(server) {
      server.watcher.add(fileURLToPath(new URL(DEFAULTS_CONFIG, import.meta.url)))
    },
    async handleHotUpdate({ file }) {
      if (file.endsWith(DEFAULTS_CONFIG)) await buildDefaults()
    },
  }
}

/*
 * `base` is a deploy concern: GitHub Pages serves the built site under
 * /vanillin/. The dev server must stay at "/" even on a runner — the test
 * suite drives it through root-absolute URLs (`/@id/react`, `/@fs/...`,
 * `/showcase/panels/fixture.html`), and a prefixed base 404s every one of
 * them. Keying this on GITHUB_ACTIONS alone is what kept CI red while the
 * same suite passed locally (docs/ISSUES.md G5).
 */
export default defineConfig(({ command }) => ({
  base: command === "build" && process.env.GITHUB_ACTIONS ? "/vanillin/" : "/",
  root: "site",
  cacheDir: resolve(repoRoot, ".vite/node_modules"),
  /* Three HTML entries, not one: the console and the order wizard also ship as
     standalone pages, so each needs its own document in the build. */
  build: {
    rollupOptions: {
      input: {
        main: resolve(repoRoot, "site/index.html"),
        console: resolve(repoRoot, "site/console.html"),
        order: resolve(repoRoot, "site/order.html"),
      },
    },
  },
  plugins: [vanillinDefaults(), react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
}))

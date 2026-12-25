import { spawn, spawnSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium, firefox, webkit } from "playwright-core"
import { pageRendered } from "./route.mjs"
import { parseShard, partition, readWeights, writeWeights } from "./shards.mjs"

// Boots the docs site on its own port, drives it with the locally
// installed Chrome (no browser download), runs every tests/*.test.mjs.
// VANILLIN_BROWSER=webkit or firefox drives Playwright's own build of that
// engine instead, fetched once with `npx playwright-core install <engine>`.
//
// Suites select elements by `data-pg="..."` attributes rather than by class,
// so restyling the docs site does not break tests. `pg` is short for
// "playground", the former name of `site/`; the hooks were deliberately not
// renamed (see the header of site/site.css). Read `data-pg` as "docs site".
const PORT = Number(process.env.VANILLIN_TEST_PORT) || 5199
const baseUrl = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL("..", import.meta.url))
// CI splits the suite across parallel jobs: VANILLIN_TEST_SHARD=3/8 runs the
// third of eight slices. Unset, everything runs.
const shard = parseShard(process.env.VANILLIN_TEST_SHARD)

// Google Chrome by default (no browser download). CHROME_PATH points the
// Chrome launch at an explicit binary instead, for images that ship only
// Chromium.
const engines = {
  chrome: () =>
    chromium.launch(
      process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" },
    ),
  webkit: () => webkit.launch(),
  firefox: () => firefox.launch(),
}
const engine = process.env.VANILLIN_BROWSER || "chrome"
if (!Object.hasOwn(engines, engine)) {
  console.error(`VANILLIN_BROWSER=${engine} is not an engine this runner launches — use ${Object.keys(engines).join(", ")}`)
  process.exit(1)
}

// A dev server already on the port would be picked up by waitForServer below
// while `--strictPort` quietly kills ours, so the run would test whatever that
// stranger is serving. Refuse instead of reporting someone else's results.
try {
  await fetch(baseUrl)
  console.error(
    `something is already serving ${baseUrl} — kill it, or set VANILLIN_TEST_PORT to a free port`,
  )
  process.exit(1)
} catch {}

// Spawned as node + vite's own bin, not through `npx`: `vite.kill()` only
// reaches the process we spawned, and killing `npx` leaves its vite grandchild
// holding the port. A leaked server is worse than a crash — the next run's
// `waitForServer` finds it, passes, and silently tests the *previous* config
// (that is what "passed an hour later on identical code" means in
// docs/ISSUES.md G5/G8).
const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url))
const vite = spawn(process.execPath, [viteBin, "--port", String(PORT), "--strictPort"], {
  cwd: repoRoot,
  stdio: "ignore",
})

// A vite that dies on startup — busy port, unbindable port, bad config —
// otherwise reads as "dev server did not start" a full 15 seconds later, with
// no exit code to explain it (ISSUES H4). Race the poll against the child so
// the failure arrives at once and names why.
const viteDied = new Promise((_resolve, reject) => {
  vite.on("exit", (code, signal) => {
    reject(new Error(`vite exited before the dev server was ready — code ${code}, signal ${signal}`))
  })
})
// vite.kill() in the finally below makes this reject after the race has already
// settled; swallow that rather than crash a completed run.
viteDied.catch(() => {})

async function waitForServer() {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    try {
      if ((await fetch(baseUrl)).ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`dev server did not start on :${PORT}`)
}

const results = []
const elapsedMs = {}
const eq = (actual, expected, label = "") => {
  if (actual !== expected)
    throw new Error(`${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
const near = (actual, expected, tolerance, label = "") => {
  if (Math.abs(actual - expected) > tolerance)
    throw new Error(`${label} expected ${expected}±${tolerance}, got ${actual}`)
}

let browser
try {
  await Promise.race([waitForServer(), viteDied])
  browser = await engines[engine]().catch((err) => {
    // Playwright's own hint for a missing build, `npx playwright install`,
    // fetches the `playwright` package, which this repo does not install.
    if (engine === "chrome" || !err.message.includes("Executable doesn't exist")) throw err
    throw new Error(`${err.message.split("\n")[0]}\nfetch it with: npx playwright-core install ${engine}`)
  })
  console.log(`browser: ${engine} ${browser.version()}`)
  const page = await browser.newPage()
  // Optional subset run: `node tests/run.mjs drawer toast` or
  // VANILLIN_TEST_FILTER=drawer,toast. Substring match on the file name.
  // Integration always runs the whole suite — this is for focused work.
  const filters = (process.argv.slice(2).join(",") || process.env.VANILLIN_TEST_FILTER || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
  const testsDir = fileURLToPath(new URL(".", import.meta.url))
  const matches = (file) => !filters.length || filters.some((filter) => file.includes(filter))
  const files = readdirSync(testsDir)
    .filter((file) => file.endsWith(".test.mjs"))
    .filter(matches)
    .sort()
  const unitFiles = readdirSync(testsDir)
    .filter((file) => file.endsWith(".unit.mjs"))
    .filter(matches)
    .sort()
  if (filters.length && !files.length && !unitFiles.length)
    throw new Error(`no test files match ${filters.join(",")}`)

  if (shard) {
    const all = [...unitFiles, ...files]
    const mine = new Set(partition(all, shard.total, readWeights(testsDir + "shard-weights.json"))[shard.index - 1])
    for (const list of [unitFiles, files]) list.splice(0, list.length, ...list.filter((file) => mine.has(file)))
    console.log(`shard ${shard.index}/${shard.total}: ${mine.size} of ${all.length} files`)
  }

  // Pure-node suites first, each in its own process (they exit(1) on failure
  // and print their own per-test lines only when something fails here).
  for (const file of unitFiles) {
    const label = file.replace(".unit.mjs", "")
    const started = Date.now()
    const r = spawnSync(process.execPath, [testsDir + file], { encoding: "utf8" })
    elapsedMs[file] = Date.now() - started
    const tail = (r.stdout || "").trim().split("\n").at(-1) || ""
    if (r.status === 0) {
      results.push(["PASS", tail || `${label}: unit suite`])
    } else {
      if (r.stdout) process.stdout.write(r.stdout)
      if (r.stderr) process.stderr.write(r.stderr)
      results.push(["FAIL", `${label}: unit suite failed — see output above`])
    }
  }
  // The whole suite shares one page for speed (warm HTTP cache, no context
  // churn). That makes per-file state leak downhill in alphabetical order, and
  // it has already cost us two rounds of phantom failures: an injected :root
  // style tag from one file re-themed the next, and mouse-driven tests left the
  // input modality set to "pointer" so programmatic .focus() stopped matching
  // :focus-visible. Both are invisible in a filtered single-file run and only
  // appear in full-suite order, which is the worst way to find them.
  //
  // A real navigation (not a #hash change — the site is an SPA) discards
  // injected tags and resets modality; clearing emulateMedia covers the rest.
  //
  // Linux WebKit fails a later goto when a page is left while it is still
  // loading, so the page is left once it has rendered. One that never does
  // fails the file about to start, and is left all the same, so the file after
  // that starts clean.
  let leftBy
  const resetPage = async () => {
    const url = page.url()
    const stuck = await pageRendered(page, 15_000).then(
      () => null,
      (err) => err,
    )
    // Storage outlives a navigation, and a stored choice beats the emulated
    // scheme below. The runner's first page, about:blank, has none to clear.
    await page.evaluate(() => localStorage.removeItem("pg-dark")).catch(() => {})
    await page.goto("about:blank")
    // A pointer left over the top nav opens its menu over the next file's page.
    await page.mouse.move(0, 0)
    // colorScheme is pinned, not reset to null (= "inherit the host's"): the
    // site seeds its initial theme from prefers-color-scheme, so leaving this
    // to the machine makes every suite pass or fail depending on whether the
    // developer runs their OS in dark mode. Suites that want dark emulate it
    // or click the toggle themselves.
    await page.emulateMedia({ colorScheme: "light", forcedColors: null, reducedMotion: null })
    if (stuck)
      throw new Error(`the page ${leftBy} left at ${url} did not load and render: ${stuck.message.split("\n")[0]}`)
  }

  for (const file of files) {
    const label = file.replace(".test.mjs", "")
    const started = Date.now()
    // `unsupported: { webkit: "no forced-color-adjust" }` is for a feature the
    // engine lacks, never for a flake: the test does not run there, and its
    // SKIP line carries the reason. tests/conformance.unit.mjs requires every
    // key to be an engine this runner launches and every reason to be filled.
    const test = async (name, fn, { unsupported = {} } = {}) => {
      if (Object.hasOwn(unsupported, engine)) {
        results.push(["SKIP", `${label}: ${name} — ${unsupported[engine]}`])
        return
      }
      try {
        await fn()
        results.push(["PASS", `${label}: ${name}`])
      } catch (err) {
        results.push(["FAIL", `${label}: ${name} — ${err.message.split("\n")[0]}`])
      }
    }
    // A file that throws outside a test() (bad import, blank page, missing
    // default export) must not abort the remaining suites.
    try {
      await resetPage()
      const { default: run } = await import(`./${file}`)
      if (typeof run !== "function")
        throw new Error("no default export — pure-node tests belong in *.unit.mjs")
      await run({ page, baseUrl, repoRoot, engine, test, eq, near })
    } catch (err) {
      results.push(["FAIL", `${label}: suite aborted — ${err.message.split("\n")[0]}`])
    }
    leftBy = label
    elapsedMs[file] = Date.now() - started
  }
} finally {
  await browser?.close()
  vite.kill()
}

// `VANILLIN_TEST_TIMINGS=tests/shard-weights.json npm test` refreshes the
// shard weights from this run, keeping entries for files it did not run.
if (process.env.VANILLIN_TEST_TIMINGS) writeWeights(process.env.VANILLIN_TEST_TIMINGS, elapsedMs)

for (const [status, name] of results) console.log(`${status}  ${name}`)
const count = (status) => results.filter(([s]) => s === status).length
const failed = count("FAIL")
const skipped = count("SKIP")
const ran = results.length - skipped
console.log(`\n${ran - failed}/${ran} passed`)
// Its own line: CI's WebKit job tells a finished run from a crashed one by a
// line that is exactly `N/M passed`.
if (skipped) console.log(`${skipped} skipped`)
process.exit(failed ? 1 : 0)

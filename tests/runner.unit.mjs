/**
 * The test runner's own exit code.
 * Named .unit.mjs so the browser test runner ignores it.
 *
 * AGENTS.md tells agents to trust a non-zero exit from `npm test`, so the code
 * has to mean what it says in both directions. This runs a byte-for-byte copy
 * of tests/run.mjs over a sandbox holding one probe suite.
 *
 * The sandbox links only the packages the runner and the mount helper load, so
 * vite's dependency cache lands in the sandbox rather than in the node_modules
 * it links from.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

// The outer run's selection variables would otherwise reach the sandbox run:
// under CI's VANILLIN_TEST_SHARD the probe could land in another shard and
// never run at all.
const sandboxEnv = (overrides) => {
  const env = { ...process.env, ...overrides }
  for (const name of ["VANILLIN_TEST_FILTER", "VANILLIN_TEST_SHARD", "VANILLIN_TEST_TIMINGS"])
    if (!(name in overrides)) delete env[name]
  return env
}

async function runProbe(probes, overrides = {}) {
  const sandbox = mkdtempSync(join(tmpdir(), "vanillin-runner-"))
  try {
    mkdirSync(join(sandbox, "tests", "helpers"), { recursive: true })
    mkdirSync(join(sandbox, "node_modules"))
    for (const pkg of ["vite", "playwright-core", "react", "react-dom"])
      symlinkSync(join(repoRoot, "node_modules", pkg), join(sandbox, "node_modules", pkg))
    for (const file of ["run.mjs", "route.mjs", "shards.mjs", "helpers/mount.mjs", "helpers/until.mjs"])
      copyFileSync(join(repoRoot, "tests", file), join(sandbox, "tests", file))
    writeFileSync(join(sandbox, "index.html"), "<!doctype html><title>probe</title>\n")
    for (const [file, source] of Object.entries(probes)) writeFileSync(join(sandbox, "tests", file), source)
    const r = spawnSync(process.execPath, [join(sandbox, "tests", "run.mjs")], {
      cwd: sandbox,
      encoding: "utf8",
      env: sandboxEnv({ VANILLIN_TEST_PORT: String(await freePort()), ...overrides }),
      timeout: 60_000,
    })
    return { status: r.status, stdout: r.stdout, stderr: r.stderr }
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
}

const failing = await runProbe({ "zzprobe.unit.mjs": 'console.log("probe: failing on purpose")\nprocess.exit(1)\n' })
const passing = await runProbe({ "zzprobe.unit.mjs": 'console.log("probe: 1 passed, 0 failed")\n' })
const shardProbes = Object.fromEntries(
  ["a", "b", "c"].map((name) => [`probe-${name}.unit.mjs`, `console.log("probe ${name}: 1 passed")\n`]),
)
const shards = [
  await runProbe(shardProbes, { VANILLIN_TEST_SHARD: "1/2" }),
  await runProbe(shardProbes, { VANILLIN_TEST_SHARD: "2/2" }),
]
const badShard = await runProbe(shardProbes, { VANILLIN_TEST_SHARD: "3/2" })
const badEngines = [
  await runProbe(shardProbes, { VANILLIN_BROWSER: "lynx" }),
  await runProbe(shardProbes, { VANILLIN_BROWSER: "constructor" }),
]
const emptyBrowsers = mkdtempSync(join(tmpdir(), "vanillin-nobrowsers-"))
const missingBuild = await runProbe(shardProbes, { VANILLIN_BROWSER: "webkit", PLAYWRIGHT_BROWSERS_PATH: emptyBrowsers })
rmSync(emptyBrowsers, { recursive: true, force: true })
const fakeBrowsers = mkdtempSync(join(tmpdir(), "vanillin-fakebrowsers-"))
const fakeEnv = { VANILLIN_BROWSER: "webkit", PLAYWRIGHT_BROWSERS_PATH: fakeBrowsers, PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS: "1" }
const exe = (await runProbe(shardProbes, fakeEnv)).stderr.match(/Executable doesn't exist at (\S+)/)?.[1]
let crashedBuild
if (exe) {
  mkdirSync(dirname(exe), { recursive: true })
  writeFileSync(exe, '#!/bin/sh\necho "libprobe.so.1: cannot open shared object file" >&2\nexit 127\n', { mode: 0o755 })
  crashedBuild = await runProbe(shardProbes, fakeEnv)
}
rmSync(fakeBrowsers, { recursive: true, force: true })
const timingsDir = mkdtempSync(join(tmpdir(), "vanillin-timings-"))
const timingsPath = join(timingsDir, "weights.json")
const timed = await runProbe(shardProbes, { VANILLIN_TEST_TIMINGS: timingsPath })
let written
try {
  written = JSON.parse(readFileSync(timingsPath, "utf8"))
} catch (err) {
  written = err
} finally {
  rmSync(timingsDir, { recursive: true, force: true })
}

// The probe suites run in the outer run's engine, so each names it literally.
const engine = process.env.VANILLIN_BROWSER || "chrome"
const otherEngine = ["chrome", "webkit"].find((name) => name !== engine)
const skipProbe = (extra) => `export default async ({ engine, test }) => {
  await test("suite receives engine " + engine, async () => {})
  await test("needs a missing feature", async () => { throw new Error("ran on an engine it lists") }, { unsupported: { ${JSON.stringify(engine)}: "no probe feature" } })
  await test("listed for another engine only", async () => {}, { unsupported: { ${JSON.stringify(otherEngine)}: "no probe feature there" } })
${extra}}
`
const skipping = await runProbe({ "zzprobe.test.mjs": skipProbe("") })
const skippingAndFailing = await runProbe({
  "zzprobe.test.mjs": skipProbe('  await test("fails", async () => { throw new Error("on purpose") })\n'),
})

const hoverProbe = (act) => `export default async ({ page, test }) => {
  await page.setContent('<!doctype html><button style="position: fixed; inset: 50px">box</button>')
  ${act}
  await page.waitForTimeout(300)
  await test("box hovered: " + (await page.locator("button:hover").count()), async () => {})
}
`
const parked = await runProbe({
  "probe-a.test.mjs": hoverProbe("await page.mouse.move(100, 100)"),
  "probe-b.test.mjs": hoverProbe(""),
})

// `held.png` keeps the document's load event back for as long as it is unanswered.
const heldPage = { "held.html": '<!doctype html><title>held</title><img src="/held.png">\n' }
const leaveHeld = (answer) => `export default async ({ page, baseUrl, test }) => {
  globalThis.seen = []
  await page.route("**/held.png", (route) => { ${answer} })
  page.on("framenavigated", (frame) => { if (frame.url() === "about:blank") seen.push("left") })
  await page.goto(baseUrl + "/tests/held.html", { waitUntil: "commit" })
  await test("left while " + (await page.evaluate(() => document.readyState)), async () => {})
}
`
const nextProbe = `export default async ({ page, test }) => {
  await test("ran on " + page.url() + " after " + globalThis.seen.join(), async () => {})
}
`
const released = await runProbe({
  ...heldPage,
  "probe-a.test.mjs": leaveHeld('setTimeout(() => { seen.push("loaded"); route.fulfill({ body: "" }) }, 1500)'),
  "probe-b.test.mjs": nextProbe,
})
const neverLoads = await runProbe({
  ...heldPage,
  "probe-a.test.mjs": leaveHeld(""),
  "probe-b.test.mjs": nextProbe,
  "probe-c.test.mjs": nextProbe,
})
// A docs page as site/app.jsx draws one: the page being left stays in main,
// hidden, until the lazy page for the new hash commits.
const docsPage = (next) => `<!doctype html><div id="root"></div><script type="module">
  setTimeout(() => {
    root.innerHTML = '<a class="pg-nav-link" href="#old" data-active="true"></a><a class="pg-nav-link" href="#new" data-active="false"></a><main class="pg-main"><nav class="pg-breadcrumb"></nav></main>'
    const main = document.querySelector("main")
    setTimeout(() => {
      main.insertAdjacentHTML("beforeend", '<h2>Old</h2>')
      addEventListener("hashchange", () => {
        ${next}
      })
    }, 300)
  }, 300)
</script>
`
const rendering = await runProbe({
  "docs.html": docsPage(`setTimeout(() => {
          document.querySelectorAll(".pg-nav-link").forEach((link) => { link.dataset.active = String(link.hash === location.hash.split("?")[0]) })
          main.lastElementChild.style.setProperty("display", "none", "important")
          setTimeout(() => { main.lastElementChild.remove(); main.insertAdjacentHTML("beforeend", "<h2>New</h2>") }, 300)
        }, 300)`),
  "probe-a.test.mjs": `import { pageRendered } from "./route.mjs"
export default async ({ page, baseUrl, test }) => {
  const shown = () => page.evaluate(() => [...document.querySelectorAll("h2")].map((el) => el.textContent + (el.style.display && " hidden")).join())
  await page.goto(baseUrl + "/tests/docs.html#old")
  const loaded = await shown()
  await pageRendered(page, 5000)
  await test("first: [" + loaded + "] then [" + (await shown()) + "]", async () => {})
  await page.evaluate(() => { location.hash = "new?o=1" })
  const outgoing = await shown()
  await pageRendered(page, 5000)
  await test("next: [" + outgoing + "] then [" + (await shown()) + "]", async () => {})
}
`,
})

const mounting = await runProbe({
  "../vite.config.js": 'export default { optimizeDeps: { include: ["react", "react-dom/client"] } }\n',
  "zzprobe.test.mjs": `import { mounter } from "./helpers/mount.mjs"
export default async ({ page, baseUrl, repoRoot, test }) => {
  await page.goto(baseUrl)
  const mount = mounter({ page, repoRoot, timeout: 2000 })
  const hosts = () => page.locator("#probe").count()
  const html = () => page.locator("#probe").last().innerHTML()
  const outcome = async (define) => {
    try {
      let seen
      await mount([], define, async () => { seen = "[" + (await html()) + "]" })
      return seen
    } catch (err) {
      return "rejected: " + err.message.split("\\n")[0].replace(/^page.evaluate: /, "")
    }
  }
  const cases = {
    late: ({ React, h }) => {
      const ready = new Promise((resolve) => setTimeout(resolve, 500))
      return () => { React.use(ready); return h("b", null, "late") }
    },
    empty: () => () => null,
    throwing: () => () => { throw new Error("broken on purpose") },
    effect: ({ React, h }) => () => { React.useEffect(() => { throw new Error("effect broken on purpose") }); return h("b", null, "drawn") },
    never: ({ React }) => { const never = new Promise(() => {}); return () => React.use(never) },
  }
  for (const [name, define] of Object.entries(cases)) {
    const got = await outcome(define)
    await test(name + ": " + got + ", hosts left " + (await hosts()), async () => {})
  }
  await mount([], ({ h, log }) => { log.push("outer"); return () => h("b", null, "outer") }, async ({ log }) => {
    await mount([], ({ h, log }) => { log.push("inner"); return () => h("b", null, "inner") }, async ({ log }) => {
      await test("nested inner log " + (await log()), async () => {})
    })
    await test("nested outer log " + (await log()) + " " + (await html()), async () => {})
  })
  await test("nested: hosts left " + (await hosts()), async () => {})
}
`,
})

test("a failing suite makes the runner exit 1", () => {
  assert.match(failing.stdout, /^FAIL {2}zzprobe/m, `precondition: the probe ran and failed\n${failing.stdout}${failing.stderr}`)
  assert.match(failing.stdout, /^0\/1 passed$/m)
  assert.equal(failing.status, 1)
})

test("a run names its engine and version on its first line", () => {
  assert.match(passing.stdout.split("\n")[0], new RegExp(`^browser: ${engine} \\d+(\\.\\d+)*$`), passing.stdout)
})

test("an all-passing run exits 0", () => {
  assert.match(passing.stdout, /^PASS {2}probe: 1 passed/m, `precondition: the probe ran and passed\n${passing.stdout}${passing.stderr}`)
  assert.match(passing.stdout, /^1\/1 passed$/m)
  assert.equal(passing.status, 0)
})

test("shards split the files so each runs exactly once", () => {
  const ran = shards.flatMap((run) => [...run.stdout.matchAll(/^PASS {2}probe (\w):/gm)].map((m) => m[1]))
  assert.ok(shards.every((run) => run.status === 0), shards.map((run) => run.stdout + run.stderr).join("\n"))
  assert.ok(shards.every((run) => /^PASS/m.test(run.stdout)), "precondition: both shards ran something")
  assert.deepEqual(ran.sort(), ["a", "b", "c"])
})

test("an out-of-range shard fails the run instead of running nothing", () => {
  assert.equal(badShard.status, 1)
  assert.match(badShard.stderr, /VANILLIN_TEST_SHARD must be i\/n/)
})

test("an unknown VANILLIN_BROWSER fails the run before any suite, naming the engines", () => {
  for (const run of badEngines) {
    assert.equal(run.status, 1, run.stdout + run.stderr)
    assert.match(run.stderr, /use chrome, webkit, firefox/)
    assert.doesNotMatch(run.stdout, /^PASS/m)
  }
})

test("a missing WebKit build fails the run and names the playwright-core install", () => {
  assert.equal(missingBuild.status, 1, missingBuild.stdout + missingBuild.stderr)
  assert.match(missingBuild.stderr, /fetch it with: npx playwright-core install webkit/)
  assert.doesNotMatch(missingBuild.stdout, /^PASS/m)
})

test("an installed WebKit that fails to start keeps the browser's own reason", () => {
  assert.ok(exe, "precondition: Playwright named the missing executable it looked for")
  assert.equal(crashedBuild.status, 1, crashedBuild.stdout + crashedBuild.stderr)
  assert.match(crashedBuild.stderr, /libprobe\.so\.1: cannot open shared object file/)
  assert.doesNotMatch(crashedBuild.stderr, /fetch it with: npx playwright-core install webkit/)
})

test("a pointer one file leaves on the page hovers nothing in the next", () => {
  assert.match(parked.stdout, /^PASS {2}probe-a: box hovered: 1$/m, `precondition: the first file hovered\n${parked.stdout}${parked.stderr}`)
  assert.match(parked.stdout, /^PASS {2}probe-b: box hovered: 0$/m, parked.stdout)
})

test("a page still loading when its file ends is left once it has loaded", () => {
  assert.match(released.stdout, /^PASS {2}probe-a: left while interactive$/m, `precondition: the load was held open\n${released.stdout}${released.stderr}`)
  assert.match(released.stdout, /^PASS {2}probe-b: ran on about:blank after loaded,left$/m, released.stdout)
  assert.equal(released.status, 0)
})

test("a page that never loads fails the next file by name and spares the one after", () => {
  assert.match(neverLoads.stdout, /^PASS {2}probe-a: left while interactive$/m, `precondition: the load was held open\n${neverLoads.stdout}${neverLoads.stderr}`)
  assert.match(
    neverLoads.stdout,
    /^FAIL {2}probe-b: suite aborted — the page probe-a left at http:\/\/localhost:\d+\/tests\/held\.html did not load and render: .*Timeout 15000ms/m,
    neverLoads.stdout,
  )
  assert.match(neverLoads.stdout, /^PASS {2}probe-c: ran on about:blank/m, neverLoads.stdout)
  assert.equal(neverLoads.status, 1)
})

test("a docs page counts as rendered once the page its hash names is the one shown", () => {
  assert.match(rendering.stdout, /^PASS {2}probe-a: first: \[\] then \[Old\]$/m, rendering.stdout + rendering.stderr)
  assert.match(rendering.stdout, /^PASS {2}probe-a: next: \[Old\] then \[New\]$/m, rendering.stdout)
})

test("mount resolves once its tree has rendered, or drawn nothing, and rejects with what went wrong", () => {
  const { stdout, stderr } = mounting
  assert.match(stdout, /^PASS {2}zzprobe: late: \[<b>late<\/b>\], hosts left 0$/m, stdout + stderr)
  assert.match(stdout, /^PASS {2}zzprobe: empty: \[\], hosts left 0$/m, stdout)
  assert.match(stdout, /^PASS {2}zzprobe: throwing: rejected: .*broken on purpose, hosts left 0$/m, stdout)
  assert.match(stdout, /^PASS {2}zzprobe: effect: rejected: .*effect broken on purpose, hosts left 0$/m, stdout)
  assert.match(stdout, /^PASS {2}zzprobe: never: rejected: .*the probe did not render within 2s, hosts left 0$/m, stdout)
})

test("a mount inside another leaves the outer one's probe in place, and both close", () => {
  assert.match(mounting.stdout, /^PASS {2}zzprobe: nested inner log \["inner"\]$/m, mounting.stdout + mounting.stderr)
  assert.match(mounting.stdout, /^PASS {2}zzprobe: nested outer log \["outer"\] <b>outer<\/b>$/m, mounting.stdout)
  assert.match(mounting.stdout, /^PASS {2}zzprobe: nested: hosts left 0$/m, mounting.stdout)
})

test("a timed run writes each file's seconds to the weights file", () => {
  assert.equal(timed.status, 0, timed.stdout + timed.stderr)
  assert.ok(!(written instanceof Error), `weights file was written: ${written?.message}`)
  assert.deepEqual(Object.keys(written), ["probe-a.unit.mjs", "probe-b.unit.mjs", "probe-c.unit.mjs"])
  assert.ok(Object.values(written).every((seconds) => typeof seconds === "number" && seconds >= 0))
})

test("a test listing this engine as unsupported does not run, prints SKIP with its reason, and exits 0", () => {
  assert.match(skipping.stdout, new RegExp(`^PASS {2}zzprobe: suite receives engine ${engine}$`, "m"), `precondition: the probe ran\n${skipping.stdout}${skipping.stderr}`)
  assert.match(skipping.stdout, /^SKIP {2}zzprobe: needs a missing feature — no probe feature$/m)
  assert.doesNotMatch(skipping.stdout, /ran on an engine it lists/)
  assert.match(skipping.stdout, /^PASS {2}zzprobe: listed for another engine only$/m)
  assert.equal(skipping.status, 0)
})

test("skips stay out of the N/M passed line CI matches, and get a count line of their own", () => {
  assert.match(skipping.stdout, /^2\/2 passed$/m)
  assert.match(skipping.stdout, /^1 skipped$/m)
  assert.doesNotMatch(passing.stdout, /skipped/, "a run with no skips prints no count")
})

test("a skip does not hide a failure: the run still exits 1", () => {
  assert.match(skippingAndFailing.stdout, /^SKIP {2}zzprobe: needs a missing feature/m, skippingAndFailing.stdout + skippingAndFailing.stderr)
  assert.match(skippingAndFailing.stdout, /^FAIL {2}zzprobe: fails — on purpose$/m)
  assert.match(skippingAndFailing.stdout, /^2\/3 passed$/m)
  assert.equal(skippingAndFailing.status, 1)
})

console.log(`runner: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

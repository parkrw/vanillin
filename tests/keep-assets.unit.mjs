import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { keepAssets, KEEP_MS, MANIFEST } from "../scripts/keep-assets.mjs"

const script = fileURLToPath(new URL("../scripts/keep-assets.mjs", import.meta.url))
const workflow = fileURLToPath(new URL("../.github/workflows/deploy.yml", import.meta.url))
const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

let passed = 0
let failed = 0

async function test(name, fn) {
  try {
    await fn()
    passed++
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

const dirs = []
function build(names) {
  const dist = mkdtempSync(join(tmpdir(), "keep-assets-"))
  dirs.push(dist)
  mkdirSync(join(dist, "assets"))
  writeFileSync(join(dist, "index.html"), "built")
  for (const name of names) writeFileSync(join(dist, "assets", name), `built ${name}`)
  return dist
}

const servers = []
async function live({ list, assets = {}, status = {}, failFirst = 0, fallback }) {
  const files = { [`/vanillin/${MANIFEST}`]: typeof list === "string" ? list : JSON.stringify(list) }
  for (const [name, body] of Object.entries(assets)) files[`/vanillin/assets/${name}`] = body
  const asked = {}
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0]
    asked[path] = (asked[path] ?? 0) + 1
    if (asked[path] <= failFirst) return res.writeHead(503).end()
    const body = files[path] ?? fallback
    if (status[path] || body === undefined) return res.writeHead(status[path] ?? 404).end()
    res.writeHead(200).end(body)
  })
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  servers.push(server)
  return `http://127.0.0.1:${server.address().port}/vanillin/`
}

const deployed = (dist) =>
  live({
    list: readFileSync(join(dist, MANIFEST), "utf8"),
    assets: Object.fromEntries(readdirSync(join(dist, "assets")).map((name) => [name, readFileSync(join(dist, "assets", name))])),
  })

const read = (dist, name) => readFileSync(join(dist, "assets", name), "utf8")
const listed = (dist) => JSON.parse(readFileSync(join(dist, MANIFEST), "utf8"))

await test("a chunk the new build replaced is carried over, its 2 days starting now", async () => {
  const dist = build(["same-1.js", "page-2.js"])
  const url = await live({
    list: { "same-1.js": null, "page-1.js": null, "page-0.js": NOW - DAY },
    assets: { "same-1.js": "live same-1.js", "page-1.js": "live page-1.js", "page-0.js": "live page-0.js" },
  })
  assert.deepEqual(await keepAssets({ live: url, dist, now: NOW }), { built: 2, carried: 2 })
  assert.equal(read(dist, "page-1.js"), "live page-1.js")
  assert.equal(read(dist, "same-1.js"), "built same-1.js", "a name the build wrote keeps the build's bytes")
  assert.deepEqual(listed(dist), { "same-1.js": null, "page-2.js": null, "page-1.js": NOW, "page-0.js": NOW - DAY })
})

await test("a chunk replaced 2 days ago is left behind, one replaced a moment later is kept", async () => {
  const dist = build(["page-3.js"])
  const url = await live({
    list: { "page-1.js": NOW - KEEP_MS, "page-2.js": NOW - KEEP_MS + 1 },
    assets: { "page-1.js": "live page-1.js", "page-2.js": "live page-2.js" },
  })
  await keepAssets({ live: url, dist, now: NOW })
  assert.deepEqual(readdirSync(join(dist, "assets")).sort(), ["page-2.js", "page-3.js"])
  assert.deepEqual(listed(dist), { "page-3.js": null, "page-2.js": NOW - KEEP_MS + 1 })
})

await test("later deploys carry a chunk until its 2 days end, counted from the deploy that replaced it", async () => {
  const first = build(["page-1.js"])
  await keepAssets({ live: await live({ list: {} }), dist: first, now: NOW })
  const second = build(["page-2.js"])
  await keepAssets({ live: await deployed(first), dist: second, now: NOW + DAY })
  const third = build(["page-3.js"])
  await keepAssets({ live: await deployed(second), dist: third, now: NOW + 2 * DAY })
  assert.equal(read(third, "page-1.js"), "built page-1.js")
  assert.deepEqual(listed(third), { "page-3.js": null, "page-2.js": NOW + 2 * DAY, "page-1.js": NOW + DAY })
  const last = build(["page-4.js"])
  await keepAssets({ live: await deployed(third), dist: last, now: NOW + DAY + KEEP_MS })
  assert.deepEqual(readdirSync(join(last, "assets")).sort(), ["page-2.js", "page-3.js", "page-4.js"])
  assert.deepEqual(listed(last), { "page-4.js": null, "page-3.js": NOW + DAY + KEEP_MS, "page-2.js": NOW + 2 * DAY })
})

await test("a chunk replaced after a quiet week is carried", async () => {
  const first = build(["page-1.js"])
  await keepAssets({ live: await live({ list: {} }), dist: first, now: NOW })
  const second = build(["page-2.js"])
  const result = await keepAssets({ live: await deployed(first), dist: second, now: NOW + 8 * DAY })
  assert.deepEqual(result, { built: 1, carried: 1 })
  assert.deepEqual(readdirSync(join(second, "assets")).sort(), ["page-1.js", "page-2.js"])
})

await test("a chunk that is current again counts as current", async () => {
  const dist = build(["page-1.js"])
  const url = await live({ list: { "page-1.js": NOW - 6 * DAY }, assets: { "page-1.js": "live page-1.js" } })
  await keepAssets({ live: url, dist, now: NOW })
  assert.deepEqual(listed(dist), { "page-1.js": null })
})

await test("an age from the future starts its 2 days now", async () => {
  const dist = build(["page-2.js"])
  const url = await live({ list: { "page-1.js": NOW + DAY }, assets: { "page-1.js": "live page-1.js" } })
  await keepAssets({ live: url, dist, now: NOW })
  assert.deepEqual(listed(dist), { "page-2.js": null, "page-1.js": NOW })
})

await test("a first deploy, with no list on the live site, ships the build and starts the list", async () => {
  const dist = build(["page-1.js"])
  const url = await live({ list: {}, status: { [`/vanillin/${MANIFEST}`]: 404 } })
  assert.deepEqual(await keepAssets({ live: url, dist, now: NOW }), { built: 1, carried: 0 })
  assert.deepEqual(readdirSync(join(dist, "assets")), ["page-1.js"])
  assert.deepEqual(listed(dist), { "page-1.js": null })
})

for (const [what, list] of [
  ["HTML", "<!doctype html>"],
  ["an array", '["page-1.js"]'],
  ["null", "null"],
  ["ages that are neither a time nor null", `{"page-1.js":"yesterday","page-0.js":"${NOW - DAY}"}`],
])
  await test(`a list that is ${what} carries nothing and the build still ships`, async () => {
    const dist = build(["page-2.js"])
    const url = await live({ list, assets: { "page-1.js": "live page-1.js", "page-0.js": "live page-0.js" } })
    assert.deepEqual(await keepAssets({ live: url, dist, now: NOW }), { built: 1, carried: 0 })
    assert.deepEqual(listed(dist), { "page-2.js": null })
  })

await test("a listed chunk the live site no longer has is dropped from the list", async () => {
  const dist = build(["page-3.js"])
  const url = await live({
    list: { "page-1.js": null, "page-0.js": NOW - DAY, "page-2.js": NOW - DAY },
    assets: { "page-2.js": "live page-2.js" },
  })
  await keepAssets({ live: url, dist, now: NOW })
  assert.deepEqual(listed(dist), { "page-3.js": null, "page-2.js": NOW - DAY })
})

await test("a listed name that is not a plain file name is never fetched into the build", async () => {
  const dist = build(["page-2.js"])
  const url = await live({
    list: {
      "../index.html": null,
      "..": NOW,
      ".": NOW,
      "nested/page-0.js": NOW,
      "..\\index.html": NOW,
      ".hidden": NOW,
      "": NOW,
      "page-1.js": NOW,
    },
    fallback: "from the live site",
  })
  await keepAssets({ live: url, dist, now: NOW })
  assert.equal(read(dist, "page-1.js"), "from the live site", "the list was read and its plain name carried")
  assert.equal(readFileSync(join(dist, "index.html"), "utf8"), "built")
  assert.deepEqual(readdirSync(dist).sort(), ["assets", "index.html", MANIFEST].sort())
  assert.deepEqual(readdirSync(join(dist, "assets")).sort(), ["page-1.js", "page-2.js"])
})

for (const [what, path] of [
  ["the list", `/vanillin/${MANIFEST}`],
  ["a listed chunk", "/vanillin/assets/page-1.js"],
])
  await test(`a server error on ${what} fails the run and writes no list`, async () => {
    const dist = build(["page-2.js"])
    const url = await live({ list: { "page-1.js": NOW - DAY }, assets: { "page-1.js": "live" }, status: { [path]: 503 } })
    await assert.rejects(keepAssets({ live: url, dist, now: NOW, pause: 0 }), /answered 503/)
    assert.equal(existsSync(join(dist, MANIFEST)), false)
  })

await test("a live site that cannot be reached fails the run", async () => {
  const dist = build(["page-2.js"])
  const url = await live({ list: {} })
  const server = servers.pop()
  await new Promise((done) => server.close(done))
  await assert.rejects(keepAssets({ live: url, dist, now: NOW, pause: 0 }))
  assert.equal(existsSync(join(dist, MANIFEST)), false)
})

await test("a live site that fails twice and then answers loses nothing", async () => {
  const dist = build(["page-2.js"])
  const url = await live({ list: { "page-1.js": null }, assets: { "page-1.js": "live page-1.js" }, failFirst: 2 })
  assert.deepEqual(await keepAssets({ live: url, dist, now: NOW, pause: 0 }), { built: 1, carried: 1 })
  assert.equal(read(dist, "page-1.js"), "live page-1.js")
})

await test("a live site that fails three times in a row fails the run", async () => {
  const dist = build(["page-2.js"])
  const url = await live({ list: { "page-1.js": null }, assets: { "page-1.js": "live page-1.js" }, failFirst: 3 })
  await assert.rejects(keepAssets({ live: url, dist, now: NOW, pause: 0 }), /answered 503/)
})

await test("a live URL without its closing slash reads the same site", async () => {
  const dist = build(["page-2.js"])
  const url = await live({ list: { "page-1.js": NOW - DAY }, assets: { "page-1.js": "live page-1.js" } })
  await keepAssets({ live: url.slice(0, -1), dist, now: NOW })
  assert.equal(read(dist, "page-1.js"), "live page-1.js")
})

await test("more chunks than one batch of downloads are all carried", async () => {
  const names = Array.from({ length: 40 }, (_, i) => `page-${i}.js`)
  const dist = build(["main-1.js"])
  const url = await live({
    list: Object.fromEntries(names.map((name) => [name, NOW - DAY])),
    assets: Object.fromEntries(names.map((name) => [name, `live ${name}`])),
  })
  assert.deepEqual(await keepAssets({ live: url, dist, now: NOW }), { built: 1, carried: 40 })
  for (const name of names) assert.equal(read(dist, name), `live ${name}`)
})

await test("the command exits 0 with its counts, 1 on a live-site error and 2 without a URL", async () => {
  const run = (...args) =>
    promisify(execFile)(process.execPath, [script, ...args]).then(
      ({ stdout }) => ({ code: 0, stdout }),
      (err) => ({ code: err.code, stdout: err.stdout }),
    )
  const dist = build(["page-2.js"])
  const url = await live({ list: { "page-1.js": null }, assets: { "page-1.js": "live page-1.js" } })
  const ok = await run(url, dist)
  assert.equal(ok.code, 0)
  assert.match(ok.stdout, /1 carried from earlier deploys, 1 built now/)
  assert.equal(read(dist, "page-1.js"), "live page-1.js")
  const down = await live({ list: {}, status: { [`/vanillin/${MANIFEST}`]: 500 } })
  assert.equal((await run(down, build(["page-2.js"]))).code, 1)
  assert.equal((await run()).code, 2)
})

await test("the Pages build keeps chunks after it builds and before it uploads", () => {
  const steps = readFileSync(workflow, "utf8")
  const at = ["run: npm run build", "run: node scripts/keep-assets.mjs https://", "uses: actions/upload-pages-artifact"].map(
    (step) => steps.indexOf(step),
  )
  assert.ok(at.every((index) => index > -1), `steps found at ${at}`)
  assert.deepEqual(at, [...at].sort((a, b) => a - b))
})

for (const server of servers) {
  server.closeAllConnections()
  server.close()
}
for (const dir of dirs) rmSync(dir, { recursive: true, force: true })

console.log(`\nkeep-assets: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)

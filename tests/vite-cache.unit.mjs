/**
 * Dev servers of two checkouts that share one node_modules by symlink, as git
 * worktrees do. Named .unit.mjs so the browser test runner ignores it.
 *
 * The first checkout's page loads react-dom lazily, as the docs pages do, and
 * the second never imports it: optimizing the second's dependencies into a
 * shared cache deletes a file the first server has yet to serve.
 */

import assert from "node:assert/strict"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createServer } from "vite"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const sandbox = realpathSync(mkdtempSync(join(tmpdir(), "vanillin-vite-cache-")))
const servers = []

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

function checkout(name, modules) {
  const dir = join(sandbox, name)
  mkdirSync(join(dir, "site"), { recursive: true })
  for (const path of ["package.json", "package-lock.json", "vite.config.js", "van.defaults.json", "scripts", "styles"])
    cpSync(join(repoRoot, path), join(dir, path), { recursive: true })
  symlinkSync(join(sandbox, "node_modules"), join(dir, "node_modules"))
  // Every entry vite.config.js names: vite's dependency scan fails if one is missing.
  for (const page of ["index.html", "console.html", "order.html"])
    writeFileSync(join(dir, "site", page), '<!doctype html><script type="module" src="/main.js"></script>\n')
  for (const [file, source] of Object.entries(modules)) writeFileSync(join(dir, "site", file), source)
  return dir
}

async function serve(dir) {
  const server = await createServer({
    root: join(dir, "site"),
    configFile: join(dir, "vite.config.js"),
    logLevel: "silent",
    server: { host: "127.0.0.1" },
  })
  servers.push(server)
  await server.listen(0)
  return `http://127.0.0.1:${server.httpServer.address().port}`
}

async function fetchDep(url, module, dep) {
  const source = await (await fetch(url + module)).text()
  const path = source.match(new RegExp(`"([^"]*/deps/${dep}\\.js[^"]*)"`))?.[1]
  assert.ok(path, `precondition: ${module} imports an optimized ${dep}\n${source}`)
  const response = await fetch(url + path)
  return { status: response.status, body: await response.text() }
}

try {
  mkdirSync(join(sandbox, "node_modules"))
  for (const pkg of ["vite", "@vitejs", "react", "react-dom"])
    symlinkSync(join(repoRoot, "node_modules", pkg), join(sandbox, "node_modules", pkg))

  const usesReact = 'import { useState } from "react"\nconsole.log(useState)\n'
  const first = await serve(
    checkout("first", {
      "main.js": `${usesReact}import("./lazy.js")\n`,
      "lazy.js": 'import { createRoot } from "react-dom/client"\nconsole.log(createRoot)\n',
    }),
  )
  const firstReact = await fetchDep(first, "/main.js", "react")
  const second = await serve(checkout("second", { "main.js": usesReact }))
  const secondReact = await fetchDep(second, "/main.js", "react")
  const reactDom = await fetchDep(first, "/lazy.js", "react-dom_client")

  await test("a server keeps serving its dependencies after another checkout's server starts", () => {
    assert.equal(firstReact.status, 200, "precondition: the first server optimized its dependencies")
    assert.equal(secondReact.status, 200, "precondition: the second server optimized its own")
    assert.equal(reactDom.status, 200)
  })

  // Outside node_modules, plugin-react runs Babel over any file that mentions
  // react/jsx-runtime, as react-dom does.
  await test("an optimized dependency is served as built, not rewritten by Babel", () => {
    const built = readFileSync(join(servers[0].config.cacheDir, "deps/react-dom_client.js"), "utf8")
    const middle = Math.floor(built.length / 2)
    assert.ok(reactDom.body.includes(built.slice(middle, middle + 1000)))
  })
} finally {
  await Promise.all(servers.map((server) => server.close()))
  rmSync(sandbox, { recursive: true, force: true })
}

console.log(`vite-cache: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

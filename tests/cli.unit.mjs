/**
 * bin/van.mjs against real scratch projects.
 * Named .unit.mjs so the browser test runner runs it as a child process.
 *
 * The CLI is exercised the way a consumer runs it — spawned, with --cwd — so
 * argv parsing, exit codes and stdout are all under test, not just the
 * exported helpers.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, appendFileSync, symlinkSync, cpSync, chmodSync, readdirSync, renameSync, lstatSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, basename } from "node:path"
import { fileURLToPath } from "node:url"
import { deriveLibDeps, deriveLibs, deriveRequires, hashFile, hashBytes, readManifest, STYLESHEETS } from "../scripts/manifest.mjs"
import { buildRegistry } from "../scripts/build-registry.mjs"
import * as engine from "../lib/use-data-table.js"
import { mergeFile, resolveClosure, createPickerState, pickerHandleKey, pickerLines, drivePicker, pickerSelection, readKey } from "../bin/van.mjs"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const VAN = join(repoRoot, "bin", "van.mjs")
const scratch = mkdtempSync(join(tmpdir(), "van-cli-"))

let passed = 0
let failed = 0

function test(name, fn) {
  const dir = join(scratch, name.replace(/[^\w]+/g, "-"))
  mkdirSync(dir, { recursive: true })
  try {
    fn(dir)
    passed++
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

// Preloaded into every spawned CLI in place of global fetch, so no test reaches
// the network: with no answers given, every request fails as offline would.
const FETCH_STUB = join(scratch, "fetch-stub.cjs")
writeFileSync(
  FETCH_STUB,
  `const { readFileSync, appendFileSync } = require("node:fs")
const { VAN_TEST_FETCH_PLAN: plan, VAN_TEST_FETCH_LOG: log } = process.env
const answers = plan ? JSON.parse(readFileSync(plan, "utf8")) : []
globalThis.fetch = async (url) => {
  if (log) appendFileSync(log, url + "\\n")
  const answer = answers.shift()
  if (answer?.timeout) throw new DOMException("The operation was aborted due to timeout", "TimeoutError")
  if (answer == null) {
    throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND raw.githubusercontent.com") })
  }
  return typeof answer === "number" ? new Response(null, { status: answer }) : new Response(answer)
}
`,
)

/**
 * Answers for the fetch stub, one per request in order: a string is a 200 with
 * that body, a number a bare status, `{ timeout: true }` the error fetch
 * rejects with when its timeout fires, null a network failure, as is running
 * out. `urls()` lists what was asked for.
 */
function fetchStub(dir, answers = []) {
  const plan = join(dir, "fetch-plan.json")
  const log = join(dir, "fetch-log.txt")
  writeFileSync(plan, JSON.stringify(answers))
  writeFileSync(log, "")
  return {
    env: { VAN_TEST_FETCH_PLAN: plan, VAN_TEST_FETCH_LOG: log },
    urls: () => readFileSync(log, "utf8").split("\n").filter(Boolean),
  }
}

/** Run the CLI at `bin` in `dir`. Colour is off so assertions can match plain strings. */
function spawnVan(bin, dir, args, stub) {
  const r = spawnSync(process.execPath, ["--require", FETCH_STUB, bin, ...args, "--cwd", dir], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", ...stub?.env },
  })
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }
}

const van = (dir, ...args) => spawnVan(VAN, dir, args)

/** A project with a config written straight to disk, skipping init. */
function project(dir, config = {}) {
  writeFileSync(join(dir, "van.config.json"), JSON.stringify(config, null, 2) + "\n")
  // Every stylesheet init would have copied, so a fixture is a consumer that
  // is actually up to date rather than one missing a file update must deliver.
  for (const name of STYLESHEETS) {
    mkdirSync(join(dir, "styles"), { recursive: true })
    writeFileSync(join(dir, "styles", name), readFileSync(join(repoRoot, "styles", name)))
  }
  return dir
}

/** Rewrite one recorded hash in a consumer's substrate sidecar. */
function recordHash(dir, sub, file, hash) {
  const path = join(dir, sub, ".van.json")
  const sidecar = JSON.parse(readFileSync(path, "utf8"))
  sidecar.files[file] = hash
  writeFileSync(path, JSON.stringify(sidecar, null, 2) + "\n")
}

// ── init ────────────────────────────────────────────────────────────

test("init scaffolds a buildable tree", (dir) => {
  const r = van(dir, "init")
  assert.equal(r.code, 0, r.all)

  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.paths.ui, "components/ui")
  assert.ok(config.theme.brand, "no starter brand colour")

  for (const name of ["globals.css", "defaults.css", "forced-colors.css", "van.css"]) {
    assert.ok(existsSync(join(dir, "styles", name)), `styles/${name} not written`)
  }

  // The first build must already reflect the scaffolded config.
  const css = readFileSync(join(dir, "styles", "van.css"), "utf8")
  assert.match(css, /^\/\* Generated by van/)
  assert.match(css, /--primary: light-dark\(/)

  // And a rebuild is a no-op, not an error.
  assert.equal(van(dir, "build").code, 0)
})

test("init warns when package.json asks for a React older than 19, and still scaffolds", (dir) => {
  const init = (name, pkg) => {
    const at = join(dir, name)
    mkdirSync(at)
    writeFileSync(join(at, "package.json"), JSON.stringify(pkg))
    const r = van(at, "init")
    assert.equal(r.code, 0, r.all)
    assert.ok(existsSync(join(at, "van.config.json")), `${name}: nothing scaffolded`)
    return r.out
  }
  for (const [i, range] of ["^18.3.0", "18", "18.x", "~17.0.2", "^17 || ^18", "17.0.2 - 18.3.1", "^0.14.0"].entries()) {
    const out = init(`old-${i}`, { dependencies: { react: range } })
    assert.ok(out.includes(`! package.json asks for React ${range} — the components need React 19 or newer`), `${range}: ${out}`)
  }
  for (const key of ["devDependencies", "peerDependencies"]) {
    assert.match(init(key, { [key]: { react: "^18.3.0" } }), /asks for React \^18\.3\.0/, key)
  }
  for (const [i, range] of ["^19.0.0", "19.0.0-rc.1", "^18 || ^19", ">=18", "18 - 19", "0.0.0-experimental-1", "latest", "catalog:", "*"].entries()) {
    assert.doesNotMatch(init(`fine-${i}`, { dependencies: { react: range } }), /asks for React/, range)
  }
  assert.doesNotMatch(init("none", {}), /asks for React/)
})

test("init refuses to clobber an existing config", (dir) => {
  van(dir, "init")
  writeFileSync(join(dir, "van.config.json"), '{ "theme": { "radius": "1rem" } }\n')
  const r = van(dir, "init")
  assert.equal(r.code, 1)
  assert.match(r.all, /already exists/)
  assert.match(readFileSync(join(dir, "van.config.json"), "utf8"), /1rem/, "config was overwritten")
})

test("init honours components.json aliases through tsconfig paths", (dir) => {
  writeFileSync(join(dir, "tsconfig.json"), '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}\n')
  writeFileSync(
    join(dir, "components.json"),
    '{"aliases":{"ui":"@/components/ui","utils":"@/lib/utils"},"tailwind":{"css":"src/app/globals.css"}}\n',
  )
  assert.equal(van(dir, "init").code, 0)

  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.paths.ui, "src/components/ui")
  assert.equal(config.paths.lib, "src/components/lib")
  assert.equal(config.paths.styles, "src/app")
  assert.ok(existsSync(join(dir, "src/app/globals.css")), "stylesheets ignored the detected layout")
})

function initResolvesAliasThrough(dir, tsconfig) {
  writeFileSync(join(dir, "tsconfig.json"), tsconfig)
  writeFileSync(join(dir, "components.json"), '{"aliases":{"ui":"@/components/ui","utils":"@/lib/utils"}}\n')
  assert.equal(van(dir, "init").code, 0)
  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.paths.ui, "src/components/ui")
}

test("init resolves aliases through a tsconfig whose include globs hold */", (dir) => {
  initResolvesAliasThrough(dir, '{"compilerOptions":{"paths":{"@/*":["./src/*"]}},"include":["next-env.d.ts","**/*.ts","**/*.tsx"]}\n')
})

test("init resolves aliases through a commented tsconfig whose strings hold /* and //", (dir) => {
  initResolvesAliasThrough(
    dir,
    `{
  "compilerOptions": {
    /* Bundler mode */
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] }, // alias
    "types": ["https://example.test/a\\"b//c"]
  },
  "include": ["src/**/*.ts"]
}
`,
  )
})

test("init resolves aliases through a tsconfig with trailing commas in an object and an array", (dir) => {
  initResolvesAliasThrough(dir, '{\n  "compilerOptions": {\n    "paths": { "@/*": ["./src/*",], },\n  },\n}\n')
})

test("init resolves aliases through a CRLF tsconfig with trailing commas", (dir) => {
  initResolvesAliasThrough(dir, '{\r\n"compilerOptions": {\r\n"paths": { "@/*": ["./src/*",\r\n], }, // alias\r\n},\r\n}\r\n')
})

test("init resolves aliases through a tsconfig with a trailing comma before a comment", (dir) => {
  initResolvesAliasThrough(dir, '{"compilerOptions":{"paths":{"@/*":["./src/*"]}, // alias\n}}\n')
})

test("init resolves aliases through a tsconfig that opens with a byte-order mark", (dir) => {
  initResolvesAliasThrough(dir, '\uFEFF{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}\n')
})

test("init keeps ,} and ,] inside tsconfig strings", (dir) => {
  writeFileSync(join(dir, "tsconfig.json"), '{"compilerOptions":{"paths":{"@/*":["./src/*"]}},"include":["a,}b",],"exclude":["c,]d"]}\n')
  writeFileSync(join(dir, "components.json"), '{"aliases":{"ui":"@/x,}/y,]"}}\n')
  assert.equal(van(dir, "init").code, 0)
  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.paths.ui, "src/x,}/y,]")
})

test("init falls back to the default layout, and names the alias, when tsconfig is broken", (dir) => {
  writeFileSync(join(dir, "tsconfig.json"), '{"compilerOptions":{"paths":{"@/*":["./src/*"],,}}}\n')
  writeFileSync(join(dir, "components.json"), '{"aliases":{"ui":"@/components/ui"}}\n')
  const r = van(dir, "init")
  assert.equal(r.code, 0, r.all)
  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.paths.ui, "components/ui")
  assert.match(r.out, /resolves "@\/components\/ui" from components\.json — components go to components\/ui/)
  assert.ok(!existsSync(join(dir, "@")), "a literal @ folder was created")
})

test("init falls back for an unresolved ~, # or scoped alias, and still takes a bare path", (dir) => {
  const init = (name, aliases) => {
    const root = join(dir, name)
    mkdirSync(root)
    writeFileSync(join(root, "components.json"), JSON.stringify({ aliases }))
    const r = van(root, "init")
    assert.equal(r.code, 0, r.all)
    return { out: r.out, paths: JSON.parse(readFileSync(join(root, "van.config.json"), "utf8")).paths }
  }
  for (const [name, ui] of [["tilde", "~/components/ui"], ["hash", "#components/ui"], ["scope", "@workspace/ui"], ["flat", "@ui"]]) {
    const { out, paths } = init(name, { ui })
    assert.equal(paths.ui, "components/ui", ui)
    assert.ok(out.includes(`"${ui}"`), `${ui} not named in the output`)
  }
  const bare = init("bare", { ui: "src/components/ui" })
  assert.equal(bare.paths.ui, "src/components/ui")
  assert.equal(bare.paths.lib, "src/components/lib")
  assert.doesNotMatch(bare.out, /from components\.json —/)

  const both = init("both", { ui: "@/components/ui", components: "@/components" })
  assert.ok(both.out.includes('"@/components/ui", "@/components" from components.json'), both.out)
  const parent = init("parent", { ui: "@/components/ui", components: "src/parts" })
  assert.equal(parent.paths.ui, "src/parts/ui")
  assert.match(parent.out, /"@\/components\/ui" from components\.json — components go to src\/parts\/ui/)
})

test("init keeps a project's own globals.css and puts the kit's stylesheets in van/ beside it", (dir) => {
  const mine = '@import "tailwindcss";\n:root { --background: white; }\n'
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"16.0.0"}}\n')
  mkdirSync(join(dir, "app"))
  writeFileSync(join(dir, "app/globals.css"), mine)

  const r = van(dir, "init")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /app\/globals\.css is yours, left alone/)
  assert.match(r.out, /paths are from the project root/)
  assert.match(r.out, /import "\.\/app\/van\/globals\.css"/)

  const inPlace = () => {
    assert.equal(readFileSync(join(dir, "app/globals.css"), "utf8"), mine, "the user's globals.css changed")
    const { paths } = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
    assert.equal(paths.styles, "app/van")
    assert.equal(paths.css, "app/van/van.css")
    for (const name of STYLESHEETS) {
      assert.equal(hashFile(join(dir, "app/van", name)), hashFile(join(repoRoot, "styles", name)), name)
    }
    assert.ok(existsSync(join(dir, "app/van/van.css")))
    assert.deepEqual(readdirSync(join(dir, "app")).sort(), ["globals.css", "van"])
  }
  inPlace()
  for (const args of [["build"], ["add", "button"], ["update"], ["diff"]]) {
    const next = van(dir, ...args)
    assert.equal(next.code, 0, `van ${args.join(" ")}: ${next.all}`)
  }

  assert.equal(van(dir, "init", "--overwrite").code, 0)
  inPlace()
})

test("init --overwrite keeps a user's globals.css that imports the kit's sheets", (dir) => {
  const mine = '@import "tailwindcss";\n@import "./defaults.css";\n@import "./forced-colors.css";\n:root { --mine: 1; }\n'
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"16.0.0"}}\n')
  mkdirSync(join(dir, "app"))
  writeFileSync(join(dir, "app/globals.css"), mine)
  const r = van(dir, "init", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(join(dir, "app/globals.css"), "utf8"), mine)
  assert.ok(existsSync(join(dir, "app/van/globals.css")))
})

test("init names the stylesheet directory components.json gives when it refuses it", (dir) => {
  const app = join(dir, "apps/web")
  mkdirSync(app, { recursive: true })
  mkdirSync(join(dir, "packages/ui/src/styles"), { recursive: true })
  writeFileSync(join(dir, "packages/ui/src/styles/globals.css"), '@import "tailwindcss";\n')
  writeFileSync(
    join(app, "components.json"),
    '{"aliases":{"ui":"components/ui"},"tailwind":{"css":"../../packages/ui/src/styles/globals.css"}}\n',
  )
  const r = van(app, "init")
  assert.equal(r.code, 1, r.all)
  assert.ok(r.err.includes('puts styles at "../../packages/ui/src/styles",'), r.err)
})

test("init --overwrite never replaces a globals.css of the user's own inside van/", (dir) => {
  mkdirSync(join(dir, "styles/van"), { recursive: true })
  writeFileSync(join(dir, "styles/globals.css"), "a {}\n")
  writeFileSync(join(dir, "styles/van/globals.css"), "b {}\n")
  const r = van(dir, "init", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(join(dir, "styles/globals.css"), "utf8"), "a {}\n")
  assert.equal(readFileSync(join(dir, "styles/van/globals.css"), "utf8"), "b {}\n")
  assert.equal(van(dir, "build").code, 0)
})

test("init leaves an edited, requoted or older kit globals.css where it is", (dir) => {
  const kit = readFileSync(join(repoRoot, "styles/globals.css"), "utf8")
  mkdirSync(join(dir, "styles"))
  const older = readFileSync(join(repoRoot, "tests/fixtures/compat/v1/project/styles/globals.css"), "utf8")
  assert.notEqual(older, kit, "fixture: the older copy equals today's")
  for (const copy of [kit, older, `${kit}\n/* mine */\n`, kit.replace('"./defaults.css"', "'./defaults.css'")]) {
    rmSync(join(dir, "van.config.json"), { force: true })
    writeFileSync(join(dir, "styles/globals.css"), copy)
    const r = van(dir, "init")
    assert.equal(r.code, 0, r.all)
    assert.equal(readFileSync(join(dir, "styles/globals.css"), "utf8"), copy)
    assert.ok(!existsSync(join(dir, "styles/van")), "a kit copy was taken for the user's")
  }
})

test("a button added under shadcn's default aliases resolves every relative import", (dir) => {
  writeFileSync(join(dir, "tsconfig.json"), '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}\n')
  writeFileSync(
    join(dir, "components.json"),
    '{"aliases":{"components":"@/components","utils":"@/lib/utils","ui":"@/components/ui","lib":"@/lib","hooks":"@/hooks"},"tailwind":{"css":"src/index.css"}}\n',
  )
  assert.equal(van(dir, "init").code, 0)
  const r = van(dir, "add", "button")
  assert.equal(r.code, 0, r.all)

  const folder = join(dir, "src/components/ui/button")
  const imports = [...readFileSync(join(folder, "button.jsx"), "utf8").matchAll(/from\s+["'](\.[^"']+)["']/g)]
  assert.ok(imports.some(([, path]) => path.includes("/lib/")), "button.jsx no longer imports lib/ — update this test")
  for (const [, path] of imports) assert.ok(existsSync(join(folder, path)), `${path} does not resolve`)
})

test("init puts lib beside a ui directory of any name or depth", (dir) => {
  for (const [ui, target, lib] of [
    ["./components", "components", "lib"],
    ["src/design/kit", "src/design/kit", "src/design/lib"],
    [".", "components/ui", "components/lib"],
  ]) {
    rmSync(join(dir, "van.config.json"), { force: true })
    writeFileSync(join(dir, "components.json"), JSON.stringify({ aliases: { ui, lib: "src/elsewhere" } }))
    const r = van(dir, "init")
    assert.equal(r.code, 0, r.all)
    assert.match(r.out, new RegExp(`components → ${target}, primitives → ${lib},`))
  }
})

test("init in a monorepo app whose components live in another package writes nothing", (dir) => {
  const app = join(dir, "apps/web")
  mkdirSync(app, { recursive: true })
  mkdirSync(join(dir, "packages/ui/src"), { recursive: true })
  writeFileSync(
    join(app, "tsconfig.json"),
    '{"compilerOptions":{"paths":{"@/*":["./*"],"@workspace/ui/*":["../../packages/ui/src/*"]}}}\n',
  )
  const css = "../../packages/ui/src/styles/globals.css"
  const refused = (aliases, named) => {
    writeFileSync(join(app, "components.json"), JSON.stringify({ aliases, tailwind: { css } }))
    const before = readdirSync(dir, { recursive: true }).sort()
    const r = van(app, "init")
    assert.equal(r.code, 1, r.all)
    assert.ok(r.err.includes(named), r.err)
    assert.match(r.err, /components\.json/)
    assert.match(r.err, /run `van init` there/)
    assert.doesNotMatch(r.all, /^\s+at /m, "printed a stack trace")
    assert.deepEqual(readdirSync(dir, { recursive: true }).sort(), before)
  }
  refused({ ui: "@workspace/ui/components" }, "../../packages/ui/src/components")
  refused({ ui: "@/components/ui" }, "../../packages/ui/src/styles")
})

// ── add ─────────────────────────────────────────────────────────────

test("add dialog pulls its lib deps", (dir) => {
  project(dir)
  const r = van(dir, "add", "dialog")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "ui/dialog/dialog.jsx")))
  assert.ok(existsSync(join(dir, "ui/dialog/dialog.css")))
  assert.ok(existsSync(join(dir, "ui/dialog/.van.json")), "no provenance sidecar")
  assert.ok(existsSync(join(dir, "lib/cn.js")), "lib/ primitive not copied")
  assert.ok(existsSync(join(dir, "lib/use-controllable-state.js")))
})

test("add alert-dialog pulls dialog transitively and its CSS import resolves", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "alert-dialog").code, 0)

  const css = readFileSync(join(dir, "ui/alert-dialog/alert-dialog.css"), "utf8")
  const imports = [...css.matchAll(/@import\s+["']\.\.\/([^/"']+)\/([^"']+)["']/g)]
  assert.ok(imports.length, "alert-dialog.css no longer @imports a sibling — update this test")
  for (const [, slug, file] of imports) {
    assert.ok(existsSync(join(dir, "ui", slug, file)), `@import ../${slug}/${file} does not resolve`)
  }
})

test("add closes the lib graph transitively", (dir) => {
  project(dir)
  // popover -> lib/use-anchor-position.js -> lib/anchor-position.js
  assert.equal(van(dir, "add", "popover").code, 0)
  assert.ok(existsSync(join(dir, "lib/use-anchor-position.js")))
  assert.ok(existsSync(join(dir, "lib/anchor-position.js")), "second-order lib dep missing")
})

test("re-add refuses an edited file, and --overwrite replaces it", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")
  appendFileSync(target, "/* my edit */\n")

  const refused = van(dir, "add", "badge")
  assert.equal(refused.code, 1, refused.all)
  assert.match(refused.all, /skipped badge \(badge\.css\)/)
  assert.match(readFileSync(target, "utf8"), /my edit/, "edit was destroyed without --overwrite")

  const forced = van(dir, "add", "badge", "--overwrite")
  assert.equal(forced.code, 0, forced.all)
  assert.doesNotMatch(readFileSync(target, "utf8"), /my edit/, "--overwrite did not replace the file")
})

test("re-add overwrites a file the consumer never touched", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")

  // Simulate upstream having moved on: the local file still matches what was
  // recorded at install time, but no longer matches the kit.
  appendFileSync(target, "/* pretend this came from the kit */\n")
  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = hashFile(target)
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "add", "badge")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /badge\.css updated/)
  assert.equal(
    readFileSync(target, "utf8"),
    readFileSync(join(repoRoot, "ui/badge/badge.css"), "utf8"),
    "unmodified file was not brought up to date",
  )
})

test("add rejects a slug that is not in the registry", (dir) => {
  project(dir)
  for (const slug of ["../evil", "../../etc/passwd", "/absolute", "nope"]) {
    const r = van(dir, "add", slug)
    assert.equal(r.code, 1, `accepted ${slug}`)
    assert.match(r.all, /unknown component/)
  }
  assert.ok(!existsSync(join(dir, "..", "evil")), "wrote outside the project root")
})

test("a name every object inherits is an unknown component", (dir) => {
  project(dir)
  for (const command of ["add", "diff", "update"]) {
    for (const slug of ["constructor", "toString", "__proto__"]) {
      const r = van(dir, command, slug)
      assert.equal(r.code, 1, `${command} accepted ${slug}`)
      assert.ok(r.err.includes(`unknown component "${slug}"`), r.all)
    }
  }
  assert.equal(van(dir, "add", "badge", "constructor").code, 1)
  assert.ok(!existsSync(join(dir, "ui")), "an unknown component wrote files")
})

test("an installed folder with an inherited name is never matched to a kit component", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  mkdirSync(join(dir, "ui/toString"))
  mkdirSync(join(dir, "ui/constructor"))
  writeFileSync(join(dir, "ui/constructor/.van.json"), JSON.stringify({ name: "constructor", kitVersion: "0.0.1", files: {} }) + "\n")

  for (const command of ["diff", "update"]) {
    const r = van(dir, command)
    assert.match(r.out, /constructor\n\s+! no longer in the kit/, r.all)
    assert.doesNotMatch(r.all, /toString/)
  }
})

test("add --dry-run writes nothing", (dir) => {
  project(dir)
  const r = van(dir, "add", "badge", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /nothing written/)
  assert.ok(!existsSync(join(dir, "ui/badge")), "--dry-run wrote files")
})

// ── diff ────────────────────────────────────────────────────────────

test("diff reports an edit and exits non-zero", (dir) => {
  project(dir)
  van(dir, "add", "badge")

  const clean = van(dir, "diff")
  assert.equal(clean.code, 0, clean.all)
  assert.match(clean.out, /match(es)? kit/)

  appendFileSync(join(dir, "ui/badge/badge.css"), "/* my edit */\n")
  const dirty = van(dir, "diff")
  assert.equal(dirty.code, 1)
  assert.match(dirty.out, /badge\.css — edited locally/)
})

test("diff calls it upstream movement when the local file matches the record", (dir) => {
  project(dir)
  van(dir, "add", "badge")

  // Same simulation as the add test: local still matches what was installed,
  // so the difference against the kit is upstream's, not the consumer's.
  const target = join(dir, "ui/badge/badge.css")
  appendFileSync(target, "/* pretend this came from the kit */\n")
  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = hashFile(target)
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "diff", "badge")
  assert.equal(r.code, 1, "a difference must still exit non-zero")
  assert.match(r.out, /badge\.css — upstream changed/)
  assert.doesNotMatch(r.out, /edited locally/)
})

test("diff flags a file that is edited locally and changed upstream", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  appendFileSync(join(dir, "ui/badge/badge.css"), "/* my edit */\n")
  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = "sha256-something-older"
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "diff", "badge")
  assert.equal(r.code, 1)
  assert.match(r.out, /badge\.css — edited locally, and upstream changed/)
})

test("diff reports a component with no sidecar as untracked", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  rmSync(join(dir, "ui/badge/.van.json"))
  appendFileSync(join(dir, "ui/badge/badge.css"), "/* my edit */\n")

  const r = van(dir, "diff", "badge")
  assert.equal(r.code, 1)
  assert.match(r.out, /no \.van\.json/)
  assert.match(r.out, /badge\.css — not recorded/)
})

// ── list / build / usage ────────────────────────────────────────────

test("list marks installed components", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const r = van(dir, "list")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /✓ badge/)
  assert.match(r.out, /^ {2}accordion/m, "uninstalled components should not be marked")
  assert.match(r.out, /1 installed/)
})

test("list counts only the kit's components as installed", (dir) => {
  project(dir)
  assert.match(van(dir, "list").out, / 0 installed/, "no ui directory")
  van(dir, "add", "badge")
  mkdirSync(join(dir, "ui/my-own"))
  const r = van(dir, "list")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, / 1 installed/)
})

test("add without a config exits 1 with a pointer to init and writes nothing, and init unblocks it", (dir) => {
  mkdirSync(join(dir, "app"))
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"15.0.0"}}\n')
  const listing = () => readdirSync(dir, { recursive: true }).sort()
  const before = listing()
  for (const args of [["button"], ["--all"], ["button", "--dry-run"], ["schema.js"], []]) {
    const r = van(dir, "add", ...args)
    assert.equal(r.code, 1, `add ${args.join(" ")}: ${r.all}`)
    assert.match(r.err, /no van\.config\.json in .+ — run `van init` first/)
    assert.deepEqual(listing(), before, `add ${args.join(" ")} wrote something`)
  }

  assert.equal(van(dir, "init").code, 0)
  const r = van(dir, "add", "button")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "components/ui/button/button.jsx")))
})

test("a config that starts with a byte-order mark is read like any other", (dir) => {
  project(dir, { paths: { ui: "src/ui", lib: "src/lib" } })
  const path = join(dir, "van.config.json")
  writeFileSync(path, "\uFEFF" + readFileSync(path, "utf8"))
  const mark = () => readFileSync(path).subarray(0, 3).toString("hex")
  assert.equal(mark(), "efbbbf")

  const saved = readFileSync(path)
  writeFileSync(path, "\uFEFF")
  const empty = van(dir, "add", "button")
  assert.equal(empty.code, 1)
  assert.match(empty.err, /invalid JSON in van\.config\.json/)
  assert.ok(!existsSync(join(dir, "src")), "an empty config still installed the component")
  writeFileSync(path, saved)

  for (const args of [["list"], ["build"], ["add", "button"]]) {
    const r = van(dir, ...args)
    assert.equal(r.code, 0, `${args.join(" ")}: ${r.all}`)
  }
  assert.ok(existsSync(join(dir, "styles/van.css")))
  assert.ok(existsSync(join(dir, "src/ui/button/button.jsx")), "paths in the config were ignored")
  assert.equal(mark(), "efbbbf")
})

test("build without a config fails with a pointer to init", (dir) => {
  const r = van(dir, "build")
  assert.equal(r.code, 1)
  assert.match(r.all, /van init/)
})

test("build reports config errors instead of writing", (dir) => {
  project(dir, { theme: { brand: "not-a-colour" } })
  const r = van(dir, "build")
  assert.equal(r.code, 1)
  assert.match(r.all, /oklch/)
  assert.ok(!existsSync(join(dir, "styles/van.css")), "invalid config still produced CSS")
})

test("unknown flags and commands are errors", (dir) => {
  assert.equal(van(dir, "add", "--overwirte").code, 1)
  assert.match(van(dir, "add", "--overwirte").all, /unknown flag/)
  assert.equal(van(dir, "frobnicate").code, 1)
  assert.match(van(dir, "frobnicate").all, /unknown command/)
})

test("a flag named after an inherited object member is unknown, and nothing is written", (dir) => {
  project(dir)
  for (const flag of ["--constructor", "--toString", "--__proto__", "-constructor", "-", "--"]) {
    const r = van(dir, "add", "badge", flag)
    assert.equal(r.code, 1, `${flag}: ${r.all}`)
    assert.ok(r.err.includes(`unknown flag "${flag}"`), r.all)
  }
  assert.ok(!existsSync(join(dir, "ui")), "a rejected flag still installed the component")
})

test("-s, -h and -v are short for --silent, --help and --version", (dir) => {
  project(dir)
  for (const [short, long] of [["-s", "--silent"], ["-h", "--help"], ["-v", "--version"]]) {
    const r = van(dir, "list", short)
    assert.equal(r.code, 0, r.all)
    assert.equal(r.out, van(dir, "list", long).out)
    assert.notEqual(r.out, van(dir, "list").out, `${short} was ignored`)
  }
})

test("--silent suppresses output but not errors", (dir) => {
  project(dir)
  const ok = van(dir, "add", "badge", "--silent")
  assert.equal(ok.code, 0)
  assert.equal(ok.out.trim(), "", `--silent still printed: ${ok.out}`)

  appendFileSync(join(dir, "ui/badge/badge.css"), "/* edit */\n")
  const bad = van(dir, "add", "badge", "--silent")
  assert.equal(bad.code, 1)
  assert.match(bad.err, /skipped badge/)
})

// ── framework awareness ─────────────────────────────────────────────

test("next-app projects get a use client directive", (dir) => {
  mkdirSync(join(dir, "app"), { recursive: true })
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"15.0.0"}}\n')

  const init = van(dir, "init")
  assert.equal(init.code, 0, init.all)
  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.framework, "next-app")
  assert.equal(config.rsc, true)
  assert.equal(config.paths.styles, "app", "App Router stylesheets belong in app/")

  assert.equal(van(dir, "add", "dialog").code, 0)
  const jsx = readFileSync(join(dir, "components/ui/dialog/dialog.jsx"), "utf8")
  assert.match(jsx, /^"use client"\n\n/, "hooks-using component has no directive")
  assert.doesNotMatch(
    readFileSync(join(dir, "components/ui/dialog/dialog.css"), "utf8"),
    /use client/,
    "directive injected into CSS",
  )

  // The sidecar records the injected bytes, so nothing reads as edited.
  const diff = van(dir, "diff")
  assert.equal(diff.code, 0, diff.all)
  const readd = van(dir, "add", "dialog")
  assert.match(readd.out, /0 files written/, "re-add rewrote an unchanged component")
})

test("non-rsc projects get no directive", (dir) => {
  writeFileSync(join(dir, "package.json"), '{"devDependencies":{"vite":"6.0.0"}}\n')
  mkdirSync(join(dir, "src"), { recursive: true })
  assert.equal(van(dir, "init").code, 0)

  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.framework, "vite")
  assert.equal(config.rsc, false)
  assert.equal(config.paths.styles, "src/styles")

  assert.equal(van(dir, "add", "dialog").code, 0)
  assert.doesNotMatch(readFileSync(join(dir, "components/ui/dialog/dialog.jsx"), "utf8"), /use client/)
})

test("a stateless component gets no directive even under rsc", (dir) => {
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"15.0.0"}}\n')
  mkdirSync(join(dir, "app"), { recursive: true })
  van(dir, "init")
  assert.equal(van(dir, "add", "separator").code, 0)
  assert.doesNotMatch(
    readFileSync(join(dir, "components/ui/separator/separator.jsx"), "utf8"),
    /use client/,
    "directive added to a component with no hooks",
  )
})

// ── update ─────────────────────────────────────────────────────────

test("update reports up-to-date when nothing changed", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /up to date/)
})

const lastLine = (out) => out.trim().split("\n").at(-1)

test("update past a file with no record closes on the count, not on up to date", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  rmSync(join(dir, "ui/badge/.van.json"))
  appendFileSync(join(dir, "ui/badge/badge.jsx"), "// mine\n")
  const before = snapshot(join(dir, "ui"))

  for (const args of [["--dry-run"], []]) {
    const r = van(dir, "update", ...args)
    assert.equal(r.code, 0, r.all)
    assert.match(r.out, /\? badge\.jsx not recorded, skipped/)
    assert.equal(lastLine(r.out), "1 file skipped — `van diff` to see it")
    assert.doesNotMatch(r.out, /up to date/)
    assert.deepEqual(snapshot(join(dir, "ui")), before)
  }
  assert.equal(van(dir, "diff").code, 1)
})

test("update restores a deleted stylesheet, and says a file imports it only when one does", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "badge").code, 0)
  for (const name of STYLESHEETS) rmSync(join(dir, "styles", name))
  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  const restored = Object.fromEntries([...r.out.matchAll(/\+ styles\/(\S+) (.+)/g)].map(([, name, why]) => [name, why]))
  assert.deepEqual(restored, {
    "globals.css": "restored",
    "typeset.css": "restored",
    "defaults.css": "restored — an installed file imports it",
    "forced-colors.css": "restored — an installed file imports it",
  })
  for (const name of STYLESHEETS) assert.ok(existsSync(join(dir, "styles", name)), name)
})

test("update gives no import reason for a sheet your globals.css no longer imports", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "badge").code, 0)
  const globals = join(dir, "styles/globals.css")
  writeFileSync(globals, readFileSync(globals, "utf8").replace('@import "./forced-colors.css";', ""))
  for (const name of ["defaults.css", "forced-colors.css"]) rmSync(join(dir, "styles", name))
  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /defaults\.css restored — an installed file imports it$/m)
  assert.match(r.out, /forced-colors\.css restored$/m)
})

test("update reads a requoted import as an import and a commented one as none", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "badge").code, 0)
  const globals = join(dir, "styles/globals.css")
  const css = readFileSync(globals, "utf8")
    .replace('@import "./defaults.css";', "@import './defaults.css';")
    .replace('@import "./forced-colors.css";', '/* @import "./forced-colors.css"; */')
  assert.ok(css.includes("@import './defaults.css';") && css.includes('/* @import "./forced-colors.css"; */'))
  writeFileSync(globals, css)
  for (const name of ["defaults.css", "forced-colors.css"]) rmSync(join(dir, "styles", name))
  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  const restored = Object.fromEntries([...r.out.matchAll(/\+ styles\/(\S+) (.+)/g)].map(([, name, why]) => [name, why]))
  assert.deepEqual(restored, {
    "defaults.css": "restored — an installed file imports it",
    "forced-colors.css": "restored",
  })
})

test("update counts skipped files beside a conflict, and --silent drops the count", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "badge").code, 0)
  rmSync(join(dir, "ui/badge/badge.css"))
  const silent = van(dir, "update", "--silent")
  assert.equal(silent.code, 0)
  assert.equal(silent.all, "")

  rmSync(join(dir, "lib/.van.json"))
  appendFileSync(join(dir, "lib/cn.js"), "// mine\n")
  const r = van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.equal(lastLine(r.out), "1 file skipped — `van diff` to see it")
  assert.match(r.err, /1 conflict/)
  assert.ok(!existsSync(join(dir, "ui/badge/badge.css")), "a file you deleted came back")
})

test("update overwrites upstream-changed files and bumps the manifest", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")

  // Simulate: local file matches what was installed (consumer didn't edit),
  // but upstream has moved on.
  appendFileSync(target, "/* pretend this came from the kit */\n")
  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = hashFile(target)
  sidecar.kitVersion = "0.0.1"
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /badge\.css.*updated/)

  assert.equal(
    readFileSync(target, "utf8"),
    readFileSync(join(repoRoot, "ui/badge/badge.css"), "utf8"),
    "file was not brought up to date",
  )
  const after = JSON.parse(readFileSync(sidecarPath, "utf8"))
  assert.notEqual(after.kitVersion, "0.0.1", "manifest kitVersion not bumped")
})

test("update skips files the consumer edited when upstream is unchanged", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")
  appendFileSync(target, "/* my edit */\n")

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(target, "utf8"), /my edit/, "consumer edit was clobbered")
})

test("update --dry-run writes nothing", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")
  const sidecarPath = join(dir, "ui/badge/.van.json")

  // Make it look upstream-changed.
  appendFileSync(target, "/* old kit */\n")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = hashFile(target)
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const before = readFileSync(target, "utf8")
  const r = van(dir, "update", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /nothing written/)
  assert.equal(readFileSync(target, "utf8"), before, "--dry-run wrote files")
})

test("update with no args updates all installed components", (dir) => {
  project(dir)
  van(dir, "add", "badge", "separator")

  // Make both look upstream-changed.
  for (const slug of ["badge", "separator"]) {
    const css = join(dir, `ui/${slug}/${slug}.css`)
    appendFileSync(css, "/* old */\n")
    const sp = join(dir, `ui/${slug}/.van.json`)
    const s = JSON.parse(readFileSync(sp, "utf8"))
    s.files[`${slug}.css`] = hashFile(css)
    writeFileSync(sp, JSON.stringify(s, null, 2) + "\n")
  }

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /badge\.css.*updated/)
  assert.match(r.out, /separator\.css.*updated/)
})

test("update --overwrite replaces diverged files", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")
  appendFileSync(target, "/* my edit */\n")

  // Fake a different recorded hash so it looks diverged (local ≠ kit ≠ recorded).
  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = "sha256-something-old"
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /badge\.css.*overwritten/)
  assert.doesNotMatch(readFileSync(target, "utf8"), /my edit/, "edit survived --overwrite")
})

test("update --overwrite keeps an edit to a file the kit has not changed", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  const target = join(dir, "ui/badge/badge.css")
  appendFileSync(target, "/* my edit */\n")

  const r = van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(target, "utf8"), /my edit/)
})

test("update reports diverged files when no git base is available", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  appendFileSync(join(dir, "ui/badge/badge.css"), "/* my edit */\n")

  const sidecarPath = join(dir, "ui/badge/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  sidecar.files["badge.css"] = "sha256-something-old"
  sidecar.kitVersion = "0.0.0-nonexistent"
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")

  const r = van(dir, "update")
  assert.equal(r.code, 1, "should exit non-zero on unresolvable conflicts")
  assert.match(r.all, /diverged.*no base/)
  assert.match(r.all, /conflict/)
})

test("update rejects an unknown slug", (dir) => {
  project(dir)
  const r = van(dir, "update", "nope")
  assert.equal(r.code, 1)
  assert.match(r.all, /unknown component/)
})

test("update rejects a slug that is not installed", (dir) => {
  project(dir)
  const r = van(dir, "update", "badge")
  assert.equal(r.code, 1)
  assert.match(r.all, /not installed/)
})

test("update copies missing lib deps", (dir) => {
  project(dir)
  van(dir, "add", "dialog")
  rmSync(join(dir, "lib/scroll-lock.js"))

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "lib/scroll-lock.js")), "missing lib file was not restored")
})

// ── picker state machine ───────────────────────────────────────────

test("picker: initial state starts cursor on first non-installed", (dir) => {
  const slugs = ["alpha", "beta", "gamma"]
  const installed = new Set(["alpha"])
  const state = createPickerState(slugs, installed, 10)
  assert.equal(state.cursor, 1)
  assert.equal(state.items[0].installed, true)
  assert.equal(state.items[1].installed, false)
})

test("picker: up/down wraps around", (dir) => {
  const state = createPickerState(["a", "b", "c"], new Set(), 10)
  const down3 = [state, "down", "down", "down"].reduce((s, k) =>
    typeof k === "string" ? pickerHandleKey(s, k) : s,
  )
  assert.equal(down3.cursor, 0, "down wraps to top")

  const up1 = pickerHandleKey(state, "up")
  assert.equal(up1.cursor, 2, "up wraps to bottom")
})

test("picker: space toggles selection, skips installed", (dir) => {
  const state = createPickerState(["a", "b"], new Set(["a"]), 10)
  assert.equal(state.cursor, 1)

  const toggled = pickerHandleKey(state, "space")
  assert.ok(toggled.selected.has(1))

  const untoggled = pickerHandleKey(toggled, "space")
  assert.ok(!untoggled.selected.has(1))

  const atInstalled = { ...state, cursor: 0 }
  const noToggle = pickerHandleKey(atInstalled, "space")
  assert.ok(!noToggle.selected.has(0), "installed item should not toggle")
})

test("picker: 'a' toggles all selectable", (dir) => {
  const state = createPickerState(["a", "b", "c"], new Set(["b"]), 10)
  const allOn = pickerHandleKey(state, "a")
  assert.ok(allOn.selected.has(0))
  assert.ok(!allOn.selected.has(1), "installed item not selected")
  assert.ok(allOn.selected.has(2))

  const allOff = pickerHandleKey(allOn, "a")
  assert.equal(allOff.selected.size, 0)
})

test("picker: enter sets done, escape sets cancelled", (dir) => {
  const state = createPickerState(["a"], new Set(), 10)
  const entered = pickerHandleKey(state, "enter")
  assert.ok(entered.done)
  assert.ok(!entered.cancelled)

  const escaped = pickerHandleKey(state, "escape")
  assert.ok(escaped.done)
  assert.ok(escaped.cancelled)

  const quit = pickerHandleKey(state, "q")
  assert.ok(quit.done)
  assert.ok(quit.cancelled)
})

test("picker: viewport scrolls with cursor", (dir) => {
  const state = createPickerState(["a", "b", "c", "d", "e"], new Set(), 3)
  assert.equal(state.viewStart, 0)
  assert.equal(state.viewSize, 3)

  let s = state
  s = pickerHandleKey(s, "down") // cursor 1
  s = pickerHandleKey(s, "down") // cursor 2 — still in viewport [0,3)
  assert.equal(s.viewStart, 0)
  s = pickerHandleKey(s, "down") // cursor 3 — scrolls
  assert.equal(s.viewStart, 1)
  s = pickerHandleKey(s, "down") // cursor 4
  assert.equal(s.viewStart, 2)

  s = pickerHandleKey(s, "up") // cursor 3
  s = pickerHandleKey(s, "up") // cursor 2 — scrolls back
  assert.equal(s.viewStart, 2)
  s = pickerHandleKey(s, "up") // cursor 1
  assert.equal(s.viewStart, 1)
})

test("picker: pickerLines renders correctly", (dir) => {
  const state = createPickerState(["a", "b", "c"], new Set(["b"]), 10)
  const lines = pickerLines(state)
  assert.equal(lines.length, 3)
  assert.match(lines[0], />\s+\[ \]\s+a/, "cursor on first selectable")
  assert.match(lines[1], /✓\s+b/, "installed shown with checkmark")
  assert.match(lines[2], /\[ \]\s+c/)

  const toggled = pickerHandleKey(state, "space")
  const lines2 = pickerLines(toggled)
  assert.match(lines2[0], />\s+\[x\]\s+a/, "toggled item shows [x]")
})

test("picker: non-TTY add with no args fails", (dir) => {
  project(dir)
  const r = van(dir, "add")
  assert.equal(r.code, 1)
  assert.match(r.all, /nothing to add/)
})

test("--yes, -y and --force are unknown flags, and nothing is written", (dir) => {
  project(dir)
  for (const flag of ["--yes", "-y", "--force"]) {
    const r = van(dir, "add", "badge", flag)
    assert.equal(r.code, 1, r.all)
    assert.ok(r.err.includes(`unknown flag "${flag}"`), r.all)
  }
  assert.ok(!existsSync(join(dir, "ui")), "a rejected flag still installed the component")
})

// ── substrate: lib/ and styles/ ─────────────────────────────────────

test("add records lib provenance so a reinstall reads as unchanged", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "badge").code, 0)

  const sidecar = readManifest(join(dir, "lib"))
  assert.ok(sidecar, "no lib/.van.json written")
  assert.equal(sidecar.files["cn.js"], hashFile(join(dir, "lib/cn.js")))
  assert.match(van(dir, "add", "badge").out, /0 files written/, "re-add rewrote an unchanged primitive")
})

test("init records styles provenance for every stylesheet it copies", (dir) => {
  assert.equal(van(dir, "init").code, 0)

  const sidecar = readManifest(join(dir, "styles"))
  assert.ok(sidecar, "no styles/.van.json written")
  for (const name of STYLESHEETS) {
    assert.equal(sidecar.files[name], hashFile(join(dir, "styles", name)), `${name} not recorded`)
  }
})

test("update replaces an upstream-changed lib file and counts it", (dir) => {
  project(dir)
  van(dir, "add", "badge")

  // Stand in for an older kit: the consumer still holds the bytes they were
  // given, and the kit has moved on since.
  const target = join(dir, "lib/cn.js")
  const stale = "// older kit\nexport function cn() {}\n"
  writeFileSync(target, stale)
  recordHash(dir, "lib", "cn.js", hashBytes(Buffer.from(stale)))

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /lib\/cn\.js.*updated/)
  assert.match(r.out, /1 file updated/)
  assert.equal(
    readFileSync(target, "utf8"),
    readFileSync(join(repoRoot, "lib/cn.js"), "utf8"),
    "update reported success without writing the file",
  )
})

test("update leaves an edited lib file alone, and says why", (dir) => {
  project(dir)
  van(dir, "add", "badge")

  // Recorded hash still equals the kit's, so upstream has nothing to deliver.
  const target = join(dir, "lib/cn.js")
  const mine = "// mine\nexport function cn() { return \"mine\" }\n"
  writeFileSync(target, mine)

  const r = van(dir, "update")
  assert.equal(readFileSync(target, "utf8"), mine, "an edited lib file was overwritten")
  assert.match(r.out, /edited locally, upstream unchanged/)
  assert.equal(r.code, 0, "a local edit with no upstream change is not a conflict")
})

test("an unattributable lib difference is a conflict, not a silent skip", (dir) => {
  project(dir)
  van(dir, "add", "badge")

  // No recorded hash: what every install made before lib/.van.json existed
  // looks like. This is the case that used to print a dim line and exit 0.
  writeFileSync(join(dir, "lib/cn.js"), "// drifted\n")
  rmSync(join(dir, "lib/.van.json"))

  const r = van(dir, "update")
  assert.match(r.out, /lib\/cn\.js.*no recorded hash/)
  assert.match(r.all, /1 conflict/)
  assert.equal(r.code, 1, "an unresolved lib difference exited 0")
})

test("update --overwrite takes the kit copy of a drifted lib file", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  writeFileSync(join(dir, "lib/cn.js"), "// drifted\n")
  rmSync(join(dir, "lib/.van.json"))

  const r = van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.equal(
    readFileSync(join(dir, "lib/cn.js"), "utf8"),
    readFileSync(join(repoRoot, "lib/cn.js"), "utf8"),
  )
})

test("update restores a lib file the consumer deleted", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  rmSync(join(dir, "lib/cn.js"))

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /restored/)
  assert.ok(existsSync(join(dir, "lib/cn.js")), "a primitive an installed component imports stayed missing")
})

test("update refreshes a stale stylesheet so van build still passes", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "badge").code, 0)

  const globals = join(dir, "styles/globals.css")
  const stale = "/* older kit */\n:root { --background: white; }\n"
  writeFileSync(globals, stale)
  recordHash(dir, "styles", "globals.css", hashBytes(Buffer.from(stale)))

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /styles\/globals\.css.*updated/)
  assert.equal(
    readFileSync(globals, "utf8"),
    readFileSync(join(repoRoot, "styles/globals.css"), "utf8"),
    "styles/ was never refreshed",
  )
  assert.equal(van(dir, "build").code, 0, "a refreshed stylesheet broke van build")
})

test("diff reports lib drift instead of calling the component a match", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  writeFileSync(join(dir, "lib/cn.js"), "// drifted\n")
  rmSync(join(dir, "lib/.van.json"))

  const r = van(dir, "diff")
  assert.equal(r.code, 1, "diff exited 0 with a drifted primitive on disk")
  assert.match(r.out, /lib\/cn\.js/)
  assert.doesNotMatch(r.out, /components match/)
})

test("a class component gets the use client directive under rsc", (dir) => {
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"15.0.0"}}\n')
  mkdirSync(join(dir, "app"), { recursive: true })
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "error-boundary").code, 0)
  assert.match(
    readFileSync(join(dir, "components/ui/error-boundary/error-boundary.jsx"), "utf8"),
    /^"use client"\n\n/,
    "a class component shipped without its directive",
  )
  assert.equal(van(dir, "diff").code, 0, van(dir, "diff").all)
})

test("lib files that need use client get it under rsc", (dir) => {
  writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"15.0.0"}}\n')
  mkdirSync(join(dir, "app"), { recursive: true })
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "calendar").code, 0)

  // A Next project puts primitives under components/lib, not lib/.
  const libDir = join(dir, JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8")).paths.lib)

  // createContext at module scope, so a Next root layout importing
  // DirectionProvider fails at build without the directive.
  assert.match(
    readFileSync(join(libDir, "direction.jsx"), "utf8"),
    /^"use client"\n\n/,
    "lib/direction.jsx shipped without its directive",
  )
  assert.doesNotMatch(readFileSync(join(libDir, "cn.js"), "utf8"), /use client/, "directive added to a plain helper")

  // The sidecar records the injected bytes, so nothing reads as edited.
  assert.match(van(dir, "add", "calendar").out, /0 files written/)
  assert.equal(van(dir, "diff").code, 0, van(dir, "diff").all)
})

// ── picker loop ─────────────────────────────────────────────────────

/**
 * Replay keystrokes through the real readKey, answering EAGAIN once before each
 * one the way a non-blocking TTY does. Composed as runPicker composes them, so
 * the retry and the loop are exercised together.
 */
function replay(keys) {
  const queue = [...keys]
  let pending = null
  const syscall = (buf) => {
    if (pending === null) {
      if (!queue.length) return 0
      pending = queue.shift()
      const err = new Error("EAGAIN: resource temporarily unavailable, read")
      err.code = "EAGAIN"
      throw err
    }
    const bytes = Buffer.from(pending)
    pending = null
    bytes.copy(buf)
    return bytes.length
  }
  return (buf) => readKey(buf, syscall)
}

test("picker: EAGAIN before a keypress does not drop it", () => {
  const buf = Buffer.alloc(16)
  let throws = 2
  const n = readKey(buf, (b) => {
    if (throws-- > 0) {
      const err = new Error("EAGAIN")
      err.code = "EAGAIN"
      throw err
    }
    return Buffer.from("a").copy(b)
  })
  assert.equal(n, 1, "one byte read after two EAGAINs")
  assert.equal(buf.subarray(0, 1).toString(), "a")
})

test("picker: a closed stdin reads as zero bytes, not an EOF throw", () => {
  const buf = Buffer.alloc(16)
  const n = readKey(buf, () => {
    const err = new Error("EOF")
    err.code = "EOF"
    throw err
  })
  assert.equal(n, 0)
})

test("picker: a read error that is not EAGAIN or EOF propagates", () => {
  assert.throws(
    () =>
      readKey(Buffer.alloc(16), () => {
        const err = new Error("EIO")
        err.code = "EIO"
        throw err
      }),
    /EIO/,
  )
})

test("picker: 'a' then enter selects every component", () => {
  const slugs = ["accordion", "button", "card", "dialog"]
  const state = createPickerState(slugs, new Set(["card"]), 10)
  const done = drivePicker(state, replay(["a", "\r"]), () => {})
  assert.equal(done.cancelled, false)
  assert.deepEqual(pickerSelection(done), ["accordion", "button", "dialog"])
})

test("picker: arrows and space select one, then enter confirms", () => {
  const state = createPickerState(["accordion", "button", "card"], new Set(), 10)
  const done = drivePicker(state, replay(["\x1b[B", " ", "\r"]), () => {})
  assert.deepEqual(pickerSelection(done), ["button"])
})

test("picker: a closed stdin cancels instead of hanging", () => {
  const state = createPickerState(["accordion", "button"], new Set(), 10)
  const done = drivePicker(state, replay([]), () => {})
  assert.equal(done.cancelled, true)
  assert.deepEqual(pickerSelection(done), [])
})

test("picker: q cancels an existing selection", () => {
  const state = createPickerState(["accordion", "button"], new Set(), 10)
  const done = drivePicker(state, replay(["a", "q"]), () => {})
  assert.deepEqual(pickerSelection(done), [])
})

test("picker: render is called once per accepted key, with that state", () => {
  const state = createPickerState(["accordion", "button"], new Set(), 10)
  const counts = []
  drivePicker(state, replay(["a", "\r"]), (s) => counts.push(s.selected.size))
  assert.deepEqual(counts, [0, 2, 2], "initial draw, after 'a', after enter")
})

// ── add --all ───────────────────────────────────────────────────────

test("add --all plans every component in the registry", (dir) => {
  project(dir)
  const r = van(dir, "add", "--all", "--dry-run")
  assert.equal(r.code, 0, r.all)
  const registry = JSON.parse(readFileSync(join(repoRoot, "registry.json"), "utf8"))
  for (const slug of Object.keys(registry.components)) {
    assert.match(r.out, new RegExp(`^${slug}$`, "m"), `${slug} missing from the plan`)
  }
  assert.match(r.out, /nothing written/)
})

test("add --all leaves an installed component's files alone", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "button").code, 0)
  const r = van(dir, "add", "--all", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /^card$/m, "a component you lack is still planned")
  // button is a dependency of other components, so the closure reaches it
  // either way; what --all must not do is rewrite it.
  assert.match(r.out, /button\/button\.jsx unchanged/)
})

test("add --all a second time reports nothing left to install", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "--all").code, 0)
  const r = van(dir, "add", "--all")
  assert.equal(r.code, 1)
  assert.match(r.all, /all components are already installed/)
})

test("add --all with --overwrite includes installed components", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "button").code, 0)
  const r = van(dir, "add", "--all", "--overwrite", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /^button$/m)
})

test("add --all rejects component names alongside it", (dir) => {
  project(dir)
  const r = van(dir, "add", "--all", "button")
  assert.equal(r.code, 1)
  assert.match(r.all, /--all takes no component names/)
})

test("add with no args off a TTY names --all in the error", (dir) => {
  project(dir)
  const r = van(dir, "add")
  assert.equal(r.code, 1)
  assert.match(r.all, /--all/)
})

// ── installed entrypoint ────────────────────────────────────────────

test("van runs when argv[1] is a symlink, as npm's .bin shim makes it", (dir) => {
  // npm links node_modules/.bin/van at bin/van.mjs. resolve() does not follow
  // symlinks, so a resolved-path entrypoint check made every install a no-op.
  const link = join(dir, "van")
  symlinkSync(VAN, link)
  const r = spawnSync(process.execPath, [link, "--version"], { encoding: "utf8" })
  const version = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")).version
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), version)
})

test("a symlinked van still runs commands, not just --version", (dir) => {
  const link = join(dir, "van")
  symlinkSync(VAN, link)
  project(dir)
  const r = spawnSync(process.execPath, [link, "list", "--cwd", dir], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /components,.*installed/)
})

// ── packaged files ──────────────────────────────────────────────────

test("package.json files covers everything the CLI imports and reads", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"))
  const listed = pkg.files
  assert.ok(Array.isArray(listed) && listed.length, "package.json needs a files allowlist")

  const covered = (rel) => listed.some((e) => (e.endsWith("/") ? rel.startsWith(e) : rel === e))

  // Walk the CLI's local import graph: an import npm does not pack is a
  // consumer-only crash, invisible from this checkout.
  const seen = new Set()
  const queue = ["bin/van.mjs"]
  while (queue.length) {
    const rel = queue.shift()
    if (seen.has(rel)) continue
    seen.add(rel)
    assert.ok(covered(rel), `${rel} is imported by the CLI but not in package.json files`)
    const src = readFileSync(join(repoRoot, rel), "utf8")
    const dir = rel.split("/").slice(0, -1)
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)[^"']*from\s*["'](\.[^"']+)["']/g)) {
      const parts = [...dir]
      for (const seg of m[1].split("/")) {
        if (seg === ".") continue
        else if (seg === "..") parts.pop()
        else parts.push(seg)
      }
      queue.push(parts.join("/"))
    }
  }
  assert.ok(seen.size > 1, "expected the CLI to import at least one local module")

  // The trees the CLI reads at run time, which no import mentions.
  for (const rel of ["registry.json", "ui/button/button.jsx", "lib/cn.js", "styles/globals.css"]) {
    assert.ok(covered(rel), `${rel} must be packed — the CLI reads it from the kit`)
  }
})

// ── update hardening ────────────────────────────────────────────────

let kitCount = 0

/**
 * A throwaway kit: a copy of the CLI beside a hand-written ui/ tree, a registry
 * and a git history, so a test can publish a new version, rename or drop a file
 * and run the CLI against it. `publish` commits and tags each release.
 */
function makeKit(version, components, { deprecated = {}, repo } = {}) {
  const root = join(scratch, `kit-${++kitCount}`)
  mkdirSync(root, { recursive: true })
  for (const d of ["bin", "scripts", "styles"]) cpSync(join(repoRoot, d), join(root, d), { recursive: true })
  mkdirSync(join(root, "lib"), { recursive: true })
  symlinkSync(join(repoRoot, "node_modules"), join(root, "node_modules"))
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8" })
    assert.equal(r.status, 0, r.stderr)
  }
  git("init", "-q")
  git("config", "user.email", "kit@example.com")
  git("config", "user.name", "kit")
  git("config", "commit.gpgsign", "false")
  git("config", "tag.gpgsign", "false")

  const kit = {
    root,
    bin: join(root, "bin", "van.mjs"),
    van: (dir, ...args) => spawnVan(kit.bin, dir, args),
    /** Replace the whole ui/ tree and registry with `next`, add `opts.lib`'s files to lib/, then commit and tag. */
    publish(nextVersion, next, opts = {}) {
      rmSync(join(root, "ui"), { recursive: true, force: true })
      for (const [file, text] of Object.entries(opts.lib ?? {})) writeFileSync(join(root, "lib", file), text)
      const entries = {}
      for (const [slug, files] of Object.entries(next)) {
        for (const [rel, text] of Object.entries(files)) {
          mkdirSync(join(root, "ui", slug), { recursive: true })
          writeFileSync(join(root, "ui", slug, rel), text)
        }
        entries[slug] = {
          type: "ui",
          files: Object.keys(files).sort(),
          requires: deriveRequires(join(root, "ui", slug)),
          lib: deriveLibs(join(root, "ui", slug)),
          ...(opts.deprecated?.[slug] && { deprecated: opts.deprecated[slug] }),
        }
      }
      writeFileSync(join(root, "package.json"), JSON.stringify({ name: "kit", version: nextVersion }) + "\n")
      writeFileSync(
        join(root, "registry.json"),
        JSON.stringify(
          {
            kitVersion: nextVersion,
            source: repo ? `github:${repo}@v${nextVersion}` : `kit@v${nextVersion}`,
            components: entries,
            lib: Object.fromEntries(readdirSync(join(root, "lib")).map((file) => [file, deriveLibDeps(join(root, "lib", file))])),
          },
          null,
          2,
        ) + "\n",
      )
      git("add", "-A")
      git("commit", "-q", "-m", `v${nextVersion}`)
      git("tag", `v${nextVersion}`)
    },
  }
  kit.publish(version, components, { deprecated })
  return kit
}

/** Run the kit's CLI under a file-size limit, which stops a larger write partway with EFBIG, the way a kill or a full disk cuts it off. */
function vanCutOff(kit, dir, ...args) {
  const r = spawnSync("sh", ["-c", 'trap "" XFSZ; ulimit -f 64 && exec "$@"', "sh", process.execPath, "--require", FETCH_STUB, kit.bin, ...args, "--cwd", dir], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  })
  return { code: r.status, all: r.stdout + r.stderr }
}

const lines = (n, tag = "line") => Array.from({ length: n }, (_, i) => `${tag} ${i + 1}\n`).join("")

test("update survives a recorded file the kit no longer ships", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "widget.css": "a\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  // The sidecar remembers a file the kit has since dropped; the consumer deleted it.
  const sidecar = join(dir, "ui/widget/.van.json")
  const rec = JSON.parse(readFileSync(sidecar, "utf8"))
  rec.files["ghost.css"] = hashBytes(Buffer.from("gone\n"))
  writeFileSync(sidecar, JSON.stringify(rec, null, 2) + "\n")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n", "widget.css": "a\n" } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.all, /ENOENT|\n\s+at /, "raw error leaked")
  assert.equal(readFileSync(join(dir, "ui/widget/widget.jsx"), "utf8"), "b\n", "other files were not updated")
  assert.ok(!("ghost.css" in readManifest(join(dir, "ui/widget")).files), "the dropped file is still recorded")
  assert.equal(kit.van(dir, "diff").code, 0, "diff still reports the dropped file")
})

test("update deletes an unedited file the kit removed, and says so", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "old.css": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n" } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /old\.css.*removed upstream, deleted/)
  assert.ok(!existsSync(join(dir, "ui/widget/old.css")), "unedited file survived")
  assert.ok(!("old.css" in readManifest(join(dir, "ui/widget")).files), "sidecar still records the deleted file")
  assert.equal(readFileSync(join(dir, "ui/widget/widget.jsx"), "utf8"), "b\n")
})

test("update keeps an edited file the kit removed, and reports it", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "old.css": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  appendFileSync(join(dir, "ui/widget/old.css"), "/* mine */\n")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n" } })

  const diff = kit.van(dir, "diff")
  assert.match(diff.out, /old\.css — removed upstream; your edited copy is kept/)

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /old\.css.*removed upstream; your edited copy is kept/)
  assert.match(readFileSync(join(dir, "ui/widget/old.css"), "utf8"), /mine/, "edit was deleted")
})

test("update past files you deleted closes on the count, after what it did update", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n", "b.jsx": "b\n", "c.jsx": "c\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  for (const rel of ["b.jsx", "c.jsx"]) rmSync(join(dir, "ui/widget", rel))

  const idle = kit.van(dir, "update")
  assert.equal(idle.code, 0, idle.all)
  assert.equal(lastLine(idle.out), "2 files skipped — `van diff` to see them")
  assert.doesNotMatch(idle.out, /up to date/)

  kit.publish("0.2.0", { widget: { "a.jsx": "a2\n", "b.jsx": "b\n", "c.jsx": "c\n" } })
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /✓ 1 file updated\n2 files skipped/)
  assert.equal(readFileSync(join(dir, "ui/widget/a.jsx"), "utf8"), "a2\n")
  assert.ok(!existsSync(join(dir, "ui/widget/b.jsx")), "a file you deleted came back")
  assert.equal(kit.van(dir, "diff").code, 1)
})

test("update counts no file the kit removed as skipped", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "gone.css": "a\n", "mine.css": "a\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  rmSync(join(dir, "ui/widget/gone.css"))
  appendFileSync(join(dir, "ui/widget/mine.css"), "/* mine */\n")
  kit.publish("0.2.0", { widget: { "widget.jsx": "a\n" } })
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /gone\.css removed upstream, record cleared/)
  assert.match(r.out, /mine\.css removed upstream; your edited copy is kept/)
  assert.doesNotMatch(r.out, /skipped/)
})

test("update --dry-run deletes nothing the kit removed", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "old.css": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n" } })

  const r = kit.van(dir, "update", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /old\.css.*removed upstream, deleted/)
  assert.ok(existsSync(join(dir, "ui/widget/old.css")), "--dry-run deleted a file")
})

test("a file renamed in the kit round-trips through update without a crash", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "old.css": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n", "new.css": "a\n" } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.all, /ENOENT|\n\s+at /)
  assert.ok(!existsSync(join(dir, "ui/widget/old.css")), "the old name survived")
  assert.equal(readFileSync(join(dir, "ui/widget/new.css"), "utf8"), "a\n", "the new name was not installed")
  assert.equal(kit.van(dir, "diff").code, 0, "diff still reports drift after the rename")
  assert.equal(kit.van(dir, "update").code, 0, "a second update is not clean")
})

test("update reports a file that fails to write and still updates other components", (dir) => {
  // Needs a non-root user: root writes through a read-only file, and the test fails rather than passing unproven.
  const kit = makeKit("0.1.0", { gadget: { "gadget.jsx": "a\n" }, widget: { "widget.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "gadget", "widget")
  kit.publish("0.2.0", { gadget: { "gadget.jsx": "b\n" }, widget: { "widget.jsx": "b\n" } })

  chmodSync(join(dir, "ui/gadget/gadget.jsx"), 0o444)
  try {
    const r = kit.van(dir, "update")
    assert.equal(r.code, 1, r.all)
    assert.match(r.all, /gadget\.jsx.*failed/)
    assert.match(r.all, /1 file failed/)
    assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
    assert.equal(readFileSync(join(dir, "ui/widget/widget.jsx"), "utf8"), "b\n", "the other component was not updated")
  } finally {
    chmodSync(join(dir, "ui/gadget/gadget.jsx"), 0o644)
  }
})

test("an update cut off mid-write leaves the old file whole", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b".repeat(1 << 20) } })

  const r = vanCutOff(kit, dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /w\.jsx.*failed/)
  assert.equal(readFileSync(join(dir, "ui/widget/w.jsx"), "utf8"), "a\n", "the interrupted write truncated the file")
  assert.deepEqual(readdirSync(join(dir, "ui/widget")).sort(), [".van.json", "w.jsx"], "the temp file was left behind")

  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(readFileSync(join(dir, "ui/widget/w.jsx"), "utf8").length, 1 << 20)
})

test("update keeps a file's mode", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b\n" } })

  const file = join(dir, "ui/widget/w.jsx")
  chmodSync(file, 0o600)
  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(readFileSync(file, "utf8"), "b\n")
  assert.equal(statSync(file).mode & 0o777, 0o600)
})

test("update writes through a symlinked file and keeps the link", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b\n" } })

  const file = join(dir, "ui/widget/w.jsx")
  const shared = join(dir, "shared-w.jsx")
  renameSync(file, shared)
  symlinkSync(shared, file)
  assert.equal(kit.van(dir, "update").code, 0)
  assert.ok(lstatSync(file).isSymbolicLink(), "the link was replaced by a file")
  assert.equal(readFileSync(shared, "utf8"), "b\n")
})

test("add writes through a dangling symlinked file and keeps the link", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  mkdirSync(join(dir, "ui/widget"), { recursive: true })
  const file = join(dir, "ui/widget/w.jsx")
  const shared = join(dir, "shared-w.jsx")
  symlinkSync(shared, file)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  assert.ok(lstatSync(file).isSymbolicLink(), "the link was replaced by a file")
  assert.equal(readFileSync(shared, "utf8"), "a\n")
})

test("add writes through a chained dangling symlink and keeps every link", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  mkdirSync(join(dir, "ui/widget"), { recursive: true })
  const file = join(dir, "ui/widget/w.jsx")
  const hop = join(dir, "hop-w.jsx")
  const shared = join(dir, "shared-w.jsx")
  symlinkSync(shared, hop)
  symlinkSync(hop, file)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  assert.ok(lstatSync(hop).isSymbolicLink(), "the inner link was replaced by a file")
  assert.equal(readFileSync(shared, "utf8"), "a\n")
})

test("update writes a writable file in a read-only directory", (dir) => {
  if (process.getuid?.() === 0) assert.fail("needs a non-root user: root creates files in a read-only directory")
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b\n" } })
  const comp = join(dir, "ui/widget")
  chmodSync(comp, 0o555)
  try {
    const r = kit.van(dir, "update")
    assert.equal(readFileSync(join(comp, "w.jsx"), "utf8"), "b\n", r.all)
  } finally {
    chmodSync(comp, 0o755)
  }
})

test("update writes in place when the directory refuses the rename", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b\n" } })

  // A sticky directory refuses to rename over another user's file with EPERM; one user cannot set that up, so the preload has rename answer as the kernel would.
  const sticky = join(dir, "sticky.cjs")
  writeFileSync(
    sticky,
    `const fs = require("node:fs")
fs.renameSync = () => { throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" }) }
require("node:module").syncBuiltinESMExports()
`,
  )
  const r = spawnSync(process.execPath, ["--require", FETCH_STUB, "--require", sticky, kit.bin, "update", "--cwd", dir], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(readFileSync(join(dir, "ui/widget/w.jsx"), "utf8"), "b\n")
  assert.deepEqual(readdirSync(join(dir, "ui/widget")).sort(), [".van.json", "w.jsx"], "the temp file was left behind")
})

test("diff and update report an installed component the kit dropped", (dir) => {
  project(dir)
  van(dir, "add", "badge")
  mkdirSync(join(dir, "ui/old-thing"), { recursive: true })
  writeFileSync(join(dir, "ui/old-thing/old-thing.jsx"), "x\n")
  writeFileSync(join(dir, "ui/old-thing/.van.json"), JSON.stringify({ name: "old-thing", kitVersion: "0.0.1", files: {} }) + "\n")
  // The consumer's own directory has no sidecar, so it is not vanillin's to report.
  mkdirSync(join(dir, "ui/mine"), { recursive: true })

  const d = van(dir, "diff")
  assert.equal(d.code, 1, d.all)
  assert.match(d.out, /old-thing\n\s+! no longer in the kit/)
  assert.doesNotMatch(d.out, /✓/, "diff claimed a match")
  assert.doesNotMatch(d.out, /mine/)

  const u = van(dir, "update")
  assert.match(u.out, /old-thing\n\s+! no longer in the kit/)
  assert.doesNotMatch(u.out, /mine/)
})

test("a git failure during a merge is an error, not a conflict", () => {
  const binary = Buffer.from([0, 1, 2, 3])
  assert.throws(() => mergeFile(binary, binary, Buffer.from([0, 9, 9])), /git merge-file failed/)
})

test("diff reports new and removed kit files before update acts on them", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n", "old.css": "a\n", "gone.css": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  rmSync(join(dir, "ui/widget/gone.css"))
  kit.publish("0.2.0", { widget: { "widget.jsx": "a\n", "new.css": "a\n" } })

  const r = kit.van(dir, "diff")
  assert.equal(r.code, 1, r.all)
  assert.match(r.out, /new\.css — new upstream file/)
  assert.match(r.out, /old\.css — removed upstream — run `van update` to delete it/)
  assert.match(r.out, /gone\.css — removed upstream, already deleted locally/)
})

test("update leaves a hand-copied component without a sidecar alone when the kit adds a file", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  rmSync(join(dir, "ui/widget/.van.json"))
  kit.publish("0.2.0", { widget: { "widget.jsx": "a\n", "new.css": "a\n" } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(!existsSync(join(dir, "ui/widget/new.css")), "installed into an untracked copy")
  assert.ok(!existsSync(join(dir, "ui/widget/.van.json")), "invented a sidecar")
})

test("update never acts on a sidecar key that leaves the component directory", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  const victim = join(dir, "victim.txt")
  writeFileSync(victim, "keep\n")
  const sidecar = join(dir, "ui/widget/.van.json")
  const rec = JSON.parse(readFileSync(sidecar, "utf8"))
  rec.files["../../victim.txt"] = hashFile(victim)
  writeFileSync(sidecar, JSON.stringify(rec, null, 2) + "\n")
  kit.publish("0.2.0", { widget: { "widget.jsx": "b\n" } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(victim, "utf8"), "keep\n", "a file outside the component was deleted")
})

test("a file settled while a sibling is stuck still finds its base later", (dir) => {
  const { kit, base, first, second } = divergedKit(dir, { editSecond: false })
  const v2 = base.replace("line 1\n", "kit 1\n")
  kit.publish("0.2.0", { widget: { "a.jsx": v2, "b.jsx": v2 } })
  assert.equal(kit.van(dir, "update").code, 1) // a.jsx conflicts and keeps its .orig; b.jsx merges
  // v0.3.0 changes both again. a.jsx is still in conflict, so kitVersion stays at v0.2.0
  // or earlier while b.jsx's record moves to v0.3.0's bytes.
  const v3 = v2.replace("line 5\n", "kit 5\n")
  kit.publish("0.3.0", { widget: { "a.jsx": v3, "b.jsx": v3 } })
  assert.equal(kit.van(dir, "update").code, 1)
  assert.match(readFileSync(second, "utf8"), /kit 5/)
  // v0.4.0 reverts b.jsx's v0.3.0 line; the right base is v0.3.0, not the sidecar's version.
  kit.publish("0.4.0", { widget: { "a.jsx": v3, "b.jsx": v2 } })

  kit.van(dir, "update")
  const text = readFileSync(second, "utf8")
  assert.doesNotMatch(text, /kit 5/, "the kit's revert was lost")
  assert.match(text, /mine 10/)
  assert.match(readFileSync(first, "utf8"), /<<<<<<</)
})

test("a release that lands during an unresolved conflict leaves .orig and the markers alone", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  const mine = readFileSync(first, "utf8")
  const v2 = base.replace("line 1\n", "kit 1\n")
  kit.publish("0.2.0", { widget: { "a.jsx": v2, "b.jsx": base } })
  kit.van(dir, "update")
  const marked = readFileSync(first, "utf8")
  kit.publish("0.3.0", { widget: { "a.jsx": v2.replace("line 9\n", "kit 9\n"), "b.jsx": base } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /a\.jsx.*unresolved conflict — resolve it, then delete a\.jsx\.orig/)
  assert.equal(readFileSync(`${first}.orig`, "utf8"), mine, ".orig was overwritten")
  assert.equal(readFileSync(first, "utf8"), marked, "markers were merged again")
})

test("update --overwrite replaces a file left in conflict and keeps the backup", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  const mine = readFileSync(first, "utf8")
  const v2 = base.replace("line 1\n", "kit 1\n")
  kit.publish("0.2.0", { widget: { "a.jsx": v2, "b.jsx": base } })
  assert.equal(kit.van(dir, "update").code, 1)

  const r = kit.van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(first, "utf8"), v2)
  assert.equal(readFileSync(`${first}.orig`, "utf8"), mine, "the backup of the edit was lost")
})

test("a merge never writes over an .orig that is already there", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  const mine = readFileSync(first, "utf8")
  writeFileSync(`${first}.orig`, "a mergetool backup\n")
  kit.publish("0.2.0", { widget: { "a.jsx": base.replace("line 1\n", "kit 1\n"), "b.jsx": base } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.out, /yours saved as a\.jsx\.orig\.1/)
  assert.equal(readFileSync(`${first}.orig`, "utf8"), "a mergetool backup\n")
  assert.equal(readFileSync(`${first}.orig.1`, "utf8"), mine)

  const again = kit.van(dir, "update")
  assert.match(again.all, /unresolved conflict — resolve it, then delete a\.jsx\.orig\.1/, "named the other tool's backup")
  const over = kit.van(dir, "update", "--overwrite")
  assert.match(over.out, /yours is in a\.jsx\.orig\.1/)
})

test("diff does not call lib/ a dropped component when it sits inside ui/", (dir) => {
  project(dir)
  van(dir, "add", "dialog")
  renameSync(join(dir, "lib"), join(dir, "ui/lib"))
  setKey(join(dir, "van.config.json"), "paths", { lib: "ui/lib" })
  assert.ok(existsSync(join(dir, "ui/lib/.van.json")), "fixture: lib has a sidecar inside ui/")
  const r = van(dir, "diff")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.all, /no longer in the kit/)
})

test("kitVersion holds while a file is unsettled, and moves once a rerun settles it", (dir) => {
  if (process.getuid?.() === 0) assert.fail("needs a non-root user: root writes through a read-only file")
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n", "b.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "a.jsx": "b\n", "b.jsx": "b\n" } })

  const a = join(dir, "ui/widget/a.jsx")
  chmodSync(a, 0o444)
  try {
    assert.equal(kit.van(dir, "update").code, 1)
    const held = readManifest(join(dir, "ui/widget"))
    assert.equal(held.kitVersion, "0.1.0", "kitVersion moved with a file still unwritten")
    assert.equal(held.files["b.jsx"], hashBytes(Buffer.from("b\n")), "the sibling's hash did not advance")
  } finally {
    chmodSync(a, 0o644)
  }
  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(readManifest(join(dir, "ui/widget")).kitVersion, "0.2.0")
  assert.equal(readFileSync(a, "utf8"), "b\n")
})

test("update reports a sidecar it cannot write, after the files are written", (dir) => {
  if (process.getuid?.() === 0) assert.fail("needs a non-root user: root writes through a read-only file")
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "w.jsx": "b\n" } })

  const sidecar = join(dir, "ui/widget/.van.json")
  chmodSync(sidecar, 0o444)
  try {
    const r = kit.van(dir, "update")
    assert.equal(r.code, 1, r.all)
    assert.match(r.all, /\.van\.json.*failed/)
    assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
    assert.equal(readFileSync(join(dir, "ui/widget/w.jsx"), "utf8"), "b\n")
  } finally {
    chmodSync(sidecar, 0o644)
  }
})

test("an .orig van did not write does not make an edited file a conflict", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  writeFileSync(join(dir, "ui/widget/w.jsx"), "mine\n")
  writeFileSync(join(dir, "ui/widget/w.jsx.orig"), "a mergetool backup\n")

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.all, /unresolved conflict/)
})

test("a sibling's numbered backup does not make a file a conflict", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n", "b.jsx": "b\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  writeFileSync(join(dir, "ui/widget/a.jsx"), "<<<<<<< a heading in my own notes\n")
  writeFileSync(join(dir, "ui/widget/b.jsx.orig.1"), "a backup of b\n")

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.all, /unresolved conflict/)
})

test("resolving a conflict and deleting .orig leaves the resolved file alone", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  kit.publish("0.2.0", { widget: { "a.jsx": base.replace("line 1\n", "kit 1\n"), "b.jsx": base } })
  assert.equal(kit.van(dir, "update").code, 1)
  const resolved = base.replace("line 1\n", "mine 1 resolved\n")
  writeFileSync(first, resolved)
  rmSync(`${first}.orig`)

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(first, "utf8"), resolved, "the resolved file was merged again")
  assert.ok(!existsSync(`${first}.orig`))
})

test("a merge still finds its base after rsc was switched on", (dir) => {
  const body = (mark) => lines(10).replace("line 5\n", "useThing()\n").replace("line 1\n", mark)
  const kit = makeKit("0.1.0", { widget: { "w.jsx": body("line 1\n") } })
  project(dir)
  kit.van(dir, "add", "widget")
  const local = join(dir, "ui/widget/w.jsx")
  writeFileSync(local, readFileSync(local, "utf8").replace("line 3\n", "mine 3\n"))
  writeFileSync(join(dir, "van.config.json"), JSON.stringify({ rsc: true }) + "\n")
  kit.publish("0.2.0", { widget: { "w.jsx": body("line 1\n").replace("line 10\n", "kit 10\n") } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  const text = readFileSync(local, "utf8")
  assert.match(text, /mine 3/)
  assert.match(text, /kit 10/)
  assert.match(text, /^"use client"/, "the directive was dropped by merging against the wrong base form")
})

test("a recorded hash that matches no release is refused as no base", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": lines(10) } })
  project(dir)
  kit.van(dir, "add", "widget")
  const local = join(dir, "ui/widget/w.jsx")
  writeFileSync(local, lines(10).replace("line 3\n", "mine 3\n"))
  recordHash(dir, "ui/widget", "w.jsx", "sha256-matches-no-release")
  kit.publish("0.2.0", { widget: { "w.jsx": lines(10).replace("line 10\n", "kit 10\n") } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /w\.jsx.*no base matching the record/)
  assert.doesNotMatch(readFileSync(local, "utf8"), /kit 10/, "merged against a base that does not match")
})

// ── update: new dependencies and records ────────────────────────────

const imports = (...slugs) => slugs.map((slug) => `import {} from "../${slug}/${slug}.jsx"\n`).join("")
const recordedRequires = (dir, slug) => readManifest(join(dir, "ui", slug)).requires

/** button installed from 0.1.0; 0.2.0's imports badge, which imports icon, which imports lib/cn.js. */
function newDependency(dir, icon = "icon\n") {
  const kit = makeKit("0.1.0", { button: { "button.jsx": "a\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "button").code, 0)
  const next = {
    badge: { "badge.css": "a\n", "badge.jsx": imports("icon") },
    button: { "button.jsx": imports("badge") },
    icon: { "icon.css": "a\n", "icon.jsx": `import { x } from "../../lib/cn.js"\n${icon}` },
  }
  kit.publish("0.2.0", next, { lib: { "cn.js": 'export { x } from "./x.js"\n', "x.js": "export const x = 1\n" } })
  return { kit, next }
}

test("update installs a newly required component with its own dependencies and lib files", (dir) => {
  const { kit, next } = newDependency(dir)

  const diff = kit.van(dir, "diff", "button")
  assert.equal(diff.code, 1, diff.all)
  assert.match(diff.out, /ui\/badge — missing, newly required/)
  assert.match(diff.out, /1 component missing/)

  const dry = kit.van(dir, "update", "--dry-run")
  assert.equal(dry.code, 0, dry.all)
  for (const file of ["badge/badge.css", "badge/badge.jsx", "icon/icon.jsx"]) assert.match(dry.out, new RegExp(`\\+ ui/${file} new`))
  assert.match(dry.out, /\+ lib\/x\.js new/)
  assert.deepEqual(readdirSync(join(dir, "ui")), ["button"], "--dry-run installed a component")
  assert.ok(!existsSync(join(dir, "lib/cn.js")), "--dry-run wrote a lib file")
  assert.deepEqual(recordedRequires(dir, "button"), [], "--dry-run moved the record")

  const r = kit.van(dir, "update", "button")
  assert.equal(r.code, 0, r.all)
  for (const [slug, files] of Object.entries(next)) {
    const record = readManifest(join(dir, "ui", slug))
    assert.equal(record.kitVersion, "0.2.0")
    for (const [rel, text] of Object.entries(files)) {
      assert.equal(readFileSync(join(dir, "ui", slug, rel), "utf8"), text)
      assert.equal(record.files[rel], hashBytes(Buffer.from(text)), `${slug}/${rel} is not recorded as written`)
    }
  }
  assert.deepEqual(recordedRequires(dir, "button"), ["badge"])
  assert.deepEqual(recordedRequires(dir, "badge"), ["icon"])
  for (const file of ["cn.js", "x.js"]) assert.ok(existsSync(join(dir, "lib", file)), `lib/${file} did not arrive with icon`)
  assert.deepEqual(readdirSync(join(dir, "ui")).sort(), ["badge", "button", "icon"])
  const after = kit.van(dir, "diff")
  assert.equal(after.code, 0, after.all)
  assert.match(kit.van(dir, "update").out, /up to date/)
})

test("a named rerun still reaches a new dependency's conflicting lib file", (dir) => {
  const { kit } = newDependency(dir)
  mkdirSync(join(dir, "lib"), { recursive: true })
  writeFileSync(join(dir, "lib/cn.js"), "mine\n")

  const first = kit.van(dir, "update", "button")
  assert.equal(first.code, 1, first.all)
  assert.match(first.all, /lib\/cn\.js .*use --overwrite/)

  const again = kit.van(dir, "update", "button", "--overwrite")
  assert.equal(readFileSync(join(dir, "lib/cn.js"), "utf8"), 'export { x } from "./x.js"\n', again.all)
})

test("a named rerun writes a new dependency's lib file that failed the first time", (dir) => {
  const kit = makeKit("0.1.0", { button: { "button.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "button")
  kit.publish(
    "0.2.0",
    { badge: { "badge.jsx": `import { x } from "../../lib/cn.js"\n` }, button: { "button.jsx": imports("badge") } },
    { lib: { "cn.js": "x".repeat(1 << 20) } },
  )
  assert.equal(vanCutOff(kit, dir, "update", "button").code, 1)

  const diff = kit.van(dir, "diff", "button")
  assert.equal(diff.code, 1, diff.all)
  assert.match(diff.out, /lib\/cn\.js — missing/)
  const rerun = kit.van(dir, "update", "button")
  assert.ok(existsSync(join(dir, "lib/cn.js")), rerun.all)
})

test("a dependency two components newly require is installed once", (dir) => {
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": "a\n" }, button: { "button.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "alert", "button")
  kit.publish("0.2.0", { alert: { "alert.jsx": imports("badge") }, badge: { "badge.jsx": "a\n" }, button: { "button.jsx": imports("badge") } })

  assert.match(kit.van(dir, "diff").out, /1 component missing/)
  const dry = kit.van(dir, "update", "--dry-run")
  assert.equal(dry.out.match(/ui\/badge\/badge\.jsx new/g).length, 1, dry.out)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /3 files updated/)
})

test("a dependency the consumer deleted stays deleted through an update", (dir) => {
  const kit = makeKit("0.1.0", { badge: { "badge.jsx": "a\n" }, button: { "button.jsx": imports("badge") } })
  project(dir)
  kit.van(dir, "add", "button")
  rmSync(join(dir, "ui/badge"), { recursive: true })
  kit.publish("0.2.0", { badge: { "badge.jsx": "b\n" }, button: { "button.jsx": imports("badge") + "b\n" } })

  assert.doesNotMatch(kit.van(dir, "diff").out, /badge/)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), /b\n$/, "button was not updated")
  assert.ok(!existsSync(join(dir, "ui/badge")), "the deleted dependency came back")
})

test("a dependency that fails partway leaves no folder and holds back what needs it, and a rerun installs it", (dir) => {
  const { kit } = newDependency(dir, "i".repeat(1 << 20))

  const r = vanCutOff(kit, dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /ui\/icon failed/)
  assert.match(r.all, /ui\/button skipped/)
  assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
  assert.deepEqual(readdirSync(join(dir, "ui")), ["button"], "a half-written folder was left behind")
  assert.equal(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), "a\n", "button now imports a component that is not there")
  assert.deepEqual(recordedRequires(dir, "button"), [])

  const rerun = kit.van(dir, "update")
  assert.equal(rerun.code, 0, rerun.all)
  assert.equal(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), imports("badge"))
  assert.equal(kit.van(dir, "diff").code, 0)
})

test("a dependency that fails holds back only the component that needs it", (dir) => {
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": "a\n" }, button: { "button.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "alert", "button")
  kit.publish("0.2.0", { alert: { "alert.jsx": imports("badge") }, badge: { "badge.jsx": "b".repeat(1 << 20) }, button: { "button.jsx": "b\n" } })

  const r = vanCutOff(kit, dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /1 file failed/)
  assert.equal(readFileSync(join(dir, "ui/alert/alert.jsx"), "utf8"), "a\n")
  assert.equal(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), "b\n", "button was held back too")
})

test("a dangling link where a dependency belongs is kept, and the install fails by name", (dir) => {
  const { kit } = newDependency(dir)
  const link = join(dir, "ui/badge")
  symlinkSync(join(dir, "not-checked-out"), link)

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /ui\/badge failed/)
  assert.ok(lstatSync(link).isSymbolicLink(), "the link was replaced by a folder")
  assert.equal(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), "a\n")
  assert.deepEqual(readdirSync(join(dir, "ui")).sort(), ["badge", "button", "icon"], "a temp folder was left behind")
})

test("a temp folder left by a killed update is not taken for a component", (dir) => {
  const { kit } = newDependency(dir)
  const left = join(dir, "ui/.badge.1.tmp")
  mkdirSync(left)
  writeFileSync(join(left, ".van.json"), JSON.stringify({ name: "badge", files: {} }) + "\n")

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "ui/badge/badge.jsx")))
  const diff = kit.van(dir, "diff")
  assert.equal(diff.code, 0, diff.all)
})

test("a newly required component gets its use client directive under rsc", (dir) => {
  const kit = makeKit("0.1.0", { button: { "button.jsx": "a\n" } })
  project(dir, { rsc: true })
  kit.van(dir, "add", "button")
  kit.publish("0.2.0", { badge: { "badge.jsx": "useThing()\n" }, button: { "button.jsx": imports("badge") } })

  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(readFileSync(join(dir, "ui/badge/badge.jsx"), "utf8"), '"use client"\n\nuseThing()\n')
  const diff = kit.van(dir, "diff")
  assert.equal(diff.code, 0, diff.all)
})

test("a folder of the consumer's own is never replaced by a newly required component", (dir) => {
  for (const kind of ["folder", "link"]) {
    const at = join(dir, kind)
    mkdirSync(at)
    const { kit } = newDependency(at)
    const own = kind === "folder" ? join(at, "ui/badge") : join(at, "shared-badge")
    mkdirSync(own)
    writeFileSync(join(own, "badge.jsx"), "mine\n")
    if (kind === "link") symlinkSync(own, join(at, "ui/badge"))

    assert.doesNotMatch(kit.van(at, "diff").out, /missing, newly required/, kind)
    const r = kit.van(at, "update")
    assert.equal(r.code, 0, r.all)
    assert.deepEqual(readdirSync(own), ["badge.jsx"], `${kind}: files were added`)
    assert.equal(readFileSync(join(own, "badge.jsx"), "utf8"), "mine\n", `${kind}: the consumer's file was replaced`)
    assert.ok(!existsSync(join(at, "ui/icon")), `${kind}: installed a dependency of the consumer's own component`)
    assert.deepEqual(recordedRequires(at, "button"), ["badge"])
  }
})

test("a plain file where a dependency belongs does not crash diff or update", (dir) => {
  const badge = { "badge.jsx": "a\n" }
  const kit = makeKit("0.1.0", { badge, button: { "button.jsx": imports("badge") } })
  project(dir)
  assert.equal(kit.van(dir, "add", "button").code, 0)
  rmSync(join(dir, "ui/badge"), { recursive: true })
  // Git checks out a linked folder as this under core.symlinks=false.
  writeFileSync(join(dir, "ui/badge"), "../shared-badge")

  const diff = kit.van(dir, "diff")
  assert.doesNotMatch(diff.all, /ENOTDIR/)
  assert.equal(diff.code, 0, diff.all)

  kit.publish("0.2.0", { badge, button: { "button.jsx": imports("badge") + "b\n" } })
  const r = kit.van(dir, "update")
  assert.doesNotMatch(r.all, /ENOTDIR/)
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), /b\n$/)
})

test("add refuses a plain file where a dependency belongs before writing anything", (dir) => {
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": imports("badge") }, badge: { "badge.jsx": "a\n" } })
  project(dir)
  mkdirSync(join(dir, "ui"))
  writeFileSync(join(dir, "ui/badge"), "../shared-badge")

  const r = kit.van(dir, "add", "alert")
  assert.equal(r.code, 1, r.all)
  assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
  assert.ok(!existsSync(join(dir, "ui/alert")), "alert was written before the refusal")
  assert.equal(readFileSync(join(dir, "ui/badge"), "utf8"), "../shared-badge")
})

test("a link that loops in ui/ does not stop a run", (dir) => {
  const kit = makeKit("0.1.0", { badge: { "badge.jsx": "a\n" }, button: { "button.jsx": imports("badge") } })
  project(dir)
  assert.equal(kit.van(dir, "add", "button").code, 0)
  rmSync(join(dir, "ui/badge"), { recursive: true })
  for (const name of ["loop", "badge"]) symlinkSync(name, join(dir, "ui", name))

  for (const args of [["diff"], ["update"], ["list"]]) {
    const r = kit.van(dir, ...args)
    assert.doesNotMatch(r.all, /ELOOP|\n\s+at /, args.join(" "))
    assert.equal(r.code, 0, `${args.join(" ")}: ${r.all}`)
  }
})

test("a component with no sidecar triggers no installs", (dir) => {
  const { kit } = newDependency(dir)
  rmSync(join(dir, "ui/button/.van.json"))

  assert.doesNotMatch(kit.van(dir, "diff").out, /missing, newly required/)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.deepEqual(readdirSync(join(dir, "ui")), ["button"])
  assert.deepEqual(readdirSync(join(dir, "ui/button")), ["button.jsx"], "invented a sidecar")
})

test("update with a name installs that component's new dependencies only", (dir) => {
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": "a\n" }, button: { "button.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "alert", "button")
  kit.publish("0.2.0", {
    alert: { "alert.jsx": imports("icon") },
    badge: { "badge.jsx": "a\n" },
    button: { "button.jsx": imports("badge") },
    icon: { "icon.jsx": "a\n" },
  })

  assert.equal(kit.van(dir, "update", "button").code, 0)
  assert.deepEqual(readdirSync(join(dir, "ui")).sort(), ["alert", "badge", "button"])
})

test("a sidecar with no requires gets its missing dependency once, then records it", (dir) => {
  const kit = makeKit("0.1.0", { badge: { "badge.jsx": "a\n" }, button: { "button.jsx": imports("badge") } })
  project(dir)
  kit.van(dir, "add", "button")
  const badge = join(dir, "ui/badge")
  rmSync(badge, { recursive: true })
  setKey(join(dir, "ui/button/.van.json"), "requires", undefined)

  const diff = kit.van(dir, "diff")
  assert.equal(diff.code, 1, "every file matches, but a component is missing")
  assert.match(diff.out, /^1 component missing$/m)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(badge, "badge.jsx")), "the missing dependency was not installed")
  assert.deepEqual(recordedRequires(dir, "button"), ["badge"])

  rmSync(badge, { recursive: true })
  assert.equal(kit.van(dir, "update").code, 0)
  assert.ok(!existsSync(badge), "a dependency deleted after it was recorded came back")
})

test("requires holds while a file is unsettled, so its new dependency is still owed", (dir) => {
  const { kit } = newDependency(dir)
  writeFileSync(join(dir, "ui/button/button.jsx"), "mine\n")
  recordHash(dir, "ui/button", "button.jsx", "sha256-matches-no-release")

  assert.equal(kit.van(dir, "update").code, 1)
  assert.deepEqual(recordedRequires(dir, "button"), [], "requires moved with button.jsx still unmerged")
  rmSync(join(dir, "ui/badge"), { recursive: true })

  const r = kit.van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "ui/badge/badge.jsx")), "button imports a component that is not there")
  assert.deepEqual(recordedRequires(dir, "button"), ["badge"])
})

test("a record behind a file that already matches the kit is caught up without a word", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n", "b.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  const a = join(dir, "ui/widget/a.jsx")
  const c = join(dir, "ui/widget/c.jsx")
  const sidecar = join(dir, "ui/widget/.van.json")
  const b = join(dir, "ui/widget/b.jsx")
  writeFileSync(b, "mine\n")
  kit.publish("0.2.0", { widget: { "a.jsx": "b\n", "b.jsx": "a\n", "c.jsx": "b\n" } })
  // An update killed between a file and its sidecar leaves this.
  writeFileSync(a, "b\n")
  writeFileSync(c, "b\n")
  const before = readFileSync(sidecar, "utf8")

  assert.equal(kit.van(dir, "update", "--dry-run").code, 0)
  assert.equal(readFileSync(sidecar, "utf8"), before, "--dry-run wrote the sidecar")

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.doesNotMatch(r.out, /widget|updated/)
  assert.match(r.out, /up to date/)
  const { files } = readManifest(join(dir, "ui/widget"))
  assert.equal(files["a.jsx"], hashBytes(Buffer.from("b\n")))
  assert.equal(files["b.jsx"], hashBytes(Buffer.from("a\n")), "the consumer's edit was recorded as the kit's")

  kit.publish("0.3.0", { widget: { "a.jsx": "c\n", "b.jsx": "a\n", "c.jsx": "c\n" } })
  const next = kit.van(dir, "update")
  assert.equal(next.code, 0, next.all)
  assert.equal(readFileSync(a, "utf8"), "c\n")
  assert.equal(readFileSync(c, "utf8"), "c\n")
  assert.equal(readFileSync(b, "utf8"), "mine\n")
})

test("a lib file the registry does not list is an error", () => {
  const registry = { components: { widget: { requires: [], lib: ["ghost.js"] } }, lib: {} }
  assert.throws(() => resolveClosure(registry, ["widget"]), /unknown lib file "ghost\.js"/)
})

// ── update: the merge base in an install ────────────────────────────

/** The kit as npm or npx installs it: the same files at `at`, without `.git`. */
function npmInstall(kit, at) {
  cpSync(kit.root, at, { recursive: true, filter: (src) => basename(src) !== ".git" })
  assert.ok(!existsSync(join(at, ".git")), "the install carries the kit's git history")
  return join(at, "bin", "van.mjs")
}

/**
 * A consumer that edited line 3 of w.jsx as installed from v0.1.0 of a kit
 * published at github:acme/kit, after v0.2.0 changed line 10, with the kit
 * installed the way npm does it. `v1` is v0.1.0's copy: the merge base.
 */
function divergedInstall(dir, { config = {}, body = lines(10) } = {}) {
  const kit = makeKit("0.1.0", { widget: { "w.jsx": body } }, { repo: "acme/kit" })
  project(dir, config)
  kit.van(dir, "add", "widget")
  const local = join(dir, "ui/widget/w.jsx")
  writeFileSync(local, readFileSync(local, "utf8").replace("line 3\n", "mine 3\n"))
  kit.publish("0.2.0", { widget: { "w.jsx": body.replace("line 10\n", "kit 10\n") } })
  return {
    kit,
    local,
    v1: body,
    bin: npmInstall(kit, join(dir, "node_modules", "kit")),
    url: "https://raw.githubusercontent.com/acme/kit/v0.1.0/ui/widget/w.jsx",
  }
}

const NO_BASE = "diverged — no base matching the record"

test("a kit clone merges from its own history and never fetches", (dir) => {
  const { kit, local } = divergedInstall(dir)
  const stub = fetchStub(dir)

  const r = spawnVan(kit.bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /w\.jsx merged$/m)
  const text = readFileSync(local, "utf8")
  assert.match(text, /mine 3/)
  assert.match(text, /kit 10/)
  assert.deepEqual(stub.urls(), [], "fetched a base the kit's own history holds")
})

test("a kit clone merges a file copied from a commit no release tags", (dir) => {
  const { kit, local } = divergedInstall(dir)
  assert.equal(spawnSync("git", ["tag", "-d", "v0.1.0", "v0.2.0"], { cwd: kit.root }).status, 0)
  const stub = fetchStub(dir)

  const r = spawnVan(kit.bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /w\.jsx merged$/m)
  assert.equal(readFileSync(local, "utf8"), lines(10).replace("line 3\n", "mine 3\n").replace("line 10\n", "kit 10\n"))
  assert.deepEqual(stub.urls(), [], "fetched a base the kit's own history holds")
})

test("a kit clone merges a file copied from a branch it left, or a version a merge dropped", (dir) => {
  const body = lines(10)
  const histories = {
    "another-branch": (git, branch) => {
      git("branch", "-m", "dev")
      git("checkout", "-q", "-b", branch, "v0.0.9")
    },
    "dropped-by-a-merge": (git, branch) => {
      git("checkout", "-q", "--detach", "v0.0.9")
      git("commit", "-q", "--allow-empty", "-m", "side")
      git("merge", "-q", "-s", "ours", "--no-edit", branch)
      git("checkout", "-q", "-B", branch)
    },
  }
  for (const [name, rearrange] of Object.entries(histories)) {
    const at = join(dir, name)
    mkdirSync(at)
    const kit = makeKit("0.0.9", { widget: { "w.jsx": body.replace("line 6\n", "older 6\n") } })
    const git = (...args) => {
      const r = spawnSync("git", args, { cwd: kit.root, encoding: "utf8" })
      assert.equal(r.status, 0, `${name}: git ${args.join(" ")}: ${r.stderr}`)
      return r.stdout.trim()
    }
    kit.publish("0.1.0", { widget: { "w.jsx": body } })
    project(at)
    kit.van(at, "add", "widget")
    const local = join(at, "ui/widget/w.jsx")
    writeFileSync(local, body.replace("line 3\n", "mine 3\n"))
    rearrange(git, git("branch", "--show-current"))
    kit.publish("0.2.0", { widget: { "w.jsx": body.replace("line 10\n", "kit 10\n") } })
    git("tag", "-d", "v0.0.9", "v0.1.0", "v0.2.0")

    const r = kit.van(at, "update")
    assert.equal(r.code, 0, `${name}: ${r.all}`)
    assert.equal(readFileSync(local, "utf8"), body.replace("line 3\n", "mine 3\n").replace("line 10\n", "kit 10\n"), name)
  }
})

test("an install without .git merges against the release fetched from its source's repo", (dir) => {
  const { bin, local, v1, url } = divergedInstall(dir)
  const stub = fetchStub(dir, [v1])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /w\.jsx merged$/m)
  const text = readFileSync(local, "utf8")
  assert.match(text, /mine 3/)
  assert.match(text, /kit 10/)
  assert.deepEqual(stub.urls(), [url])
})

test("a fetched base that does not hash to the record is never merged", (dir) => {
  const { bin, local, v1 } = divergedInstall(dir)
  const mine = readFileSync(local, "utf8")
  const stub = fetchStub(dir, [v1.replace("line 5\n", "tampered 5\n")])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 1, r.all)
  assert.ok(r.out.includes(`w.jsx ${NO_BASE} (GitHub v0.1.0: hash mismatch), use --overwrite`), r.out)
  assert.equal(readFileSync(local, "utf8"), mine, "the file changed with no base to merge against")
  assert.ok(!existsSync(`${local}.orig`))
})

test("offline, update retries once, then skips the file and names the cause", (dir) => {
  const { bin, local, url } = divergedInstall(dir)
  const mine = readFileSync(local, "utf8")
  const stub = fetchStub(dir, [null, null])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 1, r.all)
  assert.ok(
    r.out
      .split("\n")
      .includes(
        `  ! ui/widget/w.jsx ${NO_BASE} (GitHub v0.1.0: offline — getaddrinfo ENOTFOUND raw.githubusercontent.com), use --overwrite`,
      ),
    r.out,
  )
  assert.match(r.err, /1 conflict/)
  assert.equal(readFileSync(local, "utf8"), mine)
  assert.deepEqual(stub.urls(), [url, url])
})

test("a fetch that fails once is retried, and the retry's copy merges", (dir) => {
  const { bin, local, v1, url } = divergedInstall(dir)
  const stub = fetchStub(dir, [null, v1])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(local, "utf8"), /kit 10/)
  assert.deepEqual(stub.urls(), [url, url])
})

test("a server error is retried once, and the retry's copy merges", (dir) => {
  const { bin, local, v1, url } = divergedInstall(dir)
  const stub = fetchStub(dir, [503, v1])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(local, "utf8"), /kit 10/)
  assert.deepEqual(stub.urls(), [url, url])
})

test("a 404 is not retried, and the file is skipped with the status", (dir) => {
  const { bin, local, url } = divergedInstall(dir)
  const stub = fetchStub(dir, [404, "never asked for"])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 1, r.all)
  assert.ok(r.out.includes(`w.jsx ${NO_BASE} (GitHub v0.1.0: HTTP 404), use --overwrite`), r.out)
  assert.doesNotMatch(readFileSync(local, "utf8"), /kit 10/)
  assert.deepEqual(stub.urls(), [url])
})

test("a sidecar with a missing or non-GitHub source never reaches the network", (dir) => {
  for (const [name, source] of [["missing", undefined], ["foreign", "npm:kit@0.1.0"]]) {
    const consumer = join(dir, name)
    mkdirSync(consumer)
    const { bin, v1 } = divergedInstall(consumer)
    const sidecarPath = join(consumer, "ui/widget/.van.json")
    const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
    assert.equal(sidecar.source, "github:acme/kit@v0.1.0", "the fixture's source is not GitHub's to begin with")
    sidecar.source = source
    writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")
    const stub = fetchStub(consumer, [v1])

    const r = spawnVan(bin, consumer, ["update"], stub)
    assert.equal(r.code, 1, `${name}: ${r.all}`)
    assert.ok(r.out.includes(`w.jsx ${NO_BASE} (no GitHub source recorded), use --overwrite`), `${name}: ${r.out}`)
    assert.deepEqual(stub.urls(), [], `${name}: fetched without a GitHub source`)
  }
})

test("a fetched base takes the use client directive its record was hashed with", (dir) => {
  const body = lines(10).replace("line 5\n", "useThing()\n")
  const { bin, local, v1, url } = divergedInstall(dir, { config: { rsc: true }, body })
  assert.match(readFileSync(local, "utf8"), /^"use client"/, "the install did not get the directive")
  assert.doesNotMatch(v1, /use client/, "the release's copy already carries the directive")
  const stub = fetchStub(dir, [v1])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  const text = readFileSync(local, "utf8")
  assert.match(text, /^"use client"/)
  assert.match(text, /mine 3/)
  assert.match(text, /kit 10/)
  assert.deepEqual(stub.urls(), [url])
})

test("once a fetch fails past its retry, the rest of the run stops asking", (dir) => {
  const failures = [
    ["offline", null, "offline — getaddrinfo ENOTFOUND raw.githubusercontent.com"],
    ["timeout", { timeout: true }, "timed out after 10 s"],
    ["server-error", 503, "HTTP 503"],
    ["rate-limited", 429, "HTTP 429"],
  ]
  for (const [name, answer, why] of failures) {
    const consumer = join(dir, name)
    mkdirSync(consumer)
    const mine = lines(10).replace("line 3\n", "mine 3\n")
    const next = lines(10).replace("line 10\n", "kit 10\n")
    const kit = makeKit("0.1.0", { widget: { "a.jsx": lines(10), "b.jsx": lines(10) } }, { repo: "acme/kit" })
    project(consumer)
    kit.van(consumer, "add", "widget")
    for (const f of ["a.jsx", "b.jsx"]) writeFileSync(join(consumer, "ui/widget", f), mine)
    kit.publish("0.2.0", { widget: { "a.jsx": next, "b.jsx": next } })
    const bin = npmInstall(kit, join(consumer, "node_modules", "kit"))
    const stub = fetchStub(consumer, [answer, answer, lines(10), lines(10)])

    const r = spawnVan(bin, consumer, ["update"], stub)
    assert.equal(r.code, 1, `${name}: ${r.all}`)
    for (const f of ["a.jsx", "b.jsx"]) {
      assert.ok(r.out.includes(`${f} ${NO_BASE} (GitHub v0.1.0: ${why}), use --overwrite`), `${name}: ${r.out}`)
    }
    assert.match(r.err, /2 conflicts/)
    const a = "https://raw.githubusercontent.com/acme/kit/v0.1.0/ui/widget/a.jsx"
    assert.deepEqual(stub.urls(), [a, a], `${name}: b.jsx asked again`)
  }
})

test("a sidecar with no kitVersion fetches the release its source names", (dir) => {
  const { bin, local, v1, url } = divergedInstall(dir)
  const sidecarPath = join(dir, "ui/widget/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  delete sidecar.kitVersion
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")
  const stub = fetchStub(dir, [v1])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  assert.match(readFileSync(local, "utf8"), /mine 3[\s\S]*kit 10/)
  assert.deepEqual(stub.urls(), [url])
})

test("a file that settled while kitVersion was held back finds its base at its source's release", (dir) => {
  const v1 = lines(10)
  const v2 = v1.replace("line 1\n", "kit 1\n")
  const kit = makeKit("0.1.0", { widget: { "w.jsx": v1 } }, { repo: "acme/kit" })
  kit.publish("0.2.0", { widget: { "w.jsx": v2 } })
  project(dir)
  kit.van(dir, "add", "widget")
  // What update writes when a sibling stays unsettled: this file's record and
  // the source move to v0.2.0, kitVersion stays behind.
  const sidecarPath = join(dir, "ui/widget/.van.json")
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"))
  assert.equal(sidecar.source, "github:acme/kit@v0.2.0")
  sidecar.kitVersion = "0.1.0"
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + "\n")
  const local = join(dir, "ui/widget/w.jsx")
  writeFileSync(local, v2.replace("line 3\n", "mine 3\n"))
  // v0.3.0 reverts v0.2.0's line 1: against v0.1.0 that revert would be lost.
  kit.publish("0.3.0", { widget: { "w.jsx": v1.replace("line 10\n", "kit 10\n") } })
  const bin = npmInstall(kit, join(dir, "node_modules", "kit"))
  const stub = fetchStub(dir, [v1, v2])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 0, r.all)
  const text = readFileSync(local, "utf8")
  assert.doesNotMatch(text, /kit 1\n/, "the kit's revert was lost")
  assert.match(text, /mine 3/)
  assert.match(text, /kit 10/)
  const at = (v) => `https://raw.githubusercontent.com/acme/kit/v${v}/ui/widget/w.jsx`
  assert.deepEqual(stub.urls(), [at("0.1.0"), at("0.2.0")])
})

test("an install inside the consumer's repo does not take the consumer's tags for kit history", (dir) => {
  const { bin, local } = divergedInstall(dir)
  // The consumer's own v0.1.0, holding their own copy at the kit's path.
  const git = (...args) => assert.equal(spawnSync("git", args, { cwd: dir, encoding: "utf8" }).status, 0, args.join(" "))
  git("init", "-q")
  git("add", "ui/widget/w.jsx")
  git("-c", "user.email=me@example.com", "-c", "user.name=me", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "mine")
  git("tag", "v0.1.0")
  const seen = spawnSync("git", ["show", "v0.1.0:ui/widget/w.jsx"], { cwd: join(dir, "node_modules", "kit"), encoding: "utf8" })
  assert.equal(seen.stdout, readFileSync(local, "utf8"), "git in the install cannot see the consumer's repo")
  const stub = fetchStub(dir, [404])

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 1, r.all)
  assert.ok(r.out.includes(`w.jsx ${NO_BASE} (GitHub v0.1.0: HTTP 404), use --overwrite`), r.out)
})

test("a diverged file left in conflict is reported without a fetch", (dir) => {
  const { bin, local } = divergedInstall(dir)
  writeFileSync(local, "<<<<<<< mine\nmine 3\n=======\nline 3\n>>>>>>> kit\n")
  writeFileSync(`${local}.orig`, "mine\n")
  const stub = fetchStub(dir)

  const r = spawnVan(bin, dir, ["update"], stub)
  assert.equal(r.code, 1, r.all)
  assert.match(r.out, /w\.jsx unresolved conflict — resolve it, then delete w\.jsx\.orig/)
  assert.deepEqual(stub.urls(), [])
})

test("a merge reads files past the default spawn buffer", (dir) => {
  const big = (tag) => Array.from({ length: 20000 }, (_, i) => `${i === 0 ? tag : "row"} ${"x".repeat(100)} ${i}\n`).join("")
  const kit = makeKit("0.1.0", { widget: { "big.jsx": big("first") } })
  project(dir)
  kit.van(dir, "add", "widget")
  const local = join(dir, "ui/widget/big.jsx")
  writeFileSync(local, readFileSync(local, "utf8").replace(/row (x+) 19999\n$/, "mine $1 19999\n"))
  kit.publish("0.2.0", { widget: { "big.jsx": big("second") } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  const text = readFileSync(local, "utf8")
  assert.match(text, /^second /)
  assert.match(text, /mine x+ 19999\n$/)
})

test("diff and update count a dropped component apart from files", (dir) => {
  project(dir)
  mkdirSync(join(dir, "ui/old-thing"), { recursive: true })
  writeFileSync(join(dir, "ui/old-thing/.van.json"), JSON.stringify({ name: "old-thing", kitVersion: "0.0.1", files: {} }) + "\n")
  const d = van(dir, "diff")
  assert.equal(d.code, 1, d.all)
  assert.match(d.out, /1 no longer in the kit/)
  assert.doesNotMatch(d.out, /file differs/)
  assert.match(van(dir, "update").out, /all components up to date \(1 no longer in the kit\)/)
})

test("a deprecated registry entry is announced for installed components", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "widget.jsx": "a\n" } }, { deprecated: { widget: "use gadget instead" } })

  assert.match(kit.van(dir, "diff").out, /widget — deprecated: use gadget instead/)
  assert.match(kit.van(dir, "update").out, /widget — deprecated: use gadget instead/)
})

test("build-registry emits deprecated only for components that carry it", () => {
  const root = join(scratch, "reg-root")
  mkdirSync(join(root, "ui/old"), { recursive: true })
  mkdirSync(join(root, "ui/fresh"), { recursive: true })
  mkdirSync(join(root, "lib"), { recursive: true })
  writeFileSync(join(root, "package.json"), JSON.stringify({ version: "1.2.3" }))
  writeFileSync(join(root, "ui/old/old.jsx"), "export const Old = 1\n")
  writeFileSync(join(root, "ui/fresh/fresh.jsx"), "export const Fresh = 1\n")

  const registry = buildRegistry(root, { deprecated: { old: "use fresh" } })
  assert.equal(registry.components.old.deprecated, "use fresh")
  assert.ok(!("deprecated" in registry.components.fresh))
  assert.ok(!("deprecated" in buildRegistry(root).components.old), "nothing is deprecated by default")
})

/** A kit whose widget has two ten-line files, consumer-installed at 0.1.0 with a local edit in each. */
function divergedKit(dir, { editSecond }) {
  const base = lines(10)
  const kit = makeKit("0.1.0", { widget: { "a.jsx": base, "b.jsx": base } })
  project(dir)
  kit.van(dir, "add", "widget")
  const first = join(dir, "ui/widget/a.jsx")
  const second = join(dir, "ui/widget/b.jsx")
  writeFileSync(first, base.replace("line 1\n", "mine 1\n"))
  writeFileSync(second, editSecond ? base.replace("line 1\n", "mine 1\n") : base.replace("line 10\n", "mine 10\n"))
  return { kit, base, first, second }
}

test("a clean 3-way merge keeps both edits and records the kit bytes as installed", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: false })
  kit.publish("0.2.0", { widget: { "a.jsx": base.replace("line 10\n", "kit 10\n"), "b.jsx": base.replace("line 1\n", "kit 1\n") } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /a\.jsx.*merged/)
  const text = readFileSync(first, "utf8")
  assert.match(text, /mine 1/)
  assert.match(text, /kit 10/)
  assert.doesNotMatch(text, /<<<<<<<|>>>>>>>/)
  const sidecar = readManifest(join(dir, "ui/widget"))
  assert.equal(sidecar.files["a.jsx"], hashBytes(Buffer.from(base.replace("line 10\n", "kit 10\n"))), "records the kit bytes")
  assert.equal(sidecar.kitVersion, "0.2.0")
  assert.ok(!existsSync(`${first}.orig`), "a clean merge left a backup")

  const merged = readFileSync(first, "utf8")
  const again = kit.van(dir, "update")
  assert.equal(again.code, 0, again.all)
  assert.equal(readFileSync(first, "utf8"), merged, "the next update overwrote the merged file")
  assert.match(kit.van(dir, "diff").out, /a\.jsx — edited locally/)
})

test("a conflicted merge leaves the marked file and a pristine .orig", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  const mine = readFileSync(first, "utf8")
  kit.publish("0.2.0", { widget: { "a.jsx": base.replace("line 1\n", "kit 1\n"), "b.jsx": base } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /a\.jsx.*merged with conflicts — yours saved as a\.jsx\.orig/)
  assert.match(readFileSync(first, "utf8"), /<<<<<<<[\s\S]*mine 1[\s\S]*kit 1[\s\S]*>>>>>>>/)
  assert.equal(readFileSync(`${first}.orig`, "utf8"), mine, ".orig is not the pre-merge content")
})

test("a second update does not overwrite the .orig of an unresolved conflict", (dir) => {
  const { kit, base, first } = divergedKit(dir, { editSecond: true })
  const mine = readFileSync(first, "utf8")
  kit.publish("0.2.0", { widget: { "a.jsx": base.replace("line 1\n", "kit 1\n"), "b.jsx": base } })
  kit.van(dir, "update")
  const marked = readFileSync(first, "utf8")

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /unresolved conflict/)
  assert.equal(readFileSync(`${first}.orig`, "utf8"), mine, ".orig was clobbered")
  assert.equal(readFileSync(first, "utf8"), marked, "the marked file was rewritten")
})

test("a conflict in one file still records the sibling and the release", (dir) => {
  const { kit, base, first, second } = divergedKit(dir, { editSecond: false })
  // a.jsx collides on line 1; b.jsx's local edit is far from the kit's.
  const kitCopy = base.replace("line 1\n", "kit 1\n")
  kit.publish("0.2.0", { widget: { "a.jsx": kitCopy, "b.jsx": kitCopy } })

  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  const sidecar = readManifest(join(dir, "ui/widget"))
  assert.equal(sidecar.files["b.jsx"], hashBytes(Buffer.from(kitCopy)), "the sibling's hash did not advance")
  assert.match(readFileSync(second, "utf8"), /mine 10/)
  assert.equal(sidecar.files["a.jsx"], hashBytes(Buffer.from(kitCopy)), "the conflicted file is recorded at the kit bytes")
  assert.equal(sidecar.kitVersion, "0.2.0")
  assert.match(readFileSync(first, "utf8"), /<<<<<<</)
})

// ── format versions ─────────────────────────────────────────────────

const NEWER = /newer van; update the kit: git pull in your vanillin clone, or check out a newer tag there/

/** Rewrite one key of a JSON file in place. */
function setKey(path, key, value) {
  const json = JSON.parse(readFileSync(path, "utf8"))
  if (value === undefined) delete json[key]
  else json[key] = value
  writeFileSync(path, JSON.stringify(json, null, 2) + "\n")
}

/**
 * badge and button installed, with badge.css made upstream-changed: an update
 * that ran would rewrite it, and badge comes before button, so a refusal found
 * only when button's turn came would arrive after badge was already written.
 */
function pendingUpdate(dir) {
  project(dir)
  assert.equal(van(dir, "add", "badge", "button").code, 0)
  const target = join(dir, "ui/badge/badge.css")
  writeFileSync(target, "/* an older kit copy */\n")
  recordHash(dir, "ui/badge", "badge.css", hashFile(target))
  return target
}

test("add writes schemaVersion 1 as the first key of every sidecar", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "dialog").code, 0)
  for (const sub of ["ui/dialog", "lib"]) {
    const keys = Object.keys(JSON.parse(readFileSync(join(dir, sub, ".van.json"), "utf8")))
    assert.equal(keys[0], "schemaVersion", `${sub}/.van.json`)
    assert.equal(readManifest(join(dir, sub)).schemaVersion, 1)
  }
})

test("a sidecar from a newer van stops diff, update and add before anything is written", (dir) => {
  const target = pendingUpdate(dir)
  const sidecar = join(dir, "ui/button/.van.json")
  setKey(sidecar, "schemaVersion", 99)
  const before = readFileSync(sidecar, "utf8")

  for (const args of [["diff"], ["update"], ["update", "badge"], ["add", "card"]]) {
    const r = van(dir, ...args)
    assert.equal(r.code, 1, `${args.join(" ")}: ${r.all}`)
    assert.match(r.err, /ui\/button\/\.van\.json has schemaVersion 99/, args.join(" "))
    assert.match(r.err, NEWER, args.join(" "))
  }
  assert.equal(readFileSync(target, "utf8"), "/* an older kit copy */\n", "badge.css was rewritten")
  assert.equal(readFileSync(sidecar, "utf8"), before, "the newer sidecar was rewritten")
  assert.ok(!existsSync(join(dir, "ui/card")), "add installed a component")
})

test("a lib or styles sidecar from a newer van stops the update too", (dir) => {
  for (const sub of ["lib", "styles"]) {
    mkdirSync(join(dir, sub))
    const target = pendingUpdate(join(dir, sub))
    writeFileSync(join(dir, sub, sub, ".van.json"), JSON.stringify({ schemaVersion: 2, files: {} }) + "\n")
    const r = van(join(dir, sub), "update")
    assert.equal(r.code, 1, r.all)
    assert.match(r.err, new RegExp(`${sub}/\\.van\\.json has schemaVersion 2`))
    assert.equal(readFileSync(target, "utf8"), "/* an older kit copy */\n", `${sub}: badge.css was rewritten`)
  }
})

test("a sidecar that does not parse stops diff, update and add before anything is written", (dir) => {
  for (const sub of ["ui/button", "lib"]) {
    const at = join(dir, basename(sub))
    mkdirSync(at)
    const target = pendingUpdate(at)
    const sidecar = join(at, sub, ".van.json")
    const marked = `<<<<<<< HEAD\n${readFileSync(sidecar, "utf8")}=======\n>>>>>>> theirs\n`
    writeFileSync(sidecar, marked)

    for (const args of [["diff"], ["update"], ["add", "card"], ["build"]]) {
      const r = van(at, ...args)
      assert.equal(r.code, 1, `${args.join(" ")}: ${r.all}`)
      assert.match(r.err, new RegExp(`error ${sub}/\\.van\\.json cannot be read: .*JSON`), args.join(" "))
      assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
    }
    assert.equal(readFileSync(target, "utf8"), "/* an older kit copy */\n", "badge.css was rewritten")
    assert.equal(readFileSync(sidecar, "utf8"), marked)
    assert.ok(!existsSync(join(at, "ui/card")), "add installed a component")

    rmSync(sidecar)
    mkdirSync(sidecar)
    assert.match(van(at, "diff").err, new RegExp(`error ${sub}/\\.van\\.json cannot be read: EISDIR`))
  }
})

test("a linked dependency whose sidecar does not parse stops update and add before anything is written", (dir) => {
  const badge = { "badge.jsx": "a\n" }
  const kit = makeKit("0.1.0", { badge, button: { "button.jsx": imports("badge") } })
  project(dir)
  assert.equal(kit.van(dir, "add", "button").code, 0)
  const shared = join(dir, "shared-badge")
  renameSync(join(dir, "ui/badge"), shared)
  symlinkSync(shared, join(dir, "ui/badge"))
  writeFileSync(join(shared, ".van.json"), "<<<<<<< HEAD\n")
  // Neither is a component: a file, and a link whose target is gone.
  writeFileSync(join(dir, "ui/index.js"), "")
  symlinkSync(join(dir, "gone"), join(dir, "ui/gone"))
  kit.publish("0.2.0", { badge, button: { "button.jsx": imports("badge") + "b\n" } })

  for (const args of [["diff"], ["update"], ["add", "button"]]) {
    const r = kit.van(dir, ...args)
    assert.equal(r.code, 1, r.all)
    assert.match(r.err, /error ui\/badge\/\.van\.json cannot be read/)
    assert.doesNotMatch(r.all, /\n\s+at /, "stack trace leaked")
  }
  assert.equal(readFileSync(join(dir, "ui/button/button.jsx"), "utf8"), imports("badge"), "button was written before the refusal")

  writeFileSync(join(shared, ".van.json"), JSON.stringify({ name: "badge", files: {} }) + "\n")
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
})

test("a plain file named lib does not stop a command that never reads lib/", (dir) => {
  writeFileSync(join(dir, "lib"), "../shared/lib")
  for (const cmd of ["list", "init"]) {
    const r = van(dir, cmd)
    assert.equal(r.code, 0, `${cmd}: ${r.all}`)
  }
})

test("a schemaVersion that is not a positive integer is refused like a newer one", (dir) => {
  pendingUpdate(dir)
  for (const v of ["1", 0, -1, 1.5]) {
    setKey(join(dir, "ui/button/.van.json"), "schemaVersion", v)
    const r = van(dir, "update")
    assert.equal(r.code, 1, `${JSON.stringify(v)}: ${r.all}`)
    assert.match(r.err, NEWER)
  }
})

test("a sidecar with no schemaVersion reads as 1, beside one that has it", (dir) => {
  const target = pendingUpdate(dir)
  setKey(join(dir, "ui/badge/.van.json"), "schemaVersion", undefined)
  setKey(join(dir, "lib/.van.json"), "schemaVersion", undefined)

  const diff = van(dir, "diff")
  assert.equal(diff.code, 1, diff.all)
  assert.match(diff.out, /badge\.css — upstream changed/)
  assert.doesNotMatch(diff.all, /schemaVersion/)

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(target, "utf8"), readFileSync(join(repoRoot, "ui/badge/badge.css"), "utf8"))
  assert.equal(readManifest(join(dir, "ui/badge")).schemaVersion, 1, "a rewritten sidecar is stamped")
  assert.equal(van(dir, "diff").code, 0)
})

test("a van.config.json from a newer van stops every command before it writes", (dir) => {
  const target = pendingUpdate(dir)
  setKey(join(dir, "van.config.json"), "schemaVersion", 99)
  for (const cmd of ["diff", "update", "build", "add"]) {
    const r = van(dir, cmd, ...(cmd === "add" ? ["card"] : []))
    assert.equal(r.code, 1, `${cmd}: ${r.all}`)
    assert.match(r.err, /van\.config\.json has schemaVersion 99/, cmd)
    assert.match(r.err, NEWER, cmd)
  }
  assert.equal(readFileSync(target, "utf8"), "/* an older kit copy */\n")
  assert.ok(!existsSync(join(dir, "styles/van.css")), "build wrote CSS")
})

test("a kit registry.json in a newer format stops the CLI", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "widget.jsx": "a\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0, "a registry with no schemaVersion reads as 1")
  setKey(join(kit.root, "registry.json"), "schemaVersion", 99)
  writeFileSync(join(dir, "ui/widget/widget.jsx"), "old\n")
  recordHash(dir, "ui/widget", "widget.jsx", hashBytes(Buffer.from("old\n")))

  for (const cmd of ["list", "diff", "update"]) {
    const r = kit.van(dir, cmd)
    assert.equal(r.code, 1, `${cmd}: ${r.all}`)
    assert.match(r.err, /registry\.json has schemaVersion 99/, cmd)
    assert.match(r.err, NEWER, cmd)
  }
  assert.equal(readFileSync(join(dir, "ui/widget/widget.jsx"), "utf8"), "old\n")
})

test("init writes the schema its $schema names, and a version-free van.css header", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  const config = JSON.parse(readFileSync(join(dir, "van.config.json"), "utf8"))
  assert.equal(config.schemaVersion, 1)
  assert.equal(config.$schema, "./van.schema.json")
  const schemaPath = join(dir, config.$schema)
  assert.ok(existsSync(schemaPath), "$schema dangles")
  assert.equal(readFileSync(schemaPath, "utf8"), readFileSync(join(repoRoot, "van.schema.json"), "utf8"))
  assert.equal(JSON.parse(readFileSync(schemaPath, "utf8")).properties.schemaVersion.maximum, 1)
  assert.equal(readManifest(join(dir, "styles")).schemaVersion, 1)
  assert.equal(
    readFileSync(join(dir, "styles/van.css"), "utf8").split("\n", 1)[0],
    "/* Generated by van from van.config.json -- do not edit by hand. */",
  )
})

test("update refreshes the schema $schema names, and only that one", (dir) => {
  assert.equal(van(dir, "init").code, 0)
  assert.equal(van(dir, "add", "badge").code, 0)
  const schemaPath = join(dir, "van.schema.json")
  const fresh = readFileSync(schemaPath, "utf8")
  assert.match(van(dir, "update").out, /up to date/, "a fresh init has nothing to update")

  writeFileSync(schemaPath, "{}\n")
  const dry = van(dir, "update", "--dry-run")
  assert.match(dry.out, /van\.schema\.json updated/)
  assert.equal(readFileSync(schemaPath, "utf8"), "{}\n", "--dry-run wrote the schema")

  const r = van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /van\.schema\.json updated/)
  assert.equal(readFileSync(schemaPath, "utf8"), fresh)

  rmSync(schemaPath)
  assert.match(van(dir, "update").out, /van\.schema\.json new/)
  assert.equal(readFileSync(schemaPath, "utf8"), fresh, "a dangling $schema is healed")

  setKey(join(dir, "van.config.json"), "$schema", "https://example.com/schema.json")
  rmSync(schemaPath)
  assert.match(van(dir, "update").out, /up to date/)
  assert.ok(!existsSync(schemaPath), "wrote a schema the config does not point at")
})

// ── what a run may write ────────────────────────────────────────────

/** Every file under dir with its bytes, so a test can assert that nothing at all changed. */
function snapshot(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => [join(e.parentPath ?? e.path, e.name), readFileSync(join(e.parentPath ?? e.path, e.name), "utf8")])
    .sort()
}

test("build and init refuse to replace a stylesheet van did not generate", (dir) => {
  project(dir, { paths: { css: "src/index.css" } })
  const mine = join(dir, "src/index.css")
  mkdirSync(join(dir, "src"))
  writeFileSync(mine, "body { margin: 0 }\n")
  const r = van(dir, "build")
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /src\/index\.css holds CSS that van did not generate.*"styles\/van\.css"/)
  assert.equal(readFileSync(mine, "utf8"), "body { margin: 0 }\n")

  writeFileSync(mine, "\n")
  assert.equal(van(dir, "build").code, 0, "an empty file is there to be filled")
  assert.equal(van(dir, "build").code, 0, "van's own output is replaced")

  const pasted = "body { margin: 0 }\n\n/* Generated by van from van.config.json -- do not edit by hand. */\n:root { --radius: 1rem }\n"
  writeFileSync(mine, pasted)
  assert.equal(van(dir, "build").code, 1, "van's output pasted below the consumer's own CSS")
  assert.equal(readFileSync(mine, "utf8"), pasted)

  const fresh = join(dir, "fresh")
  mkdirSync(join(fresh, "styles"), { recursive: true })
  writeFileSync(join(fresh, "styles/van.css"), ".van { color: red }\n")
  const before = snapshot(fresh)
  const init = van(fresh, "init", "--overwrite")
  assert.equal(init.code, 1, init.all)
  assert.match(init.err, /styles\/van\.css holds CSS that van did not generate/)
  assert.deepEqual(snapshot(fresh), before, "init wrote before it refused")
})

test("a flag or name the command does not use is refused before anything is written", (dir) => {
  for (const [args, message] of [
    [["init", "--dry-run"], /--dry-run does nothing for .van init/],
    [["init", "my-app"], /.van init. takes no names, got "my-app"/],
    [["build", "--dry-run"], /--dry-run does nothing for .van build/],
    [["build", "button"], /.van build. takes no names/],
    [["list", "--all"], /--all does nothing for .van list/],
    [["update", "--all"], /--all does nothing for .van update/],
    [["diff", "--overwrite"], /--overwrite does nothing for .van diff/],
  ]) {
    const r = van(dir, ...args)
    assert.equal(r.code, 1, args.join(" "))
    assert.match(r.err, message)
  }
  assert.deepEqual(readdirSync(dir), [])
  assert.equal(van(dir, "init", "--dry-run", "--help").code, 0, "--help still prints")
})

test("--cwd refuses an empty value, a flag and a directory that is not there", (dir) => {
  const at = (...args) => spawnSync(process.execPath, [VAN, ...args], { cwd: dir, encoding: "utf8" })
  for (const args of [["--cwd="], ["--cwd", ""], ["--cwd"], ["--cwd", "--dry-run"]]) {
    const r = at("add", "badge", ...args)
    assert.equal(r.status, 1, args.join(" "))
    assert.match(r.stderr, /--cwd needs a directory/)
  }
  const typo = at("add", "badge", "--cwd", "./typo")
  assert.equal(typo.status, 1)
  assert.match(typo.stderr, /no such directory: .*typo/)
  assert.deepEqual(readdirSync(dir), [])
})

test("a command run below the project's config stops and names it, and init still works there", (dir) => {
  project(dir)
  const sub = join(dir, "packages/app")
  mkdirSync(sub, { recursive: true })
  for (const command of [["add", "badge"], ["update"], ["diff"], ["build"], ["list"]]) {
    const r = van(sub, ...command)
    assert.equal(r.code, 1, command.join(" "))
    assert.ok(r.err.includes(`but ${dir} has one`), r.all)
  }
  assert.deepEqual(readdirSync(sub), [])
  assert.equal(van(sub, "init").code, 0)
  assert.equal(van(sub, "add", "badge").code, 0)
})

test("add refuses a lib path that copied components cannot import from", (dir) => {
  project(dir, { paths: { ui: "src/components/ui" } })
  const r = van(dir, "add", "button")
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /paths\.lib is "lib".*set it to "src\/components\/lib"/)
  assert.ok(!existsSync(join(dir, "src")))

  project(dir, { paths: { ui: "./src/components/ui/", lib: "src/components/lib/" } })
  assert.equal(van(dir, "add", "button").code, 0, "the same place spelled another way")
  assert.ok(existsSync(join(dir, "src/components/lib/cn.js")))
})

test("add and update stop at a project a newer kit wrote, and --overwrite takes the older copies", (dir) => {
  const kit = makeKit("0.10.0", { widget: { "a.jsx": "new\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  const widget = () => readFileSync(join(dir, "ui/widget/a.jsx"), "utf8")
  const older = /ui\/widget is from kit v0\.10\.0, newer than this van \(v0\.9\.0\)/
  const same = kit.van(dir, "update")
  assert.equal(same.code, 0, same.all)
  assert.equal(same.err, "", "the same version is taken for an older one")

  kit.publish("0.9.0", { widget: { "a.jsx": "old\n" }, extra: { "b.jsx": "b\n" } })
  for (const command of [["update"], ["update", "--dry-run"], ["add", "widget", "extra"], ["add", "widget", "--dry-run"]]) {
    const r = kit.van(dir, ...command, "--silent")
    assert.equal(r.code, 1, `${command.join(" ")}: ${r.all}`)
    assert.match(r.err, older, command.join(" "))
    assert.match(r.err, /--overwrite/, command.join(" "))
    assert.equal(widget(), "new\n", `${command.join(" ")} took the file back`)
  }
  assert.ok(!existsSync(join(dir, "ui/extra")), "a refused add installed the other component")

  for (const rc of ["0.10.0-rc.1", "0.11.0"]) {
    kit.publish(rc, { widget: { "a.jsx": "new\n" } })
    const r = kit.van(dir, "update", "--dry-run")
    assert.equal(r.code, 0, `${rc}: ${r.all}`)
    assert.equal(r.err, "", `${rc} is taken for an older kit`)
  }

  for (const [command, newer, old] of [[["update"], "1.1.0", "1.0.0"], [["add", "widget"], "1.3.0", "1.2.0"]]) {
    kit.publish(newer, { widget: { "a.jsx": "new\n" } })
    assert.equal(kit.van(dir, "add", "widget").code, 0)
    assert.equal(widget(), "new\n")
    kit.publish(old, { widget: { "a.jsx": "old\n" } })
    const r = kit.van(dir, ...command, "--overwrite")
    assert.equal(r.code, 0, r.all)
    assert.ok(r.err.includes(`newer than this van (v${old})`), `${command[0]} --overwrite goes back without saying so`)
    assert.equal(widget(), "old\n", command[0])
  }
})

test("once --overwrite took an older kit's copies, the same command runs without it", (dir) => {
  const kit = makeKit("0.10.0", { widget: { "a.jsx": "new\n" } })
  const same = { "b.jsx": 'import { x } from "../../lib/x.js"\n' }
  const lib = { "x.js": "export const x = 1\n" }
  for (const [i, command] of [["add", "widget", "same"], ["update"]].entries()) {
    const app = join(dir, command[0])
    mkdirSync(app)
    kit.publish(`0.1${i}.1`, { widget: { "a.jsx": "new\n" }, same }, { lib })
    assert.equal(kit.van(app, "init").code, 0)
    assert.equal(kit.van(app, "add", "--all").code, 0)
    assert.ok(existsSync(join(app, "styles/.van.json")), "init recorded no styles, so nothing there can stop the second run")

    // Files the older kit ships unchanged, one of them edited, still carry the newer record.
    if (command[0] === "update") writeFileSync(join(app, "components/lib/x.js"), "export const x = 2\n")
    kit.publish(`0.${i + 1}.0`, { widget: { "a.jsx": "old\n" }, same }, { lib })
    assert.equal(kit.van(app, ...command).code, 1, `${command[0]} did not stop at the newer kit`)
    assert.equal(kit.van(app, ...command, "--overwrite").code, 0)
    const again = kit.van(app, ...command)
    assert.equal(again.code, 0, `${command[0]}: ${again.all}`)
    assert.equal(again.err, "")
    assert.equal(readFileSync(join(app, "components/ui/widget/a.jsx"), "utf8"), "old\n")
  }
  assert.equal(readFileSync(join(dir, "update/components/lib/x.js"), "utf8"), "export const x = 2\n", "a file only the consumer edited was replaced")
})

test("an --overwrite over some of lib/ leaves the rest guarded against the older kit", (dir) => {
  const useX = { "a.jsx": 'import { x } from "../../lib/x.js"\n' }
  const useY = { "b.jsx": 'import { y } from "../../lib/y.js"\n' }
  const lib = (n) => ({ lib: { "x.js": `export const x = ${n}\n`, "y.js": `export const y = ${n}\n` } })
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "first\n" } })
  const runs = [["update", "bare"], ["update", "widget"], ["add", "widget"]]
  for (const [i, command] of runs.entries()) {
    const app = join(dir, String(i))
    mkdirSync(app)
    project(app)
    kit.publish(`0.1${i}.1`, { bare: { "c.jsx": "new\n" }, widget: useX, gadget: useY }, lib(2))
    assert.equal(kit.van(app, "add", "--all").code, 0)
    kit.publish(`0.${i + 2}.0`, { bare: { "c.jsx": "old\n" }, widget: useX, gadget: useY, extra: useY }, lib(1))
    const what = command.join(" ")
    const back = kit.van(app, ...command, "--overwrite")
    assert.equal(back.code, 0, back.all)
    const r = kit.van(app, "add", "extra")
    assert.equal(r.code, 1, `${what}: ${r.all}`)
    assert.match(r.err, /lib is from kit v/, what)
    assert.equal(readFileSync(join(app, "lib/y.js"), "utf8"), "export const y = 2\n", `after ${what}, add took a newer lib file back`)
  }
})

test("a removed component's lib/ record does not lock out the older kit", (dir) => {
  const ui = {
    widget: { "a.jsx": 'import { x } from "../../lib/x.js"\n' },
    gadget: { "b.jsx": 'import { y } from "../../lib/y.js"\n' },
  }
  const lib = (n) => ({ lib: { "x.js": `export const x = ${n}\n`, "y.js": `export const y = ${n}\n` } })
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  for (const [i, left] of [["lib/y.js"], []].entries()) {
    const app = join(dir, String(i))
    mkdirSync(app)
    project(app)
    kit.publish(`0.1${i}.1`, ui, lib(2))
    assert.equal(kit.van(app, "add", "--all").code, 0)
    rmSync(join(app, "ui/gadget"), { recursive: true })
    if (!left.length) rmSync(join(app, "lib/y.js"))

    kit.publish(`0.${i + 2}.0`, ui, lib(1))
    const back = kit.van(app, "update", "--overwrite")
    assert.equal(back.code, 0, back.all)
    assert.equal(readFileSync(join(app, "lib/x.js"), "utf8"), "export const x = 1\n")
    const again = kit.van(app, "update")
    assert.equal(again.code, 0, again.all)
    for (const path of left) assert.equal(readFileSync(join(app, path), "utf8"), "export const y = 2\n")
  }
})

test("--overwrite goes back to an older kit when lib and styles share a directory", (dir) => {
  const ui = (n) => ({ widget: { "a.jsx": `import { x } from "../../lib/x.js"\nexport const v = "${n}"\n` } })
  const lib = { "x.js": "export const x = 1\n" }
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir, { paths: { styles: "lib" } })
  kit.publish("0.10.0", ui("new"), { lib })
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  const first = kit.van(dir, "update")
  assert.equal(first.code, 0, first.all)
  assert.ok(existsSync(join(dir, "lib/globals.css")), "the stylesheets did not land in lib/")

  kit.publish("0.9.0", ui("old"), { lib })
  const r = kit.van(dir, "update", "--overwrite")
  assert.equal(r.code, 0, r.all)
  assert.equal(kit.van(dir, "update").code, 0)
})

test("update stops before a component it newly requires takes a newer lib file back", (dir) => {
  const gadget = { "b.jsx": 'import { y } from "../../lib/y.js"\n' }
  const lib = (n) => ({ lib: { "y.js": `export const y = ${n}\n` } })
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir)
  kit.publish("0.10.0", { widget: { "a.jsx": "new\n" }, gadget }, lib(2))
  assert.equal(kit.van(dir, "add", "--all").code, 0)
  rmSync(join(dir, "ui/gadget"), { recursive: true })
  kit.publish("0.8.0", { widget: { "a.jsx": "old\n" }, gadget }, lib(1))
  assert.equal(kit.van(dir, "update", "--overwrite").code, 0)

  kit.publish("0.9.0", { widget: { "a.jsx": 'import { G } from "../gadget/b.jsx"\n' }, gadget }, lib(1))
  assert.match(kit.van(dir, "diff").out, /ui\/gadget — missing, newly required/)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /lib is from kit v0\.10\.0/)
  assert.ok(!existsSync(join(dir, "ui/gadget")))
  assert.equal(readFileSync(join(dir, "lib/y.js"), "utf8"), "export const y = 2\n")
})

test("an older kit cannot take back a file recorded while a conflict held kitVersion", (dir) => {
  const widget = (text) => ({ widget: { "a.jsx": `${text}\n`, "b.jsx": `${text}\n` } })
  const kit = makeKit("0.8.0", widget("one"))
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  writeFileSync(join(dir, "ui/widget/a.jsx"), "mine\n")
  const b = () => readFileSync(join(dir, "ui/widget/b.jsx"), "utf8")

  kit.publish("0.9.0", widget("two"))
  assert.equal(kit.van(dir, "update").code, 1, "a.jsx did not conflict")
  kit.publish("0.10.0", widget("three"))
  assert.equal(kit.van(dir, "update").code, 1, "a.jsx is no longer in conflict")
  assert.equal(b(), "three\n", "b.jsx did not reach v0.10.0")

  kit.publish("0.9.1", widget("two"))
  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.equal(b(), "three\n", "the older kit took b.jsx back")
  assert.match(r.err, /ui\/widget is from kit v0\.10\.0, newer than this van \(v0\.9\.1\)/)
})

test("lib/ keeps one version, so a kit older than any of it stops until it catches up", (dir) => {
  const ui = {
    widget: { "a.jsx": 'import { x } from "../../lib/x.js"\n' },
    gadget: { "b.jsx": 'import { y } from "../../lib/y.js"\n' },
  }
  const lib = (n) => ({ lib: { "x.js": `export const x = ${n}\n`, "y.js": `export const y = ${n}\n` } })
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir)
  kit.publish("0.10.0", ui, lib(3))
  assert.equal(kit.van(dir, "add", "--all").code, 0)
  kit.publish("0.8.0", ui, lib(1))
  assert.equal(kit.van(dir, "update", "widget", "--overwrite").code, 0)

  kit.publish("0.9.0", ui, lib(2))
  const between = kit.van(dir, "update", "widget")
  assert.equal(between.code, 1, between.all)
  assert.match(between.err, /lib is from kit v0\.10\.0/)
  kit.publish("0.10.1", ui, lib(4))
  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(readFileSync(join(dir, "lib/x.js"), "utf8"), "export const x = 4\n")
})

test("going back to a kit without a lib file leaves that file guarded", (dir) => {
  const useX = { "a.jsx": 'import { x } from "../../lib/x.js"\n' }
  const useZ = { "b.jsx": 'import { z } from "../../lib/z.js"\n' }
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir)
  kit.publish("0.10.0", { widget: useX, gadget: useZ }, { lib: { "x.js": "export const x = 3\n", "z.js": "export const z = 3\n" } })
  assert.equal(kit.van(dir, "add", "--all").code, 0)

  rmSync(join(kit.root, "lib/z.js"))
  kit.publish("0.8.0", { widget: useX, gadget: { "b.jsx": "old\n" } }, { lib: { "x.js": "export const x = 1\n" } })
  assert.equal(kit.van(dir, "update", "widget", "--overwrite").code, 0)

  kit.publish("0.9.0", { widget: useX, gadget: useZ, extra: useZ }, { lib: { "x.js": "export const x = 2\n", "z.js": "export const z = 2\n" } })
  const r = kit.van(dir, "add", "extra")
  assert.equal(readFileSync(join(dir, "lib/z.js"), "utf8"), "export const z = 3\n", "the older kit took z.js back")
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /lib is from kit v0\.10\.0/)
})

test("a dependency you deleted does not stop an update that will not reinstall it", (dir) => {
  const helper = { "h.jsx": 'import { y } from "../../lib/y.js"\n' }
  const gadget = { "b.jsx": 'import { H } from "../helper/h.jsx"\n' }
  const lib = (n) => ({ lib: { "y.js": `export const y = ${n}\n` } })
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir)
  kit.publish("0.10.0", { widget: { "a.jsx": "new\n" }, gadget, helper }, lib(2))
  assert.equal(kit.van(dir, "add", "--all").code, 0)
  rmSync(join(dir, "ui/helper"), { recursive: true })
  kit.publish("0.8.0", { widget: { "a.jsx": "old\n" }, gadget, helper }, lib(1))
  assert.equal(kit.van(dir, "update", "--overwrite").code, 0)

  const panel = { "p.jsx": 'import { G } from "../gadget/b.jsx"\n' }
  kit.publish("0.9.0", { widget: { "a.jsx": 'import { P } from "../panel/p.jsx"\n' }, panel, gadget, helper }, lib(1))
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "ui/panel/p.jsx")))
  assert.ok(!existsSync(join(dir, "ui/helper")), "the deleted dependency came back")
  assert.equal(readFileSync(join(dir, "lib/y.js"), "utf8"), "export const y = 2\n")
})

test("init from an older kit leaves the record of newer stylesheets it left alone", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n" } })
  const sheet = join(kit.root, "styles/typeset.css")
  const old = readFileSync(sheet, "utf8")
  writeFileSync(sheet, `${old}/* newer */\n`)
  kit.publish("0.10.0", { widget: { "a.jsx": "a\n" } })
  assert.equal(kit.van(dir, "init").code, 0)
  rmSync(join(dir, "van.config.json"))

  writeFileSync(sheet, old)
  kit.publish("0.9.0", { widget: { "a.jsx": "a\n" } })
  const init = kit.van(dir, "init")
  assert.equal(init.code, 0, init.all)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  const r = kit.van(dir, "update")
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /styles is from kit v0\.10\.0/)
  assert.match(readFileSync(join(dir, "styles/typeset.css"), "utf8"), /newer/)
})

test("a plain file named styles does not stop add, which never reads styles/", (dir) => {
  writeFileSync(join(dir, "van.config.json"), "{}\n")
  writeFileSync(join(dir, "styles"), "../shared/styles")
  const r = van(dir, "add", "badge")
  assert.equal(r.code, 0, r.all)
  assert.ok(existsSync(join(dir, "ui/badge/badge.jsx")))
})

test("files checked out with CRLF are not edits, and merge without a conflict", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": lines(10), "b.jsx": lines(3), "old.jsx": "old\n" } })
  project(dir)
  assert.equal(kit.van(dir, "init", "--overwrite").code, 0)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  const at = (rel) => join(dir, "components/ui/widget", rel)
  const crlf = (path) => writeFileSync(path, readFileSync(path, "utf8").replaceAll("\n", "\r\n"))
  for (const rel of ["a.jsx", "b.jsx", "old.jsx"]) crlf(at(rel))
  for (const name of [...STYLESHEETS.map((s) => join("styles", s)), "van.schema.json"]) crlf(join(dir, name))

  const diff = kit.van(dir, "diff")
  assert.equal(diff.code, 0, diff.all)
  assert.match(kit.van(dir, "update").out, /up to date/)
  assert.equal(kit.van(dir, "add", "widget").code, 0)

  writeFileSync(at("a.jsx"), readFileSync(at("a.jsx"), "utf8").replace("line 1\r\n", "mine 1\r\n"))
  assert.match(kit.van(dir, "diff").out, /a\.jsx — edited locally/)
  kit.publish("0.2.0", { widget: { "a.jsx": lines(10).replace("line 10\n", "kit 10\n"), "b.jsx": "b2\n" } })
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(at("a.jsx"), "utf8"), lines(10).replace("line 1\n", "mine 1\n").replace("line 10\n", "kit 10\n"))
  assert.equal(readFileSync(at("b.jsx"), "utf8"), "b2\n")
  assert.ok(!existsSync(at("old.jsx")), "an unedited file the kit dropped was kept as an edit")
})

test("an edit to a file recorded with CRLF is still only an edit, and merges when the kit moves", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": lines(10) } })
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  const given = lines(10).replaceAll("\n", "\r\n")
  recordHash(dir, "ui/widget", "a.jsx", hashBytes(Buffer.from(given)))
  const file = join(dir, "ui/widget/a.jsx")
  const mine = given.replace("line 1\r\n", "mine 1\r\n")
  writeFileSync(file, mine)

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(file, "utf8"), mine)

  kit.publish("0.2.0", { widget: { "a.jsx": lines(10).replace("line 10\n", "kit 10\n") } })
  const merged = kit.van(dir, "update")
  assert.equal(merged.code, 0, merged.all)
  assert.equal(readFileSync(file, "utf8"), lines(10).replace("line 1\n", "mine 1\n").replace("line 10\n", "kit 10\n"))
})

test("an edit to a client component recorded with CRLF is still only an edit", (dir) => {
  const body = lines(10).replace("line 5\n", "useThing()\n")
  const kit = makeKit("0.1.0", { widget: { "w.jsx": body } })
  project(dir, { rsc: true })
  assert.equal(kit.van(dir, "add", "widget").code, 0)

  const crlf = body.replaceAll("\n", "\r\n")
  writeFileSync(join(kit.root, "ui/widget/w.jsx"), crlf)
  const given = `"use client"\n\n${crlf}`
  recordHash(dir, "ui/widget", "w.jsx", hashBytes(Buffer.from(given)))
  const file = join(dir, "ui/widget/w.jsx")
  const mine = given.replace("line 1\r\n", "mine 1\r\n")
  writeFileSync(file, mine)

  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(file, "utf8"), mine)
  kit.van(dir, "update", "--overwrite")
  assert.equal(readFileSync(file, "utf8"), mine, "--overwrite replaced a file only the consumer edited")
})

test("init records a stylesheet it left alone as the kit's, whatever its line endings", (dir) => {
  mkdirSync(join(dir, "styles"))
  const kit = readFileSync(join(repoRoot, "styles/typeset.css"), "utf8")
  writeFileSync(join(dir, "styles/typeset.css"), kit.replaceAll("\n", "\r\n"))
  const r = van(dir, "init")
  assert.match(r.out, /typeset\.css exists, left alone/)
  assert.equal(readManifest(join(dir, "styles")).files["typeset.css"], hashBytes(Buffer.from(kit)))
})

test("under rsc a component with an event handler of its own is a client component", (dir) => {
  project(dir, { rsc: true })
  assert.equal(van(dir, "add", "skip-link", "badge").code, 0)
  assert.match(readFileSync(join(dir, "ui/skip-link/skip-link.jsx"), "utf8"), /^"use client"\n/)
  assert.doesNotMatch(readFileSync(join(dir, "ui/badge/badge.jsx"), "utf8"), /"use client"/, "badge only passes a handler on")
})

test("a named update or diff covers the dependencies van installed", (dir) => {
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": imports("dialog") }, badge: { "badge.jsx": "a\n" }, dialog: { "dialog.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "alert", "badge")
  kit.publish("0.2.0", { alert: { "alert.jsx": imports("dialog") }, badge: { "badge.jsx": "b\n" }, dialog: { "dialog.jsx": "b\n" } })

  assert.match(kit.van(dir, "diff", "alert").out, /dialog\.jsx — upstream changed/)
  const r = kit.van(dir, "update", "alert")
  assert.equal(r.code, 0, r.all)
  assert.equal(readFileSync(join(dir, "ui/dialog/dialog.jsx"), "utf8"), "b\n")
  assert.equal(readFileSync(join(dir, "ui/badge/badge.jsx"), "utf8"), "a\n", "updated a component nobody named")

  kit.publish("0.3.0", { alert: { "alert.jsx": imports("dialog") }, badge: { "badge.jsx": "b\n" }, dialog: { "dialog.jsx": "c\n" } })
  rmSync(join(dir, "ui/dialog/.van.json"))
  assert.equal(kit.van(dir, "update", "alert").code, 0)
  assert.equal(readFileSync(join(dir, "ui/dialog/dialog.jsx"), "utf8"), "b\n", "touched a folder with no record")
})

test("a new kit file in a component with no record is not drift", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  rmSync(join(dir, "ui/widget/.van.json"))
  kit.publish("0.2.0", { widget: { "a.jsx": "a\n", "b.jsx": "b\n" } })
  const r = kit.van(dir, "diff", "--all")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /b\.jsx — not installed/)
})

test("add keeps the record of a file the kit dropped, so update can still delete it", (dir) => {
  const kit = makeKit("0.1.0", { widget: { "a.jsx": "a\n", "old.jsx": "old\n" } })
  project(dir)
  kit.van(dir, "add", "widget")
  kit.publish("0.2.0", { widget: { "a.jsx": "b\n" } })
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  assert.match(kit.van(dir, "diff").out, /old\.jsx — removed upstream/)
  assert.equal(kit.van(dir, "update").code, 0)
  assert.ok(!existsSync(join(dir, "ui/widget/old.jsx")))
  assert.deepEqual(Object.keys(readManifest(join(dir, "ui/widget")).files), ["a.jsx"])
})

test("an add --all that fails partway says why in one line, and a rerun finishes it", (dir) => {
  const big = "x".repeat(1 << 20)
  const useLib = 'import { x } from "../../lib/cn.js"\n'
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": useLib }, badge: { "a.jsx": "a\n", "badge.jsx": big } })
  kit.publish("0.1.1", { alert: { "alert.jsx": useLib }, badge: { "a.jsx": "a\n", "badge.jsx": big } }, { lib: { "cn.js": "export const x = 1\n" } })
  project(dir)

  const cut = vanCutOff(kit, dir, "add", "--all")
  assert.equal(cut.code, 1, cut.all)
  assert.match(cut.all, /\nerror EFBIG[^\n]*\n$/, cut.all)
  assert.deepEqual(readdirSync(join(dir, "ui")), ["alert"], "left part of a component behind")

  const rerun = kit.van(dir, "add", "--all")
  assert.equal(rerun.code, 0, rerun.all)
  assert.equal(readFileSync(join(dir, "ui/badge/badge.jsx"), "utf8"), big)
  assert.ok(existsSync(join(dir, "lib/cn.js")))
})

test("an add --all whose lib/ cannot be written installs no component, so a rerun retries them all", (dir) => {
  const useLib = 'import { x } from "../../lib/cn.js"\n'
  const kit = makeKit("0.1.0", { alert: { "alert.jsx": useLib } })
  kit.publish("0.1.1", { alert: { "alert.jsx": useLib } }, { lib: { "cn.js": "x".repeat(1 << 20) } })
  project(dir)
  assert.equal(vanCutOff(kit, dir, "add", "--all").code, 1)
  assert.ok(!existsSync(join(dir, "ui/alert")))
  assert.equal(kit.van(dir, "add", "--all").code, 0)
  assert.ok(existsSync(join(dir, "lib/cn.js")))
})

test("an add --all that fails inside an installed dependency finishes on a rerun", (dir) => {
  const big = "x".repeat(1 << 20)
  const kit = makeKit("0.1.0", { badge: { "a.jsx": "a\n", "badge.jsx": "old\n" } })
  project(dir)
  assert.equal(kit.van(dir, "add", "badge").code, 0)
  kit.publish("0.2.0", { alert: { "alert.jsx": imports("badge") }, badge: { "a.jsx": "b\n", "badge.jsx": big } })

  assert.equal(vanCutOff(kit, dir, "add", "--all").code, 1)
  assert.equal(readFileSync(join(dir, "ui/badge/a.jsx"), "utf8"), "b\n", "fixture: badge was not half written")

  const rerun = kit.van(dir, "add", "--all")
  assert.equal(rerun.code, 0, rerun.all)
  assert.equal(readFileSync(join(dir, "ui/badge/badge.jsx"), "utf8"), big)
})

test("conflict markers name whose side is whose", () => {
  const text = mergeFile("a\n", "b\n", "c\n").content.toString()
  assert.match(text, /^<<<<<<< yours\nb\n/)
  assert.match(text, /^>>>>>>> kit$/m)
})

test("picker: keys that arrive in one read all count, and a paste cannot confirm", () => {
  const slugs = ["accordion", "button", "card", "dialog"]
  const press = (...reads) => drivePicker(createPickerState(slugs, new Set(), 10), replay(reads), () => {})
  assert.deepEqual(pickerSelection(press("\x1b[B\x1b[B", " ", "\r")), ["card"])
  assert.deepEqual(pickerSelection(press("\x1b[B\x1b[B\x1b[A ", "\r")), ["button"])
  assert.equal(press("\x1b[B\x03").cancelled, true)

  const pasted = press("a card\n", "q")
  assert.equal(pasted.cancelled, true, "the paste confirmed before q was read")
  assert.equal(press("\x1b[3~", "\r").cancelled, false, "Delete was read as escape")
})

test("picker: draws only when both ends are a terminal, with line wrap off while it is up", (dir) => {
  project(dir)
  const drawn = (tty) => {
    const preload = join(dir, "tty.cjs")
    writeFileSync(preload, `process.stdin.isTTY = true; process.stdin.setRawMode = () => {}; process.stdout.isTTY = ${tty}\n`)
    return spawnSync(process.execPath, ["--require", preload, VAN, "add", "--cwd", dir], { encoding: "utf8", input: "q" })
  }
  const shown = drawn(true)
  assert.equal(shown.status, 0, shown.stderr)
  assert.match(shown.stdout, /^\x1b\[\?25l\x1b\[\?7l[^]*select components[^]*\x1b\[\?7h\x1b\[\?25h/)
  const piped = drawn(false)
  assert.equal(piped.status, 1)
  assert.match(piped.stderr, /nothing to add/)
  assert.equal(piped.stdout, "")
})

// ── lib/ files by name ──────────────────────────────────────────────

const added = (dir) => readManifest(join(dir, "lib")).added
const libText = (dir, file) => readFileSync(join(dir, "lib", file), "utf8")

/** lib/ sources at version `n`: x imports y, and z stands alone. */
const libAt = (n) => ({
  lib: {
    "x.js": `import { y } from "./y.js"\nexport const x = ${n}\n`,
    "y.js": `export const y = ${n}\n`,
    "z.js": `export const z = ${n}\n`,
  },
})

/** A kit at 0.2.0 with x, y and z at 1, and a widget that uses none of them. */
function libKit() {
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  kit.publish("0.2.0", { widget: { "a.jsx": "a\n" } }, libAt(1))
  return kit
}

test("add data-table brings its engine, and the component exports it", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "data-table").code, 0)
  assert.ok(existsSync(join(dir, "lib/use-data-table.js")))
  const jsx = readFileSync(join(dir, "ui/data-table/data-table.jsx"), "utf8")
  const names = /^export \{([^}]*)\} from "\.\.\/\.\.\/lib\/use-data-table\.js"$/m.exec(jsx)?.[1].split(",").map((name) => name.trim())
  assert.deepEqual(names?.sort(), ["flexRender", "useDataTable"])
  for (const name of names) assert.equal(typeof engine[name], "function", `the engine has no ${name}`)
})

test("add takes a lib file by name and brings the lib files it imports", (dir) => {
  project(dir)
  const r = van(dir, "add", "use-drag-resize.js")
  assert.equal(r.code, 0, r.all)
  for (const file of ["use-drag-resize.js", "direction.jsx", "use-controllable-state.js"]) assert.ok(existsSync(join(dir, "lib", file)), file)
  assert.ok(!existsSync(join(dir, "ui")), "a lib file brought a component")
  assert.deepEqual(added(dir), ["use-drag-resize.js"])
})

test("a lib file added where no kit stylesheet is installed is a match, and update adds none", (dir) => {
  writeFileSync(join(dir, "van.config.json"), "{}\n")
  assert.equal(van(dir, "add", "schema.js").code, 0)
  const before = snapshot(dir)
  const diff = van(dir, "diff")
  assert.equal(diff.code, 0, diff.all)
  const update = van(dir, "update")
  assert.equal(update.code, 0, update.all)
  assert.deepEqual(snapshot(dir), before)
})

test("beside an added lib file, update leaves a globals.css of your own alone and still follows the kit's recorded sheets", (dir) => {
  const [mine, kits] = ["mine", "kits"].map((name) => join(dir, name))
  mkdirSync(join(mine, "styles"), { recursive: true })
  writeFileSync(join(mine, "styles/globals.css"), "body { color: red }\n")
  writeFileSync(join(mine, "van.config.json"), "{}\n")
  assert.equal(van(mine, "add", "schema.js").code, 0)
  const own = van(mine, "update", "--overwrite")
  assert.equal(own.code, 0, own.all)
  assert.equal(readFileSync(join(mine, "styles/globals.css"), "utf8"), "body { color: red }\n")

  mkdirSync(kits)
  assert.equal(van(kits, "init").code, 0)
  assert.equal(van(kits, "add", "schema.js").code, 0)
  rmSync(join(kits, "styles/typeset.css"))
  assert.equal(van(kits, "diff").code, 1)
  assert.equal(van(kits, "update").code, 0)
  assert.ok(existsSync(join(kits, "styles/typeset.css")))
})

test("a component and a lib file land in one add, and a bare name stays the component", (dir) => {
  project(dir)
  const both = van(dir, "add", "badge", "schema.js")
  assert.equal(both.code, 0, both.all)
  assert.ok(existsSync(join(dir, "ui/badge/badge.jsx")))
  assert.ok(existsSync(join(dir, "lib/schema.js")))
  assert.equal(van(dir, "add", "format").code, 0)
  assert.ok(existsSync(join(dir, "ui/format/format.jsx")))
  assert.deepEqual(added(dir), ["schema.js"])
})

test("an unknown, inherited or path-like lib name is refused before anything is written", (dir) => {
  project(dir)
  const before = snapshot(dir)
  for (const name of ["nope.js", "schema", "Schema.js", "lib/schema.js", "../lib/schema.js", "constructor", "__proto__", "hasOwnProperty"]) {
    const r = van(dir, "add", "schema.js", "badge", name)
    assert.equal(r.code, 1, `accepted ${name}`)
    assert.ok(r.err.includes(`unknown component "${name}"`), r.all)
  }
  assert.deepEqual(snapshot(dir), before)
})

test("add --dry-run of a lib file names it and writes nothing", (dir) => {
  project(dir)
  const before = snapshot(dir)
  const r = van(dir, "add", "schema.js", "--dry-run")
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /lib\/schema\.js new/)
  assert.deepEqual(snapshot(dir), before)
})

test("add skips a lib file you edited until --overwrite", (dir) => {
  project(dir)
  assert.equal(van(dir, "add", "schema.js").code, 0)
  appendFileSync(join(dir, "lib/schema.js"), "// mine\n")
  const refused = van(dir, "add", "schema.js")
  assert.equal(refused.code, 1, refused.all)
  assert.match(refused.err, /skipped schema\.js/)
  assert.match(refused.err, /van diff/)
  assert.match(libText(dir, "schema.js"), /mine/)
  assert.equal(van(dir, "add", "schema.js", "--overwrite").code, 0)
  assert.doesNotMatch(libText(dir, "schema.js"), /mine/)
})

test("a lib file add skipped is not remembered as asked for", (dir) => {
  project(dir)
  mkdirSync(join(dir, "lib"))
  writeFileSync(join(dir, "lib/schema.js"), "// mine\n")
  const r = van(dir, "add", "schema.js", "view-transition.js")
  assert.equal(r.code, 1, r.all)
  assert.doesNotMatch(r.err, /van diff/, "the hint names a command that does not cover the file")
  assert.deepEqual(added(dir), ["view-transition.js"])
})

test("a lib file already identical to the kit's is remembered", (dir) => {
  project(dir)
  mkdirSync(join(dir, "lib"))
  cpSync(join(repoRoot, "lib/schema.js"), join(dir, "lib/schema.js"))
  assert.equal(van(dir, "add", "schema.js").code, 0)
  assert.deepEqual(added(dir), ["schema.js"])
})

test("a later add or update keeps the lib files asked for before, sorted and once each", (dir) => {
  const kit = libKit()
  project(dir)
  for (const names of [["z.js"], ["x.js", "x.js"], ["z.js"], ["widget"]]) assert.equal(kit.van(dir, "add", ...names).code, 0)
  assert.deepEqual(added(dir), ["x.js", "z.js"])
  kit.publish("0.3.0", { widget: { "a.jsx": "a\n" } }, libAt(2))
  assert.equal(kit.van(dir, "update").code, 0)
  assert.deepEqual(added(dir), ["x.js", "z.js"])
})

test("under rsc a lib file added by name gets its use client directive, and diff calls it a match", (dir) => {
  project(dir, { rsc: true })
  assert.equal(van(dir, "add", "direction.jsx").code, 0)
  assert.match(libText(dir, "direction.jsx"), /^"use client"\n/)
  assert.equal(van(dir, "update").code, 0)
  const r = van(dir, "diff")
  assert.equal(r.code, 0, r.all)
})

test("diff and update follow an added lib file and its imports, with and without components", (dir) => {
  for (const components of [[], ["widget"]]) {
    const app = join(dir, String(components.length))
    mkdirSync(app)
    project(app)
    const kit = libKit()
    assert.equal(kit.van(app, "add", ...components, "x.js", "z.js").code, 0)
    writeFileSync(join(app, "lib/z.js"), "mine\n")

    const next = libAt(2).lib
    next["x.js"] += 'export { w } from "./w.js"\n'
    kit.publish("0.3.0", { widget: { "a.jsx": "a\n" } }, { lib: { ...next, "z.js": libAt(1).lib["z.js"], "w.js": "export const w = 2\n" } })
    const diff = kit.van(app, "diff")
    assert.equal(diff.code, 1, diff.all)
    for (const file of ["x", "y"]) assert.match(diff.out, new RegExp(`lib/${file}\\.js — upstream changed`))
    assert.match(diff.out, /lib\/w\.js — missing/)

    const r = kit.van(app, "update")
    assert.equal(r.code, 0, r.all)
    assert.equal(libText(app, "x.js"), next["x.js"])
    assert.equal(libText(app, "y.js"), next["y.js"])
    assert.equal(libText(app, "w.js"), "export const w = 2\n")
    assert.equal(libText(app, "z.js"), "mine\n", "update replaced a file only the consumer edited")
  }
})

test("an added lib file that both sides changed is a conflict until --overwrite", (dir) => {
  const kit = libKit()
  project(dir)
  assert.equal(kit.van(dir, "add", "z.js").code, 0)
  writeFileSync(join(dir, "lib/z.js"), "mine\n")
  kit.publish("0.3.0", {}, libAt(2))
  assert.equal(kit.van(dir, "update").code, 1)
  assert.equal(libText(dir, "z.js"), "mine\n")
  assert.equal(kit.van(dir, "update", "--overwrite").code, 0)
  assert.equal(libText(dir, "z.js"), libAt(2).lib["z.js"])
})

test("diff and update close on what they covered when lib files were added", (dir) => {
  const kit = libKit()
  project(dir)
  const closing = (command) => {
    const r = kit.van(dir, command)
    assert.equal(r.code, 0, r.all)
    return r.out.trim()
  }
  assert.equal(kit.van(dir, "add", "z.js").code, 0)
  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(closing("diff"), "✓ 1 lib file matches kit v0.2.0")
  assert.equal(closing("update"), "✓ all lib files up to date")
  assert.equal(kit.van(dir, "add", "widget", "x.js").code, 0)
  assert.equal(closing("diff"), "✓ 1 component and 2 lib files match kit v0.2.0")
  assert.equal(closing("update"), "✓ all components and lib files up to date")
})

test("a named diff or update covers that component and no added lib file", (dir) => {
  const kit = libKit()
  project(dir)
  assert.equal(kit.van(dir, "add", "widget", "z.js").code, 0)
  assert.equal(kit.van(dir, "update").code, 0)
  kit.publish("0.3.0", { widget: { "a.jsx": "a\n" } }, libAt(2))
  assert.equal(kit.van(dir, "diff", "widget").code, 0)
  assert.equal(kit.van(dir, "update", "widget").code, 0)
  assert.equal(libText(dir, "z.js"), libAt(1).lib["z.js"])
})

test("a deleted added lib file stays gone, and one another added file imports comes back", (dir) => {
  const kit = libKit()
  project(dir)
  assert.equal(kit.van(dir, "add", "x.js", "z.js").code, 0)
  rmSync(join(dir, "lib/z.js"))
  rmSync(join(dir, "lib/y.js"))
  kit.publish("0.3.0", { widget: { "a.jsx": "a\n" } }, libAt(2))
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.ok(!existsSync(join(dir, "lib/z.js")), "update restored a file the consumer deleted")
  assert.equal(libText(dir, "y.js"), libAt(2).lib["y.js"])
  assert.equal(kit.van(dir, "diff").code, 0)

  rmSync(join(dir, "lib/x.js"))
  const none = kit.van(dir, "update")
  assert.equal(none.code, 1, none.all)
  assert.match(none.err, /no vanillin components found/)
  assert.ok(!existsSync(join(dir, "lib/x.js")))
})

test("a lib file left by a removed component is ignored beside an added one", (dir) => {
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  const gadget = { "b.jsx": 'import { y } from "../../lib/y.js"\n' }
  kit.publish("0.2.0", { gadget }, libAt(1))
  project(dir)
  assert.equal(kit.van(dir, "add", "gadget", "z.js").code, 0)
  rmSync(join(dir, "ui/gadget"), { recursive: true })
  kit.publish("0.3.0", { gadget }, libAt(2))
  assert.equal(kit.van(dir, "update").code, 0)
  assert.equal(libText(dir, "z.js"), libAt(2).lib["z.js"])
  assert.equal(libText(dir, "y.js"), libAt(1).lib["y.js"])
})

test("an added lib file the kit dropped is left alone", (dir) => {
  const kit = libKit()
  project(dir)
  assert.equal(kit.van(dir, "add", "x.js", "z.js").code, 0)
  rmSync(join(kit.root, "lib/z.js"))
  const { "z.js": _, ...rest } = libAt(2).lib
  kit.publish("0.3.0", {}, { lib: rest })
  const r = kit.van(dir, "update")
  assert.equal(r.code, 0, r.all)
  assert.equal(libText(dir, "x.js"), rest["x.js"])
  assert.equal(libText(dir, "z.js"), libAt(1).lib["z.js"])
  assert.equal(kit.van(dir, "diff").code, 0)
})

test("add and update refuse an older kit over a lib file added by name", (dir) => {
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  project(dir)
  kit.publish("0.10.0", {}, libAt(2))
  assert.equal(kit.van(dir, "add", "z.js").code, 0)
  kit.publish("0.9.0", {}, libAt(1))
  for (const command of [["add", "z.js"], ["update"]]) {
    const r = kit.van(dir, ...command)
    assert.equal(r.code, 1, r.all)
    assert.match(r.err, /lib is from kit v0\.10\.0/)
    assert.equal(libText(dir, "z.js"), libAt(2).lib["z.js"])
  }
  assert.equal(kit.van(dir, "add", "z.js", "--overwrite").code, 0)
  assert.equal(libText(dir, "z.js"), libAt(1).lib["z.js"])
})

test("a lib/.van.json with no added list, or a broken one, covers no lib file by name", (dir) => {
  const kit = makeKit("0.1.0", { seed: { "s.jsx": "s\n" } })
  const widget = { "a.jsx": 'import { z } from "../../lib/z.js"\n' }
  kit.publish("0.2.0", { widget }, libAt(1))
  project(dir)
  assert.equal(kit.van(dir, "add", "widget").code, 0)
  assert.ok(!("added" in readManifest(join(dir, "lib"))), "a component's lib file was recorded as asked for")
  rmSync(join(dir, "ui/widget"), { recursive: true })
  writeFileSync(join(dir, "evil.js"), "mine\n")
  kit.publish("0.3.0", { widget }, libAt(2))
  for (const value of [undefined, "z.js", 7, null, {}, ["../evil.js", "constructor", "", null, ["z.js"]]]) {
    if (value !== undefined) setKey(join(dir, "lib/.van.json"), "added", value)
    for (const command of ["diff", "update"]) {
      const r = kit.van(dir, command)
      assert.equal(r.code, 1, `${command} with ${JSON.stringify(value)}: ${r.all}`)
      assert.match(r.err, /no vanillin components found/)
    }
  }
  assert.equal(readFileSync(join(dir, "evil.js"), "utf8"), "mine\n")
  assert.equal(libText(dir, "z.js"), libAt(1).lib["z.js"])
  setKey(join(dir, "lib/.van.json"), "added", "z.js")
  assert.equal(kit.van(dir, "add", "x.js").code, 0)
  assert.deepEqual(added(dir), ["x.js"])
})

// ── summary ─────────────────────────────────────────────────────────

rmSync(scratch, { recursive: true, force: true })
console.log(`cli: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

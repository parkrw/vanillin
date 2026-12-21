/**
 * Compatibility floors: the React peer range, the Node engines range, and the
 * README sentences that state them.
 * Named .unit.mjs so the browser test runner ignores it.
 *
 * These are drift guards, not style checks. package.json carried no
 * peerDependencies at all while ui/select, ui/combobox and ui/resizable took
 * `ref` as a plain prop and ui/form imported useActionState — so a React 18
 * install warned about nothing and the refs silently never attached. Each test
 * asserts the coupling still exists before asserting the declaration covers it,
 * so a floor that stops being true fails loudly instead of quietly over-claiming.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { HEADER, fragmentNames, guard, hasVersion, parseFragment, release, renderSection } from "../scripts/changelog.mjs"
import { buildInventory, classNames, cssClasses } from "../scripts/inventory.mjs"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"))
const readme = readFileSync(join(repoRoot, "README.md"), "utf8")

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

/** Lowest version a range admits, as [major, minor]. Handles ">=x.y" and "^x.y". */
function rangeFloor(range) {
  const m = /^[>^~=\s]*(\d+)(?:\.(\d+))?/.exec(range)
  assert.ok(m, `cannot read a floor out of the range "${range}"`)
  return [Number(m[1]), Number(m[2] ?? 0)]
}

function jsxFiles() {
  return readdirSync(join(repoRoot, "ui"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      readdirSync(join(repoRoot, "ui", d.name))
        .filter((f) => f.endsWith(".jsx"))
        .map((f) => [`${d.name}/${f}`, join(repoRoot, "ui", d.name, f)]),
    )
}

// ── React ───────────────────────────────────────────────────────────

// APIs with no React 18 equivalent. `ref` as a destructured prop is the quiet
// one: on 18 it is an ordinary prop name, so the ref never attaches and nothing
// throws.
const REACT_19_ONLY = [
  [/^\s{2}ref,\s*$/m, "takes `ref` as a plain prop (React 19 ref-as-prop)"],
  [/\buseActionState\b/, "imports useActionState"],
  [/\buseFormStatus\b/, "imports useFormStatus"],
]

test("the React 19 coupling is real, and peerDependencies excludes 18", () => {
  const coupled = []
  for (const [file, path] of jsxFiles()) {
    const src = readFileSync(path, "utf8")
    for (const [pattern, why] of REACT_19_ONLY) {
      if (pattern.test(src)) coupled.push(`ui/${file} ${why}`)
    }
  }
  // Precondition. Without this the range check below would pass on a kit that
  // no longer needs 19 at all, over-claiming the floor.
  assert.ok(
    coupled.length > 0,
    "no ui/ component uses a React-19-only API any more — the peer range can drop to >=18, and this test should go with it",
  )

  const peers = pkg.peerDependencies
  assert.ok(peers, "package.json declares no peerDependencies, so a React 18 install warns about nothing")
  for (const name of ["react", "react-dom"]) {
    const range = peers[name]
    assert.ok(range, `peerDependencies is missing "${name}"`)
    // Optional, or npm installs react+react-dom+scheduler into a project that
    // has none — the CLI is Node-stdlib only and must not drag React in. A
    // React 18 project still fails ERESOLVE either way; only this case differs.
    assert.equal(
      pkg.peerDependenciesMeta?.[name]?.optional,
      true,
      `peerDependenciesMeta.${name}.optional is not true, so \`npm i -D vanillin\` pulls React into a project that has none`,
    )
    // Counter-precondition: "*" and ">=18" both satisfy "a range exists".
    const [major] = rangeFloor(range)
    assert.ok(
      major >= 19,
      `peerDependencies.${name} is "${range}", which admits React ${major}. These need 19:\n    ${coupled.join("\n    ")}`,
    )
  }
})

// ── Node ────────────────────────────────────────────────────────────

// Node APIs newer than 18.17, with the release each landed in. `van` is
// stdlib-only and ships to consumers, so one of these makes engines a lie.
const NODE_APIS = [
  [/import\.meta\.(dirname|filename)/, [20, 11]],
  [/\bstyleText\b/, [20, 12]],
  [/\b(Object|Map)\.groupBy\b/, [21, 0]],
  [/\bnavigator\.\w/, [21, 0]],
  [/\bArray\.fromAsync\b/, [22, 0]],
  [/\bPromise\.withResolvers\b/, [22, 0]],
  [/\bglob(Sync)?\s*\(/, [22, 0]],
  [/\bprocess\.getBuiltinModule\b/, [22, 3]],
  [/\bRegExp\.escape\b/, [23, 0]],
]

test("the Node floor is declared, and the CLI stays inside it", () => {
  const range = pkg.engines?.node
  assert.ok(range, 'package.json declares no engines.node — `van` runs on whatever the consumer has')
  const floor = rangeFloor(range)

  const sources = [
    ["bin/van.mjs", join(repoRoot, "bin", "van.mjs")],
    ...readdirSync(join(repoRoot, "scripts"))
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => [`scripts/${f}`, join(repoRoot, "scripts", f)]),
  ]
  // Precondition: an empty or mis-rooted file list would make the scan below
  // pass by finding nothing.
  assert.ok(sources.length > 1, `expected bin/van.mjs plus scripts/*.mjs, found ${sources.length}`)

  for (const [label, path] of sources) {
    const src = readFileSync(path, "utf8")
    for (const [pattern, [major, minor]] of NODE_APIS) {
      if (!pattern.test(src)) continue
      const newer = major > floor[0] || (major === floor[0] && minor > floor[1])
      assert.ok(
        !newer,
        `${label} uses ${pattern.source}, which needs Node ${major}.${minor}, but engines.node is "${range}"`,
      )
    }
  }
})

// ── README ──────────────────────────────────────────────────────────

test("README states both floors, and states the ones package.json declares", () => {
  const [reactMajor] = rangeFloor(pkg.peerDependencies.react)
  const [nodeMajor, nodeMinor] = rangeFloor(pkg.engines.node)

  assert.match(readme, /^## Browser support$/m, "README has no `## Browser support` section")
  assert.match(readme, /^## Cascade & naming$/m, "README has no `## Cascade & naming` section")

  // Counter-precondition: the tagline used to read "Only React is required."
  // with no version, which is exactly the gap this task closed. A section
  // heading alone does not fix that.
  const tagline = readme.split("\n")[2]
  assert.match(
    tagline,
    new RegExp(`React ${reactMajor}`),
    `README's tagline does not name the React floor package.json declares (${reactMajor}):\n    ${tagline}`,
  )
  assert.ok(
    readme.includes(`${nodeMajor}.${nodeMinor}`),
    `README never mentions the Node floor package.json declares (${nodeMajor}.${nodeMinor})`,
  )
  assert.match(readme, /Firefox ESR 115 fails hard/, "the browser section names no browser that fails")
})

// ── The frozen v1 consumer ──────────────────────────────────────────
//
// tests/fixtures/compat/v1/project is a project as v1 wrote it; its README
// says how. Each test runs the current CLI against a temporary copy, so a
// format, path or hash change that strands a v1 project fails here, before
// the tag, where every other test only checks the kit against itself.

// A realpath: under a symlinked tmpdir (macOS /var) a script whose entry check compares
// resolved paths would exit 0 having run nothing.
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "van-compat-")))
const FIXTURE = join(repoRoot, "tests", "fixtures", "compat", "v1")
const VAN = join(repoRoot, "bin", "van.mjs")

// The fixture's own bytes. A digest that moved means someone regenerated or
// edited the fixture, and every test below would then check the current kit
// against itself.
const FIXTURE_DIGEST = "sha256-ezpj1W73ouNSTw+9CU+WpRvJpNV9OK1oVeCeASxBdAY="

// What the consumer holds from the kit, as fixture path -> kit path.
const FROM_KIT = {
  "components/ui/separator/separator.css": "ui/separator/separator.css",
  "components/ui/separator/separator.jsx": "ui/separator/separator.jsx",
  "components/lib/cn.js": "lib/cn.js",
  "styles/globals.css": "styles/globals.css",
  "styles/defaults.css": "styles/defaults.css",
  "styles/forced-colors.css": "styles/forced-colors.css",
  "styles/typeset.css": "styles/typeset.css",
}
// The two the consumer edited, each with a string only their edit contains.
const EDITED = {
  "components/ui/separator/separator.css": ".separator--dashed",
  "components/lib/cn.js": "export const cx = cn",
}

function treeFiles(dir, rel = "") {
  return readdirSync(join(dir, rel), { withFileTypes: true })
    .flatMap((e) => {
      const path = rel ? `${rel}/${e.name}` : e.name
      return e.isDirectory() ? treeFiles(dir, path) : [path]
    })
    .sort()
}

function treeDigest(dir) {
  const h = createHash("sha256")
  for (const rel of treeFiles(dir)) {
    h.update(`${rel}\0`)
    h.update(readFileSync(join(dir, rel)))
    h.update("\0")
  }
  return `sha256-${h.digest("base64")}`
}

// Preloaded into the CLI in place of global fetch: GitHub's copy of a v1.0.0
// file is the one under release/, anything else a 404, and every URL asked
// for is logged.
const FETCH_STUB = join(scratch, "fetch-release.cjs")
writeFileSync(
  FETCH_STUB,
  `const { appendFileSync, existsSync, readFileSync } = require("node:fs")
const { join } = require("node:path")
const { VAN_TEST_RELEASE: release, VAN_TEST_FETCH_LOG: log } = process.env
const prefix = "https://raw.githubusercontent.com/parkrw/vanillin/v1.0.0/"
globalThis.fetch = async (input) => {
  const url = String(input)
  appendFileSync(log, url + "\\n")
  const path = url.startsWith(prefix) && join(release, decodeURIComponent(url.slice(prefix.length)))
  return path && existsSync(path) ? new Response(readFileSync(path)) : new Response(null, { status: 404 })
}
`,
)

let copies = 0

/** A fresh copy of the v1 project, and a runner for any kit's CLI against it. */
function v1Project() {
  const work = join(scratch, `project-${++copies}`)
  const dir = join(work, "project")
  cpSync(join(FIXTURE, "project"), dir, { recursive: true })
  const log = join(work, "fetch.log")
  writeFileSync(log, "")
  const run = (bin, ...args) => {
    const r = spawnSync(process.execPath, ["--require", FETCH_STUB, bin, ...args, "--cwd", dir], {
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1", VAN_TEST_RELEASE: join(FIXTURE, "release"), VAN_TEST_FETCH_LOG: log },
    })
    return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }
  }
  return {
    dir,
    van: (...args) => run(VAN, ...args),
    run,
    read: (rel) => readFileSync(join(dir, rel), "utf8"),
    fetched: () => readFileSync(log, "utf8").split("\n").filter(Boolean),
  }
}

/** Exit 0 or 1 and no stack trace: anything else is the CLI crashing on a v1 project. */
function assertNoCrash(r, what) {
  assert.ok(r.code === 0 || r.code === 1, `${what} exited ${r.code}:\n${r.all}`)
  assert.doesNotMatch(r.err, /^\s+at .+:\d+:\d+\)?$|\b(Type|Reference|Syntax|Range)Error\b/m, `${what} crashed:\n${r.err}`)
}

/** `van diff --all` output as fixture path -> label. */
function diffLabels(out) {
  const labels = {}
  let slug = null
  for (const line of out.split("\n")) {
    if (!line.startsWith(" ")) {
      // `separator (installed from v1.0.0)` opens a component; `components/lib` a substrate dir.
      slug = / \(/.test(line) ? line.split(" ")[0] : null
      continue
    }
    const m = /^ {2}(.+?) — (.+)$/.exec(line)
    if (m) labels[slug ? `components/ui/${slug}/${m[1]}` : m[1]] = m[2]
  }
  return labels
}

/** The kit as `npm i` installs it, with no git history, so a base can only come from the release; labeled v1.0.0, because update refuses a kit older than the project's. */
function kitCopy() {
  const root = join(scratch, `kit-${++copies}`)
  for (const d of ["bin", "scripts", "styles", "lib", "ui"]) cpSync(join(repoRoot, d), join(root, d), { recursive: true })
  for (const f of ["package.json", "registry.json", "CHANGELOG.md"]) cpSync(join(repoRoot, f), join(root, f))
  for (const [f, key] of [["package.json", "version"], ["registry.json", "kitVersion"]]) {
    const path = join(root, f)
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), [key]: "1.0.0" }, null, 2) + "\n")
  }
  return root
}

test("the v1 fixture is byte-frozen", () => {
  assert.equal(treeFiles(FIXTURE).length, 17, `tests/fixtures/compat/v1 holds ${treeFiles(FIXTURE).length} files, not the 17 it was captured with`)
  assert.equal(
    treeDigest(FIXTURE),
    FIXTURE_DIGEST,
    "tests/fixtures/compat/v1 changed. It is what v1 wrote and is never regenerated: restore it from git. A new project shape is a new tests/fixtures/compat/v2/ beside it.",
  )
})

test("npm run contracts leaves the v1 fixture alone", () => {
  const root = join(scratch, "contracts")
  for (const d of ["scripts", "styles", "lib", "ui", "tests/fixtures"]) cpSync(join(repoRoot, d), join(root, d), { recursive: true })
  for (const f of ["package.json", "registry.json"]) cpSync(join(repoRoot, f), join(root, f))
  const steps = /^node (\S+) --write(?: && node (\S+) --write)*$/.test(pkg.scripts.contracts)
  assert.ok(steps, `package.json's contracts script is no longer a chain of \`node <script> --write\`: "${pkg.scripts.contracts}"`)
  const scripts = [...pkg.scripts.contracts.matchAll(/node (\S+) --write/g)].map((m) => m[1])
  assert.ok(scripts.includes("scripts/inventory.mjs"), "contracts no longer regenerates the inventory snapshot")
  for (const script of scripts) {
    const r = spawnSync(process.execPath, [join(root, script), "--write"], { cwd: root, encoding: "utf8" })
    assert.equal(r.status, 0, `${script} --write failed in a copy of the kit:\n${r.stdout}${r.stderr}`)
    assert.match(r.stdout, /up to date|wrote|recorded/i, `${script} --write printed nothing in a copy of the kit — did it run?`)
  }
  assert.equal(treeDigest(join(root, "tests", "fixtures", "compat", "v1")), FIXTURE_DIGEST, "a contracts generator rewrote the frozen fixture")
})

test("van build succeeds on the v1 project", () => {
  const p = v1Project()
  const r = p.van("build")
  assert.equal(r.code, 0, r.all)
  assert.match(p.read("styles/van.css"), /^\/\* Generated by van/)
  assert.match(p.read("styles/van.css"), /0\.75rem/, "the v1 config's radius did not reach van.css")
})

test("van diff tells the v1 project's edits from what the kit gave it", () => {
  const p = v1Project()
  const r = p.van("diff", "--all")
  assertNoCrash(r, "van diff")
  assert.doesNotMatch(r.err, /^error /m, `van diff refused the v1 project:\n${r.err}`)
  assert.equal(r.code, 1, `two files are edited, so diff must exit 1:\n${r.all}`)
  const labels = diffLabels(r.out)
  for (const path of Object.keys(FROM_KIT)) {
    const label = labels[path] ?? "up to date"
    if (path in EDITED) {
      assert.match(label, /edited/, `${path} is the consumer's edit but diff says "${label}" — update would overwrite it`)
    } else {
      assert.doesNotMatch(label, /edited|not recorded|missing|differs/, `${path} is as the kit gave it but diff says "${label}"`)
    }
  }
})

test("van update brings the v1 project forward without crashing or clobbering an edit", () => {
  const p = v1Project()
  const van = join(kitCopy(), "bin", "van.mjs")
  const before = Object.fromEntries(Object.keys(EDITED).map((rel) => [rel, p.read(rel)]))
  const r = p.run(van, "update")
  assertNoCrash(r, "van update")
  assert.doesNotMatch(r.err, /^error /m, `van update refused the v1 project:\n${r.err}`)
  assert.doesNotMatch(r.all, /\bfailed\b/, r.all)
  if (r.code === 1) assert.match(r.err, /conflict/, `update exited 1 without naming a conflict:\n${r.all}`)

  for (const [rel, edit] of Object.entries(EDITED)) {
    const dir = join(p.dir, dirname(rel))
    const backups = readdirSync(dir).filter((f) => f.startsWith(`${basename(rel)}.orig`))
    const kept = p.read(rel).includes(edit) || backups.some((f) => readFileSync(join(dir, f), "utf8").includes(edit))
    assert.ok(kept, `${rel}: the consumer's edit is gone from the file and from any .orig — update clobbered it:\n${r.all}`)
    if (p.read(rel) !== before[rel]) assert.ok(r.all.includes(rel), `${rel} changed but update did not say so:\n${r.all}`)
  }
  for (const [rel, kitPath] of Object.entries(FROM_KIT)) {
    if (rel in EDITED || !existsSync(join(repoRoot, kitPath))) continue
    assert.ok(readFileSync(join(p.dir, rel)).equals(readFileSync(join(repoRoot, kitPath))), `${rel} is not the current kit's copy after update`)
  }

  const after = p.run(van, "diff", "--all")
  for (const [path, label] of Object.entries(diffLabels(after.out))) {
    assert.doesNotMatch(label, /upstream changed|new upstream file|missing/, `after update, diff still says ${path}: "${label}"`)
  }
})

test("a later kit's change merges into the v1 edit, from the release's copy of the base", () => {
  const kit = kitCopy()
  const css = join(kit, "ui", "separator", "separator.css")
  writeFileSync(css, `/* upstream change */\n${readFileSync(css, "utf8")}`)
  const cn = join(kit, "lib", "cn.js")
  writeFileSync(cn, `${readFileSync(cn, "utf8")}\n// upstream change\n`)

  const p = v1Project()
  const r = p.run(join(kit, "bin", "van.mjs"), "update")
  assertNoCrash(r, "van update")
  assert.match(r.out, /separator\.css merged$/m, r.all)
  const merged = p.read("components/ui/separator/separator.css")
  assert.match(merged, /upstream change/)
  assert.ok(merged.includes(EDITED["components/ui/separator/separator.css"]), "the merge dropped the consumer's rule")
  assert.ok(
    p.fetched().includes("https://raw.githubusercontent.com/parkrw/vanillin/v1.0.0/ui/separator/separator.css"),
    `the base was not fetched from the v1.0.0 release: ${p.fetched().join(", ") || "nothing fetched"}`,
  )

  // lib/ has no merge path: an edit the kit also changed is kept, reported,
  // and the run ends pointing at what changed.
  assert.equal(r.code, 1, r.all)
  assert.ok(p.read("components/lib/cn.js").includes(EDITED["components/lib/cn.js"]), "update overwrote the consumer's lib edit")
  assert.match(r.out, /components\/lib\/cn\.js edited locally, and upstream changed/, r.all)
  const pointer = /what changed in the kit, and why: (.+)$/m.exec(r.err)
  assert.ok(pointer, `a conflicted update does not point at CHANGELOG.md:\n${r.err}`)
  assert.equal(realpathSync(resolve(p.dir, pointer[1])), realpathSync(join(kit, "CHANGELOG.md")))
})

test("a v1 project stamped with an unknown schemaVersion is refused before anything is written", () => {
  for (const rel of ["van.config.json", "components/ui/separator/.van.json", "styles/.van.json"]) {
    const p = v1Project()
    const doc = JSON.parse(p.read(rel))
    writeFileSync(join(p.dir, rel), JSON.stringify({ ...doc, schemaVersion: 99 }, null, 2) + "\n")
    const before = treeDigest(p.dir)
    for (const command of ["diff", "update", "build"]) {
      const r = p.van(command)
      assertNoCrash(r, `van ${command}`)
      assert.equal(r.code, 1, `${rel} at schemaVersion 99: van ${command} exited 0`)
      assert.match(r.err, /schemaVersion 99, a format this van does not know/, `${rel}: van ${command} said:\n${r.all}`)
      assert.equal(treeDigest(p.dir), before, `${rel} at schemaVersion 99: van ${command} wrote to the project`)
    }
  }
})

// ── Inventory ───────────────────────────────────────────────────────

test("the inventory reads every literal className, and only literals", () => {
  const src = `
    // className="in-a-comment"
    const label = "className: 'in-a-string'"
    export function Part({ className = "", tone, ...rest }) {
      return (
        <div className="part part--plain" data-x="1">
          <span className={cn("part-icon", tone === "warn" ? "part-icon--warn" : null, className)} />
          <b className={\`part-\${tone}\`} />
          <i {...{ className: open ? "part-open" : "part-shut" }} />
          <u className={styles.u} />
        </div>
      )
    }`
  assert.deepEqual(
    [...classNames(src)].sort(),
    ["part", "part--plain", "part-icon", "part-icon--warn", "part-open", "part-shut"],
  )
})

test("the inventory records a lib/ file's data-* writes under lib/<file>, and every class a component applies", () => {
  const inventory = buildInventory(repoRoot)
  // Popover, tooltip and select CSS select on these; only lib writes them.
  assert.deepEqual(Object.keys(inventory["lib/anchor-position.js"]?.data ?? {}), ["data-align", "data-side"])
  assert.deepEqual(inventory["lib/use-drag-resize.js"]?.data, { "data-dragging": [""] })
  // No stylesheet rule names .breadcrumb; the component applies it.
  assert.ok(!cssClasses(readFileSync(join(repoRoot, "ui/breadcrumb/breadcrumb.css"), "utf8")).has("breadcrumb"))
  assert.ok(inventory.breadcrumb.classes.includes("breadcrumb"), "breadcrumb's root class is not in the inventory")
  assert.ok(!Object.keys(inventory).some((key) => key.startsWith("tests/")), "the inventory reached into tests/")
})

test("inventory --write records a rename's new name and keeps the old one; only --breaking drops it", () => {
  const root = join(scratch, "inventory-write")
  for (const d of ["scripts", "lib", "ui"]) cpSync(join(repoRoot, d), join(root, d), { recursive: true })
  mkdirSync(join(root, "tests", "fixtures"), { recursive: true })
  for (const f of ["package.json", "registry.json", "tests/fixtures/inventory.json"]) cpSync(join(repoRoot, f), join(root, f))
  const script = join(root, "scripts", "inventory.mjs")
  const run = (...flags) => spawnSync(process.execPath, [script, ...flags], { cwd: root, encoding: "utf8" })
  const names = () => readFileSync(join(root, "tests/fixtures/inventory.json"), "utf8")
  assert.ok(names().includes('"accordion-trigger"') && !names().includes('"accordion-button"'), "the snapshot copy does not start from the kit's names")
  assert.equal(run().status, 0, "the unchanged copy already drifts")

  for (const rel of treeFiles(join(root, "ui", "accordion"))) {
    const path = join(root, "ui", "accordion", rel)
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("accordion-trigger", "accordion-button"))
  }

  const dry = run()
  assert.equal(dry.status, 1, "a dry run passes a rename")
  assert.match(dry.stdout, /gone from ui\/ and lib\/:\n(?: {2}.*\n)* {2}accordion: \.accordion-trigger\n/)
  const before = names()
  const write = run("--write")
  assert.equal(write.status, 1, `--write accepted a removal:\n${write.stdout}${write.stderr}`)
  assert.match(write.stderr, /accordion: \.accordion-trigger[\s\S]*--write --breaking/)
  assert.notEqual(names(), before, "--write did not record the addition")
  assert.ok(names().includes('"accordion-trigger"'), "--write dropped the removed name")
  assert.ok(names().includes('"accordion-button"'), "--write did not record the new name")

  const breaking = run("--write", "--breaking")
  assert.equal(breaking.status, 0, `--write --breaking failed:\n${breaking.stdout}${breaking.stderr}`)
  assert.ok(!names().includes('"accordion-trigger"'), "--breaking kept the removed name")
  assert.ok(names().includes('"accordion-button"'))
  assert.match(run().stdout, /up to date/)
})

// ── Changelog ───────────────────────────────────────────────────────

test("a fragment is `type(scope): summary`, then detail after a blank line", () => {
  assert.deepEqual(parseFragment("fix(cli): update keeps edits\n\nFirst paragraph\nwrapped.\n\nSecond.\n"), {
    type: "fix",
    scope: "cli",
    summary: "update keeps edits",
    body: ["First paragraph wrapped.", "Second."],
  })
  assert.deepEqual(parseFragment("feat: a scope is optional"), { type: "feat", scope: null, summary: "a scope is optional", body: [] })
  for (const [text, why] of [
    ["", /blank/],
    ["   \n", /blank/],
    ["- fix(cli): a list marker", /not `type\(scope\): summary`/],
    ["update keeps edits", /not `type\(scope\): summary`/],
    ["fix(cli): summary\ndetail glued on", /blank line/],
    ["fix(cli): summary\n\n- one\n- two", /as a list \("- one"\)/],
    ["fix(cli): summary\n\nIntro.\n\n1. step", /as a list \("1\. step"\)/],
    ["fix(cli): summary\n\nA paragraph\n  * tucked in", /as a list/],
  ]) {
    assert.match(parseFragment(text).error ?? "", why, JSON.stringify(text))
  }
})

test("a release files each fragment under the Keep a Changelog heading its type names", () => {
  const text = renderSection("1.2.0", "2026-12-10", [
    parseFragment("fix(cli): b fixed"),
    parseFragment("feat(chart): a new chart\n\nWith detail."),
    parseFragment("change(format): a changed default"),
    parseFragment("deprecate(sheet): side prop"),
    parseFragment("remove(cli): an old flag"),
    parseFragment("security(lib): an escape"),
    parseFragment("fix: a fixed thing with no scope"),
    parseFragment("perf(chart): faster draws"),
    parseFragment("test(tabs): a new suite"),
  ])
  assert.equal(
    text,
    [
      "## [1.2.0] - 2026-12-10",
      "",
      "### Added",
      "",
      "- chart: a new chart",
      "",
      "  With detail.",
      "",
      "### Changed",
      "",
      "- chart: faster draws",
      "- format: a changed default",
      "",
      "### Deprecated",
      "",
      "- sheet: side prop",
      "",
      "### Removed",
      "",
      "- cli: an old flag",
      "",
      "### Fixed",
      "",
      "- a fixed thing with no scope",
      "- cli: b fixed",
      "",
      "### Security",
      "",
      "- lib: an escape",
      "",
      "### Internal",
      "",
      "- tabs: a new suite",
      "",
    ].join("\n"),
  )
})

test("test, ci, docs, chore and build fragments file under Internal, last", () => {
  const text = renderSection("1.2.0", "2026-12-10", ["test", "ci", "docs", "chore", "build", "security"].map((type) => parseFragment(`${type}: a ${type} change`)))
  assert.equal(
    text,
    "## [1.2.0] - 2026-12-10\n\n### Security\n\n- a security change\n\n### Internal\n\n- a build change\n- a chore change\n- a ci change\n- a docs change\n- a test change\n",
  )
})

/** A throwaway tree with package.json at `version`, the given files, and a git history. */
function changelogTree(version, files = {}) {
  const root = join(scratch, `changelog-${++copies}`)
  mkdirSync(join(root, "changelog.d"), { recursive: true })
  writeFileSync(join(root, "package.json"), JSON.stringify({ version }) + "\n")
  writeFileSync(join(root, "changelog.d", "README.md"), "# fragments\n")
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" })
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`)
    return r.stdout
  }
  git("init", "-q", "-b", "trunk")
  const tree = {
    root,
    git,
    write(rel, text) {
      mkdirSync(dirname(join(root, rel)), { recursive: true })
      writeFileSync(join(root, rel), text)
      return tree
    },
    bump(next) {
      writeFileSync(join(root, "package.json"), JSON.stringify({ version: next }) + "\n")
      return tree
    },
    commit(message = "change") {
      git("add", "-A")
      git("commit", "-q", "--allow-empty", "-m", message)
      return tree
    },
    branch() {
      git("switch", "-q", "-c", "work")
      return tree
    },
    guard: () => guard({ root, base: "trunk" }),
  }
  return tree.commit("base")
}

const RELEASED = `${HEADER}\n## [1.0.0] - 2026-11-01\n\n### Added\n\n- the first thing\n`

test("release folds the fragments under package.json's version and deletes them", () => {
  const t = changelogTree("1.1.0", {
    "CHANGELOG.md": RELEASED,
    "changelog.d/a.md": "feat(chart): a new chart\n",
    "changelog.d/b.md": "fix(cli): a fix\n",
  })
  const logs = []
  const check = release({ root: t.root, date: "2026-12-10", check: true, log: (s) => logs.push(s) })
  assert.equal(check.wrote, false)
  assert.equal(readFileSync(join(t.root, "CHANGELOG.md"), "utf8"), RELEASED, "--check wrote CHANGELOG.md")
  assert.ok(existsSync(join(t.root, "changelog.d", "a.md")), "--check deleted a fragment")
  assert.match(logs.join("\n"), /## \[1\.1\.0\] - 2026-12-10/)

  release({ root: t.root, date: "2026-12-10", log: () => {} })
  const text = readFileSync(join(t.root, "CHANGELOG.md"), "utf8")
  assert.ok(text.startsWith(`${HEADER}\n## [1.1.0] - 2026-12-10\n\n### Added\n\n- chart: a new chart\n\n### Fixed\n\n- cli: a fix\n\n## [1.0.0]`), text)
  assert.deepEqual(readdirSync(join(t.root, "changelog.d")), ["README.md"])

  t.write("changelog.d/c.md", "fix: later\n")
  assert.throws(() => release({ root: t.root, date: "2026-12-11", log: () => {} }), /already has a section for 1\.1\.0 — bump/)
  assert.ok(existsSync(join(t.root, "changelog.d", "c.md")), "a refused release deleted a fragment")
})

test("release refuses a malformed fragment, an empty changelog.d and a bad date, writing nothing", () => {
  const t = changelogTree("1.1.0", { "CHANGELOG.md": RELEASED, "changelog.d/a.md": "fix(cli): fine\n", "changelog.d/b.md": "no type here\n" })
  assert.throws(() => release({ root: t.root, log: () => {} }), /changelog\.d\/b\.md opens with "no type here"/)
  assert.equal(readFileSync(join(t.root, "CHANGELOG.md"), "utf8"), RELEASED)
  assert.equal(readdirSync(join(t.root, "changelog.d")).length, 3)
  const dated = changelogTree("1.1.0", { "CHANGELOG.md": RELEASED, "changelog.d/a.md": "fix(cli): fine\n" })
  assert.throws(() => release({ root: dated.root, date: "10/12/2026", log: () => {} }), /YYYY-MM-DD/)
  assert.ok(existsSync(join(dated.root, "changelog.d", "a.md")), "a refused release deleted a fragment")
  const empty = changelogTree("1.1.0", { "CHANGELOG.md": RELEASED })
  assert.throws(() => release({ root: empty.root, log: () => {} }), /no fragments/)
})

test("guard: every change owes a fragment, kit or not", () => {
  const files = { "CHANGELOG.md": RELEASED, "ui/x/x.css": ".x {}\n", "site/a.js": "1\n", "tests/t.mjs": "1\n" }
  for (const path of ["ui/x/x.css", "lib/y.js", "styles/z.css", "bin/van.mjs", "site/a.js", "tests/t.mjs", ".github/workflows/ci.yml", "docs/A.md"]) {
    const t = changelogTree("1.0.0", files).branch().write(path, "changed\n").commit()
    const problems = t.guard()
    assert.equal(problems.length, 1, `${path} with no fragment passed`)
    assert.match(problems[0], /adds no changelog\.d\/<slug>\.md fragment, and every pull request adds one/)
    assert.match(problems[0], /changelog\.d\/README\.md/)
    t.write("changelog.d/x.md", "test(x): x is covered\n").commit()
    assert.deepEqual(t.guard(), [], `${path} with a fragment`)
  }

  const internal = changelogTree("1.0.0", files).branch().write("tests/t.mjs", "2\n").write("changelog.d/t.md", "test(tabs): a new suite\n").commit()
  assert.deepEqual(internal.guard(), [])
  const logs = []
  const next = changelogTree("1.1.0", { "CHANGELOG.md": RELEASED, "changelog.d/t.md": "test(tabs): a new suite\n" })
  release({ root: next.root, date: "2026-12-10", check: true, log: (s) => logs.push(s) })
  assert.match(logs.join("\n"), /### Internal\n\n- tabs: a new suite/)

  const pruned = changelogTree("1.0.0", { ...files, "changelog.d/old.md": "fix: old\n" }).branch()
  pruned.git("rm", "-q", "changelog.d/old.md")
  assert.match(pruned.commit().guard().join("\n"), /adds no changelog\.d\/<slug>\.md fragment/, "deleting a fragment outside a release")

  const reworded = changelogTree("1.0.0", { ...files, "changelog.d/old.md": "fix: old\n" }).branch().write("changelog.d/old.md", "fix: old, reworded\n").commit()
  assert.match(reworded.guard().join("\n"), /adds no changelog\.d\/<slug>\.md fragment/, "editing a fragment is not adding one")

  const onlyFragment = changelogTree("1.0.0", files).branch().write("changelog.d/n.md", "docs: a note\n").commit()
  assert.deepEqual(onlyFragment.guard(), [], "a PR that only adds its fragment")

  const handEdit = changelogTree("1.0.0", files).branch().write("CHANGELOG.md", RELEASED.replace("the first thing", "reworded")).write("changelog.d/h.md", "docs: reword\n").commit()
  assert.match(handEdit.guard().join("\n"), /differs from what `npm run changelog` writes/, "a fragment does not excuse a hand edit")

  const unchanged = changelogTree("1.0.0", files).branch().commit()
  assert.deepEqual(unchanged.guard(), [], "a branch with no changed file")

  const noBase = changelogTree("1.0.0", files).branch().write("tests/t.mjs", "2\n").commit()
  assert.deepEqual(guard({ root: noBase.root }), [], "without a base only the tree is judged")
})

test("guard: CHANGELOG.md changes only as a release writes it", () => {
  const hand = changelogTree("1.0.0", { "CHANGELOG.md": RELEASED }).branch()
  hand.write("CHANGELOG.md", RELEASED.replace("the first thing", "the first thing, reworded")).commit()
  assert.match(hand.guard().join("\n"), /differs from what `npm run changelog` writes/)

  const cut = () => changelogTree("1.0.0", { "CHANGELOG.md": RELEASED, "changelog.d/a.md": "feat(chart): a chart\n", "ui/x/x.css": ".x {}\n" }).branch()
  const t = cut().bump("1.1.0").write("ui/x/.van.json", "{}\n")
  release({ root: t.root, date: "2026-12-10", log: () => {} })
  t.commit("release")
  assert.deepEqual(t.guard(), [], "a release run by the script, touching ui/ with no new fragment")

  const edited = cut().bump("1.1.0")
  release({ root: edited.root, date: "2026-12-10", log: () => {} })
  edited.write("CHANGELOG.md", readFileSync(join(edited.root, "CHANGELOG.md"), "utf8").replace("a chart", "a chart, polished")).commit()
  assert.match(edited.guard().join("\n"), /differs from what `npm run changelog` writes/)
})

test("guard: a version bump needs its section and consumes every fragment", () => {
  const noSection = changelogTree("1.0.0", { "CHANGELOG.md": RELEASED }).branch().bump("1.1.0").commit()
  assert.match(noSection.guard().join("\n"), /package\.json is 1\.1\.0 but CHANGELOG\.md has no "## \[1\.1\.0\]" section/)

  const leftover = changelogTree("1.0.0", { "CHANGELOG.md": RELEASED, "changelog.d/a.md": "feat: a\n" }).branch().bump("1.1.0")
  release({ root: leftover.root, date: "2026-12-10", log: () => {} })
  leftover.write("changelog.d/late.md", "fix: late\n").commit()
  assert.match(leftover.guard().join("\n"), /still holds fragments/)
})

test("guard: malformed fragments fail, and the first CHANGELOG.md is the seed", () => {
  const bad = changelogTree("1.0.0", { "CHANGELOG.md": RELEASED }).branch().write("changelog.d/a.md", "- fix: listed\n").commit()
  assert.match(bad.guard().join("\n"), /changelog\.d\/a\.md opens with "- fix: listed"/)

  const seed = changelogTree("0.1.0").branch().write("changelog.d/a.md", "feat: first\n")
  release({ root: seed.root, date: "2026-08-27", log: () => {} })
  seed.commit("seed")
  assert.deepEqual(seed.guard(), [])
})

test("this repo's fragments and CHANGELOG.md pass the guard", () => {
  assert.ok(fragmentNames(repoRoot).length > 0 || hasVersion(readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8"), pkg.version))
  assert.deepEqual(guard({ root: repoRoot }), [])
})

rmSync(scratch, { recursive: true, force: true })

console.log(`compat: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

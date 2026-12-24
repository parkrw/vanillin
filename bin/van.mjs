#!/usr/bin/env node
/**
 * van — the vanillin CLI. Node stdlib only, no dependencies.
 *
 * It copies files and stops. `van add button` writes button.jsx + button.css
 * into your project; nothing is imported from a vanillin package at runtime,
 * so there is no version coupling and no upgrade that can break your app.
 * Copy-paste stays the distribution model — this is just a faster hand.
 *
 *   van init                 scaffold van.config.json + stylesheets
 *   van add <name…>          copy components or lib/ files, and their dependencies
 *   van update [slug…]       bring installed files up to date with the kit
 *   van diff [slug]          what you edited vs what upstream changed
 *   van build                regenerate the theme CSS from the config
 *   van list                 available components, marking installed ones
 *
 * Global flags: --cwd <dir>, --silent, --no-color, --help, --version.
 */

import { spawnSync } from "node:child_process"
import { readFileSync, readSync, realpathSync, existsSync, readdirSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, renameSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve, dirname, join, isAbsolute, relative, basename } from "node:path"
import { fileURLToPath } from "node:url"
import { generate } from "../scripts/build-theme.mjs"
import {
  readManifest,
  writeManifest,
  writeFileAtomic,
  hashBytes,
  STYLESHEETS,
  MANIFEST_SCHEMA_VERSION,
} from "../scripts/manifest.mjs"
import {
  PATH_DEFAULTS,
  pathError,
  schemaVersionError,
  configJsonSchema,
  CONFIG_SCHEMA_VERSION,
  KIT_UPDATE,
} from "../scripts/config-schema.mjs"
import { REGISTRY_FILE, REGISTRY_SCHEMA_VERSION } from "../scripts/build-registry.mjs"

/** The kit checkout this CLI was run from — the source of every copied file. */
export const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")

export const CONFIG_FILE = "van.config.json"

/** The JSON Schema `init` writes beside the config, and the `$schema` naming it. */
export const SCHEMA_FILE = "van.schema.json"
const SCHEMA_REF = `./${SCHEMA_FILE}`

// ── output ──────────────────────────────────────────────────────────

// Four escapes, not a dependency. Disabled when piped or when NO_COLOR is set
// (https://no-color.org), so redirected output stays diffable.
const useColor = () => !process.env.NO_COLOR && process.stdout.isTTY && !flags.noColor
const wrap = (code) => (s) => (useColor() ? `\x1b[${code}m${s}\x1b[0m` : String(s))
export const bold = wrap(1)
export const dim = wrap(2)
export const red = wrap(31)
export const green = wrap(32)

let flags = {}

function say(...args) {
  if (!flags.silent) console.log(...args)
}

/** Print to stderr and exit non-zero. Errors ignore --silent. */
function fail(message) {
  console.error(`${red("error")} ${message}`)
  process.exit(1)
}

// ── argv ────────────────────────────────────────────────────────────

const BOOLEAN_FLAGS = {
  silent: "silent",
  s: "silent",
  help: "help",
  h: "help",
  version: "version",
  v: "version",
  "dry-run": "dryRun",
  overwrite: "overwrite",
  "no-color": "noColor",
  all: "all",
}

/**
 * Parse argv into { command, args, flags }. Unknown flags are an error rather
 * than silently ignored — a mistyped --overwirte must not read as "no".
 */
export function parseArgs(argv) {
  const out = { command: null, args: [], flags: {} }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--cwd" || arg.startsWith("--cwd=")) {
      const separate = arg === "--cwd"
      out.flags.cwd = separate ? argv[++i] : arg.slice("--cwd=".length)
      if (!out.flags.cwd || (separate && out.flags.cwd.startsWith("-"))) throw new Error("--cwd needs a directory")
    } else if (arg.startsWith("-")) {
      const name = arg.replace(/^--?/, "")
      if (!Object.hasOwn(BOOLEAN_FLAGS, name)) throw new Error(`unknown flag "${arg}"`)
      out.flags[BOOLEAN_FLAGS[name]] = true
    } else if (out.command === null) {
      out.command = arg
    } else {
      out.args.push(arg)
    }
  }
  return out
}

/** What each command takes beyond the global flags. */
const COMMANDS = {
  init: { flags: ["--overwrite"] },
  add: { names: true, flags: ["--all", "--dry-run", "--overwrite"] },
  update: { names: true, flags: ["--dry-run", "--overwrite"] },
  diff: { names: true, flags: ["--all"] },
  build: { flags: [] },
  list: { flags: [] },
}

/** Why a known command cannot run with these arguments, or null. */
function misuse({ command, args, flags }) {
  if (!Object.hasOwn(COMMANDS, command)) return null
  const takes = COMMANDS[command]
  const given = { "--all": flags.all, "--dry-run": flags.dryRun, "--overwrite": flags.overwrite }
  const extra = Object.keys(given).find((flag) => given[flag] && !takes.flags.includes(flag))
  if (extra) return `${extra} does nothing for \`van ${command}\``
  if (args.length && !takes.names) return `\`van ${command}\` takes no names, got "${args[0]}"`
  return null
}

// ── project ─────────────────────────────────────────────────────────

/**
 * Resolve the project root and its layout. `paths` comes from the consumer's
 * config so `add` is non-interactive after `init`; the kit's own checkout has
 * no `paths` key and falls back to the defaults.
 */
export function loadProject(cwd) {
  const root = resolve(cwd)
  if (!existsSync(root)) throw new Error(`no such directory: ${root}`)
  const configPath = join(root, CONFIG_FILE)
  let config = null
  if (existsSync(configPath)) {
    try {
      config = JSON.parse(readFileSync(configPath, "utf8").replace(/^\uFEFF/, ""))
    } catch (err) {
      throw new Error(`invalid JSON in ${CONFIG_FILE}: ${err.message}`)
    }
    const versionError = schemaVersionError(config?.schemaVersion, CONFIG_SCHEMA_VERSION)
    if (versionError) throw new Error(`${CONFIG_FILE} ${versionError}`)
  }
  const paths = { ...PATH_DEFAULTS, ...(config?.paths || {}) }
  for (const [k, v] of Object.entries(paths)) {
    const err = pathError(v)
    if (err) throw new Error(`${CONFIG_FILE}: paths.${k} ${err}`)
  }
  return { root, config, configPath, paths, hasConfig: config !== null }
}

function requireConfig(project) {
  if (!project.hasConfig) fail(`no ${CONFIG_FILE} in ${project.root} — run \`van init\` first`)
}

/** The nearest directory above `root` that holds a config, or null. */
function configAbove(root) {
  const parent = dirname(root)
  if (parent === root) return null
  return existsSync(join(parent, CONFIG_FILE)) ? parent : configAbove(parent)
}

/** The kit's generated component graph. */
export function loadRegistry() {
  const path = join(kitRoot, REGISTRY_FILE)
  if (!existsSync(path)) {
    throw new Error(`${REGISTRY_FILE} missing from the kit — run \`npm run contracts\``)
  }
  const registry = JSON.parse(readFileSync(path, "utf8"))
  const versionError = schemaVersionError(registry.schemaVersion, REGISTRY_SCHEMA_VERSION)
  if (versionError) throw new Error(`the kit's ${REGISTRY_FILE} ${versionError}`)
  return { ...registry, components: { __proto__: null, ...registry.components } }
}

/**
 * Why the project holds a sidecar this CLI cannot read, or null.
 *
 * Checked once before any command runs, because commands read sidecars one
 * component at a time: finding a newer format halfway through an update would
 * leave the components before it already rewritten. The same goes for one that
 * does not parse, such as a sidecar holding git conflict markers.
 */
export function unreadableSidecar(project) {
  const ui = join(project.root, project.paths.ui)
  const links = existsSync(ui) ? readdirSync(ui, { withFileTypes: true }).filter((e) => e.isSymbolicLink()) : []
  const dirs = [
    ...[...installedSlugs(project)].map((slug) => join(ui, slug)),
    ...links.map((e) => join(ui, e.name)).filter((dir) => existsSync(join(dir, ".van.json"))),
    join(project.root, project.paths.lib),
    join(project.root, project.paths.styles),
  ]
  for (const dir of dirs) {
    const path = join(dir, ".van.json")
    let manifest
    try {
      manifest = JSON.parse(readFileSync(path, "utf8"))
    } catch (err) {
      if (err.code === "ENOENT" || err.code === "ENOTDIR") continue
      return `${relative(project.root, path)} cannot be read: ${err.message}`
    }
    const err = schemaVersionError(manifest?.schemaVersion, MANIFEST_SCHEMA_VERSION)
    if (err) return `${relative(project.root, path)} ${err}`
  }
  return null
}

/** Slugs already present in the project's ui directory. */
export function installedSlugs(project) {
  const dir = join(project.root, project.paths.ui)
  if (!existsSync(dir)) return new Set()
  return new Set(
    readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => e.name),
  )
}

// ── layout detection ────────────────────────────────────────────────

// Stylesheets `init` copies. Defined in scripts/manifest.mjs so the sidecar
// writer and the CLI cannot disagree about what the kit ships; re-exported
// here because this is the surface consumers and tests reach for.
export { STYLESHEETS }

/**
 * Read `compilerOptions.paths` from tsconfig/jsconfig and return a resolver for
 * alias specifiers. Handles the one shape that matters — `"@/*": ["./src/*"]` —
 * because that is what an alias in components.json actually points through.
 *
 * JSON with comments and trailing commas is tolerated: tsconfig.json is JSONC in
 * practice.
 */
export function aliasResolver(root) {
  for (const name of ["tsconfig.json", "jsconfig.json"]) {
    if (!existsSync(join(root, name))) continue
    // An unparseable tsconfig is not a reason to abort init.
    const json = readJsonc(root, name)
    const paths = json?.compilerOptions?.paths
    if (!paths) continue
    const baseUrl = json.compilerOptions.baseUrl || "."

    return (specifier) => {
      for (const [pattern, targets] of Object.entries(paths)) {
        if (!pattern.endsWith("/*") || !Array.isArray(targets) || !targets.length) continue
        const prefix = pattern.slice(0, -1) // "@/"
        if (!specifier.startsWith(prefix)) continue
        const rest = specifier.slice(prefix.length)
        const target = targets[0].replace(/\*$/, "").replace(/^\.\//, "")
        return joinRel(baseUrl, target + rest)
      }
      return null
    }
  }
  return () => null
}

/**
 * Read a project config file, tolerating comments, trailing commas and a
 * byte-order mark (tsconfig.json is JSONC in practice) and returning null
 * rather than throwing — none of these files is required, so an unreadable one
 * just means "no hint available".
 */
function readJsonc(root, name) {
  try {
    const raw = readFileSync(join(root, name), "utf8")
      .replace(/^\uFEFF/, "")
      .replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/.*/g, "$1")
      .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, "$1")
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** The one place copied components, which import `../../lib/`, can find lib/. */
const libBeside = (ui) => joinRel(dirname(ui), "lib")

/** Join project-relative segments, dropping empties and leading "./". */
function joinRel(...parts) {
  return parts
    .flatMap((p) => String(p).split("/"))
    .filter((seg) => seg && seg !== ".")
    .join("/")
}

/**
 * Work out where a project keeps its components.
 *
 * An existing components.json is honoured — upstream users have one, and its
 * aliases are the cheapest possible migration story. Otherwise the default is
 * ./components/ui, which is where React projects put them anyway.
 */
export function detectLayout(root, detected = { styles: "styles" }) {
  const resolveAlias = aliasResolver(root)
  const componentsJson = readJsonc(root, "components.json")
  const aliases = componentsJson?.aliases || {}

  const unresolved = []

  /** A components.json alias -> a project-relative directory, or null. */
  const fromAlias = (specifier) => {
    if (typeof specifier !== "string") return null
    const resolved = resolveAlias(specifier)
    if (resolved) return resolved
    if (/^[@~#]/.test(specifier)) {
      unresolved.push(specifier)
      return null
    }
    return joinRel(specifier) || null
  }

  const layout = { ...PATH_DEFAULTS }

  // shadcn's aliases.ui is the ui dir itself; aliases.components is its parent.
  const ui = fromAlias(aliases.ui)
  const components = fromAlias(aliases.components)
  layout.ui = ui || (components ? `${components}/ui` : "components/ui")

  layout.lib = libBeside(layout.ui)

  // A Tailwind css entry names the project's global stylesheet; failing that,
  // the framework tells us where one belongs.
  const css = typeof componentsJson?.tailwind?.css === "string" ? joinRel(componentsJson.tailwind.css) : null
  layout.styles = css && css.includes("/") ? css.slice(0, css.lastIndexOf("/")) : detected.styles

  const kept = []
  while (!pathError(layout.styles) && isForeignGlobals(join(root, layout.styles, "globals.css"))) {
    kept.push(`${layout.styles}/globals.css`)
    layout.styles += "/van"
  }
  layout.css = `${layout.styles}/van.css`

  const hints = [componentsJson && "components.json", detected.framework !== "unknown" && detected.framework]
  return { layout, source: hints.filter(Boolean).join(" + ") || "defaults", unresolved, kept }
}

function isForeignGlobals(path) {
  if (!existsSync(path)) return false
  const css = readFileSync(path, "utf8")
  return !(/@import\s+["']\.\/defaults\.css["']/.test(css) && /@property\s+--background\b/.test(css))
}

// ── framework awareness ─────────────────────────────────────────────

/**
 * Identify the consumer's framework from its dependencies.
 *
 * Only two framework differences reach a tool that just copies files: where the
 * global stylesheet belongs, and whether components need a "use client"
 * directive. Tailwind config mutation and dependency installation — the other
 * reasons upstream's CLI cares — do not exist here.
 */
export function detectFramework(root) {
  const pkg = readJsonc(root, "package.json")
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies }

  if (deps.next) {
    // App Router is a directory, not a dependency: only its files are RSC.
    const appDir = ["app", "src/app"].find((d) => existsSync(join(root, d)))
    return appDir ? { framework: "next-app", rsc: true, styles: appDir } : { framework: "next-pages", rsc: false, styles: "styles" }
  }
  if (deps["@remix-run/react"] || deps["@remix-run/node"]) {
    return { framework: "remix", rsc: false, styles: "app/styles" }
  }
  if (deps.astro) return { framework: "astro", rsc: false, styles: "src/styles" }
  if (deps.vite) {
    return { framework: "vite", rsc: false, styles: existsSync(join(root, "src")) ? "src/styles" : "styles" }
  }
  return { framework: "unknown", rsc: false, styles: "styles" }
}

function oldReact(root) {
  const pkg = readJsonc(root, "package.json")
  const range = { ...pkg?.peerDependencies, ...pkg?.devDependencies, ...pkg?.dependencies }.react
  const stopsShort = (part) => Number(/^(?:.* - )?[\s=v^~]*(?!0\.0\.0-)(\d+)[\w.*+-]*\s*$/.exec(part)?.[1]) < 19
  return typeof range === "string" && range.split("||").every(stopsShort) ? range : null
}

/**
 * Hooks, context, class components and event handlers of a component's own make
 * a module client-only under React Server Components. A handler prop passed
 * straight on (`onClick={onRemove}`) does not: only a client caller can set it.
 */
const CLIENT_ONLY = /\buse[A-Z]\w*\s*\(|\bcreateContext\s*\(|\bextends\s+(?:React\.)?(?:Pure)?Component\b|\bon[A-Z]\w*=\{(?!on[A-Z])/

const withEol = (bytes, eol) => Buffer.from(bytes.toString("latin1").replace(/\r?\n/g, eol), "latin1")
const toLF = (bytes) => withEol(bytes, "\n")

const readKit = (...path) => toLF(readFileSync(join(kitRoot, ...path)))

const readLocal = (path) => toLF(readFileSync(path))

/**
 * True when `recordedHash` was taken of these bytes, in whichever line endings
 * they had then. A kit checked out with CRLF once gave files an LF "use client"
 * header over a CRLF body, so that mix counts too.
 */
function isRecorded(bytes, recordedHash) {
  const crlf = withEol(bytes, "\r\n")
  const mixed = Buffer.from(crlf.toString("latin1").replace(/^"use client"\r\n\r\n/, '"use client"\n\n'), "latin1")
  return [bytes, toLF(bytes), crlf, mixed].some((b) => hashBytes(b) === recordedHash)
}

/**
 * Bytes to write for one kit file in this project.
 *
 * Under RSC, a component that calls hooks, handles events or is a class needs a "use client"
 * directive, and the kit's own files carry none — shipping them unconditionally
 * would make every non-Next bundler warn about module-level directives. Injecting here
 * keeps that cost on the projects that need it.
 *
 * The transform is deterministic, and the sidecar records the hash of what was
 * actually written, so a later add or diff still compares like with like.
 */
export function kitFileContent(project, slug, rel) {
  return injectClient(project, readKit("ui", slug, rel), rel)
}

/**
 * Bytes to write for one kit lib/ file in this project.
 *
 * lib/ goes through the same transform as ui/: lib/direction.jsx calls
 * createContext at module scope, so a Next root layout importing
 * DirectionProvider fails at build without the directive. Most lib hooks
 * inherit "use client" through the import graph, which is why this went
 * unnoticed.
 */
export function kitLibContent(project, file) {
  return injectClient(project, readKit("lib", file), file)
}

/**
 * Add a "use client" directive when this project needs one and these bytes
 * would break without it. Shared by every path that hands kit bytes to a
 * consumer, so add, update and merge-base all see identical content.
 */
export function injectClient(project, bytes, rel) {
  if (!project.config?.rsc || !/\.(jsx|js|tsx|ts)$/.test(rel)) return bytes
  const text = bytes.toString("utf8")
  if (/^\s*["']use client["']/.test(text) || !CLIENT_ONLY.test(text)) return bytes
  return Buffer.from(`"use client"\n\n${text}`)
}

// ── closure + file states ───────────────────────────────────────────

/**
 * Resolve the transitive closure of components and lib/ primitives to copy.
 *
 * Names are allowlisted against the registry rather than sanitised: they come
 * from argv and become filesystem paths, and "is it a known component or lib/
 * file" is a stronger check than any string filter.
 */
export function resolveClosure(registry, names) {
  const files = names.filter((name) => Object.hasOwn(registry.lib, name))
  const components = []
  const seen = new Set()
  const queue = names.filter((name) => !files.includes(name))

  while (queue.length) {
    const slug = queue.shift()
    if (seen.has(slug)) continue
    const entry = registry.components[slug]
    if (!entry) throw new Error(`unknown component "${slug}" — run \`van list\``)
    seen.add(slug)
    components.push(slug)
    queue.push(...entry.requires)
  }

  return { components: components.sort(), lib: [...libClosureFor(registry, components, files)].sort() }
}

/**
 * Classify a target file against the kit's copy and the recorded hash.
 *
 * `unmodified` vs `edited` is the whole point of the sidecar: comparing a local
 * file to the *current* kit version cannot tell "the consumer changed this"
 * from "upstream moved on", and those two deserve opposite behaviour.
 */
export function fileState(expected, targetPath, recordedHash) {
  const state = substrateState(expected, targetPath, recordedHash)
  return { absent: "missing", deleted: "missing", current: "identical", "upstream-changed": "unmodified" }[state] ?? "edited"
}

/**
 * Record provenance for a substrate directory — lib/ or styles/.
 *
 * `vouched` holds only files whose bytes this process wrote, or that were
 * already byte-identical to the kit's copy. A file that differs and was never
 * recorded gets no entry: inventing a hash would fabricate provenance and turn
 * the consumer's own edit into "upstream changed" on the next update. An
 * existing entry survives even when the file now differs, because that stale
 * hash is exactly what makes `diverged` detectable.
 *
 * One kitVersion covers the directory, so a newer kit's stays while a recorded
 * file on disk is not this kit's copy: lowering it would let a later run take
 * that file back unasked.
 */
export function recordSubstrate(project, registry, rel, vouched, asked = []) {
  const dir = join(project.root, rel)
  const existing = readManifest(dir) || {}
  const files = { ...existing.files, ...vouched }
  const kits = substrateDirs(project).filter((s) => joinRel(s.rel) === joinRel(rel))
  const isKitCopy = (file) =>
    kits.some((s) => (s.files || Object.keys(registry.lib)).includes(file) && isRecorded(s.contentsFor(file), files[file]))
  const staysNewer =
    newerKit(existing, registry) && Object.keys(files).some((file) => existsSync(join(dir, file)) && !isKitCopy(file))
  const { kitVersion, source } = staysNewer ? existing : registry
  const added = asked.length ? { added: [...new Set([...addedNames(existing), ...asked])].sort() } : {}
  mkdirSync(dir, { recursive: true })
  writeManifest(dir, { ...existing, schemaVersion: MANIFEST_SCHEMA_VERSION, kitVersion, source, files, ...added })
}

const addedNames = (manifest) => (Array.isArray(manifest?.added) ? manifest.added.filter((name) => typeof name === "string") : [])

function addedLibFiles(project, registry) {
  const dir = join(project.root, project.paths.lib)
  return addedNames(readManifest(dir)).filter((file) => Object.hasOwn(registry.lib, file) && existsSync(join(dir, file)))
}

function planComponent(project, registry, slug) {
  const targetDir = join(project.root, project.paths.ui, slug)
  const recorded = readManifest(targetDir)?.files || {}
  const files = registry.components[slug].files.map((rel) => {
    const contents = kitFileContent(project, slug, rel)
    return { rel, contents, state: fileState(contents, join(targetDir, rel), recorded[rel]) }
  })
  return {
    slug,
    dir: `${project.paths.ui}/${slug}`,
    files,
    edited: files.filter((f) => f.state === "edited").map((f) => f.rel),
  }
}

/** Write one component. A new one is staged beside its place, so it lands whole or not at all. */
function writeComponent(project, registry, comp) {
  const to = join(project.root, comp.dir)
  const isNew = !existsSync(to)
  const dir = isNew ? join(dirname(to), `.${comp.slug}.${process.pid}.tmp`) : to
  let written = 0
  try {
    for (const f of comp.files) {
      if (f.state === "identical") continue
      writeFileAtomic(join(dir, f.rel), f.contents)
      written++
    }
    // Provenance for what we actually wrote — hashes of the written bytes, not
    // of the kit's tree, so an RSC-injected copy is still recognised as
    // unedited the next time add or diff runs. Earlier records stay, so update
    // can still delete a file the kit has since dropped.
    writeManifest(dir, {
      schemaVersion: MANIFEST_SCHEMA_VERSION,
      name: comp.slug,
      kitVersion: registry.kitVersion,
      source: registry.source,
      requires: registry.components[comp.slug].requires,
      files: { ...readManifest(dir)?.files, ...Object.fromEntries(comp.files.map((f) => [f.rel, hashBytes(f.contents)])) },
    })
    if (isNew) renameSync(dir, to)
  } catch (err) {
    if (isNew) rmSync(dir, { recursive: true, force: true })
    throw err
  }
  return written
}

/**
 * The later release a record names than the kit running now, or undefined.
 * `update` holds a component's kitVersion back while a file is unsettled, but
 * its source always names the kit that wrote last.
 */
function newerKit({ kitVersion, source }, registry) {
  const release = (v) => String(v).split(/[-+]/)[0]
  return [/@v([^@]+)$/.exec(source)?.[1], kitVersion].find(
    (v) => v && release(v).localeCompare(release(registry.kitVersion), "en", { numeric: true }) > 0,
  )
}

/** Whether writing this kit's `files` into `dir` would replace one that is recorded as another version of it. */
function takesBack(dir, files, recorded, contentsFor) {
  return files.some((file) => recorded[file] && existsSync(join(dir, file)) && !isRecorded(contentsFor(file), recorded[file]))
}

/**
 * Stop when this run would undo a newer kit's changes; --overwrite goes on.
 *
 * A component is one unit, so its recorded version decides. lib/ and styles/ are
 * shared, so there only the files this run writes count. Every record is read
 * before any is judged, so one in an unknown format is reported first.
 */
function refuseOlderKit(project, registry, slugs, substrates) {
  const newer = [
    ...slugs.map((slug) => ({ rel: `${project.paths.ui}/${slug}` })),
    ...substrates,
  ]
    .filter(({ rel }) => existsSync(join(project.root, rel, ".van.json")))
    .map((d) => ({ ...d, manifest: readManifest(join(project.root, d.rel)) }))
    .find(
      ({ rel, files, contentsFor, manifest }) =>
        newerKit(manifest, registry) &&
        (!files || takesBack(join(project.root, rel), files, manifest.files || {}, contentsFor)),
    )
  if (!newer) return
  const what = `${newer.rel} is from kit v${newerKit(newer.manifest, registry)}, newer than this van (v${registry.kitVersion})`
  if (!flags.overwrite) {
    fail(`${what}. Update the kit first: ${KIT_UPDATE} — or pass --overwrite to go back to the older copies, which can replace files you edited`)
  }
  console.error(`${red("warning")} ${what}: going back to the older copies`)
}

/**
 * Plan an `add`: every file that would be written, with its state.
 *
 * Atomic per component — if any of a component's files is `edited`, the whole
 * component is blocked, because a partial write leaves one copy straddling two
 * kitVersions, which is exactly the diamond problem the manifest format
 * refused. Other components in the same add still proceed.
 */
export function planAdd(project, registry, names) {
  const { components, lib } = resolveClosure(registry, names)
  const plan = { components: [], lib: [] }

  for (const slug of components) plan.components.push(planComponent(project, registry, slug))

  const libRecorded = readManifest(join(project.root, project.paths.lib))?.files || {}
  for (const file of lib) {
    const contents = kitLibContent(project, file)
    const to = join(project.root, project.paths.lib, file)
    plan.lib.push({ file, contents, to, state: fileState(contents, to, libRecorded[file]) })
  }

  return plan
}

// ── update: base retrieval + 3-way merge ───────────────────────────

// spawnSync's 1 MB default fails a large file with ENOBUFS, which would read as
// a missing base or a failed merge rather than a size limit.
const GIT_MAX_BUFFER = 256 * 1024 * 1024

// An installed kit sits in node_modules inside the consumer's own repository.
// Without the ceiling git walks up into it, and the consumer's tags and files
// pass for the kit's history.
const KIT_GIT = {
  cwd: kitRoot,
  env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(kitRoot) },
  stdio: ["pipe", "pipe", "pipe"],
  maxBuffer: GIT_MAX_BUFFER,
}

/** One commit's copy of a kit file, from the kit's own git history; null when it has none. */
function gitBlob(kitPath, commit) {
  const r = spawnSync("git", ["show", `${commit}:${kitPath}`], KIT_GIT)
  return r.status === 0 && !r.error ? r.stdout : null
}

/** Commits on any branch or tag of the kit's own git history that changed a kit file, newest first. */
function kitCommits(kitPath) {
  const r = spawnSync("git", ["rev-list", "--all", "--full-history", "--", kitPath], { ...KIT_GIT, encoding: "utf8" })
  if (r.status !== 0 || r.error) return []
  return r.stdout.split("\n").filter(Boolean)
}

const FETCH_TIMEOUT_MS = 10_000

/**
 * The GitHub repo and release a sidecar's `source` names, in the form
 * scripts/manifest.mjs writes (`github:<owner>/<repo>@v<version>`); null for
 * anything else, since no URL can be derived from it.
 */
function githubSource(source) {
  const m = /^github:([\w.-]+)\/([\w.-]+)@v([\w.+-]+)$/.exec(typeof source === "string" ? source : "")
  return m && { owner: m[1], repo: m[2], version: m[3] }
}

function rawUrl({ owner, repo }, version, kitPath) {
  const path = [`v${version}`, ...kitPath.split("/")].map(encodeURIComponent).join("/")
  return `https://raw.githubusercontent.com/${owner}/${repo}/${path}`
}

/**
 * One release's copy of a kit file, from GitHub. Resolves { bytes } or
 * { why, unreachable }, never rejects: a base that cannot be had degrades to
 * skip-and-report, not to a failed update. `unreachable` marks a failure that
 * outlived its retry, which the next file would only repeat.
 *
 * This is not the HTTP registry docs/DECISIONS.md rules out (task 38). Every
 * file van writes still comes from the installed kit; this fetches only the
 * ancestor of a file the consumer already holds and has edited, so a 3-way
 * merge can keep the edit, and the bytes count only if they hash to the
 * sidecar's record.
 */
async function fetchBlob(url) {
  let why
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await globalThis.fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      if (res.ok) return { bytes: Buffer.from(await res.arrayBuffer()) }
      await res.body?.cancel()
      why = `HTTP ${res.status}`
      // A 404 is GitHub's answer for this file; asking again only repeats it.
      if (res.status < 500 && res.status !== 429) return { why }
    } catch (err) {
      why = err.name === "TimeoutError" ? `timed out after ${FETCH_TIMEOUT_MS / 1000} s` : `offline — ${err.cause?.message ?? err.message}`
    }
  }
  return { why, unreachable: true }
}

/**
 * Finds merge bases for one `van update` run. Layers, first hit wins:
 *
 *   1. the kit's own git history — free when the kit is a clone;
 *   2. the release's copy on GitHub, in the repo the sidecar's `source` names —
 *      a kit copied without its `.git` has no history to read;
 *   3. none, with the reasons, so the file is skipped and reported.
 *
 * Each release's copy is fetched once: the RSC forms are tried on the same
 * bytes. Once GitHub is unreachable the run stops asking, or offline every
 * diverged file would wait out its own timeout and retry.
 */
function baseFinder() {
  let unreachable = null

  const fetched = async (url) => {
    if (unreachable) return { why: unreachable }
    const r = await fetchBlob(url)
    if (r.unreachable) unreachable = r.why
    return r
  }

  /**
   * The merge base for the kit file at `kitPath` (`ui/<slug>/<rel>`): a
   * commit's or release's copy that hashes to the recorded hash, in whichever
   * RSC form does. The recorded hash is the only trustworthy identity of what
   * the consumer was given, so it is matched against every commit that changed
   * the file: `add` copies from whatever the clone has checked out, tagged or
   * not, and `rsc` may have changed since install. A base matching nothing is the wrong ancestor, and
   * merging against it can silently undo an upstream change.
   *
   * Resolves { base } or { why }, the reasons each layer missed.
   */
  return async function baseMatching(project, kitPath, { kitVersion, source, hash }) {
    const matching = (bytes) => {
      for (const rsc of new Set([project.config?.rsc, false, true])) {
        const base = injectClient({ ...project, config: { ...project.config, rsc } }, bytes, kitPath)
        if (isRecorded(base, hash)) return toLF(base)
      }
      return null
    }
    const why = []

    let mismatched = false
    for (const commit of kitCommits(kitPath)) {
      const bytes = gitBlob(kitPath, commit)
      const base = bytes && matching(bytes)
      if (base) return { base }
      mismatched ||= bytes !== null
    }
    if (mismatched) why.push("local git: hash mismatch")

    const github = githubSource(source)
    if (!github) return { why: [...why, "no GitHub source recorded"] }
    // Releases are not listed over the network. The source names the release
    // of the sidecar's last write: a file that settled then, while a sibling
    // held kitVersion back, took its record from it.
    for (const version of new Set([kitVersion, github.version].filter(Boolean))) {
      const r = await fetched(rawUrl(github, version, kitPath))
      const base = r.bytes && matching(r.bytes)
      if (base) return { base }
      why.push(`GitHub v${version}: ${r.why ?? "hash mismatch"}`)
    }
    return { why }
  }
}

/** A backup path beside `path` that nothing occupies: `.orig`, then `.orig.1`, … */
function freeBackupPath(path) {
  let candidate = `${path}.orig`
  for (let n = 1; existsSync(candidate); n++) candidate = `${path}.orig.${n}`
  return candidate
}

/**
 * The backup of a conflict van left behind: a `.orig` beside a file that still
 * holds markers. Without markers the conflict is resolved, and a `.orig` on its
 * own may be anyone's. Returns the backup's file name, or null.
 */
function unresolvedConflict(path) {
  if (!/^<{7} /m.test(readFileSync(path, "utf8"))) return null
  const orig = `${basename(path)}.orig`
  // Van takes the first free name, so its latest backup is the highest-numbered.
  const suffix = (e) => (e === orig ? 0 : Number(e.slice(orig.length + 1)))
  const backups = readdirSync(dirname(path)).filter((e) => e === orig || (e.startsWith(`${orig}.`) && /^\d+$/.test(e.slice(orig.length + 1))))
  return backups.sort((x, y) => suffix(y) - suffix(x))[0] ?? null
}

/**
 * 3-way merge via git merge-file. Returns { content, clean }.
 * clean=true means no conflicts; clean=false means conflict markers in content.
 * Throws when git itself fails, so a failure is never taken for a conflict.
 */
export function mergeFile(base, local, upstream) {
  const tmp = mkdtempSync(join(tmpdir(), "van-merge-"))
  try {
    const bp = join(tmp, "base")
    const lp = join(tmp, "local")
    const up = join(tmp, "upstream")
    writeFileSync(bp, base)
    writeFileSync(lp, local)
    writeFileSync(up, upstream)
    const r = spawnSync("git", ["merge-file", "-p", "-L", "yours", "-L", "base", "-L", "kit", lp, bp, up], {
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: GIT_MAX_BUFFER,
    })
    // Exit codes 1-127 count conflicts; anything else is git failing, and its
    // stdout is not a merge result.
    if (r.error || r.status === null || r.status > 127) {
      throw new Error(`git merge-file failed (${r.error?.message || `exit ${r.status}`})`)
    }
    return { content: r.stdout, clean: r.status === 0 }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

// ── commands ────────────────────────────────────────────────────────

function cmdList(project) {
  const registry = loadRegistry()
  const installed = installedSlugs(project)
  const slugs = Object.keys(registry.components).sort()

  for (const slug of slugs) {
    const entry = registry.components[slug]
    const mark = installed.has(slug) ? green("✓") : " "
    const deps = entry.requires.length ? dim(`  requires ${entry.requires.join(", ")}`) : ""
    say(`${mark} ${slug}${deps}`)
  }
  say("")
  say(dim(`${slugs.length} components, ${slugs.filter((s) => installed.has(s)).length} installed · kit v${registry.kitVersion}`))
}

/** The scaffolded config: a brand colour to change, and the detected layout. */
export function initialConfig(layout, detected = { framework: "unknown", rsc: false }) {
  const paths = {}
  for (const [k, v] of Object.entries(layout)) {
    if (v !== PATH_DEFAULTS[k]) paths[k] = v
  }
  const config = {
    $schema: SCHEMA_REF,
    schemaVersion: CONFIG_SCHEMA_VERSION,
    framework: detected.framework,
    rsc: detected.rsc,
    paths,
    theme: {
      brand: "oklch(0.55 0.2 265)",
      radius: "0.5rem",
      density: "comfortable",
    },
  }
  if (!Object.keys(paths).length) delete config.paths
  return config
}

function cmdInit(project) {
  const registry = loadRegistry()

  if (project.hasConfig && !flags.overwrite) {
    fail(`${CONFIG_FILE} already exists — edit it, or re-run with --overwrite`)
  }

  const detected = detectFramework(project.root)
  const { layout, source, unresolved, kept } = detectLayout(project.root, detected)
  for (const [k, v] of Object.entries(layout)) {
    const err = pathError(v)
    if (err) {
      fail(`components.json puts ${k} at "${v}", which ${err} — if another package owns the components, run \`van init\` there`)
    }
  }

  if (isForeignTheme(join(project.root, layout.css))) {
    fail(`${layout.css} holds CSS that van did not generate — rename it, then run \`van init\` again`)
  }

  say(`${bold("van init")} ${dim(`in ${project.root}`)}`)
  say(`  framework: ${detected.framework}${detected.rsc ? ' — components get a "use client" directive' : ""}`)
  const react = oldReact(project.root)
  if (react) say(`  ${red("!")} package.json asks for React ${react} — the components need React 19 or newer`)
  say(`  layout from ${source}: components → ${layout.ui}, primitives → ${layout.lib}, styles → ${layout.styles}`)
  if (unresolved.length) {
    const names = unresolved.map((a) => `"${a}"`).join(", ")
    say(`  ${red("!")} no tsconfig.json or jsconfig.json path resolves ${names} from components.json — components go to ${layout.ui}`)
  }
  for (const path of kept) say(`  ${dim("=")} ${path} ${dim(`is yours, left alone — the kit's stylesheets go to ${layout.styles}`)}`)

  const config = initialConfig(layout, detected)
  writeFileAtomic(project.configPath, JSON.stringify(config, null, 2) + "\n")
  say(`  ${green("+")} ${CONFIG_FILE}`)
  writeFileAtomic(join(project.root, SCHEMA_FILE), configSchemaText())
  say(`  ${green("+")} ${SCHEMA_FILE}`)

  // Stylesheets only: a component's lib/ deps come with `add`, not up front.
  const vouchedStyles = {}
  for (const name of STYLESHEETS) {
    const to = join(project.root, layout.styles, name)
    const contents = readKit("styles", name)
    if (existsSync(to) && !flags.overwrite) {
      say(`  ${dim("=")} ${layout.styles}/${name} ${dim("exists, left alone")}`)
      // Only vouch for a left-alone file when it already matches the kit.
      if (readLocal(to).equals(contents)) vouchedStyles[name] = hashBytes(contents)
      continue
    }
    writeFileAtomic(to, contents)
    vouchedStyles[name] = hashBytes(contents)
    say(`  ${green("+")} ${layout.styles}/${name}`)
  }
  recordSubstrate({ ...project, config, paths: { ...project.paths, ...layout } }, registry, layout.styles, vouchedStyles)

  // First build, from the config we just wrote.
  const css = generate(config, {
    root: project.root,
    uiDir: layout.ui,
    globals: `${layout.styles}/globals.css`,
    source: CONFIG_FILE,
  })
  writeFileAtomic(join(project.root, layout.css), css)
  say(`  ${green("+")} ${layout.css} (${css.length} bytes)`)

  say("")
  say(`${bold("Next")}`)
  // typeset.css sits between the two: it reads the rhythm tokens globals.css
  // defines, and van.css stays last so it remains the override layer.
  say(`  1. import the stylesheets, in this order (paths are from the project root — adjust them to the importing file):`)
  say(`       import "./${layout.styles}/globals.css"`)
  say(`       import "./${layout.styles}/typeset.css"   // .typeset prose classes`)
  say(`       import "./${layout.css}"`)
  say(`  2. van add button dialog        ${dim(`(${Object.keys(registry.components).length} components available)`)}`)
  say(`  3. edit ${CONFIG_FILE} and re-run van build to retheme`)
}

/** The editor schema for van.config.json, as `npm run schema` writes it. */
function configSchemaText() {
  return JSON.stringify(configJsonSchema(), null, 2) + "\n"
}

/**
 * Keep the schema the config's `$schema` names in step with this kit. It is
 * generated, like van.css, so it is replaced rather than merged; a config that
 * points elsewhere, or nowhere, is the consumer's choice and left alone.
 */
function refreshConfigSchema(project) {
  if (project.config?.$schema !== SCHEMA_REF) return 0
  const to = join(project.root, SCHEMA_FILE)
  const contents = configSchemaText()
  const present = existsSync(to)
  if (present && readLocal(to).toString() === contents) return 0
  if (!flags.dryRun) writeFileAtomic(to, contents)
  say(`${green(present ? "~" : "+")} ${SCHEMA_FILE} ${dim(present ? "updated" : "new")}`)
  return 1
}

/** Marker for one planned file, so dry-run and the real thing read alike. */
const MARK = { missing: green("+"), unmodified: "~", identical: dim("="), edited: red("!") }

function describe(state) {
  return { missing: "new", unmodified: "updated", identical: "unchanged", edited: "you edited this" }[state]
}

// ── interactive picker ─────────────────────────────────────────────

export function createPickerState(slugs, installed, viewSize = 20) {
  const items = slugs.map((s) => ({ slug: s, installed: installed.has(s) }))
  const first = items.findIndex((i) => !i.installed)
  return {
    items,
    cursor: first >= 0 ? first : 0,
    selected: new Set(),
    viewStart: 0,
    viewSize: Math.min(viewSize, items.length),
    done: false,
    cancelled: false,
  }
}

export function pickerHandleKey(state, key) {
  const { items, cursor, selected } = state
  const next = { ...state, selected: new Set(selected) }

  switch (key) {
    case "up":
      next.cursor = cursor > 0 ? cursor - 1 : items.length - 1
      break
    case "down":
      next.cursor = cursor < items.length - 1 ? cursor + 1 : 0
      break
    case "space":
      if (!items[cursor].installed) {
        if (next.selected.has(cursor)) next.selected.delete(cursor)
        else next.selected.add(cursor)
      }
      break
    case "a": {
      const selectable = []
      for (let i = 0; i < items.length; i++) if (!items[i].installed) selectable.push(i)
      const allSelected = selectable.every((i) => selected.has(i))
      next.selected = allSelected ? new Set() : new Set(selectable)
      break
    }
    case "enter":
      next.done = true
      return next
    case "escape":
    case "q":
      next.cancelled = true
      next.done = true
      return next
    default:
      return state
  }

  if (next.cursor < next.viewStart) next.viewStart = next.cursor
  if (next.cursor >= next.viewStart + next.viewSize) next.viewStart = next.cursor - next.viewSize + 1
  return next
}

export function pickerLines(state) {
  const { items, cursor, selected, viewStart, viewSize } = state
  const lines = []
  const end = Math.min(viewStart + viewSize, items.length)
  for (let i = viewStart; i < end; i++) {
    const item = items[i]
    const arrow = i === cursor ? ">" : " "
    if (item.installed) {
      lines.push(`${arrow} ✓  ${item.slug}`)
    } else {
      const check = selected.has(i) ? "[x]" : "[ ]"
      lines.push(`${arrow} ${check} ${item.slug}`)
    }
  }
  return lines
}

const PICKER_KEYS = {
  "\x1b[A": "up",
  "\x1b[B": "down",
  " ": "space",
  "\r": "enter",
  "\n": "enter",
  "\x1b": "escape",
  "\x03": "ctrl-c",
  q: "q",
  a: "a",
}

/**
 * The keys in one read. A held arrow arrives several to a read, and so does a
 * paste, so a longer read never selects everything, confirms or cancels.
 */
function parsePickerKeys(text) {
  const keys = text.match(/\x1b(?:\[[0-9;]*[@-~]|[^])?|[^]/g).map((key) => PICKER_KEYS[key])
  return keys.length === 1 ? keys : keys.filter((key) => ["up", "down", "space", "ctrl-c"].includes(key))
}

// Pausing between EAGAIN retries without a dependency: Atomics.wait blocks the
// thread, which setTimeout cannot do inside a synchronous read loop.
const IDLE = new Int32Array(new SharedArrayBuffer(4))

const readStdin = (buf) => readSync(0, buf, 0, buf.length)

/**
 * Read the next keypress into `buf`, blocking until there is one.
 *
 * A TTY stdin is often left in non-blocking mode by whatever launched us — npm
 * bin shims and pty wrappers both do it — and the read then throws EAGAIN with
 * nothing read instead of waiting. Retrying is the only way to block on fd 0
 * synchronously, and the picker cannot switch to the async stream API mid-loop.
 * Returns 0 when stdin is closed, which the caller treats as cancel.
 */
export function readKey(buf, read = readStdin) {
  for (;;) {
    try {
      return read(buf)
    } catch (err) {
      if (err.code === "EAGAIN") {
        Atomics.wait(IDLE, 0, 0, 10)
        continue
      }
      // EOF is how Windows reports a closed stdin; POSIX reports 0 bytes.
      if (err.code === "EOF") return 0
      throw err
    }
  }
}

function runPicker(slugs, installed) {
  const viewSize = Math.min((process.stdout.rows || 24) - 6, slugs.length)
  let state = createPickerState(slugs, installed, viewSize)
  const header = "van add — select components (space toggle, enter confirm, q cancel)"
  let linesWritten = 0

  function render(current) {
    if (linesWritten) process.stdout.write(`\x1b[${linesWritten}A\x1b[J`)
    const rows = pickerLines(current)
    const count = current.selected.size
    const scroll = current.items.length > current.viewSize ? " · scroll for more" : ""
    const footer = dim(`${count} selected${scroll} · ↑↓ move · space toggle · a all · enter confirm`)
    const out = [header, "", ...rows, "", footer]
    process.stdout.write(out.join("\n") + "\n")
    linesWritten = out.length
  }

  process.stdin.setRawMode(true)
  process.stdout.write("\x1b[?25l\x1b[?7l")
  try {
    state = drivePicker(state, readKey, render)
  } finally {
    process.stdin.setRawMode(false)
    process.stdout.write("\x1b[?7h\x1b[?25h\n")
  }

  return pickerSelection(state)
}

/**
 * Run the picker to completion. `read` fills a buffer and returns the byte
 * count, 0 meaning stdin closed; `render` draws the state it is handed.
 *
 * Split out from the terminal setup so the loop can be driven by a real key
 * sequence in a test, where fd 0 is not a TTY and setRawMode would throw.
 */
export function drivePicker(state, read, render) {
  const buf = Buffer.alloc(1024)
  render(state)
  while (!state.done) {
    const n = read(buf)
    // Nothing more will arrive, so waiting for a confirm key would hang.
    if (n === 0) return { ...state, cancelled: true, done: true }
    for (const key of parsePickerKeys(buf.toString("latin1", 0, n))) {
      if (key === "ctrl-c") return { ...state, cancelled: true, done: true }
      state = pickerHandleKey(state, key)
    }
    render(state)
  }
  return state
}

/** The slugs a finished picker state asks for — empty when cancelled. */
export function pickerSelection(state) {
  if (state.cancelled) return []
  return [...state.selected].map((i) => state.items[i].slug)
}

function cmdAdd(project, slugs) {
  requireConfig(project)
  const registry = loadRegistry()

  if (flags.all && slugs.length) fail("--all takes no component names")

  const { ui, lib } = project.paths
  if (joinRel(lib) !== libBeside(ui)) {
    fail(`paths.lib is "${lib}", but components in ${ui} import ../../lib/ — set it to "${libBeside(ui)}" in ${CONFIG_FILE}`)
  }

  if (!slugs.length) {
    const installed = installedSlugs(project)
    const allSlugs = Object.keys(registry.components).sort()
    if (flags.all) {
      // Asking for everything you are missing is the useful default; wanting
      // the ones you already have back is what --overwrite already means.
      slugs = flags.overwrite ? allSlugs : allSlugs.filter((s) => !installed.has(s))
      if (!slugs.length) fail("all components are already installed")
    } else if (!process.stdin.isTTY || !process.stdout.isTTY) {
      fail("nothing to add — pass component names or --all, or run `van list` to see them")
    } else {
      if (allSlugs.every((s) => installed.has(s))) fail("all components are already installed")
      slugs = runPicker(allSlugs, installed)
      if (!slugs.length) {
        say(dim("cancelled"))
        return
      }
    }
  }

  let plan
  try {
    plan = planAdd(project, registry, slugs)
  } catch (err) {
    fail(err.message)
  }
  refuseOlderKit(project, registry, plan.components.map((c) => c.slug), [
    { rel: lib, files: plan.lib.map((f) => f.file), contentsFor: (file) => kitLibContent(project, file) },
  ])

  const blocked = flags.overwrite ? [] : plan.components.filter((c) => c.edited.length)
  const blockedLib = flags.overwrite ? [] : plan.lib.filter((f) => f.state === "edited")
  const writable = plan.components.filter((c) => !blocked.includes(c))

  for (const comp of plan.components) {
    const skipped = blocked.includes(comp) ? dim(" — skipped") : ""
    say(`${bold(comp.slug)}${skipped}`)
    for (const f of comp.files) {
      say(`  ${MARK[f.state]} ${comp.dir}/${f.rel} ${dim(describe(f.state))}`)
    }
  }
  for (const f of plan.lib) {
    const skipped = blockedLib.includes(f) ? dim(" — skipped") : ""
    say(`  ${MARK[f.state]} ${project.paths.lib}/${f.file} ${dim(describe(f.state))}${skipped}`)
  }

  if (flags.dryRun) {
    say("")
    say(dim("--dry-run: nothing written"))
    return
  }

  let written = 0
  const vouchedLib = {}
  for (const f of plan.lib) {
    if (blockedLib.includes(f)) continue
    if (f.state !== "identical") {
      writeFileAtomic(f.to, f.contents)
      written++
    }
    // Both branches vouch for the same bytes: one because we just wrote them,
    // the other because the file on disk already equals them.
    vouchedLib[f.file] = hashBytes(f.contents)
  }
  if (plan.lib.length) {
    recordSubstrate(project, registry, lib, vouchedLib, slugs.filter((name) => Object.hasOwn(vouchedLib, name)))
  }
  // Installed ones first: `--all` picks what is missing, so while an update to
  // a dependency is unfinished, whatever needs it must still count as missing.
  const isNew = (comp) => !existsSync(join(project.root, comp.dir))
  for (const comp of [...writable.filter((c) => !isNew(c)), ...writable.filter(isNew)]) written += writeComponent(project, registry, comp)

  say("")
  say(`${green("✓")} ${written} file${written === 1 ? "" : "s"} written`)

  if (blocked.length || blockedLib.length) {
    const names = [...blocked.map((c) => `${c.slug} (${c.edited.join(", ")})`), ...blockedLib.map((f) => f.file)]
    console.error("")
    console.error(`${red("skipped")} ${names.join(", ")}`)
    const installed = [...installedSlugs(project)].filter((slug) => registry.components[slug])
    const followed = libFilesFor(project, registry, installed, addedLibFiles(project, registry))
    const diffShows = blocked.length || blockedLib.some((f) => followed.has(f.file))
    console.error(dim(`you have local edits there. ${diffShows ? "`van diff` to see them, " : ""}\`van add --overwrite\` to replace them`))
    process.exit(1)
  }
}

/**
 * Compare one installed component against the kit and its recorded install.
 *
 * Three hashes decide everything: what you have, what you installed, what the
 * kit ships now. Without the recorded middle one "differs" is ambiguous — this
 * is the read-only half of the state machine `add` uses.
 */
export function diffComponent(project, registry, slug) {
  const entry = registry.components[slug]
  const kitDir = join(kitRoot, "ui", slug)
  const targetDir = join(project.root, project.paths.ui, slug)
  const manifest = readManifest(targetDir)
  const recorded = manifest?.files || {}
  // A sidecar key becomes a path update may delete, so one that leaves the
  // component directory is ignored rather than trusted.
  const inside = (rel) => {
    const out = relative(targetDir, join(targetDir, rel))
    return !isAbsolute(rel) && out !== "" && !out.startsWith("..") && !isAbsolute(out)
  }
  const rels = [...new Set([...entry.files, ...Object.keys(recorded).filter(inside)])].sort()
  const files = []

  for (const rel of rels) {
    const localPath = join(targetDir, rel)
    const was = recorded[rel] || null
    if (!existsSync(join(kitDir, rel))) {
      const gone = !existsSync(localPath)
      files.push({ rel, state: "removed", edited: !gone && !isRecorded(readFileSync(localPath), was), gone })
      continue
    }
    // The kit side is what `add` would write here, RSC transform included.
    const contents = kitFileContent(project, slug, rel)
    files.push({ rel, state: substrateState(contents, localPath, was), was, kit: hashBytes(contents) })
  }

  const requires = manifest?.requires ?? []
  const missing = entry.requires.filter(
    (dep) => manifest && !requires.includes(dep) && !existsSync(join(project.root, project.paths.ui, dep)),
  )

  return { slug, kitVersion: manifest?.kitVersion || null, source: manifest?.source ?? null, tracked: manifest !== null, requires, missing, files }
}

/** The lib/ files these components pull in, and `files` themselves, transitively. */
export function libClosureFor(registry, slugs, files = []) {
  const out = new Set()
  const queue = [...files, ...slugs.flatMap((s) => registry.components[s].lib)]
  while (queue.length) {
    const file = queue.shift()
    if (out.has(file)) continue
    if (!(file in registry.lib)) throw new Error(`registry references unknown lib file "${file}"`)
    out.add(file)
    queue.push(...registry.lib[file])
  }
  return out
}

/** The lib/ files a run answers for: those of `targets`, of the dependencies van installed, and `added` with its imports. */
function libFilesFor(project, registry, targets, added, installs = new Map()) {
  const deps = resolveClosure(registry, targets).components.filter(
    (slug) => installs.get(slug) || existsSync(join(project.root, project.paths.ui, slug, ".van.json")),
  )
  return libClosureFor(registry, [...targets, ...deps], added)
}

/**
 * Classify one installed file, a component's or a substrate one. Three hashes decide it: what you have, what you were
 * given, what the kit ships now.
 */
export function substrateState(kitBytes, localPath, recordedHash) {
  if (!existsSync(localPath)) return recordedHash ? "deleted" : "absent"
  const local = readFileSync(localPath)
  if (toLF(local).equals(kitBytes)) return "current"
  if (!recordedHash) return "untracked"
  if (isRecorded(local, recordedHash)) return "upstream-changed"
  if (isRecorded(kitBytes, recordedHash)) return "edited"
  return "diverged"
}

/**
 * The kit bytes a consumer should hold for each substrate file.
 * lib/ goes through the RSC transform; CSS never does.
 */
export function substrateDirs(project) {
  return [
    { rel: project.paths.lib, contentsFor: (file) => kitLibContent(project, file) },
    {
      rel: project.paths.styles,
      files: STYLESHEETS,
      contentsFor: (file) => readKit("styles", file),
    },
  ]
}

/**
 * Bring a substrate directory up to the current kit.
 *
 * Every outcome lands in one of the two counters. The predecessor printed a dim
 * "differs, use --overwrite" line for any difference and counted it as neither,
 * so `van update` could leave a stale primitive behind a freshly rewritten
 * component and still exit 0 reporting everything up to date.
 */
function updateSubstrate(project, registry, dirRel, files, contentsFor) {
  const dir = join(project.root, dirRel)
  const recorded = readManifest(dir)?.files || {}
  const vouched = {}
  let updated = 0
  let conflicted = 0
  let headed = false

  const head = () => {
    if (!headed) say(`${bold(dirRel)}`)
    headed = true
  }

  for (const file of [...files].sort()) {
    const contents = contentsFor(file)
    const to = join(dir, file)
    const path = `${dirRel}/${file}`
    const state = substrateState(contents, to, recorded[file])

    const take = () => {
      if (!flags.dryRun) writeFileAtomic(to, contents)
      vouched[file] = hashBytes(contents)
      updated++
      head()
    }

    switch (state) {
      // Byte-identical to the kit, so its provenance is safe to record. This
      // is what seeds a sidecar for a consumer installed before they existed.
      case "current":
        vouched[file] = hashBytes(contents)
        break

      case "absent":
        take()
        say(`  ${green("+")} ${path} ${dim("new")}`)
        break

      case "deleted": {
        const globals = join(dir, "globals.css")
        const source = existsSync(globals) ? readLocal(globals) : readKit("styles", "globals.css")
        const css = source.toString().replace(/\/\*[\s\S]*?\*\//g, "")
        const imported = !STYLESHEETS.includes(file) || ['"', "'"].some((q) => css.includes(`@import ${q}./${file}${q}`))
        take()
        say(`  ${green("+")} ${path} ${dim(imported ? "restored — an installed file imports it" : "restored")}`)
        break
      }

      case "upstream-changed":
        take()
        say(`  ${green("~")} ${path} ${dim("updated")}`)
        break

      case "edited":
        head()
        say(`  ${dim("=")} ${path} ${dim("edited locally, upstream unchanged")}`)
        break

      case "diverged":
      case "untracked": {
        if (flags.overwrite) {
          take()
          say(`  ${green("~")} ${path} ${dim("overwritten")}`)
          break
        }
        const why =
          state === "diverged"
            ? "edited locally, and upstream changed"
            : "differs, and no recorded hash says why"
        head()
        say(`  ${red("!")} ${path} ${dim(`${why} — use --overwrite`)}`)
        conflicted++
        break
      }
    }
  }

  if (!flags.dryRun && Object.keys(vouched).length) recordSubstrate(project, registry, dirRel, vouched)
  return { updated, conflicted }
}

/**
 * Installed components the kit no longer ships. Only directories with a sidecar
 * count: without one there is no sign vanillin put it there, so it is the
 * consumer's own.
 */
export function retiredSlugs(project, registry, installed) {
  return [...installed]
    .filter((slug) => {
      const dir = resolve(project.root, project.paths.ui, slug)
      // lib/ and styles/ carry sidecars too, and may sit inside the ui directory.
      const substrate = [project.paths.lib, project.paths.styles].map((p) => resolve(project.root, p))
      return !registry.components[slug] && !substrate.includes(dir) && readManifest(dir) !== null
    })
    .sort()
}

/**
 * A file with nothing to do. A new kit file in a component with no sidecar is
 * not pending: a hand-copied component has no record of which files it should
 * hold, so installing into it would invent one.
 */
function isPending(f, tracked) {
  return f.state !== "current" && !(f.state === "absent" && !tracked)
}

function sayRetired(retired) {
  for (const slug of retired) {
    say(`${bold(slug)}`)
    say(`  ${red("!")} no longer in the kit — your copy is kept as is`)
  }
}

function sayDeprecated(registry, slugs) {
  for (const slug of slugs) {
    const note = registry.components[slug].deprecated
    if (note) say(`${bold(slug)} ${dim(`— deprecated: ${note}`)}`)
  }
}

const DIFF_LABEL = {
  removed: (f) =>
    f.edited
      ? red("removed upstream; your edited copy is kept")
      : f.gone
        ? "removed upstream, already deleted locally — run `van update` to clear the record"
        : "removed upstream — run `van update` to delete it",
  edited: () => red("edited locally"),
  "upstream-changed": () => "upstream changed — run `van update`",
  diverged: () => red("edited locally, and upstream changed"),
  untracked: () => "not recorded in .van.json",
  deleted: () => "recorded but missing locally",
  absent: (f) => (f.untracked ? dim("not installed") : "new upstream file — run `van update`"),
  current: () => dim("up to date"),
}

// Substrate reads two states differently from a component. An absent lib file
// is not a file the kit added — an installed file imports it, so it is missing.
const SUBSTRATE_LABEL = {
  ...DIFF_LABEL,
  absent: () => "missing — run `van update`",
  untracked: () => "differs, and no recorded hash says why",
}

/**
 * What a diff or update covers: every installed component and added lib/ file,
 * or the named components with the dependencies van installed for them. With
 * only added files, styles/ counts once it holds a sheet van recorded.
 */
function pickTargets(project, registry, slugs) {
  const installed = installedSlugs(project)
  if (slugs.length) {
    for (const slug of slugs) {
      if (!registry.components[slug]) fail(`unknown component "${slug}" — run \`van list\``)
      if (!installed.has(slug)) fail(`${slug} is not installed in ${project.paths.ui}`)
    }
    const tracked = (slug) => installed.has(slug) && readManifest(join(project.root, project.paths.ui, slug)) !== null
    const targets = resolveClosure(registry, slugs).components.filter((slug) => slugs.includes(slug) || tracked(slug))
    return { targets, retired: [], added: [], substrates: substrateDirs(project) }
  }
  const targets = [...installed].filter((slug) => registry.components[slug]).sort()
  const retired = retiredSlugs(project, registry, installed)
  const added = addedLibFiles(project, registry)
  if (!targets.length && !retired.length && !added.length) fail(`no vanillin components found in ${project.paths.ui}`)
  const styles = join(project.root, project.paths.styles)
  const recorded = existsSync(join(styles, ".van.json")) ? readManifest(styles)?.files : null
  const usesStyles = targets.length || retired.length || STYLESHEETS.some((file) => recorded?.[file])
  return { targets, retired, added, substrates: substrateDirs(project).filter((s) => s.files !== STYLESHEETS || usesStyles) }
}

function cmdDiff(project, slugs) {
  const registry = loadRegistry()
  const { targets, retired, added, substrates } = pickTargets(project, registry, slugs)

  let differing = 0
  const missing = new Set()
  sayRetired(retired)
  sayDeprecated(registry, targets)
  for (const slug of targets) {
    const result = diffComponent(project, registry, slug)
    const interesting = result.files.filter((f) => isPending(f, result.tracked))
    differing += interesting.length
    for (const dep of result.missing) missing.add(dep)
    if (!interesting.length && !result.missing.length && !flags.all) continue

    const version = result.tracked ? dim(` (installed from v${result.kitVersion})`) : dim(" (no .van.json)")
    say(`${bold(slug)}${version}`)
    for (const f of flags.all ? result.files : interesting) {
      say(`  ${f.rel} — ${DIFF_LABEL[f.state]({ ...f, untracked: !result.tracked })}`)
    }
    for (const dep of result.missing) {
      say(`  ${project.paths.ui}/${dep} — missing, newly required — run \`van update\``)
    }
  }

  // Substrate drift, same vocabulary. Reported here because a stale lib/ file
  // breaks a component that `van diff` otherwise calls a match.
  const libClosure = libFilesFor(project, registry, targets, added)
  for (const { rel, files, contentsFor } of substrates) {
    const dir = join(project.root, rel)
    const recorded = readManifest(dir)?.files || {}
    const lines = []
    for (const file of [...(files || libClosure)].sort()) {
      const state = substrateState(contentsFor(file), join(dir, file), recorded[file])
      if (state === "current") continue
      lines.push(`  ${rel}/${file} — ${SUBSTRATE_LABEL[state]()}`)
    }
    differing += lines.length
    if (!lines.length && !flags.all) continue
    say(`${bold(rel)}`)
    for (const line of lines) say(line)
  }

  if (!differing && !missing.size && !retired.length) {
    const count = (n, noun) => (n ? [`${n} ${noun}${n === 1 ? "" : "s"}`] : [])
    const covered = [...count(targets.length, "component"), ...count(added.length, "lib file")].join(" and ")
    say(`${green("✓")} ${covered} ${targets.length + added.length === 1 ? "matches" : "match"} kit v${registry.kitVersion}`)
    return
  }

  say("")
  const summary = []
  if (differing) summary.push(differing === 1 ? "1 file differs" : `${differing} files differ`)
  if (missing.size) summary.push(`${missing.size} component${missing.size === 1 ? "" : "s"} missing`)
  if (retired.length) summary.push(`${retired.length} no longer in the kit`)
  say(dim(summary.join(", ")))
  // Non-zero so `van diff` is usable as a CI drift check.
  process.exit(1)
}

/** The installed kit's CHANGELOG.md, relative to the project when it sits inside it; null when the kit has none. */
function kitChangelog(project) {
  const path = join(kitRoot, "CHANGELOG.md")
  if (!existsSync(path)) return null
  const rel = relative(project.root, path)
  return rel.startsWith("..") || isAbsolute(rel) ? path : rel
}

async function cmdUpdate(project, slugs) {
  const registry = loadRegistry()
  const { targets, retired, added, substrates } = pickTargets(project, registry, slugs)
  const toInstall = new Map()
  const willInstall = (slug) => {
    if (toInstall.has(slug) || existsSync(join(project.root, project.paths.ui, slug))) return
    toInstall.set(slug, true)
    registry.components[slug].requires.forEach(willInstall)
  }
  for (const slug of targets) diffComponent(project, registry, slug).missing.forEach(willInstall)
  const libFiles = libFilesFor(project, registry, targets, added, toInstall)
  refuseOlderKit(project, registry, targets, substrates.map((s) => ({ ...s, files: s.files || [...libFiles] })))
  const findBase = baseFinder()

  let updated = 0
  let conflicted = 0
  let failed = 0
  let skipped = 0

  sayRetired(retired)
  const covered = [(targets.length || !added.length) && "components", added.length && "lib files"].filter(Boolean).join(" and ")
  const upToDate = `${green("✓")} all ${covered} up to date${retired.length ? dim(` (${retired.length} no longer in the kit)`) : ""}`
  sayDeprecated(registry, targets)

  const installs = new Map()
  const install = (slug, parent) => {
    if (installs.has(slug)) return installs.get(slug)
    const to = join(project.root, project.paths.ui, slug)
    if (existsSync(to)) return true
    installs.set(slug, true)
    let ok = registry.components[slug].requires.map((dep) => install(dep, slug)).every(Boolean)

    const dir = `${project.paths.ui}/${slug}`
    say(`${bold(slug)} ${dim(`(required by ${parent})`)}`)
    try {
      if (!ok) throw new Error("a component it requires was not installed")
      const comp = planComponent(project, registry, slug)
      if (!flags.dryRun) writeComponent(project, registry, comp)
      for (const f of comp.files) say(`  ${green("+")} ${dir}/${f.rel} ${dim("new")}`)
      updated += comp.files.length
    } catch (err) {
      say(`  ${red("!")} ${dir} ${dim(`failed — ${err.message}`)}`)
      ok = false
      failed++
    }
    installs.set(slug, ok)
    return ok
  }

  for (const slug of targets) {
    const diff = diffComponent(project, registry, slug)
    const entry = registry.components[slug]
    const targetDir = join(project.root, project.paths.ui, slug)
    const dir = `${project.paths.ui}/${slug}`

    const unresolved = (f) => f.state === "edited" && unresolvedConflict(join(targetDir, f.rel)) !== null
    const actionable = diff.files.filter((f) => isPending(f, diff.tracked) && (f.state !== "edited" || unresolved(f)))

    const ready = diff.missing.map((dep) => install(dep, slug)).every(Boolean)
    if (actionable.length || !ready) {
      const versionNote = diff.tracked ? dim(` (v${diff.kitVersion} → v${registry.kitVersion})`) : ""
      say(`${bold(slug)}${versionNote}`)
    }
    if (!ready) {
      say(`  ${red("!")} ${dir} ${dim("skipped — a component it now requires was not installed")}`)
      continue
    }

    let resolved = true
    const stale = diff.files.filter((f) => diff.tracked && f.state === "current" && f.was !== f.kit)
    const newHashes = Object.fromEntries(stale.map((f) => [f.rel, f.kit]))
    const dropped = []

    for (const f of actionable.length ? diff.files : []) {
      const path = `${dir}/${f.rel}`
      const to = join(targetDir, f.rel)

      try {
        switch (f.state) {
          case "current":
            break

          // A file the kit added or renamed to: components arrive whole, so a
          // new file is as much part of the update as a changed one.
          case "absent": {
            if (!diff.tracked) break
            const contents = kitFileContent(project, slug, f.rel)
            if (!flags.dryRun) writeFileAtomic(to, contents)
            newHashes[f.rel] = hashBytes(contents)
            say(`  ${green("+")} ${path} ${dim("new")}`)
            updated++
            break
          }

          case "edited": {
            const backup = unresolvedConflict(to)
            if (backup && flags.overwrite) {
              const contents = kitFileContent(project, slug, f.rel)
              if (!flags.dryRun) writeFileAtomic(to, contents)
              newHashes[f.rel] = hashBytes(contents)
              say(`  ${green("~")} ${path} ${dim(`overwritten — yours is in ${backup}`)}`)
              updated++
              break
            }
            if (backup) {
              say(`  ${red("!")} ${path} ${dim(`unresolved conflict — resolve it, then delete ${backup}`)}`)
              conflicted++
              break
            }
            say(`  ${dim("=")} ${f.rel} ${dim("edited locally, upstream unchanged")}`)
            break
          }

          case "upstream-changed": {
            const contents = kitFileContent(project, slug, f.rel)
            if (!flags.dryRun) writeFileAtomic(to, contents)
            newHashes[f.rel] = hashBytes(contents)
            say(`  ${green("~")} ${path} ${dim("updated")}`)
            updated++
            break
          }

          case "removed":
            if (f.edited) {
              say(`  ${dim("=")} ${path} ${dim("removed upstream; your edited copy is kept")}`)
              break
            }
            if (!f.gone && !flags.dryRun) rmSync(to)
            dropped.push(f.rel)
            say(`  ${red("-")} ${path} ${dim(f.gone ? "removed upstream, record cleared" : "removed upstream, deleted")}`)
            if (!f.gone) updated++
            break

          case "diverged": {
            const contents = kitFileContent(project, slug, f.rel)
            if (flags.overwrite) {
              if (!flags.dryRun) writeFileAtomic(to, contents)
              newHashes[f.rel] = hashBytes(contents)
              say(`  ${green("~")} ${path} ${dim("overwritten")}`)
              updated++
              break
            }
            // Merging markers into markers would bury the conflict's backup under
            // a backup of the markers. Checked first, so such a file costs no fetch.
            const open = unresolvedConflict(to)
            if (open) {
              say(`  ${red("!")} ${path} ${dim(`unresolved conflict — resolve it, then delete ${open}`)}`)
              resolved = false
              conflicted++
              break
            }
            const { base, why } = await findBase(project, `ui/${slug}/${f.rel}`, {
              kitVersion: diff.kitVersion,
              source: diff.source,
              hash: f.was,
            })
            if (!base) {
              say(`  ${red("!")} ${path} ${dim(`diverged — no base matching the record (${why.join("; ")}), use --overwrite`)}`)
              resolved = false
              conflicted++
              break
            }
            const local = readFileSync(to)
            const merged = mergeFile(base, toLF(local), contents)
            if (merged.clean) {
              if (!flags.dryRun) writeFileAtomic(to, merged.content)
              // The kit's bytes, not the merged ones: the merge is the consumer's
              // edit on top of this version, and recording it as installed would
              // let the next update overwrite it as "upstream changed".
              newHashes[f.rel] = hashBytes(contents)
              say(`  ${green("~")} ${path} ${dim("merged")}`)
              updated++
            } else {
              const orig = freeBackupPath(to)
              if (!flags.dryRun) {
                writeFileAtomic(orig, local)
                writeFileAtomic(to, merged.content)
              }
              // Recorded like a clean merge: the markers are the consumer's work
              // on top of this version, so a rerun leaves them alone instead of
              // merging again, and `.orig` keeps the conflict reported.
              newHashes[f.rel] = hashBytes(contents)
              say(`  ${red("!")} ${path} ${dim(`merged with conflicts — yours saved as ${basename(orig)}`)}`)
              conflicted++
            }
            break
          }

          case "deleted":
            say(`  ${dim("-")} ${f.rel} ${dim("deleted locally, skipped")}`)
            skipped++
            break

          case "untracked":
            say(`  ${dim("?")} ${f.rel} ${dim("not recorded, skipped")}`)
            skipped++
            break
        }
      } catch (err) {
        say(`  ${red("!")} ${path} ${dim(`failed — ${err.message}`)}`)
        resolved = false
        failed++
      }
    }

    // Hashes advance per file, so a sibling of a failed file is not left on
    // disk at the new version under the old hash. kitVersion moves only once
    // every file has, because it names the release to fetch a base from, and requires
    // moves with it.
    const newRequires = diff.tracked && resolved && String(diff.requires) !== String(entry.requires)
    const goesBack = resolved && newerKit(diff, registry)
    if (!flags.dryRun && (Object.keys(newHashes).length || dropped.length || newRequires || goesBack)) {
      try {
        const manifest = readManifest(targetDir) || {}
        const files = { ...manifest.files, ...newHashes }
        for (const rel of dropped) delete files[rel]
        writeManifest(targetDir, {
          ...manifest,
          schemaVersion: MANIFEST_SCHEMA_VERSION,
          name: slug,
          kitVersion: resolved ? registry.kitVersion : (manifest.kitVersion ?? registry.kitVersion),
          source: registry.source,
          requires: resolved ? entry.requires : diff.requires,
          files,
        })
      } catch (err) {
        say(`  ${red("!")} ${dir}/.van.json ${dim(`failed — ${err.message}`)}`)
        failed++
      }
    }
  }

  const libClosure = libFilesFor(project, registry, targets, added, installs)
  // lib/ and styles/ are substrate: not components, but shipped from the kit
  // and hash-tracked the same way, so an update reaches them too.
  for (const { rel, files, contentsFor } of substrates) {
    const result = updateSubstrate(project, registry, rel, files || [...libClosure], contentsFor)
    updated += result.updated
    conflicted += result.conflicted
  }
  updated += refreshConfigSchema(project)

  if (!updated && !conflicted && !failed && !skipped) {
    say(upToDate)
    return
  }

  say("")
  if (flags.dryRun) say(dim("--dry-run: nothing written"))
  else if (updated) say(`${green("✓")} ${updated} file${updated === 1 ? "" : "s"} updated`)
  if (skipped) say(dim(`${skipped} file${skipped === 1 ? "" : "s"} skipped — \`van diff\` to see ${skipped === 1 ? "it" : "them"}`))
  if (flags.dryRun) return
  if (conflicted) {
    console.error(`${red(conflicted + " conflict" + (conflicted === 1 ? "" : "s"))} — resolve manually`)
    const changelog = kitChangelog(project)
    if (changelog) console.error(dim(`what changed in the kit, and why: ${changelog}`))
  }
  if (failed) {
    console.error(`${red(failed + " file" + (failed === 1 ? "" : "s") + " failed")} — see above`)
  }
  if (conflicted || failed) process.exit(1)
}

/** True when `path` holds CSS of the consumer's, which a build would replace whole. */
function isForeignTheme(path) {
  if (!existsSync(path)) return false
  const css = readFileSync(path, "utf8")
  return css.trim() !== "" && !/^\s*\/\* Generated by van\b/.test(css)
}

function cmdBuild(project) {
  requireConfig(project)
  const globals = `${project.paths.styles}/globals.css`
  if (!existsSync(join(project.root, globals))) {
    fail(`${globals} not found — run \`van init\` first`)
  }
  const outPath = join(project.root, project.paths.css)
  if (isForeignTheme(outPath)) {
    fail(`${project.paths.css} holds CSS that van did not generate — set paths.css in ${CONFIG_FILE} to a file of its own, such as "${project.paths.styles}/van.css"`)
  }

  let css
  try {
    css = generate(project.config, {
      root: project.root,
      uiDir: project.paths.ui,
      globals,
      source: CONFIG_FILE,
    })
  } catch (err) {
    fail(err.message)
  }

  writeFileAtomic(outPath, css)
  say(`${green("✓")} ${project.paths.css} (${css.length} bytes)`)
}

// ── entry ───────────────────────────────────────────────────────────

const USAGE = `${bold("van")} — zero-dependency React components, copied into your project.

  van init                  scaffold ${CONFIG_FILE} and the stylesheets
  van add <name…>           copy components, or lib/ files such as schema.js,
                            and their dependencies
  van add --all             copy every component you don't have yet
  van update [slug…]        bring installed files up to date with the kit
  van diff [slug]           show local edits vs upstream changes
  van build                 regenerate the theme CSS from ${CONFIG_FILE}
  van list                  list components, marking installed ones

Flags
  --cwd <dir>               run against another directory
  --all                     (add) every component; (diff) include unchanged files
  --dry-run                 (add, update) print what would be written, write nothing
  --overwrite               (add) replace files you have edited
                            (update) replace files that both you and the kit changed,
                            and lib/ and styles/ files that differ with no recorded
                            hash; a file only you edited is kept
                            (van add <slug> --overwrite resets a component)
                            (add, update) go on over files from a newer kit
                            (init) replace ${CONFIG_FILE} and the kit's stylesheets
  --silent                  suppress non-error output
  --no-color                disable ANSI colour
  --help, --version
`

export function main(argv = process.argv.slice(2)) {
  let parsed
  try {
    parsed = parseArgs(argv)
    const refusal = !parsed.flags.help && !parsed.flags.version && misuse(parsed)
    if (refusal) throw new Error(refusal)
  } catch (err) {
    console.error(`${red("error")} ${err.message}`)
    console.error(dim("run `van --help` for usage"))
    process.exit(1)
  }

  flags = parsed.flags

  if (flags.version) {
    const pkg = JSON.parse(readFileSync(join(kitRoot, "package.json"), "utf8"))
    console.log(pkg.version)
    return
  }
  if (flags.help || !parsed.command) {
    console.log(USAGE)
    return
  }

  let project
  try {
    project = loadProject(flags.cwd || process.cwd())
  } catch (err) {
    fail(err.message)
  }
  const above = parsed.command !== "init" && !project.hasConfig && configAbove(project.root)
  if (above) fail(`no ${CONFIG_FILE} in ${project.root}, but ${above} has one — run van there, or \`van init\` here first`)
  const refusal = unreadableSidecar(project)
  if (refusal) fail(refusal)

  switch (parsed.command) {
    case "add":
      cmdAdd(project, parsed.args)
      break
    case "init":
      cmdInit(project)
      break
    case "update":
      return cmdUpdate(project, parsed.args)
    case "diff":
      cmdDiff(project, parsed.args)
      break
    case "list":
      cmdList(project)
      break
    case "build":
      cmdBuild(project)
      break
    default:
      fail(`unknown command "${parsed.command}" — run \`van --help\``)
  }
}

/**
 * True when this file is the script node was told to run.
 *
 * npm links `van` at this file, so when it runs through that link
 * argv[1] is the symlink and `import.meta.url` is its target. `resolve` does
 * not follow symlinks, so comparing resolved paths made every installed
 * invocation a silent no-op; realpaths are what make them equal.
 */
function isEntrypoint() {
  if (!process.argv[1]) return false
  const self = fileURLToPath(import.meta.url)
  try {
    return realpathSync(process.argv[1]) === realpathSync(self)
  } catch {
    return resolve(process.argv[1]) === resolve(self)
  }
}

if (isEntrypoint()) {
  try {
    await main()
  } catch (err) {
    fail(err.code ? err.message : err.stack)
  }
}

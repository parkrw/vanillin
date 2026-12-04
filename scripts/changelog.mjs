#!/usr/bin/env node
// CHANGELOG.md from fragments. Each change adds changelog.d/<slug>.md instead
// of editing CHANGELOG.md, so two PRs never fight over its top lines; the
// release folds every fragment into one `## [version] - date` section, sorted
// into Keep a Changelog's headings by the fragment's type, and deletes them.
// changelog.d/README.md is the fragment spec.
//
//   node scripts/changelog.mjs                         release: fold into package.json's version
//   node scripts/changelog.mjs --check                 print that section, write nothing
//   node scripts/changelog.mjs --guard [--base <ref>]  CI: fail what changelog.d/README.md forbids
//
// --date YYYY-MM-DD overrides today; --root <dir> runs against another tree,
// which is how tests/compat.unit.mjs drives it.

import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs"
import { join, resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"

export const CHANGELOG = "CHANGELOG.md"
export const FRAGMENT_DIR = "changelog.d"

/** Keep a Changelog's headings, in its order, then Internal last so a consumer can stop reading there. */
export const SECTIONS = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security", "Internal"]

/** A fragment's type picks its heading; any type not listed here is a change. */
export const TYPE_SECTION = {
  feat: "Added",
  fix: "Fixed",
  deprecate: "Deprecated",
  remove: "Removed",
  security: "Security",
  test: "Internal",
  ci: "Internal",
  docs: "Internal",
  chore: "Internal",
  build: "Internal",
}

export const HEADER = `# Changelog

Notable changes to vanillin, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); what a version number promises is in [docs/COMPAT.md](docs/COMPAT.md).

This file is generated. Each change adds a fragment to [changelog.d/](changelog.d/README.md), and \`npm run changelog\` folds them in at release. Do not edit it by hand.
`

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s/
const FIRST_LINE = /^([a-z]+)(?:\(([a-z0-9][\w./-]*)\))?: (\S.*)$/

const pad = (n) => String(n).padStart(2, "0")

/** Local date: a release cut in the evening is dated the day the person cutting it sees. */
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/**
 * One fragment's text as { type, scope, summary, body }, or { error }.
 * The first line is `type(scope): summary`, the shape of the PR title it
 * travels with; anything after a blank line is detail for the entry.
 */
export function parseFragment(text) {
  const lines = text.replace(/\r\n/g, "\n").trim().split("\n")
  if (!lines[0]) return { error: "is blank" }
  const m = FIRST_LINE.exec(lines[0].trim())
  if (!m) return { error: `opens with "${lines[0].trim()}", not \`type(scope): summary\`` }
  if (lines.length > 1 && lines[1].trim() !== "") return { error: "puts detail on the line after the summary; leave a blank line between them" }
  // A list would be folded into one run-on paragraph, since the entry is itself a list item.
  const listed = lines.slice(2).find((line) => LIST_MARKER.test(line))
  if (listed !== undefined) return { error: `writes detail as a list ("${listed.trim()}"); write each point as a paragraph instead` }
  const body = lines
    .slice(2)
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
  return { type: m[1], scope: m[2] ?? null, summary: m[3].trim(), body }
}

export function sectionOf(type) {
  return TYPE_SECTION[type] ?? "Changed"
}

/** One bullet, with any detail as indented paragraphs of the same list item. */
export function renderEntry({ scope, summary, body = [] }) {
  const lines = [`- ${scope ? `${scope}: ` : ""}${summary}`]
  for (const paragraph of body) lines.push("", `  ${paragraph}`)
  return lines.join("\n")
}

/** The `## [version] - date` section for these parsed fragments. */
export function renderSection(version, date, fragments) {
  const out = [`## [${version}] - ${date}`]
  for (const section of SECTIONS) {
    const entries = fragments
      .filter((f) => sectionOf(f.type) === section)
      .map(renderEntry)
      .sort()
    if (entries.length) out.push("", `### ${section}`, "", ...entries)
  }
  return out.join("\n") + "\n"
}

export function hasVersion(changelog, version) {
  return new RegExp(`^## \\[${version.replace(/[.+]/g, "\\$&")}\\]`, "m").test(changelog ?? "")
}

/**
 * The changelog with a new version's section on top. `changelog` null starts
 * the file. Refuses a version that already has a section: the bump comes
 * first, so a second run means fragments meant for the next release.
 */
export function assemble(changelog, version, date, fragments) {
  if (!DATE_RE.test(date)) throw new Error(`the date must be YYYY-MM-DD, got "${date}"`)
  if (!fragments.length) throw new Error(`no fragments in ${FRAGMENT_DIR}/ — nothing to release`)
  const section = renderSection(version, date, fragments)
  if (changelog === null) return `${HEADER}\n${section}`
  if (hasVersion(changelog, version)) {
    throw new Error(`${CHANGELOG} already has a section for ${version} — bump package.json's version first`)
  }
  const at = changelog.search(/^## /m)
  if (at === -1) return `${changelog.replace(/\n*$/, "\n")}\n${section}`
  return `${changelog.slice(0, at)}${section}\n${changelog.slice(at)}`
}

/** The fragment file names under `root`, README.md excluded. */
export function fragmentNames(root) {
  const dir = join(root, FRAGMENT_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort()
}

/** Parse every fragment; throws listing every malformed one. */
function readFragments(root, names = fragmentNames(root), read = (name) => readFileSync(join(root, FRAGMENT_DIR, name), "utf8")) {
  const parsed = []
  const errors = []
  for (const name of names) {
    const f = parseFragment(read(name))
    if (f.error) errors.push(`${FRAGMENT_DIR}/${name} ${f.error}`)
    else parsed.push(f)
  }
  if (errors.length) throw new Error(errors.join("\n"))
  return parsed
}

const readVersion = (text) => JSON.parse(text).version

/**
 * Fold the fragments into CHANGELOG.md under package.json's version and
 * delete them. `check` prints the section instead and writes nothing.
 */
export function release({ root, date = today(), check = false, log = console.log }) {
  const version = readVersion(readFileSync(join(root, "package.json"), "utf8"))
  const names = fragmentNames(root)
  const fragments = readFragments(root, names)
  const path = join(root, CHANGELOG)
  const before = existsSync(path) ? readFileSync(path, "utf8") : null
  const next = assemble(before, version, date, fragments)
  if (check) {
    log(renderSection(version, date, fragments))
    log(`changelog: --check, would fold ${names.length} fragment${names.length === 1 ? "" : "s"} into ${version}; nothing written.`)
    return { wrote: false, version, consumed: names }
  }
  writeFileSync(path, next)
  for (const name of names) unlinkSync(join(root, FRAGMENT_DIR, name))
  log(`changelog: folded ${names.length} fragment${names.length === 1 ? "" : "s"} into ${version} (${date}).`)
  return { wrote: true, version, consumed: names }
}

/**
 * Every rule changelog.d/README.md states that a tree can break, as a list of
 * problems; empty means pass. Without `base` only the tree itself is judged.
 * With it, the commits since `base` are too: every change owes a fragment, a
 * release consumes them all, and CHANGELOG.md changes only as the release
 * step writes it.
 */
export function guard({ root, base }) {
  const problems = []
  for (const name of fragmentNames(root)) {
    const f = parseFragment(readFileSync(join(root, FRAGMENT_DIR, name), "utf8"))
    if (f.error) problems.push(`${FRAGMENT_DIR}/${name} ${f.error}. See ${FRAGMENT_DIR}/README.md.`)
  }

  const version = readVersion(readFileSync(join(root, "package.json"), "utf8"))
  const path = join(root, CHANGELOG)
  const after = existsSync(path) ? readFileSync(path, "utf8") : null
  if (!hasVersion(after, version)) {
    problems.push(`package.json is ${version} but ${CHANGELOG} has no "## [${version}]" section. Run \`npm run changelog\` in the release that bumps it.`)
  }
  if (!base) return problems

  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  const at = (rev, file) => {
    try {
      return git("show", `${rev}:${file}`)
    } catch {
      return null
    }
  }
  const mergeBase = git("merge-base", base, "HEAD").trim()
  const names = (filter) =>
    git("diff", "--name-only", "--no-renames", `--diff-filter=${filter}`, mergeBase, "HEAD", "--")
      .split("\n")
      .filter(Boolean)
  const isFragment = (p) => p.startsWith(`${FRAGMENT_DIR}/`) && p.endsWith(".md") && p !== `${FRAGMENT_DIR}/README.md`

  const changed = names("ACDMRT")
  const added = names("A").filter(isFragment)
  const deleted = names("D").filter(isFragment)
  const bumped = readVersion(at(mergeBase, "package.json")) !== version
  const before = at(mergeBase, CHANGELOG)
  // Seeding CHANGELOG.md folds fragments without a bump, so it counts as a release.
  const released = bumped || (before === null && after !== null)

  if (!released && !added.length && changed.length) {
    problems.push(`this change adds no ${FRAGMENT_DIR}/<slug>.md fragment, and every pull request adds one. Say what a consumer can now do or rely on, or use a test, ci, docs, chore or build type for internal work; see ${FRAGMENT_DIR}/README.md.`)
  }
  if (bumped && fragmentNames(root).length) {
    problems.push(`package.json moved to ${version} but ${FRAGMENT_DIR}/ still holds fragments. Run \`npm run changelog\`.`)
  }

  // The first CHANGELOG.md is the one file with nothing to have been assembled onto.
  if (before !== null && before !== after) {
    let expected = null
    if (bumped && after !== null) {
      const date = new RegExp(`^## \\[${version.replace(/[.+]/g, "\\$&")}\\] - (\\d{4}-\\d{2}-\\d{2})`, "m").exec(after)?.[1]
      try {
        const fragments = readFragments(root, deleted, (p) => at(mergeBase, p))
        if (date) expected = assemble(before, version, date, fragments)
      } catch {
        expected = null
      }
    }
    if (expected !== after) {
      problems.push(`${CHANGELOG} differs from what \`npm run changelog\` writes from the fragments this change deletes. Revert the hand edit and add a ${FRAGMENT_DIR}/<slug>.md fragment instead.`)
    }
  }
  return problems
}

function main(argv) {
  const value = (flag) => {
    const i = argv.indexOf(flag)
    return i === -1 ? undefined : argv[i + 1]
  }
  const root = resolve(value("--root") ?? join(dirname(fileURLToPath(import.meta.url)), ".."))
  try {
    if (argv.includes("--guard")) {
      const problems = guard({ root, base: value("--base") })
      for (const p of problems) console.error(process.env.GITHUB_ACTIONS ? `::error::${p}` : `changelog: ${p}`)
      if (problems.length) process.exit(1)
      console.log("changelog: fragments and CHANGELOG.md are in order.")
      return
    }
    release({ root, date: value("--date") ?? today(), check: argv.includes("--check") })
  } catch (err) {
    console.error(`changelog: ${err.message}`)
    process.exit(1)
  }
}

// argv[1] can name a path through a symlink (macOS's /var, an npm bin) while
// import.meta.url names its target, so only realpaths compare equal.
function isEntrypoint() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isEntrypoint()) main(process.argv.slice(2))

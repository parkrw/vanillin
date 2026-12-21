import { existsSync, readFileSync, writeFileSync } from "node:fs"

// Splits the suite for CI's parallel jobs. Every job computes the same
// partition from the same inputs, so each file lands in exactly one shard
// without the jobs talking to each other.
//
// A few files (dev-warnings-sweep, toast, showcase-order) take ~55s each, so
// round-robin over names piles them up. Longest-first onto the lightest shard,
// weighted by measured seconds (tests/shard-weights.json), keeps the slowest
// shard near the ideal. A stale or missing weight only skews balance, never
// coverage.

export function parseShard(spec) {
  if (!spec) return null
  const match = /^(\d+)\/(\d+)$/.exec(spec)
  const index = match && Number(match[1])
  const total = match && Number(match[2])
  if (!match || total < 1 || index < 1 || index > total)
    throw new Error(`VANILLIN_TEST_SHARD must be i/n with 1 ≤ i ≤ n, got "${spec}"`)
  return { index, total }
}

export function readWeights(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {}
}

// A file the weights have not seen yet (a new suite) counts as a median one.
function median(values) {
  if (!values.length) return 1
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

export function partition(files, total, weights) {
  const fallback = median(Object.values(weights))
  const weightOf = (file) => weights[file] ?? fallback
  const shards = Array.from({ length: total }, () => ({ load: 0, files: [] }))
  const heaviestFirst = [...files].sort((a, b) => weightOf(b) - weightOf(a) || a.localeCompare(b))
  for (const file of heaviestFirst) {
    const lightest = shards.reduce((min, shard) => (shard.load < min.load ? shard : min))
    lightest.files.push(file)
    lightest.load += weightOf(file)
  }
  // Alphabetical within a shard, as in a full run: on Chrome and Firefox suites
  // share one page and state leaks downhill, so keep the order the suite was
  // written against.
  return shards.map((shard) => shard.files.sort())
}

export function writeWeights(path, measuredMs) {
  const merged = { ...readWeights(path) }
  for (const [file, ms] of Object.entries(measuredMs)) merged[file] = Math.round(ms / 100) / 10
  const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(path, JSON.stringify(sorted, null, 2) + "\n")
}

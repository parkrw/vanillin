#!/usr/bin/env node
import { readdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const MANIFEST = "kept-assets.json"
export const KEEP_MS = 2 * 24 * 60 * 60 * 1000
const SAFE_NAME = /^[\w-][\w.-]*$/
const PARALLEL = 16
const ATTEMPTS = 3

async function get(url, pause) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`${url} answered ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    } catch (err) {
      if (attempt === ATTEMPTS) throw err
      await new Promise((done) => setTimeout(done, pause * attempt))
    }
  }
}

async function readManifest(base, pause) {
  const body = await get(new URL(MANIFEST, base), pause)
  try {
    const listed = JSON.parse(body)
    return listed && typeof listed === "object" && !Array.isArray(listed) ? listed : {}
  } catch {
    return {}
  }
}

export async function keepAssets({ live, dist, now = Date.now(), pause = 1000 }) {
  const base = live.endsWith("/") ? live : `${live}/`
  const assets = join(dist, "assets")
  const kept = new Map(readdirSync(assets).map((name) => [name, null]))
  const built = kept.size
  const replaced = Object.entries(await readManifest(base, pause)).filter(
    ([name, at]) =>
      !kept.has(name) && SAFE_NAME.test(name) && (at === null || (typeof at === "number" && now - at < KEEP_MS)),
  )
  for (let i = 0; i < replaced.length; i += PARALLEL)
    await Promise.all(
      replaced.slice(i, i + PARALLEL).map(async ([name, at]) => {
        const body = await get(new URL(`assets/${name}`, base), pause)
        if (!body) return
        writeFileSync(join(assets, name), body)
        kept.set(name, Math.min(at ?? now, now))
      }),
    )
  writeFileSync(join(dist, MANIFEST), JSON.stringify(Object.fromEntries(kept)))
  return { built, carried: kept.size - built }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [live, dist = "site/dist"] = process.argv.slice(2)
  if (!live) {
    console.error("usage: node scripts/keep-assets.mjs <live-site-url> [dist]")
    process.exit(2)
  }
  const { built, carried } = await keepAssets({ live, dist })
  console.log(`keep-assets: ${carried} carried from earlier deploys, ${built} built now`)
}

/**
 * Resolves with the first truthy `read()`, checked once a frame. Imported in
 * the page, through vite, by suites that mount a tree and then read it.
 */
export async function until(read, what, timeout = 10_000) {
  const deadline = performance.now() + timeout
  for (;;) {
    const value = read()
    if (value) return value
    if (performance.now() > deadline) throw new Error(`${what} did not render within ${timeout / 1000}s`)
    await new Promise(requestAnimationFrame)
  }
}

/**
 * Opens a docs route and resolves once its page is the one rendered. The
 * outgoing page stays in main, hidden, until the lazy page for `route`
 * commits, so a selector alone can match the page being left. A goto to the
 * current URL does nothing in Chrome and reloads the page in WebKit, so none
 * is made.
 */
export async function openRoute(page, baseUrl, route) {
  if (!page.url().endsWith(`/#${route}`)) await page.goto(`${baseUrl}/#${route}`)
  await page.waitForFunction((route) => {
    const sections = [...document.querySelectorAll("main .pg-section")]
    return (
      document.querySelector(`.pg-nav-link[href="#${route}"]`)?.dataset.active === "true" &&
      sections.length > 0 &&
      sections.every((section) => section.getClientRects().length)
    )
  }, route)
}

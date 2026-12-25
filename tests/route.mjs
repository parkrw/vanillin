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

/**
 * Resolves once the open page has loaded and rendered, whatever page it is. A
 * docs route counts by its link and by what `main` shows beside the
 * breadcrumb, since the text pages have no `.pg-section`; React hides the page
 * being left with an inline `display: none`. Any other page counts by its load
 * event and, where it has a `#root`, by that holding something.
 */
export async function pageRendered(page, timeout) {
  await page.waitForFunction(
    () => {
      if (document.readyState !== "complete" || document.getElementById("root")?.childElementCount === 0) return false
      const main = document.querySelector(".pg-main")
      if (!main) return true
      const href = location.hash.split("?")[0]
      const link = [...document.querySelectorAll(".pg-nav-link")].find((el) => el.getAttribute("href") === href)
      const content = [...main.children].filter((el) => !el.matches(".pg-breadcrumb"))
      return link?.dataset.active !== "false" && content.length > 0 && content.every((el) => el.style.display !== "none")
    },
    null,
    { timeout },
  )
}

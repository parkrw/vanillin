import { readFileSync } from "node:fs"
import { openRoute } from "./route.mjs"

const lines = (blocks) => blocks.flatMap((block) => block.split("\n")).map((line) => line.trim())

export default async function run({ page, baseUrl, test, eq }) {
  // npm links `van` into node_modules/.bin, off PATH, so a bare `van` is not found. A default zsh reads no comments
  // at its prompt: a trailing one reaches the command as arguments, and a quote in one of its own opens a string.
  const check = (blocks, from) => {
    const all = lines(blocks)
    eq(all.some((line) => /^(\$ )?npx --no van /.test(line)), true, `precondition: ${from} has a van command`)
    eq(all.filter((line) => /^(\$ )?van\b/.test(line)).join(" | "), "", `${from}: bare van`)
    eq(all.filter((line) => /^[^#].*\s#/.test(line)).join(" | "), "", `${from}: a comment after a command`)
    eq(all.filter((line) => /^#.*['"`]/.test(line)).join(" | "), "", `${from}: a comment zsh cannot read`)
  }

  await test("the docs pages' commands run as pasted after a local install", async () => {
    for (const [slug, title] of [["installation", "Installation"], ["cli", "CLI"], ["contracts", "Component contracts"], ["agents", "Agents"]]) {
      await page.goto(`${baseUrl}/#${slug}`)
      await page.waitForSelector(`.pg-main > h2:text-is("${title}")`)
      check(await page.locator('.pg-main code[data-language="bash"]').allTextContents(), `#${slug}`)
    }
  })

  await test("a component page's install line runs as pasted", async () => {
    for (const slug of ["button", "date-picker"]) {
      await openRoute(page, baseUrl, slug)
      eq(await page.locator(".pg-install-block code").textContent(), `npx --no van add ${slug}`)
    }
  })

  await test("the build command under a theme's config runs as pasted, in the home studio and the theme sheet", async () => {
    await page.goto(`${baseUrl}/#home`)
    const command = (root) => page.locator(`${root} code[data-language="bash"]`)
    eq(await command(".pg-ss-controls").textContent(), "npx --no van build", "studio")
    await page.locator('[data-pg="theme-trigger"]').click()
    eq(await command(".pg-theme-panel").textContent(), "npx --no van build", "theme sheet")
    await page.keyboard.press("Escape")
  })

  await test("the Introduction's CLI tab names commands that run", async () => {
    await page.goto(`${baseUrl}/#introduction`)
    await page.getByRole("tab", { name: "CLI", exact: true }).click()
    const commands = await page.getByRole("tabpanel").locator("code").allTextContents()
    eq(commands.join(" | "), "npx --no van init | npx --no van add button card tabs")
  })

  await test("the README's shell commands run as pasted", async () => {
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
    check([...readme.matchAll(/^```sh\n(.*?)^```/gms)].map(([, block]) => block).filter((block) => block.includes("van ")), "README")
  })
}

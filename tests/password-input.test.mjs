import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await openRoute(page, baseUrl, "password-input")

  const group = (pg) => page.locator(`[data-pg="${pg}"] .password-input`).first()
  const input = (pg) => group(pg).locator("input")
  const toggle = (pg) => group(pg).locator(".password-input-toggle")
  const settled = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

  await test("a password starts masked behind a Show password toggle", async () => {
    eq(await input("pw-default").evaluate((el) => el.type), "password")
    eq(await toggle("pw-default").getAttribute("aria-label"), "Show password")
    eq(await toggle("pw-default").getAttribute("aria-pressed"), "false")
    eq(await group("pw-default").getAttribute("data-state"), "hidden")
  })

  await test("Show reveals the password and Hide masks it again, keeping what was typed", async () => {
    await input("pw-default").fill("correct horse")
    await toggle("pw-default").click()
    eq(await input("pw-default").evaluate((el) => el.type), "text")
    eq(await toggle("pw-default").getAttribute("aria-label"), "Show password")
    eq(await toggle("pw-default").getAttribute("aria-pressed"), "true")
    eq(await group("pw-default").getAttribute("data-state"), "visible")

    await toggle("pw-default").click()
    eq(await input("pw-default").evaluate((el) => el.type), "password")
    eq(await input("pw-default").inputValue(), "correct horse")
  })

  await test("the caret and selection survive a toggle", async () => {
    await input("pw-default").fill("correct horse")
    await input("pw-default").evaluate((el) => el.setSelectionRange(2, 5))
    await toggle("pw-default").click()
    eq(await input("pw-default").evaluate((el) => el.type), "text", "precondition: the toggle swapped the type")
    eq(await input("pw-default").evaluate((el) => `${el.selectionStart}-${el.selectionEnd}`), "2-5")
    await toggle("pw-default").click()
    eq(await input("pw-default").evaluate((el) => `${el.selectionStart}-${el.selectionEnd}`), "2-5")
  })

  await test("the toggle is a plain button, so it never submits a form", async () => {
    eq(await toggle("pw-default").evaluate((el) => el.type), "button")
  })

  await test("a revealed password is not spellchecked or autocapitalized", async () => {
    await toggle("pw-default").click()
    eq(await input("pw-default").evaluate((el) => el.type), "text", "precondition: revealed")
    eq(await input("pw-default").evaluate((el) => el.spellcheck), false)
    eq(await input("pw-default").getAttribute("autocapitalize"), "off")
    await toggle("pw-default").click()
  })

  await test("a disabled password stays masked, even one that asked to start visible", async () => {
    eq(await toggle("pw-disabled").isDisabled(), true)
    eq(await input("pw-disabled").isDisabled(), true)
    eq(await group("pw-disabled").getAttribute("data-disabled"), "")
    eq(await input("pw-disabled").evaluate((el) => el.type), "password")
    eq(await toggle("pw-disabled").getAttribute("aria-pressed"), "false")
    await toggle("pw-disabled").evaluate((el) => el.click())
    eq(await input("pw-disabled").evaluate((el) => el.type), "password")
  })

  await test("disabling a revealed password masks it, and enabling it again keeps it masked", async () => {
    const flip = page.locator('[data-pg="pw-busy"] .btn')
    await toggle("pw-busy").click()
    eq(await input("pw-busy").evaluate((el) => el.type), "text", "precondition: revealed")
    await flip.click()
    eq(await input("pw-busy").isDisabled(), true, "precondition: disabled")
    eq(await input("pw-busy").evaluate((el) => el.type), "password")
    await flip.click()
    eq(await input("pw-busy").isDisabled(), false, "precondition: enabled again")
    eq(await input("pw-busy").evaluate((el) => el.type), "password")
    eq(await toggle("pw-busy").getAttribute("aria-pressed"), "false")
  })

  await test("inside a field the input takes the field's label and description", async () => {
    const labelled = page.locator('[data-pg="pw-field"]').getByLabel("New password", { exact: true })
    eq(await labelled.evaluate((el) => el.id), "pw-new")
    eq(await labelled.evaluate((el) => el.type), "password")
    eq(
      await labelled.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent),
      "12 to 64 characters.",
    )
    await toggle("pw-field").click()
    eq(await labelled.evaluate((el) => el.type), "text")
    await toggle("pw-field").click()
  })

  for (const scheme of ["light", "dark"]) {
    await test(`aria-invalid reaches the input and paints the group's border destructive (${scheme})`, async () => {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), scheme === "dark")
      await settled()
      try {
        const border = (pg) =>
          group(pg).evaluate((el) => {
            const probe = document.createElement("span")
            el.append(probe)
            probe.style.color = "var(--destructive)"
            const destructive = getComputedStyle(probe).color
            probe.remove()
            return { border: getComputedStyle(el).borderTopColor, destructive }
          })
        eq(await input("pw-invalid").getAttribute("aria-invalid"), "true")
        const invalid = await border("pw-invalid")
        eq(invalid.border, invalid.destructive)
        const valid = await border("pw-default")
        eq(valid.border !== valid.destructive, true, `counter-precondition: a valid group is not destructive, got ${valid.border}`)
      } finally {
        await page.evaluate(() => document.documentElement.classList.remove("dark"))
        await settled()
      }
    })
  }

  await test("one controlled state reveals both fields it is given", async () => {
    const both = page.locator('[data-pg="pw-controlled"] input')
    eq(await both.evaluateAll((els) => els.map((el) => el.type).join()), "password,password")
    await page.locator('[data-pg="pw-controlled"] .password-input-toggle').first().click()
    eq(await both.evaluateAll((els) => els.map((el) => el.type).join()), "text,text")
    eq(await page.locator('[data-pg="pw-controlled-state"]').textContent(), "visible")
    await page.locator('[data-pg="pw-controlled"] .password-input-toggle').nth(1).click()
    eq(await both.evaluateAll((els) => els.map((el) => el.type).join()), "password,password")
  })

  await test("a disabled field sharing controlled state does not block its enabled sibling's reveal", async () => {
    const first = page.locator('[data-pg="pw-shared-disabled"] .password-input').first()
    const second = page.locator('[data-pg="pw-shared-disabled"] .password-input').nth(1)
    eq(await first.locator("input").evaluate((el) => el.type), "password", "precondition: masked")
    await first.locator(".password-input-toggle").click()
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    eq(await first.locator("input").evaluate((el) => el.type), "text")
    eq(await first.locator(".password-input-toggle").getAttribute("aria-pressed"), "true")
    eq(await second.locator("input").evaluate((el) => el.type), "password", "the disabled sibling stays masked")
    await first.locator(".password-input-toggle").click()
  })

  await test("toggleLabel names the toggle, and aria-pressed alone reports the state", async () => {
    eq(await toggle("pw-labels").getAttribute("aria-label"), "Show API key")
    eq(await toggle("pw-labels").getAttribute("aria-pressed"), "false")
    await toggle("pw-labels").click()
    eq(await toggle("pw-labels").getAttribute("aria-label"), "Show API key")
    eq(await toggle("pw-labels").getAttribute("aria-pressed"), "true")
    await toggle("pw-labels").click()
  })

  await test("the toggle sits at the inline end, on the left in RTL", async () => {
    const sides = (pg) =>
      group(pg).evaluate((el) => {
        const field = el.querySelector("input").getBoundingClientRect()
        const button = el.querySelector(".password-input-toggle").getBoundingClientRect()
        return { buttonRight: button.right, buttonLeft: button.left, fieldLeft: field.left, fieldRight: field.right }
      })
    const ltr = await sides("pw-default")
    eq(ltr.buttonLeft >= ltr.fieldRight, true, "counter-precondition: right of the input in LTR")
    const rtl = await sides("pw-rtl")
    eq(rtl.buttonRight <= rtl.fieldLeft, true, "left of the input in RTL")
  })

  // Neither Chrome nor WebKit keeps a ::-ms-reveal rule in the CSSOM, so only the sheet's text can show it.
  await test("the browser's own reveal button is hidden, so one eye shows", async () => {
    const sheet = readFileSync(resolve(repoRoot, "ui/password-input/password-input.css"), "utf8")
    eq(/\.password-input-input::-ms-reveal \{\s*display: none;\s*\}/.test(sheet), true)
  })
}

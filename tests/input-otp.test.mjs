import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#input-otp`)

  const input = page.locator('[data-pg="otp-input"]')
  const slotText = (pg) => page.locator(`[data-pg="${pg}"]`).textContent()
  const activeSlot = (prefix, count) =>
    page.evaluate(
      ({ prefix, count }) => {
        for (let i = 0; i < count; i++) {
          const el = document.querySelector(`[data-pg="${prefix}${i}"]`)
          if (el?.hasAttribute("data-active")) return i
        }
        return null
      },
      { prefix, count }
    )

  await test("typing fills slots; the next slot is active with a fake caret", async () => {
    await input.click()
    await page.keyboard.type("123")
    eq(await slotText("otp-slot-0"), "1", "first slot")
    eq(await slotText("otp-slot-2"), "3", "third slot")
    eq(await activeSlot("otp-slot-", 6), 3, "caret sits on the first empty slot")
    eq(
      await page.locator('[data-pg="otp-slot-3"] .input-otp-caret').count(),
      1,
      "fake caret rendered in the active empty slot"
    )
    eq(
      await page.locator('[data-pg="otp-slot-0"] .input-otp-caret').count(),
      0,
      "no caret in filled slots"
    )
  })

  await test("arrows move the active slot without changing the value", async () => {
    await page.keyboard.press("ArrowLeft")
    eq(await activeSlot("otp-slot-", 6), 2, "ArrowLeft moves the active slot back")
    eq(await input.inputValue(), "123", "value untouched")
    await page.keyboard.press("ArrowRight")
    eq(await activeSlot("otp-slot-", 6), 3, "ArrowRight moves it forward")
  })

  await test("Backspace clears the last slot", async () => {
    await page.keyboard.press("Backspace")
    eq(await slotText("otp-slot-2"), "", "third slot cleared")
    eq(await input.inputValue(), "12", "value trimmed")
  })

  await test("maxLength caps the value", async () => {
    await page.keyboard.type("34567890")
    eq(await input.inputValue(), "123456", "6 slots, 6 characters")
    eq(await slotText("otp-slot-5"), "6", "last slot filled")
  })

  await test("blur clears the active slot; click parks the caret at the end", async () => {
    await page.locator("h2").click()
    eq(await activeSlot("otp-slot-", 6), null, "no active slot while blurred")
    await input.click()
    eq(await activeSlot("otp-slot-", 6), 5, "caret clamps to the last slot when full")
  })

  await test("digits-only pattern rejects a letter, accepts digits", async () => {
    const digits = page.locator('[data-pg="otp-digits-input"]')
    await digits.click()
    await page.keyboard.type("a")
    eq(await page.locator('[data-pg="otp-digits-state"]').textContent(), "empty", "letter rejected")
    await page.keyboard.type("42")
    eq(await page.locator('[data-pg="otp-digits-state"]').textContent(), "42", "digits accepted")
    eq(await slotText("otp-digits-slot-1"), "2", "second slot filled")
  })

  await test("filling every slot fires onComplete once", async () => {
    const digits = page.locator('[data-pg="otp-digits-input"]')
    eq(
      await page.locator('[data-pg="otp-complete-state"]').textContent(),
      "none",
      "not complete yet"
    )
    await digits.fill("123456")
    eq(
      await page.locator('[data-pg="otp-complete-state"]').textContent(),
      "123456",
      "onComplete got the full value"
    )
    eq(await slotText("otp-digits-slot-5"), "6", "sixth slot filled across the separator")
    eq(await page.locator('[data-pg="otp-separator"]').getAttribute("role"), "separator", "role")
  })

  await test("disabled: input is disabled and slots keep their value", async () => {
    const disabled = page.locator('[data-pg="otp-disabled-input"]')
    eq(await disabled.isDisabled(), true, "input disabled")
    eq(await slotText("otp-disabled-slot-1"), "2", "defaultValue rendered")
    const dimmed = await page.evaluate(() => {
      const el = document.querySelector('[data-pg="otp-disabled-slot-0"]').closest(".input-otp")
      return el.hasAttribute("data-disabled")
    })
    eq(dimmed, true, "container marked disabled")
  })

  await test("aria-invalid slots use the destructive border", async () => {
    const color = await page.evaluate(() =>
      getComputedStyle(document.querySelector('[data-pg="otp-invalid-slot-0"]')).borderTopColor
    )
    const destructive = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--destructive").trim()
    )
    eq(color !== "", true, "border color resolved")
    eq(destructive !== "", true, "--destructive token present")
    const matches = await page.evaluate(() => {
      const el = document.querySelector('[data-pg="otp-invalid-slot-0"]')
      const probe = document.createElement("div")
      probe.style.color = "var(--destructive)"
      document.body.appendChild(probe)
      const expected = getComputedStyle(probe).color
      probe.remove()
      return getComputedStyle(el).borderTopColor === expected
    })
    eq(matches, true, "invalid slot border is --destructive")
  })

  await test("caret parks at the end of the typed value", async () => {
    await input.focus()
    await page.keyboard.type("12")
    const sel = await input.evaluate((el) => ({
      start: el.selectionStart,
      end: el.selectionEnd,
      len: el.value.length,
    }))
    eq(sel.start, sel.len, "selectionStart is at value end")
    eq(sel.end, sel.len, "selectionEnd is at value end")
    await input.evaluate((el) => { el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })) })
  })

  await openRoute(page, baseUrl, "input-otp")
  const mount = mounter({ page, repoRoot })

  await test("a caller's onBlur and ref leave the slots their own focus tracking", async () => {
    await mount(["ui/input-otp/input-otp.jsx"], ({ React, h, kit, log, probe }) => () => {
      probe.ref = React.useRef(null)
      return h(kit.InputOTP, { maxLength: 2, ref: probe.ref, onBlur: () => log.push("blur") }, h(kit.InputOTPGroup, null, [0, 1].map((index) => h(kit.InputOTPSlot, { key: index, index }))))
    }, async ({ at, log }) => {
      await at("input").focus()
      eq(await at(".input-otp-slot[data-active]").count(), 1, "precondition: one slot is active")
      await at("input").blur()
      eq(await at(".input-otp-slot[data-active]").count(), 0, "none after blur")
      eq(await log(), '["blur"]')
      eq(await page.evaluate(() => window.__probe.ref.current.tagName), "INPUT")
    })
  })

  const slots = ({ h, kit }, count) =>
    h(kit.InputOTPGroup, null, Array.from({ length: count }, (_, index) => h(kit.InputOTPSlot, { key: index, index })))

  await test("under RTL a code still reads left to right, pasted or typed, and the arrow keys move the way they point", async () => {
    await mount(["ui/input-otp/input-otp.jsx", "lib/direction.jsx"], new Function(`return ({ h, kit }) => () =>
      h(kit.DirectionProvider, { dir: "rtl" }, h(kit.InputOTP, { maxLength: 6, pattern: kit.REGEXP_ONLY_DIGITS }, (${slots})({ h, kit }, 6)))`)(),
    async ({ at }) => {
      eq(await at(".input-otp").evaluate((el) => getComputedStyle(el.parentElement).direction), "rtl", "precondition")
      const read = () => at(".input-otp-slot").evaluateAll((els) =>
        els.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((el) => el.textContent).join(""))
      const active = () => at(".input-otp-slot[data-active]").evaluate((el) => el.getBoundingClientRect().left)
      await at("input").focus()
      await page.keyboard.insertText("123456")
      eq(await read(), "123456", "pasted")
      await at("input").fill("")
      await page.keyboard.type("4821")
      eq(await read(), "4821", "typed")
      const end = await active()
      await page.keyboard.press("ArrowLeft")
      const back = await active()
      eq(back < end, true, `ArrowLeft moved from ${end} to ${back}`)
      await page.keyboard.press("ArrowRight")
      eq(await active(), end, "ArrowRight moves back to the right")
    })
  })

  await test("a form reset returns an uncontrolled code to its default and leaves an owned one alone", async () => {
    await mount(["ui/input-otp/input-otp.jsx"], new Function(`return ({ React, h, kit, log, probe }) => () => {
      const [owned, setOwned] = React.useState("")
      probe.own = setOwned
      const otp = (name, props) => h("div", { id: name }, h(kit.InputOTP, { name, maxLength: 4, ...props }, (${slots})({ h, kit }, 4)))
      return h("form", null,
        otp("owned", { value: owned, onChange: setOwned }),
        otp("start", { defaultValue: "12" }),
        otp("code", { pattern: kit.REGEXP_ONLY_DIGITS, onChange: (code) => log.push(code) }),
        h("button", { type: "reset" }, "Reset"))
    }`)(), async ({ at, log }) => {
      const sent = () => at("form").evaluate((form) => new URLSearchParams(new FormData(form)).toString())
      const shown = (name) => at(`#${name} .input-otp-group`).textContent()
      const emptied = () => page.waitForFunction(() => document.querySelector("#probe #code .input-otp-group").textContent === "")
      for (const [name, typed] of [["owned", "1234"], ["start", "34"], ["code", "1234"]]) {
        await at(`[name=${name}]`).focus()
        await page.keyboard.type(typed)
      }
      eq(await sent(), "owned=1234&start=1234&code=1234", "precondition")
      await at("[type=reset]").click()
      await emptied()
      eq(await sent(), "owned=1234&start=12&code=")
      eq(await shown("start"), "12", "the default is back in the slots")
      eq(await shown("owned"), "1234", "the owner's code stays")
      eq(await log(), '["1","12","123","1234",""]', "the emptied code is reported")

      await at("[name=code]").focus()
      await page.keyboard.type("987")
      await at("form").evaluate((form) => form.reset())
      await emptied()
      eq(await at("#code .input-otp-slot").evaluateAll((els) => els.findIndex((el) => el.hasAttribute("data-active"))), 0, "a focused code waits at its first slot")
      await page.keyboard.type("5")
      eq(await shown("code"), "5", "and takes the next digit there")

      await at("[name=start]").focus()
      await page.keyboard.press("Backspace")
      eq(await shown("start"), "1", "precondition: shorter than the default")
      await at("form").evaluate((form) => form.reset())
      await emptied()
      eq(await at("#start .input-otp-slot").evaluateAll((els) => els.findIndex((el) => el.hasAttribute("data-active"))), 2, "and one brought back to a longer default waits after it")

      await at("[name=owned]").focus()
      await page.evaluate(() => window.__probe.own("7"))
      await page.waitForFunction(() => document.querySelector("#probe #owned .input-otp-group").textContent === "7")
      eq(await at("#owned .input-otp-slot").evaluateAll((els) => els.findIndex((el) => el.hasAttribute("data-active"))), 1, "as does one its owner sets")
    })
  })

  await test("stretched by a column, the slots sit at the start in either direction", async () => {
    await mount(["ui/input-otp/input-otp.jsx", "lib/direction.jsx"], new Function(`return ({ h, kit }) => () => ["ltr", "rtl"].map((dir) =>
      h(kit.DirectionProvider, { key: dir, dir }, h("div", { id: dir, style: { display: "flex", flexDirection: "column" } },
        h(kit.InputOTP, { maxLength: 4 }, (${slots})({ h, kit }, 4)))))`)(), async ({ at }) => {
      for (const dir of ["ltr", "rtl"]) {
        const gap = await at(`#${dir} .input-otp`).evaluate((el) => {
          const [box, group] = [el, el.querySelector(".input-otp-group")].map((node) => node.getBoundingClientRect())
          return { left: group.left - box.left, right: box.right - group.right }
        })
        const [start, end] = dir === "ltr" ? [gap.left, gap.right] : [gap.right, gap.left]
        eq(end > 100, true, `${dir}: precondition: the field is wider than the slots, by ${end}px`)
        eq(start < 1, true, `${dir}: ${start}px before the slots`)
      }
    })
  })
}

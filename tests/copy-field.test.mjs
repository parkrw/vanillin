// CopyField: what lands on the clipboard, what the button is called, and what
// the truncation modes actually paint.
//
// Every assertion here reads an outcome — clipboard contents, accessible name,
// live-region text, laid-out geometry. Nothing inspects the handler.

import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

const ARN = "arn:aws:iam::123456789012:role/console-readonly"
const CONNECTION =
  "postgres://svc_reporting:s3cr3t@db-prod-eu-west-1.internal:5432/analytics"
const SENTINEL = "__clipboard-not-written__"

// Chromium takes the clipboard grants. WebKit knows neither permission, writes
// to the machine's own pasteboard and refuses readText to a script, so there
// an in-page stand-in holds what the kit wrote. Every later suite shares this
// page, so the stand-in is removed when this one ends.
const clipboardAccess = async (page, origin) => {
  if (page.context().browser().browserType().name() === "chromium") {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin })
    return { dispose: async () => {} }
  }
  return page.addInitScript(() => {
    let held = ""
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          held = String(text)
        },
        readText: async () => held,
      },
    })
  })
}

export default async function run(context) {
  const clipboard = await clipboardAccess(context.page, context.baseUrl)
  try {
    await suite(context)
  } finally {
    await clipboard.dispose()
  }
}

async function suite({ page, baseUrl, repoRoot, test, eq }) {
  await page.goto(`${baseUrl}/#copy-field`)
  await page.locator('[data-pg="cf-default"] .copy-field').waitFor()

  // Seed a sentinel before every copy: a read that matches the value only
  // proves a write happened if the clipboard did not already hold it.
  const seedClipboard = () => page.evaluate((s) => navigator.clipboard.writeText(s), SENTINEL)
  const readClipboard = () => page.evaluate(() => navigator.clipboard.readText())

  const field = (pg) => page.locator(`[data-pg="${pg}"] .copy-field`)
  const mount = mounter({ page, repoRoot })
  const copyBtn = (pg) => field(pg).locator(".copy-field-btn")

  // The copied state is a 2000ms JS timeout; wait for the flip, never sleep.
  const named = (pg, want) =>
    page.waitForFunction(
      ([sel, w]) => document.querySelector(sel).getAttribute("aria-label") === w,
      [`[data-pg="${pg}"] .copy-field-btn`, want],
      { timeout: 5000 },
    )

  await test("a click puts the full value on the clipboard", async () => {
    await seedClipboard()
    eq(await readClipboard(), SENTINEL, "precondition: clipboard holds the sentinel")
    eq(await field("cf-default").getAttribute("data-state"), "idle")

    await copyBtn("cf-default").click()
    await named("cf-default", "Copied")
    eq(await readClipboard(), ARN, "the whole value, not the truncated text")
    eq(await field("cf-default").getAttribute("data-state"), "copied")
  })

  await test("the accessible name and the live region flip to copiedLabel and back", async () => {
    // Carried over from the previous test's click, which is the state under test.
    eq(await copyBtn("cf-default").getAttribute("aria-label"), "Copied")
    eq(await field("cf-default").locator(".copy-field-live").textContent(), "Copied")

    await named("cf-default", "Copy")
    eq(await field("cf-default").getAttribute("data-state"), "idle")
    eq(
      await field("cf-default").locator(".copy-field-live").textContent(),
      "",
      "the announcement clears with the copied state",
    )
  })

  await test("the check icon replaces the copy icon only while copied", async () => {
    // The swap is a cross-fade on --motion-fast, so every read here waits for
    // the transition's target; a bare sample catches an in-between frame and
    // the previous test leaves one running (docs/QUIRKS.md).
    const settled = (mod, want) =>
      page.waitForFunction(
        ([sel, w]) => getComputedStyle(document.querySelector(sel)).opacity === w,
        [`[data-pg="cf-default"] .copy-field-icon--${mod}`, want],
        { timeout: 5000 },
      )
    await settled("check", "0")
    await settled("copy", "1")

    await copyBtn("cf-default").click()
    await named("cf-default", "Copied")
    await settled("check", "1")
    await settled("copy", "0")

    await named("cf-default", "Copy")
    await settled("check", "0")
  })

  await test("secret masks the display and still copies the real value", async () => {
    const secret = field("cf-secret")
    eq(await secret.getAttribute("data-secret"), "masked")
    eq(await secret.locator(".copy-field-text").textContent(), "•".repeat(12))
    eq(
      (await secret.locator(".copy-field-value").textContent()).includes("postgres"),
      false,
      "the real value is not in the DOM while masked",
    )

    await seedClipboard()
    await copyBtn("cf-secret").click()
    await named("cf-secret", "Copied Connection string")
    eq(await readClipboard(), CONNECTION, "the credential itself, not the dots")
    await named("cf-secret", "Copy Connection string")
  })

  await test("the reveal toggle swaps data-secret and shows the value", async () => {
    const secret = field("cf-secret")
    const reveal = secret.locator(".copy-field-reveal")
    eq(await reveal.getAttribute("aria-label"), "Reveal Connection string")

    await reveal.click()
    eq(await secret.getAttribute("data-secret"), "revealed")
    eq(await secret.locator(".copy-field-tail").textContent(), CONNECTION.slice(-8))
    eq(await reveal.getAttribute("aria-label"), "Hide Connection string")

    await reveal.click()
    eq(await secret.getAttribute("data-secret"), "masked", "and back again")
    eq(await secret.locator(".copy-field-text").textContent(), "•".repeat(12))
  })

  await test("middle truncation keeps the last 8 characters and ellipsises the head", async () => {
    const middle = field("cf-middle")
    eq(await middle.getAttribute("data-truncate"), "middle")
    eq(await middle.locator(".copy-field-tail").textContent(), ARN.slice(-8))

    const head = await middle.locator(".copy-field-head").evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      overflow: getComputedStyle(el).textOverflow,
    }))
    eq(head.scroll > head.client, true, `head overflows: ${head.scroll} > ${head.client}`)
    eq(head.overflow, "ellipsis")

    // The tail is not merely off-screen too: it is laid out in full.
    const tail = await middle.locator(".copy-field-tail").evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }))
    eq(tail.scroll <= tail.client, true, `tail is whole: ${tail.scroll} <= ${tail.client}`)
  })

  await test('truncate="end" renders one value span; truncate={false} wraps', async () => {
    const end = field("cf-end")
    eq(await end.getAttribute("data-truncate"), "end")
    eq(await end.locator(".copy-field-value > span").count(), 1, "no head/tail split")
    eq(await end.locator(".copy-field-tail").count(), 0)
    eq(
      await end.locator(".copy-field-text").evaluate((el) => getComputedStyle(el).textOverflow),
      "ellipsis",
    )

    // Counter-precondition: `false` is a different mechanism, not another
    // nowrap. Same string, same 12rem column — it must be taller.
    const wrap = field("cf-wrap")
    eq(await wrap.getAttribute("data-truncate"), "none")
    const heights = await page.evaluate(() => [
      document.querySelector('[data-pg="cf-end"] .copy-field-value').getBoundingClientRect().height,
      document.querySelector('[data-pg="cf-wrap"] .copy-field-value').getBoundingClientRect().height,
    ])
    eq(heights[1] > heights[0], true, `wrapped ${heights[1]} > single-line ${heights[0]}`)
    eq(
      await wrap.locator(".copy-field-text").evaluate((el) => getComputedStyle(el).whiteSpace),
      "normal",
    )
  })

  await test("the value stays LTR", async () => {
    eq(await field("cf-default").locator(".copy-field-value").getAttribute("dir"), "ltr")
  })

  await test("onCopy receives the value; copyLabel and copiedLabel replace the names", async () => {
    const count = page.locator('[data-pg="cf-callback-count"]')
    eq(await count.textContent(), "0 copied", "precondition: nothing copied yet")
    eq(await copyBtn("cf-callback").getAttribute("aria-label"), "Copy cluster ID")

    await seedClipboard()
    await copyBtn("cf-callback").click()
    await named("cf-callback", "Cluster ID copied")
    eq(await count.textContent(), "1 copied")
    eq(await readClipboard(), "cluster-7f3a91")
    eq(
      await field("cf-callback").locator(".copy-field-live").textContent(),
      "Cluster ID copied",
    )
    await named("cf-callback", "Copy cluster ID")
  })

  await test("the label joins the copy button's accessible name", async () => {
    eq(await copyBtn("cf-label").getAttribute("aria-label"), "Copy Role ARN")
    eq(await field("cf-label").locator(".copy-field-label").textContent(), "Role ARN")
    // Counter-precondition: without a label the name is copyLabel alone.
    eq(await copyBtn("cf-default").getAttribute("aria-label"), "Copy")
  })

  await test("a value that is no string, or is empty, is shown and copied as text in every mode", async () => {
    const texts = ["12345", "1234567890123", "0", "", "", ""]
    for (const truncate of ["middle", "end", false]) {
      for (const secret of [false, true]) {
        const mode = `truncate=${truncate} secret=${secret}`
        await mount(["ui/copy-field/copy-field.jsx"], new Function(`return ({ h, kit, log }) => () =>
          [12345, 1234567890123, 0, "", undefined, null].map((value, i) =>
            h(kit.CopyField, { key: i, id: "cf" + i, value, truncate: ${JSON.stringify(truncate)}, secret: ${secret}, onCopy: (text) => log.push(text) }))`)(),
        async ({ at, log }) => {
          for (const [i, text] of texts.entries()) {
            const shown = () => at(`#cf${i} .copy-field-value`).textContent()
            if (secret) {
              eq(await shown(), "•".repeat(12), `${mode}, ${i}: masked`)
              await at(`#cf${i} .copy-field-reveal`).click()
            }
            eq(await shown(), text, `${mode}, ${i}: shown`)
            await seedClipboard()
            await at(`#cf${i} .copy-field-btn`).click()
            await at(`#cf${i}[data-state="copied"]`).waitFor()
            eq(await readClipboard(), text, `${mode}, ${i}: copied`)
          }
          eq(await log(), JSON.stringify(texts), `${mode}: onCopy gets the text`)
        })
      }
    }
  })

  await test("a copy without the async clipboard gives focus back to the button", async () => {
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, get: () => undefined }))
    await page.evaluate(() => {
      window.__exec = document.execCommand
      document.execCommand = () => true
    })
    try {
      await copyBtn("cf-default").focus()
      await page.keyboard.press("Enter")
      await named("cf-default", "Copied")
      eq(await copyBtn("cf-default").evaluate((el) => document.activeElement === el), true)
    } finally {
      await page.evaluate(() => {
        document.execCommand = window.__exec
        delete window.__exec
      })
    }
  })

  await test("the copy button ends flush with the field, and a secret's reveal button keeps its place beside it", async () => {
    for (const pg of ["cf-default", "cf-secret"]) {
      const gap = await field(pg).first().evaluate((el) => el.getBoundingClientRect().right - el.querySelector(".copy-field-btn").getBoundingClientRect().right)
      eq(Math.abs(gap) < 0.5, true, `${pg}: ${gap}px after the copy button`)
    }
    const reveal = await field("cf-secret").first().locator(".copy-field-reveal").boundingBox()
    const copy = await copyBtn("cf-secret").first().boundingBox()
    eq(reveal.y === copy.y && reveal.x + reveal.width <= copy.x, true, `reveal at ${reveal.x}, ${reveal.y}; copy at ${copy.x}, ${copy.y}`)
  })

  await openRoute(page, baseUrl, "copy-field")
  const KIT = ["ui/copy-field/copy-field.jsx", "ui/stat-tile/stat-tile.jsx", "ui/dialog/dialog.jsx"]

  // Plain HTTP has no navigator.clipboard. The copy event's selection is what
  // the browser puts on the clipboard.
  const withoutClipboard = async (define, use) => {
    await page.evaluate(() => {
      window.__clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
      window.__copied = []
      window.__onCopy = () => {
        const el = document.activeElement
        window.__copied.push(el.matches("textarea") ? el.value.slice(el.selectionStart, el.selectionEnd) : String(getSelection()))
      }
      document.addEventListener("copy", window.__onCopy)
    })
    try {
      await mount(KIT, define, use)
    } finally {
      await page.evaluate(() => {
        document.removeEventListener("copy", window.__onCopy)
        if (window.__clipboard) Object.defineProperty(navigator, "clipboard", window.__clipboard)
        else delete navigator.clipboard
        delete window.__clipboard
        delete window.__copied
        delete window.__onCopy
      })
    }
  }
  const copied = () => page.evaluate(() => window.__copied.splice(0).join())

  const places = {
    "on the page": ({ h, kit }) => () => [
      h(kit.CopyField, { key: 1, value: "field-value" }),
      h(kit.StatTile, { key: 2, label: "IP", value: "tile-value", copy: true }),
    ],
    "in a modal dialog": ({ h, kit }) => () =>
      h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { "aria-label": "Keys" },
        h(kit.CopyField, { value: "field-value" }),
        h(kit.StatTile, { label: "IP", value: "tile-value", copy: true }))),
    "in a dialog over another": ({ h, kit }) => () =>
      h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { "aria-label": "Outer" },
        h(kit.Dialog, null, h(kit.DialogTrigger, { id: "deeper" }, "Deeper"), h(kit.DialogContent, { "aria-label": "Inner" },
          h(kit.CopyField, { value: "field-value" }),
          h(kit.StatTile, { label: "IP", value: "tile-value", copy: true }))))),
  }
  for (const [place, define] of Object.entries(places)) {
    await test(`without the async clipboard, a copy ${place} carries the value and keeps focus on the button`, async () => {
      await withoutClipboard(define, async ({ at }) => {
        if (place.includes("over")) await at("#deeper").click()
        for (const [selector, value] of [[".copy-field-btn", "field-value"], [".stat-tile-copy", "tile-value"]]) {
          await at(selector).click()
          eq(await copied(), value, `${selector}: a click`)
          await at(selector).focus()
          await page.keyboard.press("Enter")
          eq(await copied(), value, `${selector}: Enter`)
          eq(await at(selector).evaluate((el) => document.activeElement === el), true, `${selector}: focus is back`)
        }
        eq(await page.locator("body > textarea, dialog > textarea").count(), 0, "nothing is left behind")
      })
    })
  }

  await test("a copy that cannot select its text never says Copied", async () => {
    await withoutClipboard(places["on the page"], async ({ at }) => {
      const state = async () => {
        await at(".copy-field-btn").evaluate((el) => el.click())
        await page.waitForTimeout(60)
        return at(".copy-field").getAttribute("data-state")
      }
      await page.evaluate(() => (document.body.inert = true))
      try {
        eq(await state(), "idle")
      } finally {
        await page.evaluate(() => (document.body.inert = false))
      }
      await at(".copy-field-btn").click()
      await at('.copy-field[data-state="copied"]').waitFor()
    })
  })
}

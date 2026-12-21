import { openRoute } from "./route.mjs"
import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, test, eq, near, repoRoot }) {
  await openRoute(page, baseUrl, "stepper")

  const settle = () =>
    page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))
  const rail = (pg) => page.locator(`[data-pg="${pg}"]`)
  const step = (pg, label) => rail(pg).locator(".stepper-step", { hasText: label })
  const description = (locator) =>
    locator.evaluate((el) => {
      const ids = el.getAttribute("aria-describedby")
      return ids ? ids.split(" ").map((id) => document.getElementById(id)?.textContent ?? "(missing)").join(" ") : null
    })

  await test("the steps read in order as a list, each a button naming its step", async () => {
    const shape = await rail("stepper-default").evaluate((ol) => ({
      tag: ol.tagName,
      items: [...ol.children].map((li) => li.tagName),
      buttons: [...ol.querySelectorAll("li > button")].map((b) => [b.type, b.querySelector(".stepper-label").textContent]),
    }))
    eq(JSON.stringify(shape), JSON.stringify({
      tag: "OL",
      items: ["LI", "LI", "LI", "LI"],
      buttons: [["button", "Compute"], ["button", "Storage"], ["button", "Access"], ["button", "Review"]],
    }))
  })

  await test("a className joins the list's own class", async () => {
    eq(await rail("stepper-default").getAttribute("class"), "stepper pg-stepper-demo")
  })

  await test("only the current step carries aria-current=step", async () => {
    const current = await rail("stepper-default").locator(".stepper-step").evaluateAll((els) => els.map((b) => b.getAttribute("aria-current")))
    eq(JSON.stringify(current), JSON.stringify([null, "step", null, null]))
  })

  // Playwright's click refuses an aria-disabled target, so the held step is pressed from the keyboard.
  await test("a press names the step pressed, and a held one still calls onStep without moving", async () => {
    eq(await step("stepper-live", "Review").getAttribute("aria-disabled"), "true")
    await step("stepper-live", "Review").focus()
    await page.keyboard.press("Enter")
    eq(await rail("stepper-readout").textContent(), "Pick an access key first.")
    eq(await step("stepper-live", "Storage").getAttribute("aria-current"), "step", "the held press did not move the rail")
    await step("stepper-live", "Compute").click()
    eq(await rail("stepper-readout").textContent(), "On Compute.")
    eq(await step("stepper-live", "Compute").getAttribute("aria-current"), "step")
    await step("stepper-live", "Storage").click()
    eq(await step("stepper-live", "Storage").getAttribute("aria-current"), "step")
  })

  await test("a held step stays in the tab order and describes itself by its reason; the rest carry none", async () => {
    const release = step("stepper-states", "Release")
    eq(await release.getAttribute("aria-disabled"), "true")
    eq(await description(release), "Approve the change first.")
    eq(await release.evaluate((el) => el.tabIndex), 0)
    eq(await step("stepper-states", "Configure").getAttribute("aria-disabled"), null)
    eq(await description(step("stepper-states", "Configure")), null)
  })

  await test("a held step fades by --disabled-opacity, and a pressable one does not", async () => {
    const opacity = (label) => step("stepper-states", label).evaluate((el) => getComputedStyle(el).opacity)
    const token = await rail("stepper-states").evaluate((el) => getComputedStyle(el).getPropertyValue("--disabled-opacity").trim())
    eq(await opacity("Release"), token)
    eq(await opacity("Configure"), "1")
  })

  await test("a keyboard-focused step draws the --ring halo inside the rail's padding", async () => {
    await step("stepper-default", "Compute").focus()
    await page.keyboard.press("Tab")
    const r = await step("stepper-default", "Storage").evaluate((el) => {
      const ol = el.closest(".stepper")
      const probe = document.createElement("span")
      probe.style.color = "var(--ring)"
      ol.appendChild(probe)
      const ring = getComputedStyle(probe).color
      probe.remove()
      const cs = getComputedStyle(ol)
      return {
        focused: el.matches(":focus-visible"),
        shadow: getComputedStyle(el).boxShadow,
        ring,
        extent: parseFloat(cs.getPropertyValue("--ring-offset")) + parseFloat(cs.getPropertyValue("--ring-width")),
        pad: parseFloat(cs.paddingBlockStart),
      }
    })
    eq(r.focused, true, "precondition: Storage has keyboard focus")
    eq(r.shadow.includes(r.ring), true, `box-shadow ${r.shadow} carries ${r.ring}`)
    eq(r.extent > 0 && r.pad >= r.extent, true, `padding ${r.pad}px holds a ${r.extent}px ring`)
  })

  await test("a step in error says so, by its reason or else plainly, an empty reason included", async () => {
    eq(await step("stepper-states", "Source").getAttribute("data-state"), "error")
    eq(await description(step("stepper-states", "Source")), "Needs attention")
    eq(await description(step("stepper-states", "Build")), "Done Built 2 minutes ago.")
    eq(await step("stepper-states", "Notify").getAttribute("data-state"), "error")
    eq(await description(step("stepper-states", "Notify")), "No webhook is set.")
  })

  await test("a done step tells assistive technology it is done", async () => {
    const compute = step("stepper-finished", "Compute")
    eq(await compute.getAttribute("data-state"), "done", "precondition: Compute is done")
    eq(await compute.getAttribute("aria-current"), null, "precondition: no current step")
    const exposed = await compute.evaluate((el) => {
      const named = [...el.childNodes]
        .filter((n) => !(n.nodeType === 1 && n.getAttribute("aria-hidden") === "true"))
        .map((n) => n.textContent)
        .join(" ")
      const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
      return [named, el.getAttribute("aria-label") ?? "", ...ids.map((id) => document.getElementById(id)?.textContent ?? "")].join(" ")
    })
    eq(/done|complete/i.test(exposed), true, `name and description: "${exposed}"`)
  })

  await test("a status the stepper does not know reads as upcoming", async () => {
    eq(await step("stepper-states", "Verify").getAttribute("data-state"), "upcoming")
    eq(await step("stepper-states", "Verify").getAttribute("aria-current"), null)
  })

  await test("an empty list draws nothing, and a single step draws no rule", async () => {
    eq(await rail("stepper-single").locator(".stepper").count(), 1, "precondition: the single-step rail rendered")
    eq(await rail("stepper-empty").evaluate((el) => el.innerHTML), "")
    eq(await rail("stepper-single").locator(".stepper-rule").count(), 0)
    eq(await rail("stepper-single").locator(".stepper-step").getAttribute("aria-current"), "step")
  })

  const colour = (host, value) =>
    host.evaluate((el, value) => {
      const probe = document.createElement("span")
      probe.style.color = value
      el.appendChild(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    }, value)

  await test("rules up to the current step fill with --primary, and the rest stay --border", async () => {
    const host = rail("stepper-default")
    const [primary, border] = [await colour(host, "var(--primary)"), await colour(host, "var(--border)")]
    eq(primary !== border, true, "counter-precondition: the two tokens differ")
    const rules = await host.locator(".stepper-rule").evaluateAll((els) => els.map((r) => [r.dataset.state, getComputedStyle(r).backgroundColor]))
    eq(JSON.stringify(rules), JSON.stringify([["complete", primary], ["incomplete", border], ["incomplete", border]]))
  })

  const rules = (pg) =>
    rail(pg).locator(".stepper-rule").evaluateAll((els) => els.map((r) => r.getBoundingClientRect().width))

  const ruleStates = (pg) => rail(pg).locator(".stepper-rule").evaluateAll((els) => els.map((r) => r.dataset.state))

  await test("rules fill up to the current step wherever it sits", async () => {
    eq(JSON.stringify(await ruleStates("stepper-narrow")), JSON.stringify(["complete", "complete", "incomplete"]))
  })

  await test("with no current step, rules fill up to the last step done", async () => {
    eq(await rail("stepper-finished").locator('[aria-current="step"]').count(), 0, "precondition: no step is current")
    eq(JSON.stringify(await ruleStates("stepper-finished")), JSON.stringify(["complete", "complete"]))
  })

  await test("forced colors: the current tile takes Highlight, a done tile a Highlight edge and the error tile a dashed edge", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await settle()
      const read = (label) =>
        step("stepper-states", label).evaluate((b) => {
          const s = getComputedStyle(b.querySelector(".stepper-index"))
          const probe = document.createElement("span")
          probe.style.color = "Highlight"
          b.appendChild(probe)
          const highlight = getComputedStyle(probe).color
          probe.remove()
          return { bg: s.backgroundColor, edge: s.borderTopStyle, edgeColor: s.borderTopColor, highlight }
        })
      const [current, error, done, upcoming] = [await read("Configure"), await read("Source"), await read("Build"), await read("Verify")]
      eq(current.bg, current.highlight, "current fill")
      const rails = await rail("stepper-states").evaluate((ol) => {
        const probe = document.createElement("span")
        ol.appendChild(probe)
        const sys = (c) => {
          probe.style.color = c
          return getComputedStyle(probe).color
        }
        const out = { highlight: sys("Highlight"), gray: sys("GrayText"), rules: [...ol.querySelectorAll(".stepper-rule")].map((r) => [r.dataset.state, getComputedStyle(r).backgroundColor]) }
        probe.remove()
        return out
      })
      eq(rails.highlight !== rails.gray, true, "counter-precondition: the two system colors differ")
      for (const [state, bg] of rails.rules) eq(bg, state === "complete" ? rails.highlight : rails.gray, `${state} rule`)
      eq(error.edge, "dashed", "error edge")
      eq(done.edge, "solid", "counter-precondition: a done tile keeps a solid edge")
      eq(done.edgeColor, done.highlight, "done edge")
      eq(upcoming.edgeColor !== upcoming.highlight, true, "counter-precondition: an upcoming tile's edge is not Highlight")
    } finally {
      await page.emulateMedia({ forcedColors: "none" })
      await settle()
    }
  }, { unsupported: { webkit: "no forced-color-adjust" } })

  await test("forced colors: a focused step keeps a visible outline", async () => {
    await page.emulateMedia({ forcedColors: "active" })
    try {
      await step("stepper-states", "Build").focus()
      await page.keyboard.press("Tab")
      const s = await step("stepper-states", "Configure").evaluate((el) => {
        const cs = getComputedStyle(el)
        return { focused: el.matches(":focus-visible"), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) }
      })
      eq(s.focused, true, "precondition: Configure has keyboard focus")
      eq(s.style !== "none", true, `outline-style is "${s.style}"`)
      eq(s.width >= 2, true, `outline-width is ${s.width}px`)
    } finally {
      await page.emulateMedia({ forcedColors: "none" })
    }
  }, { unsupported: { webkit: "no forced-color-adjust" } })

  await test("every rule grows from one basis, wider than its 1rem floor when there is room", async () => {
    const widths = await rules("stepper-default")
    eq(widths.length, 3)
    for (const w of widths) near(w, widths[0], 0.5, `rules ${widths}`)
    eq(widths[0] > 16, true, `room to grow: ${widths[0]}`)
  })

  await test("on a narrow box the rules rest at 1rem, labels stay on one line and the rail scrolls inside itself", async () => {
    const widths = await rules("stepper-narrow")
    for (const w of widths) near(w, 16, 0.5, `rule at its floor: ${widths}`)
    const box = await rail("stepper-narrow").locator(".stepper").evaluate((ol) => ({
      overflow: getComputedStyle(ol).overflowX,
      scroll: ol.scrollWidth,
      client: ol.clientWidth,
      outer: ol.parentElement.getBoundingClientRect().width,
      own: ol.getBoundingClientRect().width,
      lines: [...ol.querySelectorAll(".stepper-label")].map((l) => l.getClientRects().length),
      tall: [...ol.querySelectorAll(".stepper-label")].map((l) => l.getBoundingClientRect().height),
      lineHeight: parseFloat(getComputedStyle(ol.querySelector(".stepper-label")).lineHeight) || null,
    }))
    eq(box.overflow, "auto")
    eq(box.scroll > box.client, true, `content ${box.scroll} overflows ${box.client}`)
    near(box.own, box.outer, 0.5, "the rail stays inside its box")
    eq(JSON.stringify(box.lines), JSON.stringify([1, 1, 1, 1]))
    const first = box.tall[0]
    for (const h of box.tall) near(h, first, 0.5, `label heights ${box.tall}`)
  })

  await test("under dir=rtl the first step sits at the inline start, on the right", async () => {
    const xs = await rail("stepper-rtl").locator(".stepper-step").evaluateAll((els) => els.map((b) => b.getBoundingClientRect().left))
    eq(xs[0] > xs[1] && xs[1] > xs[2], true, `lefts ${xs}`)
    const ltr = await rail("stepper-default").locator(".stepper-step").evaluateAll((els) => els.map((b) => b.getBoundingClientRect().left))
    eq(ltr[0] < ltr[1], true, `counter-precondition: ltr lefts ${ltr}`)
  })

  const setDark = async (dark) => {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark)
    await settle()
  }

  const tiles = () =>
    rail("stepper-states").evaluate((ol) => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      const rgba = (css) => {
        c.clearRect(0, 0, 1, 1)
        c.fillStyle = css
        c.fillRect(0, 0, 1, 1)
        const d = c.getImageData(0, 0, 1, 1).data
        return [d[0], d[1], d[2], d[3] / 255]
      }
      const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]))
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const ratio = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
        return (hi + 0.05) / (lo + 0.05)
      }
      const probe = document.createElement("span")
      probe.style.color = "var(--background)"
      ol.appendChild(probe)
      const pageBg = rgba(getComputedStyle(probe).color)
      const read = (token) => {
        probe.style.color = token
        return getComputedStyle(probe).color
      }
      const tokens = {
        primary: read("var(--primary)"),
        primaryForeground: read("var(--primary-foreground)"),
        destructive: read("var(--destructive)"),
        destructiveForeground: read("var(--destructive-foreground)"),
      }
      probe.remove()
      const tile = (label) => {
        const button = [...ol.querySelectorAll(".stepper-step")].find((b) => b.textContent.includes(label))
        const s = getComputedStyle(button.querySelector(".stepper-index"))
        const fill = over(rgba(s.backgroundColor), pageBg)
        return {
          bg: s.backgroundColor,
          fg: s.color,
          border: s.borderTopColor,
          edge: ratio(fill, pageBg),
          text: ratio(rgba(s.color), fill),
        }
      }
      return { tokens, current: tile("Configure"), error: tile("Source") }
    })

  for (const dark of [false, true]) {
    const mode = dark ? "dark" : "light"
    await test(`${mode}: the current tile fills --primary and the error tile --destructive, each clearing contrast`, async () => {
      await setDark(dark)
      try {
        eq(await page.evaluate(() => document.documentElement.classList.contains("dark")), dark, "precondition: scheme applied")
        const { tokens, current, error } = await tiles()
        eq(current.bg, tokens.primary, "current fill")
        eq(current.fg, tokens.primaryForeground, "current number")
        eq(error.bg, tokens.destructive, "error fill")
        eq(error.fg, tokens.destructiveForeground, "error number")
        eq(error.bg !== current.bg, true, "counter-precondition: error and current paint differently")
        eq(current.edge >= 3, true, `current tile vs page ${current.edge.toFixed(2)}:1`)
        eq(current.text >= 4.5, true, `current number ${current.text.toFixed(2)}:1`)
        eq(error.edge >= 3, true, `error tile vs page ${error.edge.toFixed(2)}:1`)
        eq(error.text >= 4.5, true, `error number ${error.text.toFixed(2)}:1`)
      } finally {
        await setDark(false)
      }
    })
  }

  await openRoute(page, baseUrl, "stepper")
  const mount = mounter({ page, repoRoot })

  await test("a missing step leaves no gap, and the others report their own index", async () => {
    await mount(["ui/stepper/stepper.jsx"], ({ h, kit, log }) => () => [
      h(kit.Stepper, { key: 1, steps: [null, { label: "Plan", status: "done" }, false, { label: "Pay", status: "current" }], onStep: (index) => log.push(index) }),
      h(kit.Stepper, { key: 2, steps: [null] }),
    ], async ({ at, log }) => {
      eq(await at(".stepper").count(), 1, "a list of nothing draws nothing")
      eq((await at("button").allTextContents()).join(), "1Plan,2Pay")
      eq(await at(".stepper-rule").count(), 1, "one rule between two steps")
      await at("button").nth(1).click()
      eq(await log(), "[3]")
    })
  })
}

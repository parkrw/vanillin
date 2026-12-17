import { openRoute } from "./route.mjs"

const LONG_ERROR =
  "GET https://api.example.com/v2/accounts/acct_7f3a91c2e8/subscriptions?expand=items.price failed: vms.map is not a function"
const GENERIC = "An unexpected error occurred."

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "error-boundary")
  // React writes every error a boundary catches to console.error, and this suite throws on purpose.
  await page.evaluate(() => {
    window.__ebConsoleError = console.error
    console.error = () => {}
  })
  try {
    await suite({ page, repoRoot, test, eq, near })
  } finally {
    await page.evaluate(() => {
      console.error = window.__ebConsoleError
      delete window.__ebConsoleError
    })
  }
}

async function suite({ page, repoRoot, test, eq, near }) {
  const box = (pg) => page.locator(`[data-pg="${pg}"]`)
  const panel = (pg) => box(pg).locator(".error-boundary")
  const retry = (pg) => panel(pg).locator(".error-boundary-retry")
  const control = (name) => page.locator('[data-pg="eb-default-controls"] button', { hasText: name })
  const text = (pg) => box(pg).evaluate((el) => el.innerText.trim())
  const gone = (pg) => panel(pg).waitFor({ state: "detached" })
  const rect = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    })

  await test("children render untouched while nothing throws", async () => {
    eq(await page.locator(".error-boundary").count(), 0, "every demo starts healthy")
    eq(await text("eb-default"), "Invoices load here.")
    eq(await page.locator('[role="alert"]').count(), 0)
  })

  await test("a throwing child is replaced by an alert, and the page around it keeps rendering", async () => {
    await control("Throw an Error").click()
    await panel("eb-default").waitFor()
    eq(await panel("eb-default").getAttribute("role"), "alert")
    eq(await panel("eb-default").getAttribute("data-state"), "error")
    eq(await panel("eb-default").locator(".alert-title").textContent(), "Something went wrong")
    eq(await panel("eb-default").locator(".error-boundary-message").textContent(), GENERIC)
    eq((await text("eb-default")).includes("acct_7f3a91c2e8"), false, "the thrown URL stays off the panel")
    eq((await text("eb-default")).includes("Invoices load here."), false, "the child is no longer rendered")
    eq(await box("eb-chrome").isVisible(), true, "the sibling outside the boundary still renders")
  })

  await test("the panel paints in the destructive color", async () => {
    const colors = await panel("eb-default").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--destructive)"
      el.append(probe)
      const destructive = getComputedStyle(probe).color
      probe.remove()
      return {
        destructive,
        title: getComputedStyle(el.querySelector(".alert-title")).color,
        chrome: getComputedStyle(document.querySelector('[data-pg="eb-chrome"]')).color,
      }
    })
    eq(colors.title, colors.destructive)
    eq(colors.chrome === colors.destructive, false, "the page text is not destructive, so the match means something")
  })

  await test("Try again while the fault stands shows the panel again with focus kept on the button", async () => {
    await retry("eb-default").focus()
    await retry("eb-default").evaluate((el) => (el.dataset.before = "retry"))
    await page.keyboard.press("Enter")
    // React remounts a recovering boundary's subtree, so the button is a new node that never had focus.
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-pg="eb-default"] .error-boundary-retry')
      return button && !button.dataset.before
    })
    eq(await panel("eb-default").count(), 1)
    eq(await panel("eb-default").getAttribute("data-state"), "error")
    eq((await text("eb-default")).includes("Invoices load here."), false)
    eq(await page.evaluate(() => document.activeElement?.classList.contains("error-boundary-retry")), true, "focus stays on Try again")
  })

  await test("the boundary holds the error until Try again renders the fixed children", async () => {
    await control("Fix").click()
    eq(await panel("eb-default").count(), 1, "fixing the cause alone leaves the panel up")
    await retry("eb-default").click()
    await gone("eb-default")
    eq(await text("eb-default"), "Invoices load here.")
  })

  await test("a thrown string and a thrown null still show the panel", async () => {
    for (const [button, shown] of [["Throw a string", GENERIC], ["Throw null", GENERIC]]) {
      await control(button).click()
      await panel("eb-default").waitFor()
      eq(await panel("eb-default").locator(".error-boundary-message").textContent(), shown)
      await control("Fix").click()
      await retry("eb-default").click()
      await gone("eb-default")
    }
    eq(await text("eb-default"), "Invoices load here.")
  })

  await test("name titles the panel and onRetry runs before the children render again", async () => {
    await box("eb-corrupt").click()
    await panel("eb-retry").waitFor()
    eq(await panel("eb-retry").locator(".alert-title").textContent(), "Billing stopped working")
    eq(await panel("eb-retry").locator(".error-boundary-message").textContent(), "account.subscriptions is undefined")
  })

  await test("a failed retry keeps the panel, says why, and ignores presses while it runs", async () => {
    await retry("eb-retry").focus()
    const during = await retry("eb-retry").evaluate(async (el) => {
      el.click()
      el.click()
      await new Promise((resolve) => setTimeout(resolve))
      return {
        state: el.closest(".error-boundary").dataset.state,
        disabled: el.getAttribute("aria-disabled"),
        cursor: getComputedStyle(el).cursor,
      }
    })
    eq(JSON.stringify(during), JSON.stringify({ state: "retrying", disabled: "true", cursor: "progress" }))
    await panel("eb-retry").locator(".error-boundary-retry-error").waitFor()
    eq(await panel("eb-retry").locator(".error-boundary-retry-error").textContent(), "Retry failed: The account could not be re-read")
    eq(await panel("eb-retry").getAttribute("data-state"), "error")
    eq(await retry("eb-retry").getAttribute("aria-disabled"), null, "Try again can be pressed again")
    eq(await retry("eb-retry").evaluate((el) => getComputedStyle(el).cursor), "pointer")
    eq(await page.evaluate(() => document.activeElement?.classList.contains("error-boundary-retry")), true, "focus stays on Try again")
    await retry("eb-retry").click()
    await gone("eb-retry")
    eq(await text("eb-retry"), "Billing is up to date.")
  })

  await test("the progress cursor shows over Try again while a retry runs", async () => {
    await box("eb-corrupt").click()
    await panel("eb-retry").waitFor()
    const hit = await retry("eb-retry").evaluate(async (el) => {
      el.scrollIntoView({ block: "center", behavior: "instant" })
      el.click()
      await new Promise((resolve) => setTimeout(resolve))
      const r = el.getBoundingClientRect()
      const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        state: el.closest(".error-boundary").dataset.state,
        onButton: el.contains(target),
        cursor: target && getComputedStyle(target).cursor,
      }
    })
    eq(hit.state, "retrying")
    eq(hit.onButton, true, "the pointer lands on Try again, so its cursor rule applies")
    eq(hit.cursor, "progress")
    await panel("eb-retry").locator(".error-boundary-retry-error").waitFor()
    await retry("eb-retry").click()
    await gone("eb-retry")
  })

  await test("a new resetKey clears the error", async () => {
    const nav = (name) => page.locator('[data-pg="eb-reset-nav"] button', { hasText: name })
    await nav("Usage").click()
    await panel("eb-reset").waitFor()
    eq(await panel("eb-reset").locator(".error-boundary-message").textContent(), "usage.series is not iterable")
    await nav("Overview").click()
    await gone("eb-reset")
    eq(await text("eb-reset"), "The overview renders.")
  })

  await test("a retry still running when resetKey changes leaves no failure on the next panel", async () => {
    const nav = (name) => page.locator('[data-pg="eb-reset-nav"] button', { hasText: name })
    await nav("Usage").click()
    await panel("eb-reset").waitFor()
    await retry("eb-reset").click()
    await panel("eb-reset").locator(".error-boundary-retry-error").waitFor()
    eq(await panel("eb-reset").locator(".error-boundary-retry-error").textContent(), "Retry failed: Usage could not be reloaded", "the reload rejects when left to finish")
    await retry("eb-reset").click()
    eq(await panel("eb-reset").getAttribute("data-state"), "retrying")
    await nav("Overview").click()
    await gone("eb-reset")
    await page.waitForTimeout(600)
    await nav("Usage").click()
    await panel("eb-reset").waitFor()
    eq(await panel("eb-reset").getAttribute("data-state"), "error")
    eq(await panel("eb-reset").locator(".error-boundary-retry-error").count(), 0, "the late rejection is dropped")
    await nav("Overview").click()
    await gone("eb-reset")
  })

  await test("the button sits at the inline start, under the title, in both directions", async () => {
    await control("Throw an Error").click()
    await box("eb-rtl-break").click()
    await panel("eb-rtl").waitFor()
    await panel("eb-default").waitFor()
    eq(await panel("eb-rtl").evaluate((el) => getComputedStyle(el).direction), "rtl")
    eq(await panel("eb-default").evaluate((el) => getComputedStyle(el).direction), "ltr")
    eq(await panel("eb-rtl").getAttribute("id"), "eb-rtl-panel", "a passed prop reaches the panel")
    eq(await panel("eb-rtl").evaluate((el) => [...el.classList].join(" ")), "alert alert--destructive error-boundary pg-eb-panel")
    eq(await panel("eb-rtl").getAttribute("data-state"), "error", "the panel's own data-state wins over the one the RTL demo passes")
    for (const [pg, edge] of [["eb-default", "left"], ["eb-rtl", "right"]]) {
      const title = await rect(panel(pg).locator(".alert-title"))
      const button = await rect(retry(pg))
      near(button[edge], title[edge], 1, `${pg}: button ${edge} ${button[edge]} vs title ${title[edge]}`)
      eq(button.top >= title.bottom, true, `${pg}: button below the title`)
    }
    await box("eb-rtl-break").click()
    await retry("eb-rtl").click()
    await control("Fix").click()
    await retry("eb-default").click()
    await gone("eb-rtl")
    await gone("eb-default")
  })

  const probe = (scenario) =>
    page.evaluate(
      async ({ url, scenario, long }) => {
        const reactMod = await import("/@id/react")
        const React = reactMod.createElement ? reactMod : reactMod.default
        const h = React.createElement
        const domMod = await import("/@id/react-dom/client")
        const createRoot = domMod.createRoot ?? domMod.default.createRoot
        const { ErrorBoundary } = await import(url)
        const host = document.createElement("div")
        document.body.append(host)
        const uncaught = []
        const root = createRoot(host, {
          identifierPrefix: "eb-probe-",
          onCaughtError: () => {},
          onUncaughtError: (error) => uncaught.push(error?.message ?? "non-Error"),
        })
        const SECRET = "https://billing.internal:8443/v1/charges?api_key=sk_live_51Hx"
        const Child = {
          "no-prototype": () => {
            throw Object.create(null)
          },
          effect: () => {
            React.useEffect(() => {
              throw new Error("chart.resize is not a function")
            })
            return h("p", null, "rendered")
          },
          describe: () => {
            throw new Error(`GET ${SECRET} failed: 502`)
          },
          default: () => {
            throw new Error(`GET ${SECRET} failed: 502`)
          },
          long: () => {
            throw new Error(long)
          },
        }[scenario]
        const rejects = () => Promise.reject(new Error(`upstream said: ${SECRET}`))
        const props = {
          describe: { onRetry: rejects, describe: () => "Billing could not load. Reference E502." },
          default: { onRetry: rejects },
          effect: { describe: (error) => error.message },
          long: { describe: (error) => error.message },
        }[scenario]
        if (scenario === "long") host.style.inlineSize = "24rem"
        root.render(h(ErrorBoundary, props, h(Child)))
        await new Promise((resolve) => setTimeout(resolve, 100))
        const message = host.querySelector(".error-boundary-message")
        const wrap = message && {
          lines: Math.round(message.getBoundingClientRect().height / parseFloat(getComputedStyle(message).lineHeight)),
          overflow: message.scrollWidth - message.clientWidth,
          inside: message.getBoundingClientRect().right <= host.querySelector(".error-boundary").getBoundingClientRect().right,
        }
        if (scenario === "describe" || scenario === "default") {
          host.querySelector(".error-boundary-retry").click()
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        const out = { panel: host.querySelectorAll(".error-boundary").length, text: host.innerText, uncaught, wrap }
        root.unmount()
        host.remove()
        return out
      },
      { url: `/@fs/${repoRoot.replace(/^\//, "")}ui/error-boundary/error-boundary.jsx`, scenario, long: LONG_ERROR },
    )

  await test("a thrown value with no prototype still shows the panel", async () => {
    const result = await probe("no-prototype")
    eq(JSON.stringify(result.uncaught), "[]", "nothing escapes the boundary")
    eq(result.panel, 1, "the panel renders")
  })

  await test("an error thrown in an effect shows the panel, and describe can show its message", async () => {
    const result = await probe("effect")
    eq(result.panel, 1)
    eq(result.text.includes("chart.resize is not a function"), true, result.text)
    eq(result.text.includes("rendered"), false, "the child is replaced")
  })

  await test("describe words the message, keeping the thrown text off the panel", async () => {
    const result = await probe("describe")
    eq(result.panel, 1)
    eq(result.text.includes("sk_live_51Hx"), false, "neither the render error nor the onRetry rejection reaches the panel")
    eq(result.text.includes("Billing could not load. Reference E502."), true, result.text)
    eq(result.text.includes("Retry failed: Billing could not load. Reference E502."), true, "the rejection goes through describe too")
  })

  await test("without describe, neither a thrown message nor an onRetry rejection reaches the panel", async () => {
    const result = await probe("default")
    eq(result.panel, 1)
    eq(result.text.includes("sk_live_51Hx"), false, result.text)
    eq(result.text.includes(GENERIC), true, result.text)
    eq(result.text.includes(`Retry failed: ${GENERIC}`), true, "the retry ran and failed")
  })

  await test("the documented describe recipe handles a thrown null and a thrown string", async () => {
    const result = await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.createElement ? reactMod : reactMod.default
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { ErrorBoundary } = await import(url)
      const out = {}
      for (const [label, value] of [["null", null], ["string", "quota exceeded"], ["no-prototype", Object.create(null)]]) {
        const host = document.createElement("div")
        document.body.append(host)
        const uncaught = []
        const root = createRoot(host, {
          onCaughtError: () => {},
          onUncaughtError: (error) => uncaught.push(String(error?.message)),
        })
        const Child = () => {
          throw value
        }
        root.render(React.createElement(ErrorBoundary, { describe: (error) => error.message }, React.createElement(Child)))
        await new Promise((resolve) => setTimeout(resolve, 100))
        out[label] = {
          panel: host.querySelectorAll(".error-boundary").length,
          message: host.querySelector(".error-boundary-message")?.textContent ?? null,
          uncaught,
        }
        root.unmount()
        host.remove()
      }
      return out
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/error-boundary/error-boundary.jsx`)
    eq(JSON.stringify(result.null.uncaught), "[]", "a thrown null escapes the boundary through describe")
    eq(result.null.panel, 1, "a thrown null shows the panel")
    eq(result.null.message, "null")
    eq(result.string.message, "quota exceeded", "the recipe shows a thrown string's text")
    eq(JSON.stringify(result["no-prototype"].uncaught), "[]", "a value String() cannot read still shows the panel")
    eq(result["no-prototype"].message, "[object Object]")
  })

  await test("a thrown object with a string message reaches describe as an Error", async () => {
    const result = await page.evaluate(async (url) => {
      const reactMod = await import("/@id/react")
      const React = reactMod.createElement ? reactMod : reactMod.default
      const domMod = await import("/@id/react-dom/client")
      const createRoot = domMod.createRoot ?? domMod.default.createRoot
      const { ErrorBoundary } = await import(url)
      const host = document.createElement("div")
      document.body.append(host)
      const root = createRoot(host, { onCaughtError: () => {} })
      const Child = () => {
        throw { message: "quota exceeded", code: 429 }
      }
      root.render(
        React.createElement(
          ErrorBoundary,
          { describe: (error) => `${error instanceof Error}:${error.name}:${error.message}:${error.cause?.code}` },
          React.createElement(Child),
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 100))
      const message = host.querySelector(".error-boundary-message")?.textContent ?? null
      root.unmount()
      host.remove()
      return message
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/error-boundary/error-boundary.jsx`)
    eq(result, "true:Error:quota exceeded:429")
  })

  await test("a long message shown through describe wraps inside the panel", async () => {
    const result = await probe("long")
    eq(result.text.includes(LONG_ERROR), true, "describe shows the thrown text")
    eq(result.wrap.lines > 1, true, `the message wraps onto ${result.wrap.lines} lines`)
    eq(result.wrap.overflow, 0, "no part of the URL runs past the message box")
    eq(result.wrap.inside, true, "the message stays within the panel")
  })
}

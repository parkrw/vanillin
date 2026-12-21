import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq }) {
  await page.mouse.move(0, 0)
  await page.goto(`${baseUrl}/#use-form`)
  await page.waitForSelector('[data-pg="uf-isolation"]')

  await test("every field on the page paints a border and has a name", async () => {
    const fields = await page.locator(".pg-main input").evaluateAll((els) =>
      els.map((el) => ({
        hook: el.dataset.pg ?? el.name,
        border: parseFloat(getComputedStyle(el).borderTopWidth),
        name: el.labels[0]?.textContent || el.getAttribute("aria-label"),
      }))
    )
    eq(fields.length > 10, true, `precondition: the demos rendered, got ${fields.length} fields`)
    eq(fields.filter((f) => !(f.border > 0) || !f.name).map((f) => f.hook).join(), "")
  })

  // ── Render isolation ───────────────────────────────────────────────

  await test("typing in one field does not re-render siblings", async () => {
    const inputA = page.locator('[data-pg="uf-input-fieldA"]')
    const rendersA = page.locator('[data-pg="uf-renders-fieldA"]')
    const rendersB = page.locator('[data-pg="uf-renders-fieldB"]')

    const beforeA = Number(await rendersA.textContent())
    const beforeB = Number(await rendersB.textContent())

    // Type several characters into field A
    await inputA.click()
    await inputA.type("hello")

    const afterA = Number(await rendersA.textContent())
    const afterB = Number(await rendersB.textContent())

    // Field A may or may not re-render (register is uncontrolled, so
    // it should not), but the critical property is that B stays put.
    eq(afterB, beforeB, "field B render count unchanged after typing in A")
    eq(afterA, beforeA, "field A render count unchanged (uncontrolled)")
  })

  await test("register captures value on submit", async () => {
    // Field A already has "hello" from previous test
    await page.locator('[data-pg="uf-isolation-submit"]').click()
    await page.waitForSelector('[data-pg="uf-isolation-result"]')
    const result = await page
      .locator('[data-pg="uf-isolation-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.fieldA, "hello", "fieldA captured")
    eq(data.fieldB, "", "fieldB is empty string")
  })

  // ── Built-in validation ───────────────────────────────────────────

  await test("required validation shows error on empty submit", async () => {
    await page.locator('[data-pg="uf-builtin-submit"]').click()
    await page.waitForTimeout(50)
    const errUser = await page
      .locator('[data-pg="uf-builtin-err-username"]')
      .textContent()
    eq(errUser, "Username is required", "username required error")

    const errAge = await page
      .locator('[data-pg="uf-builtin-err-age"]')
      .textContent()
    eq(errAge, "Age is required", "age required error")

    const input = page.locator('[data-pg="uf-builtin-username"]')
    eq(await input.getAttribute("aria-invalid"), "true", "the field is marked invalid")
    const describedBy = await input.getAttribute("aria-describedby")
    eq(
      await page.locator(`[id="${describedBy}"]`).textContent(),
      "Username is required",
      "the field is described by its error"
    )
  })

  await test("minLength validation", async () => {
    const input = page.locator('[data-pg="uf-builtin-username"]')
    await input.fill("ab")
    await page.locator('[data-pg="uf-builtin-submit"]').click()
    await page.waitForTimeout(50)
    const err = await page
      .locator('[data-pg="uf-builtin-err-username"]')
      .textContent()
    eq(err, "Min 3 chars", "minLength error shown")
  })

  await test("valid submit passes", async () => {
    const username = page.locator('[data-pg="uf-builtin-username"]')
    const age = page.locator('[data-pg="uf-builtin-age"]')
    await username.fill("alice")
    await age.fill("25")
    await page.locator('[data-pg="uf-builtin-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-builtin-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.username, "alice", "username value")
    eq(data.age, "25", "age value")
  })

  await test("setError and clearErrors", async () => {
    await page.locator('[data-pg="uf-builtin-set-error"]').click()
    await page.waitForTimeout(50)
    const err = await page
      .locator('[data-pg="uf-builtin-err-username"]')
      .textContent()
    eq(err, "Already taken", "manual error set")

    await page.locator('[data-pg="uf-builtin-clear"]').click()
    await page.waitForTimeout(50)
    const gone = await page
      .locator('[data-pg="uf-builtin-err-username"]')
      .count()
    eq(gone, 0, "error cleared")
  })

  await test("trigger validates without submit", async () => {
    const username = page.locator('[data-pg="uf-builtin-username"]')
    await username.fill("")
    await page.locator('[data-pg="uf-builtin-trigger"]').click()
    await page.waitForTimeout(50)
    const err = await page
      .locator('[data-pg="uf-builtin-err-username"]')
      .textContent()
    eq(err, "Username is required", "trigger sets error")
  })

  // ── Watch / setValue / reset ───────────────────────────────────────

  await test("watch returns live value", async () => {
    const input = page.locator('[data-pg="uf-watch-first"]')
    await input.fill("Bob")
    await page.waitForTimeout(50)
    const watched = await page
      .locator('[data-pg="uf-watch-value"]')
      .textContent()
    eq(watched, "Bob", "watch reflects typed value")
  })

  await test("setValue updates DOM and watch", async () => {
    await page.locator('[data-pg="uf-watch-setval"]').click()
    await page.waitForTimeout(50)
    const watched = await page
      .locator('[data-pg="uf-watch-value"]')
      .textContent()
    eq(watched, "Updated", "watch sees setValue")

    const inputVal = await page
      .locator('[data-pg="uf-watch-first"]')
      .inputValue()
    eq(inputVal, "Updated", "DOM updated by setValue")
  })

  await test("reset restores defaults", async () => {
    await page.locator('[data-pg="uf-watch-reset"]').click()
    await page.waitForTimeout(50)
    const watched = await page
      .locator('[data-pg="uf-watch-value"]')
      .textContent()
    eq(watched, "Jane", "watch sees default after reset")

    const inputVal = await page
      .locator('[data-pg="uf-watch-first"]')
      .inputValue()
    eq(inputVal, "Jane", "DOM restored after reset")
  })

  await test("getValues reads without subscribing", async () => {
    await page.locator('[data-pg="uf-watch-getvals"]').click()
    await page.waitForTimeout(50)
    const out = await page
      .locator('[data-pg="uf-watch-getvals-out"]')
      .textContent()
    const data = JSON.parse(out)
    eq(data.first, "Jane", "getValues first")
    eq(data.last, "Doe", "getValues last")
  })

  // ── formState (dirty / touched) ───────────────────────────────────

  await test("isDirty and dirtyFields update on change", async () => {
    const input = page.locator('[data-pg="uf-formstate-color"]')

    // Initially clean
    const dirty0 = await page
      .locator('[data-pg="uf-formstate-dirty"]')
      .textContent()
    eq(dirty0, "false", "initially not dirty")

    await input.fill("blue")
    await page.waitForTimeout(50)
    const dirty1 = await page
      .locator('[data-pg="uf-formstate-dirty"]')
      .textContent()
    eq(dirty1, "true", "dirty after change")

    const dirtyFields = await page
      .locator('[data-pg="uf-formstate-dirtyfields"]')
      .textContent()
    eq(JSON.parse(dirtyFields).color, true, "color in dirtyFields")
  })

  await test("touchedFields updates on blur", async () => {
    const input = page.locator('[data-pg="uf-formstate-color"]')
    await input.focus()
    await input.blur()
    await page.waitForTimeout(50)
    const touched = await page
      .locator('[data-pg="uf-formstate-touched"]')
      .textContent()
    eq(JSON.parse(touched).color, true, "color in touchedFields")
  })

  // ── Controller ────────────────────────────────────────────────────

  await test("Controller renders controlled value and submits", async () => {
    await page.locator('[data-pg="uf-controller-rating"] [role="slider"]').press("End")
    await page.waitForTimeout(50)
    await page.locator('[data-pg="uf-controller-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-controller-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.rating, 5, "Controller captured slider value")
  })

  // ── FormProvider / useFormContext ──────────────────────────────────

  await test("useFormContext accesses form from provider", async () => {
    // Submit empty -> should show required error
    await page.locator('[data-pg="uf-ctx-submit"]').click()
    await page.waitForTimeout(50)
    const err = await page.locator('[data-pg="uf-ctx-err"]').textContent()
    eq(err, "Email required", "context child shows error")

    // Fill and submit
    const input = page.locator('[data-pg="uf-ctx-email"]')
    await input.fill("test@example.com")
    await page.locator('[data-pg="uf-ctx-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-ctx-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.email, "test@example.com", "context form submitted")
  })

  await test("useFormContextSafe returns null outside a provider", async () => {
    eq(
      await page.locator('[data-pg="uf-ctx-safe-outside"]').textContent(),
      "null",
      "no provider -> null"
    )
    eq(
      await page.locator('[data-pg="uf-ctx-safe-inside"]').textContent(),
      "methods",
      "inside provider -> methods"
    )
  })

  // ── useFieldArray ─────────────────────────────────────────────────

  await test("useFieldArray append and remove", async () => {
    // Start with 1 item
    const count = () => page.locator('[data-pg="uf-fa-count"]').textContent()
    eq(await count(), "1", "starts with 1 item")

    // Append
    await page.locator('[data-pg="uf-fa-append"]').click()
    await page.waitForTimeout(50)
    eq(await count(), "2", "2 after append")

    // Remove first
    await page.locator('[data-pg="uf-fa-remove-0"]').click()
    await page.waitForTimeout(50)
    eq(await count(), "1", "1 after remove")
  })

  await test("useFieldArray prepend", async () => {
    const count = () => page.locator('[data-pg="uf-fa-count"]').textContent()
    await page.locator('[data-pg="uf-fa-prepend"]').click()
    await page.waitForTimeout(50)
    eq(await count(), "2", "2 after prepend")

    // First item should be "prepended"
    const val = await page.locator('[data-pg="uf-fa-item-0"]').inputValue()
    eq(val, "prepended", "prepend goes to front")
  })

  await test("useFieldArray swap", async () => {
    // Currently: ["prepended", ""] — swap 0,1
    await page.locator('[data-pg="uf-fa-swap"]').click()
    await page.waitForTimeout(50)
    const first = await page.locator('[data-pg="uf-fa-item-0"]').inputValue()
    const second = await page.locator('[data-pg="uf-fa-item-1"]').inputValue()
    eq(first, "", "swap moved empty to front")
    eq(second, "prepended", "swap moved prepended to back")
  })

  await test("useFieldArray submits nested data", async () => {
    // Fill first item
    await page.locator('[data-pg="uf-fa-item-0"]').fill("alpha")
    await page.locator('[data-pg="uf-fa-item-1"]').fill("beta")
    await page.locator('[data-pg="uf-fa-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-fa-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.items.length, 2, "2 items submitted")
    eq(data.items[0].name, "alpha", "first item name")
    eq(data.items[1].name, "beta", "second item name")
  })

  // ── Nested paths ──────────────────────────────────────────────────

  await test("nested path register and submit", async () => {
    await page.locator('[data-pg="uf-nested-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-nested-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.user.address.city, "Portland", "nested city")
    eq(data.user.address.zip, "97201", "nested zip")
  })

  await test("nested path setValue", async () => {
    await page.locator('[data-pg="uf-nested-setval"]').click()
    await page.waitForTimeout(50)
    const inputVal = await page
      .locator('[data-pg="uf-nested-city"]')
      .inputValue()
    eq(inputVal, "Seattle", "nested setValue updates DOM")

    await page.locator('[data-pg="uf-nested-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-nested-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.user.address.city, "Seattle", "nested setValue persists to submit")
  })

  await test("nested path type and submit round-trip", async () => {
    const cityInput = page.locator('[data-pg="uf-nested-city"]')
    await cityInput.fill("Austin")
    await page.locator('[data-pg="uf-nested-submit"]').click()
    await page.waitForTimeout(50)
    const result = await page
      .locator('[data-pg="uf-nested-result"]')
      .textContent()
    const data = JSON.parse(result)
    eq(data.user.address.city, "Austin", "typed nested value round-trips")
    eq(data.user.address.zip, "97201", "sibling nested value preserved")
  })

  // ── Resolver ───────────────────────────────────────────────────────

  await test("resolver errors surface into formState.errors at nested paths", async () => {
    // Submit empty form — resolver should reject with errors
    await page.locator('[data-pg="uf-resolver-submit"]').click()
    await page.waitForTimeout(100)

    const errEmail = await page
      .locator('[data-pg="uf-resolver-err-email"]')
      .textContent()
    eq(errEmail, "Email required", "resolver email error surfaced")

    const errAge = await page
      .locator('[data-pg="uf-resolver-err-age"]')
      .textContent()
    eq(errAge, "Age required", "resolver age error surfaced")

    const errCity = await page
      .locator('[data-pg="uf-resolver-err-city"]')
      .textContent()
    eq(errCity, "City required", "resolver nested address.city error surfaced")
  })

  await test("resolver blocks submit when errors exist", async () => {
    // The previous test submitted with errors; result should show "invalid:"
    const result = await page
      .locator('[data-pg="uf-resolver-result"]')
      .textContent()
    eq(result.startsWith("invalid:"), true, "submit blocked — onInvalid called")
  })

  await test("resolver submits returned values (coercion)", async () => {
    // Fill valid data — age as string "30", resolver coerces to number
    await page.locator('[data-pg="uf-resolver-email"]').fill("a@b.com")
    await page.locator('[data-pg="uf-resolver-age"]').fill("30")
    await page.locator('[data-pg="uf-resolver-city"]').fill("Portland")
    await page.locator('[data-pg="uf-resolver-submit"]').click()
    await page.waitForTimeout(100)

    const result = await page
      .locator('[data-pg="uf-resolver-result"]')
      .textContent()
    eq(result.startsWith("ok:"), true, "valid submit succeeded")
    const data = JSON.parse(result.replace("ok:", ""))
    eq(data.age, 30, "age coerced from string to number by resolver")
    eq(data.email, "a@b.com", "email passed through")
    eq(data.address.city, "Portland", "nested city passed through")
  })

  await test("resolver clears errors when values become valid", async () => {
    // Errors from the first submit should be gone after valid submit
    const errCount = await page.locator('[data-pg="uf-resolver-err-email"]').count()
    eq(errCount, 0, "email error cleared after valid submit")
    const cityErrCount = await page.locator('[data-pg="uf-resolver-err-city"]').count()
    eq(cityErrCount, 0, "city error cleared after valid submit")
  })

  await test("resolver receives documented options argument", async () => {
    // The hidden pre contains the stashed options from the last resolver call
    const optsText = await page
      .locator('[data-pg="uf-resolver-opts"]')
      .textContent()
    const opts = JSON.parse(optsText.trim())
    eq(opts.hasFields, true, "options.fields is an object")
    eq(opts.hasNames, true, "options.names is an array")
    eq(opts.criteriaMode, "firstError", "options.criteriaMode is firstError")
    eq(opts.shouldUseNativeValidation, false, "options.shouldUseNativeValidation is false")
  })

  // ── Validation modes ──────────────────────────────────────────────

  await test("an empty required form starts invalid", async () => {
    // Nothing has touched this form yet, so this is its initial isValid.
    const value = await page.locator('[data-pg="uf-modes-valid"]').textContent()
    eq(value, "false", "isValid before any interaction")
  })

  await test("onBlur mode validates on blur", async () => {
    const input = page.locator('[data-pg="uf-modes-field"]')
    await input.focus()
    await input.blur()
    await page.waitForTimeout(50)
    const err = await page.locator('[data-pg="uf-modes-err"]').textContent()
    eq(err, "Required", "onBlur mode validates on blur")
  })

  await test("isValid turns true once the required field passes", async () => {
    const input = page.locator('[data-pg="uf-modes-field"]')
    await input.fill("filled")
    await input.blur()
    await page.waitForTimeout(50)
    const value = await page.locator('[data-pg="uf-modes-valid"]').textContent()
    eq(value, "true", "isValid after the rule passes")
  })

  // ── Submit gated on isValid ───────────────────────────────────────

  /** Waits for the gated submit button to reach `disabled`, then reads it. */
  async function gatedDisabled(want) {
    await page
      .waitForFunction(
        (w) => document.querySelector('[data-pg="uf-gated-submit"]')?.disabled === w,
        want,
        { timeout: 2000 }
      )
      .catch(() => {})
    return page.locator('[data-pg="uf-gated-submit"]').isDisabled()
  }

  await test("a submit gated on isValid stays disabled until every required field is filled", async () => {
    eq(await gatedDisabled(true), true, "disabled at load")

    await page.locator('[data-pg="uf-gated-field"]').fill("Ada")
    await page.waitForTimeout(100)
    eq(await gatedDisabled(true), true, "still disabled with email empty")

    // Counter-precondition: the button does follow isValid.
    await page.locator('[data-pg="uf-gated-email"]').fill("ada@example.com")
    eq(await gatedDisabled(false), false, "enabled once both are filled")

    await page.locator('[data-pg="uf-gated-field"]').fill("")
    eq(await gatedDisabled(true), true, "disabled again when one is cleared")
  })

  await test("reset keeps a submit gated on isValid disabled for empty required fields", async () => {
    await page.locator('[data-pg="uf-gated-field"]').fill("Ada")
    await page.locator('[data-pg="uf-gated-email"]').fill("ada@example.com")
    eq(await gatedDisabled(false), false, "enabled once both are filled")

    await page.locator('[data-pg="uf-gated-reset"]').click()
    eq(
      await page.locator('[data-pg="uf-gated-field"]').inputValue(),
      "",
      "reset emptied the field"
    )
    eq(await gatedDisabled(true), true, "disabled after reset")
  })

  /*
   * Subscription bookkeeping — watch(), Controller and the watched-name set.
   * None of it is visible through the docs page, so these mount their own
   * probe component against lib/use-form.js and read control's internals
   * directly. The probe goes in last: it appends its own root to the body.
   */

  const formUrl = `/@fs/${repoRoot.replace(/^\//, "")}lib/use-form.js`

  await page.evaluate(async (url) => {
    const reactModule = await import("/@id/react")
    const React = reactModule.default ?? reactModule
    const h = React.createElement
    const useState = React.useState
    const domModule = await import("/@id/react-dom/client")
    const createRoot = domModule.createRoot ?? domModule.default.createRoot
    const { useForm, Controller } = await import(url)

    const probe = { renders: 0, watchCalls: 0, lastWatch: null }
    window.__uf = probe

    function Probe() {
      const { control, watch } = useForm({
        defaultValues: { a: "", b: "", c: "" },
      })
      const [tick, setTick] = useState(0)
      const [watchB, setWatchB] = useState(true)
      const [showController, setShowController] = useState(true)

      probe.renders++
      probe.control = control
      probe.rerender = () => setTick((n) => n + 1)
      probe.setWatchB = setWatchB
      probe.setShowController = setShowController

      watch((values, info) => {
        probe.watchCalls++
        probe.lastWatch = { a: values.a, name: info.name }
      })
      if (watchB) watch("b")

      return h(
        "div",
        { "data-pg": "uf-probe", "data-tick": String(tick) },
        showController
          ? h(Controller, {
              name: "c",
              control,
              rules: { required: "req" },
              render: ({ field }) =>
                h("input", {
                  "data-pg": "uf-probe-c",
                  value: field.value ?? "",
                  onChange: field.onChange,
                }),
            })
          : null
      )
    }

    const host = document.createElement("div")
    document.body.appendChild(host)
    createRoot(host).render(h(Probe))
    await new Promise((r) => setTimeout(r, 60))
  }, formUrl)

  await test("watch(callback) subscribes once, not once per render", async () => {
    const result = await page.evaluate(async () => {
      const before = window.__uf.control._valueListeners.size
      for (let i = 0; i < 5; i++) {
        window.__uf.rerender()
        await new Promise((r) => setTimeout(r, 10))
      }
      const after = window.__uf.control._valueListeners.size
      const calls = window.__uf.watchCalls
      window.__uf.control.setValue("a", "typed")
      await new Promise((r) => setTimeout(r, 30))
      return {
        before,
        after,
        fired: window.__uf.watchCalls - calls,
        value: window.__uf.lastWatch?.a,
        name: window.__uf.lastWatch?.name,
      }
    })
    eq(result.after, result.before, "listener count unchanged across 5 renders")
    eq(result.fired, 1, "the callback runs once per change, not once per render")
    eq(result.value, "typed", "the callback receives the new values")
    eq(result.name, "a", "the callback receives the changed field name")
  })

  await test("Controller keeps its subscription across renders", async () => {
    const churn = await page.evaluate(async () => {
      const before = [...window.__uf.control._valueListeners]
      for (let i = 0; i < 3; i++) {
        window.__uf.rerender()
        await new Promise((r) => setTimeout(r, 10))
      }
      const after = [...window.__uf.control._valueListeners]
      return {
        before: before.length,
        after: after.length,
        kept: before.filter((fn) => after.includes(fn)).length,
      }
    })
    eq(churn.kept, churn.before, "an inline rules object does not resubscribe")
    eq(churn.after, churn.before, "listener count unchanged")
  })

  await test("a field that stops being watched stops re-rendering", async () => {
    const watched = await page.evaluate(async () => {
      const start = window.__uf.renders
      window.__uf.control.setValue("b", "1")
      await new Promise((r) => setTimeout(r, 40))
      return window.__uf.renders - start
    })
    eq(watched > 0, true, "a watched field re-renders")

    const unwatched = await page.evaluate(async () => {
      window.__uf.setWatchB(false)
      await new Promise((r) => setTimeout(r, 40))
      const start = window.__uf.renders
      window.__uf.control.setValue("b", "2")
      await new Promise((r) => setTimeout(r, 40))
      return window.__uf.renders - start
    })
    eq(unwatched, 0, "a field no longer watched does not re-render")
  })

  await test("Controller drops its field on unmount", async () => {
    const mounted = await page.evaluate(async () => {
      const registered = !!window.__uf.control._fields.c
      await window.__uf.control.trigger()
      return {
        registered,
        error: window.__uf.control._formState.errors.c?.message ?? null,
      }
    })
    eq(mounted.registered, true, "Controller registered its field")
    eq(mounted.error, "req", "the mounted field is validated")

    const unmounted = await page.evaluate(async () => {
      window.__uf.setShowController(false)
      await new Promise((r) => setTimeout(r, 40))
      const registered = !!window.__uf.control._fields.c
      window.__uf.control.clearErrors()
      await window.__uf.control.trigger()
      return {
        registered,
        error: window.__uf.control._formState.errors.c?.message ?? null,
      }
    })
    eq(unmounted.registered, false, "the field is gone")
    eq(unmounted.error, null, "the removed field is no longer validated")
  })

  /*
   * Two more probes, each in its own root: several watch(callback)
   * subscribers under StrictMode, and a memoised context consumer under a
   * provider whose value does not change when the form's host re-renders.
   */
  await page.evaluate(async (url) => {
    const reactModule = await import("/@id/react")
    const React = reactModule.default ?? reactModule
    const h = React.createElement
    const domModule = await import("/@id/react-dom/client")
    const createRoot = domModule.createRoot ?? domModule.default.createRoot
    const { useForm, useFormContext, FormContext } = await import(url)

    const multi = { fired: [], effectRuns: 0 }
    window.__ufMulti = multi
    function Multi() {
      const { control, watch } = useForm({ defaultValues: { a: "" } })
      const [, setTick] = React.useState(0)
      multi.control = control
      multi.rerender = () => setTick((n) => n + 1)
      watch((values) => multi.fired.push(`A:${values.a}`))
      watch((values) => multi.fired.push(`B:${values.a}`))
      React.useEffect(() => {
        multi.effectRuns++
        const sub = watch((values) => multi.fired.push(`C:${values.a}`))
        multi.unsubscribeC = sub.unsubscribe
        return sub.unsubscribe
      }, [])
      return null
    }
    const multiRoot = createRoot(
      document.body.appendChild(document.createElement("div"))
    )
    multi.unmount = () => multiRoot.unmount()
    multiRoot.render(h(React.StrictMode, null, h(Multi)))

    const memo = { hostRenders: 0, childRenders: 0, value: null }
    window.__ufMemo = memo
    const Child = React.memo(function Child() {
      const { watch } = useFormContext()
      memo.childRenders++
      memo.value = watch("name")
      return null
    })
    function Host() {
      const methods = useForm({ defaultValues: { name: "start" } })
      const [, setTick] = React.useState(0)
      const [show, setShow] = React.useState(true)
      // Stands in for a provider that hands consumers a stable value.
      const [value] = React.useState(methods)
      memo.hostRenders++
      memo.control = methods.control
      memo.rerender = () => setTick((n) => n + 1)
      memo.setShow = setShow
      return h(FormContext.Provider, { value }, show ? h(Child) : null)
    }
    createRoot(document.body.appendChild(document.createElement("div"))).render(
      h(Host)
    )
    await new Promise((r) => setTimeout(r, 60))
  }, formUrl)

  await test("several watch(callback) subscribers each fire once per change, in order", async () => {
    const r = await page.evaluate(async () => {
      const m = window.__ufMulti
      const effectRuns = m.effectRuns
      const before = m.control._valueListeners.size
      for (let i = 0; i < 3; i++) {
        m.rerender()
        await new Promise((r) => setTimeout(r, 10))
      }
      const after = m.control._valueListeners.size
      m.fired.length = 0
      m.control.setValue("a", "1")
      return { effectRuns, before, after, fired: m.fired.join(" ") }
    })
    eq(r.effectRuns, 2, "StrictMode ran the subscribing effect twice")
    eq(r.after, r.before, "listener count unchanged across renders")
    eq(r.fired, "A:1 B:1 C:1", "each callback fired once, in registration order")
  })

  await test("unsubscribe stops one watch(callback) and leaves the rest", async () => {
    const fired = await page.evaluate(() => {
      const m = window.__ufMulti
      m.unsubscribeC()
      m.fired.length = 0
      m.control.setValue("a", "2")
      return m.fired.join(" ")
    })
    eq(fired, "A:2 B:2", "C is gone, A and B still fire")
  })

  await test("unmount removes the hook's own watch(callback) subscriptions", async () => {
    const r = await page.evaluate(async () => {
      const m = window.__ufMulti
      const before = m.control._valueListeners.size
      m.unmount()
      await new Promise((r) => setTimeout(r, 20))
      m.fired.length = 0
      m.control.setValue("a", "3")
      return {
        before,
        after: m.control._valueListeners.size,
        fired: m.fired.length,
      }
    })
    eq(r.before > 0, true, "the hook was listening while mounted")
    eq(r.after, 0, "no listener left on the control")
    eq(r.fired, 0, "no callback fires after unmount")
  })

  await test("a memoised consumer keeps its watched name across host renders", async () => {
    const r = await page.evaluate(async () => {
      const m = window.__ufMemo
      const tick = () => new Promise((r) => setTimeout(r, 20))
      const out = { start: m.value }
      let host = m.hostRenders
      let child = m.childRenders
      m.control.setValue("name", "one")
      await tick()
      out.first = m.value
      out.firstChildRenders = m.childRenders - child
      out.firstHostRenders = m.hostRenders - host

      host = m.hostRenders
      child = m.childRenders
      m.rerender()
      await tick()
      out.rerenderHost = m.hostRenders - host
      out.rerenderChild = m.childRenders - child

      m.control.setValue("name", "two")
      await tick()
      out.second = m.value
      return out
    })
    eq(r.start, "start", "the child read the default")
    eq(r.first, "one", "the child re-rendered with the new value")
    eq(r.firstChildRenders > 0, true, "the change re-rendered the child")
    eq(r.firstHostRenders, 0, "the change did not re-render the host")
    eq(r.rerenderHost > 0, true, "the host re-rendered")
    eq(r.rerenderChild, 0, "the memoised child skipped that render")
    eq(r.second, "two", "the child still gets changes after the host render")
  })

  await test("an unmounted consumer stops watching", async () => {
    const r = await page.evaluate(async () => {
      const m = window.__ufMemo
      const before = m.control._valueListeners.size
      m.setShow(false)
      await new Promise((r) => setTimeout(r, 20))
      const after = m.control._valueListeners.size
      const host = m.hostRenders
      const child = m.childRenders
      m.control.setValue("name", "three")
      await new Promise((r) => setTimeout(r, 20))
      return {
        dropped: before - after,
        hostRenders: m.hostRenders - host,
        childRenders: m.childRenders - child,
      }
    })
    eq(r.dropped, 1, "the consumer's listener left the control")
    eq(r.childRenders, 0, "the unmounted child does not render")
    eq(r.hostRenders, 0, "the host does not render for a name it never watched")
  })

  /*
   * Fields that come and go, under StrictMode: a conditional input, field
   * array items, and Controllers with a defaultValue.
   */
  await page.evaluate(async (url) => {
    const reactModule = await import("/@id/react")
    const React = reactModule.default ?? reactModule
    const h = React.createElement
    const domModule = await import("/@id/react-dom/client")
    const createRoot = domModule.createRoot ?? domModule.default.createRoot
    const { useForm, useFieldArray, Controller } = await import(url)

    const life = { effectRuns: 0 }
    window.__ufLife = life
    function Life() {
      const { control, register, handleSubmit, reset, watch } = useForm({
        defaultValues: { title: "T", phone: "", items: [], rows: [], tier: "gold" },
        mode: "onChange",
      })
      const { fields, append, remove } = useFieldArray({ control, name: "items" })
      const rows = useFieldArray({ control, name: "rows" })
      const [showPhone, setShowPhone] = React.useState(true)
      React.useEffect(() => {
        life.effectRuns++
      }, [])
      Object.assign(life, { control, append, remove, reset, setShowPhone })
      life.appendRow = rows.append
      life.watchedPlan = watch("plan")
      life.submit = () =>
        new Promise((resolve) =>
          handleSubmit(
            (data) => resolve({ ok: true, data }),
            (errors) => resolve({ ok: false, errors: JSON.stringify(errors) })
          )()
        )
      const controlled = (name, defaultValue) =>
        h(Controller, {
          name,
          control,
          defaultValue,
          rules: { required: `${name} required` },
          render: ({ field }) =>
            h("input", {
              "data-pg": `uf-life-${name}`,
              value: field.value ?? "",
              onChange: field.onChange,
            }),
        })
      return h(
        "div",
        null,
        h("input", { "data-pg": "uf-life-title", ...register("title", { required: true }) }),
        showPhone
          ? h("input", {
              "data-pg": "uf-life-phone",
              ...register("phone", { required: "Phone required" }),
            })
          : null,
        fields.map((f, i) =>
          h("input", {
            key: f.id,
            ...register(`items.${i}.name`, { required: "Item required" }),
          })
        ),
        controlled("plan", "basic"),
        controlled("tier", "bronze"),
        controlled("profile.nick", "nn"),
        rows.fields.map((f, i) =>
          h(Controller, {
            key: f.id,
            name: `rows.${i}.qty`,
            control,
            defaultValue: "1",
            render: ({ field }) => h("output", null, field.value),
          })
        )
      )
    }
    createRoot(document.body.appendChild(document.createElement("div"))).render(
      h(React.StrictMode, null, h(Life))
    )
    await new Promise((r) => setTimeout(r, 60))
  }, formUrl)

  const settle = () => page.evaluate(() => new Promise((r) => setTimeout(r, 40)))

  await test("StrictMode's remount leaves every field registered", async () => {
    const r = await page.evaluate(() => ({
      effectRuns: window.__ufLife.effectRuns,
      fields: Object.keys(window.__ufLife.control._fields).sort().join(),
    }))
    eq(r.effectRuns, 2, "StrictMode mounted twice")
    eq(r.fields, "phone,plan,profile.nick,tier,title", "all five fields registered")
  })

  await test("a Controller's defaultValue is the value it validates and submits", async () => {
    eq(
      await page.locator('[data-pg="uf-life-plan"]').inputValue(),
      "basic",
      "the control shows its default"
    )
    await page.locator('[data-pg="uf-life-phone"]').fill("555")
    const r = await page.evaluate(() => window.__ufLife.submit())
    eq(r.ok, true, `submit passed (${r.errors ?? ""})`)
    eq(r.data.plan, "basic", "the default reached the submit")
    eq(r.data.profile?.nick, "nn", "a nested default reached the submit")
    eq(r.data.tier, "gold", "the form's own default wins over defaultValue")
    eq(
      await page.evaluate(() => window.__ufLife.watchedPlan),
      "basic",
      "the host's watch saw the seeded value"
    )
  })

  await test("seeding a Controller's default does not dirty the form", async () => {
    await page.locator('[data-pg="uf-life-phone"]').fill("")
    const title = page.locator('[data-pg="uf-life-title"]')
    await title.fill("T2")
    await settle()
    eq(
      await page.evaluate(() => window.__ufLife.control._formState.isDirty),
      true,
      "an edit dirties the form"
    )
    await title.fill("T")
    await settle()
    const r = await page.evaluate(() => ({
      isDirty: window.__ufLife.control._formState.isDirty,
      dirtyPlan: !!window.__ufLife.control._formState.dirtyFields.plan,
    }))
    eq(r.isDirty, false, "reverting the edit leaves the form clean")
    eq(r.dirtyPlan, false, "the seeded field is not dirty")

    await page.evaluate(() => window.__ufLife.reset())
    await settle()
    eq(
      await page.locator('[data-pg="uf-life-plan"]').inputValue(),
      "basic",
      "reset keeps the seeded value"
    )
    const after = await page.evaluate(() => window.__ufLife.submit())
    eq(after.ok, false, "phone is empty again")
    eq(after.errors.includes("plan"), false, "plan still has its value after reset")

    // New defaults that leave the Controllers out: they still show theirs.
    await page.evaluate(() =>
      window.__ufLife.reset({ title: "T", phone: "", items: [], rows: [] })
    )
    await settle()
    const fresh = await page.evaluate(() => ({
      values: window.__ufLife.control.getValues(),
      isDirty: window.__ufLife.control._formState.isDirty,
    }))
    eq(fresh.values.plan, "basic", "reset(values) gives plan its default again")
    eq(fresh.values.tier, "bronze", "tier falls back to its own defaultValue")
    eq(fresh.values.profile?.nick, "nn", "the nested default comes back too")
    await title.fill("T2")
    await title.fill("T")
    await settle()
    eq(
      await page.evaluate(() => window.__ufLife.control._formState.isDirty),
      false,
      "still clean after an edit and its revert"
    )
    await page.evaluate(() =>
      window.__ufLife.reset({ title: "T", phone: "", items: [], rows: [], tier: "gold" })
    )
    await settle()
  })

  await test("a hidden conditional field stops blocking submit, and blocks again when shown", async () => {
    const shown = await page.evaluate(() => window.__ufLife.submit())
    eq(shown.ok, false, "empty phone blocks the submit while shown")
    eq(shown.errors.includes("Phone required"), true, "with phone's error")

    await page.evaluate(() => window.__ufLife.setShowPhone(false))
    await settle()
    const hidden = await page.evaluate(() => ({
      registered: !!window.__ufLife.control._fields.phone,
      isValid: window.__ufLife.control._formState.isValid,
    }))
    eq(hidden.registered, false, "phone dropped with its input")
    eq(hidden.isValid, true, "the rest of the form is valid")
    eq((await page.evaluate(() => window.__ufLife.submit())).ok, true, "submit passes")

    await page.evaluate(() => window.__ufLife.setShowPhone(true))
    await settle()
    const again = await page.evaluate(() => window.__ufLife.submit())
    eq(again.ok, false, "phone's rule is back")
    eq(again.errors.includes("Phone required"), true, "with its message")
    await page.locator('[data-pg="uf-life-phone"]').fill("555")
  })

  await test("a removed field array item stops failing the form", async () => {
    await page.evaluate(() => window.__ufLife.append({ name: "" }))
    await settle()
    const added = await page.evaluate(() => window.__ufLife.submit())
    eq(added.ok, false, "the empty required item blocks the submit")
    eq(added.errors.includes("Item required"), true, "with the item's error")

    await page.evaluate(() => window.__ufLife.remove(0))
    await settle()
    const removed = await page.evaluate(() => ({
      fields: Object.keys(window.__ufLife.control._fields).sort().join(),
      errors: JSON.stringify(window.__ufLife.control._formState.errors),
      isValid: window.__ufLife.control._formState.isValid,
    }))
    eq(removed.fields, "phone,plan,profile.nick,tier,title", "the item's field is gone")
    eq(removed.errors, "{}", "its error went with it")
    eq(removed.isValid, true, "the form is valid before any submit")

    const r = await page.evaluate(() => window.__ufLife.submit())
    eq(r.ok, true, "submit passes")
    eq(
      await page.evaluate(() => window.__ufLife.control._formState.isValid),
      true,
      "isValid after the submit"
    )
  })

  await test("a Controller default inside a field array item leaves the array's defaults alone", async () => {
    await page.evaluate(() => window.__ufLife.appendRow({}))
    await settle()
    const r = await page.evaluate(() => window.__ufLife.submit())
    eq(r.ok, true, `submit passed (${r.errors ?? ""})`)
    eq(JSON.stringify(r.data.rows), '[{"qty":"1"}]', "the item's default was submitted")

    await page.evaluate(() => window.__ufLife.reset())
    await settle()
    const after = await page.evaluate(() => ({
      rows: JSON.stringify(window.__ufLife.control.getValues("rows")),
      isDirty: window.__ufLife.control._formState.isDirty,
    }))
    eq(after.rows, "[]", "reset restores the empty array, not a seeded item")
    eq(after.isDirty, false, "and the form is clean")
  })

  // Real inputs, because each case turns on what the browser lets a script
  // write: a file path throws, a half-typed number reads as a whole one.
  await page.evaluate(async (url) => {
    const reactModule = await import("/@id/react")
    const React = reactModule.default ?? reactModule
    const h = React.createElement
    const domModule = await import("/@id/react-dom/client")
    const createRoot = domModule.createRoot ?? domModule.default.createRoot
    const { useForm, useFieldArray, Controller } = await import(url)
    const probe = {}
    window.__ufInputs = probe

    function Inputs() {
      const [, setTick] = React.useState(0)
      const [fileKey, setFileKey] = React.useState(0)
      const form = useForm({
        defaultValues: {
          tags: ["a", "c"],
          address: { city: "Old", zip: "1" },
          rows: [{ n: "" }, { n: "good" }, { n: "" }],
          order: { items: [{ sku: "a" }] },
        },
      })
      const rows = useFieldArray({ control: form.control, name: "rows" })
      const items = useFieldArray({ control: form.control, name: "order.items" })
      const { errors, touchedFields } = form.formState
      Object.assign(probe, { form, rows, rerender: () => setTick((n) => n + 1) })
      probe.remountFile = () => setFileKey((n) => n + 1)
      probe.submit = async () => {
        let result
        await form.handleSubmit((data) => (result = data), () => (result = null))()
        return result
      }
      form.watch("price")
      return h(
        "div",
        null,
        h("input", { "data-pg": "uf-in-price", type: "number", step: "any", ...form.register("price", { valueAsNumber: true }) }),
        h("input", { "data-pg": "uf-in-day", type: "date", ...form.register("day", { valueAsDate: true }) }),
        h("input", { key: `file-${fileKey}`, "data-pg": "uf-in-file", type: "file", ...form.register("file") }),
        h(
          "select",
          { "data-pg": "uf-in-tags", multiple: true, ...form.register("tags") },
          ["a", "b", "c"].map((v) => h("option", { key: v, value: v }, v))
        ),
        h("input", { "data-pg": "uf-in-city", ...form.register("address.city") }),
        h("output", { "data-pg": "uf-in-watched" }, form.watch("address").city),
        h(Controller, {
          name: "address.zip",
          control: form.control,
          render: ({ field }) => h("output", { "data-pg": "uf-in-zip" }, field.value),
        }),
        h("output", { "data-pg": "uf-in-items" }, items.fields.map((item) => item.sku).join()),
        rows.fields.map((row, i) =>
          h(
            "p",
            { key: row.id, "data-uf-row": "" },
            h("input", form.register(`rows.${i}.n`, { required: "Required" })),
            h("b", null, errors.rows?.[i]?.n?.message ?? ""),
            h("i", null, touchedFields.rows?.[i]?.n ? "touched" : "")
          )
        )
      )
    }

    const host = document.createElement("div")
    document.body.appendChild(host)
    const root = createRoot(host)
    probe.unmount = () => {
      root.unmount()
      host.remove()
    }
    root.render(h(Inputs))
    await new Promise((r) => setTimeout(r, 60))
  }, formUrl)

  const input = (name) => page.locator(`[data-pg="uf-in-${name}"]`)
  const rerender = async () => {
    await page.evaluate(() => window.__ufInputs.rerender())
    await page.waitForTimeout(50)
  }

  await test("a watched number field keeps its decimal point while typing", async () => {
    await input("price").focus()
    await page.keyboard.type("1.05", { delay: 20 })
    eq(await input("price").inputValue(), "1.05")
    eq(await page.evaluate(() => window.__ufInputs.form.getValues("price")), 1.05)
  })

  await test("a valueAsDate field keeps its date across a render", async () => {
    await input("day").fill("2026-05-04")
    await rerender()
    eq(await input("day").inputValue(), "2026-05-04")
    eq(await page.evaluate(() => window.__ufInputs.form.getValues("day").toISOString().slice(0, 10)), "2026-05-04")
    await page.evaluate(() => window.__ufInputs.form.setValue("day", new Date("2026-06-07")))
    eq(await input("day").inputValue(), "2026-06-07", "setValue takes a Date")
  })

  await test("a file field submits its files, survives a render and resets", async () => {
    await input("file").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") })
    await rerender()
    eq(await input("file").evaluate((el) => el.files[0]?.name), "a.txt", "the input still holds the file")
    eq(await page.evaluate(() => window.__ufInputs.form.getValues("file")[0].name), "a.txt", "the form holds it")
    await input("file").evaluate((el) => (window.__ufInputs.oldFile = el))
    await page.evaluate(() => window.__ufInputs.remountFile())
    await page.waitForTimeout(50)
    eq(await input("file").evaluate((el) => el !== window.__ufInputs.oldFile), true, "precondition: a new input")
    eq(await input("file").evaluate((el) => el.files[0]?.name), "a.txt", "an input that comes back gets its file")
    await page.evaluate(() => window.__ufInputs.form.setValue("file", null))
    eq(await input("file").evaluate((el) => el.files.length), 0, "clearing the value empties the input")
    eq(
      await page.evaluate(async () => {
        const { control } = window.__ufInputs.form
        control.register("file", { required: "Pick a file" })
        await window.__ufInputs.submit()
        return control._formState.errors.file?.message
      }),
      "Pick a file",
      "an empty file list is missing"
    )
    await page.evaluate(() => window.__ufInputs.form.clearErrors())
    await rerender()
  })

  await test("a multiple select shows, stores and sets every picked option", async () => {
    const picked = () => input("tags").evaluate((el) => [...el.selectedOptions].map((o) => o.value).join())
    eq(await picked(), "a,c", "defaults")
    await input("tags").selectOption(["b", "c"])
    eq(await page.evaluate(() => window.__ufInputs.form.getValues("tags").join()), "b,c", "stored")
    await page.evaluate(() => window.__ufInputs.form.setValue("tags", ["a"]))
    eq(await picked(), "a", "setValue")
  })

  await test("watching a group follows its fields, and setting it reaches them", async () => {
    await input("city").fill("Typed")
    await page.waitForTimeout(50)
    eq(await input("watched").textContent(), "Typed", "typing inside a watched group re-renders")
    await page.evaluate(() => window.__ufInputs.form.setValue("address", { city: "New", zip: "2" }))
    await page.waitForTimeout(50)
    eq(await input("city").inputValue(), "New", "registered input")
    eq(await input("zip").textContent(), "2", "Controller")
    await page.evaluate(() => window.__ufInputs.form.setValue("order", { items: [{ sku: "b" }, { sku: "c" }] }))
    await page.waitForTimeout(50)
    eq(await input("items").textContent(), "b,c", "field array below the group")
  })

  await test("a field array row keeps its own error and touched mark", async () => {
    const rows = () =>
      page.$$eval("[data-uf-row]", (els) =>
        els.map((el) => [...el.children].map((c) => c.value ?? c.textContent).join("|")).join(" ")
      )
    const edit = async (name, ...args) => {
      await page.evaluate(({ name, args }) => window.__ufInputs.rows[name](...args), { name, args })
      await page.waitForTimeout(50)
    }
    await page.locator("[data-uf-row] input").nth(1).focus()
    await page.locator("[data-uf-row] input").nth(1).blur()
    eq(await page.evaluate(() => window.__ufInputs.submit()), null, "precondition: submit blocked")
    await page.waitForTimeout(50)
    eq(await rows(), "|Required| good||touched |Required|", "precondition")
    await page.evaluate(() => window.__ufInputs.form.setError("rows.root", { message: "Too few" }))
    await edit("remove", 0)
    eq(await rows(), "good||touched |Required|", "remove")
    await edit("move", 1, 0)
    eq(await rows(), "|Required| good||touched", "move")
    await edit("swap", 0, 1)
    eq(await rows(), "good||touched |Required|", "swap")
    await edit("prepend", { n: "new" })
    eq(await rows(), "new|| good||touched |Required|", "prepend")
    await edit("insert", 2, { n: "mid" })
    eq(await rows(), "new|| good||touched mid|| |Required|", "insert")
    await edit("remove", [0, 2])
    eq(await rows(), "good||touched |Required|", "remove several")
    await edit("append", { n: "end" })
    eq(await rows(), "good||touched |Required| end||", "append")
    await edit("replace", [{ n: "only" }])
    eq(await rows(), "only||", "replace starts clean")
    const errors = () => page.evaluate(() => window.__ufInputs.form.control._formState.errors.rows?.root?.message)
    eq(await errors(), "Too few", "the list's own error outlives its rows")
    await page.evaluate(() => window.__ufInputs.form.clearErrors("rows.root"))
    await edit("remove")
    eq(await rows(), "", "remove with no index empties the list")
  })

  await test("a row keeps its error when the list's own error came first", async () => {
    const shown = await page.evaluate(async () => {
      const tick = () => new Promise((r) => setTimeout(r, 50))
      const p = window.__ufInputs
      p.form.clearErrors()
      p.rows.replace([{ n: "" }, { n: "good" }])
      await tick()
      p.form.setError("rows.root", { message: "Too few" })
      await p.form.trigger("rows.0.n")
      await tick()
      p.rows.swap(0, 1)
      await tick()
      const rows = [...document.querySelectorAll("[data-uf-row] b")].map((b) => b.textContent).join("|")
      return `${rows} ${p.form.control._formState.errors.rows.root.message}`
    })
    eq(shown, "|Required Too few")
  })

  await test("an error on the list itself survives a row change", async () => {
    const message = await page.evaluate(() => {
      const p = window.__ufInputs
      p.form.clearErrors()
      p.form.setError("rows", { type: "too_small", message: "Add a row" })
      p.rows.append({ n: "x" })
      return p.form.control._formState.errors.rows.message
    })
    eq(message, "Add a row")
  })

  await test("clearing a list's own error after a row change takes its message off the page", async () => {
    const shown = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useForm, useFieldArray } = await import(url)
      const tick = () => new Promise((r) => setTimeout(r, 50))
      let form, rows
      function List() {
        form = useForm({ defaultValues: { rows: [{ n: "a" }] } })
        rows = useFieldArray({ control: form.control, name: "rows" })
        return React.createElement("output", null, form.formState.errors.rows?.root?.message ?? "")
      }
      const host = document.body.appendChild(document.createElement("div"))
      const root = createRoot(host)
      root.render(React.createElement(List))
      await tick()
      form.setError("rows.root", { message: "Add a row" })
      await tick()
      rows.append({ n: "b" })
      await tick()
      const before = host.textContent
      form.clearErrors("rows.root")
      await tick()
      const after = host.textContent
      root.unmount()
      host.remove()
      return `${before}|${after}`
    }, formUrl)
    eq(shown, "Add a row|")
  })

  await test("replacing a failing row with a valid one makes the form valid", async () => {
    const state = await page.evaluate(async () => {
      const p = window.__ufInputs
      const tick = () => new Promise((r) => setTimeout(r, 50))
      const read = () => `${!!p.form.control._formState.errors.rows}:${p.form.control._formState.isValid}`
      p.form.clearErrors()
      p.rows.replace([{ n: "" }])
      await tick()
      await p.form.trigger()
      const before = read()
      p.rows.replace([{ n: "ok" }])
      await tick()
      return `${before} ${read()}`
    })
    eq(state, "true:false false:true")
  })

  await test("replacing a failing row with a longer list that still fails keeps the form invalid", async () => {
    const state = await page.evaluate(async () => {
      const p = window.__ufInputs
      const tick = () => new Promise((r) => setTimeout(r, 50))
      const valid = () => p.form.control._formState.isValid
      p.form.clearErrors()
      p.rows.replace([{ n: "" }])
      await tick()
      await p.form.trigger()
      const before = valid()
      p.rows.replace([{ n: "ok" }, { n: "" }])
      await tick()
      return `${before} ${valid()}`
    })
    eq(state, "false false")
  })

  await test("a nested list keeps its rows when the outer list drops an earlier one", async () => {
    const probe = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useForm, useFieldArray } = await import(url)
      const h = React.createElement
      const tick = () => new Promise((r) => setTimeout(r, 50))
      let rows
      function Row({ control, index }) {
        const items = useFieldArray({ control, name: `rows.${index}.items` })
        return h("p", null, items.fields.map((item) => h("i", { key: item.id, "data-sku": item.sku }, item.sku)))
      }
      function List() {
        const { control } = useForm({
          defaultValues: { rows: [{ items: [{ sku: "a" }] }, { items: [{ sku: "b" }, { sku: "c" }] }] },
        })
        rows = useFieldArray({ control, name: "rows" })
        return h("div", null, rows.fields.map((row, index) => h(Row, { key: row.id, control, index })))
      }
      const host = document.body.appendChild(document.createElement("div"))
      const root = createRoot(host)
      root.render(h(List))
      await tick()
      const shown = () => [...host.querySelectorAll("i")].map((el) => el.textContent).join()
      const before = shown()
      const node = host.querySelector('[data-sku="b"]')
      rows.remove(0)
      await tick()
      const result = { before, after: shown(), kept: node === host.querySelector('[data-sku="b"]') }
      root.unmount()
      host.remove()
      return result
    }, formUrl)
    eq(probe.before, "a,b,c", "precondition")
    eq(probe.after, "b,c", "precondition: the first outer row is gone")
    eq(probe.kept, true, "the surviving nested rows are not remounted")
  })

  await test("a cleared row field stays cleared when an earlier row goes", async () => {
    const got = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useForm, useFieldArray } = await import(url)
      const h = React.createElement
      const tick = () => new Promise((r) => setTimeout(r, 50))
      let form, rows
      function List() {
        form = useForm({ defaultValues: { rows: [{ note: "a" }, { note: "b" }] } })
        rows = useFieldArray({ control: form.control, name: "rows" })
        return h("div", null, rows.fields.map((row, i) =>
          h("input", { key: row.id, ...form.register(`rows.${i}.note`) })))
      }
      const host = document.body.appendChild(document.createElement("div"))
      const root = createRoot(host)
      root.render(h(List))
      await tick()
      form.setValue("rows.1", {})
      await tick()
      const cleared = host.querySelectorAll("input")[1].value
      rows.remove(0)
      await tick()
      const shown = host.querySelector("input").value
      let sent
      await form.handleSubmit((values) => (sent = values.rows[0].note))()
      root.unmount()
      host.remove()
      return { cleared, shown, sent }
    }, formUrl)
    eq(got.cleared, "", "precondition: setValue emptied the second row")
    eq(got.shown, "", "the surviving row is still empty")
    eq(got.sent, "", "and submits empty")
  })

  await test("a file cleared while a rule runs still reaches onValid", async () => {
    const got = await page.evaluate(async (url) => {
      const { createFormControl } = await import(url)
      const control = createFormControl()
      const input = Object.assign(document.createElement("input"), { type: "file" })
      const picked = new DataTransfer()
      picked.items.add(new File(["x"], "a.txt"))
      input.files = picked.files
      const before = input.files.length
      let release
      const slow = new Promise((resolve) => (release = resolve))
      control.register("file", { required: "Pick a file" }).ref(input)
      control.register("name", { validate: () => slow })
      let sent
      const submit = control.handleSubmit((values) => (sent = values.file.length))()
      control.setValue("file", null)
      release(true)
      await submit
      return { before, sent }
    }, formUrl)
    eq(got.before, 1, "precondition: one file picked")
    eq(got.sent, 1, "onValid gets the file its rule judged")
  })

  await test("a component that spreads formState re-renders only when a slice changes", async () => {
    const got = await page.evaluate(async (url) => {
      const reactModule = await import("/@id/react")
      const React = reactModule.default ?? reactModule
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { useForm } = await import(url)
      const tick = () => new Promise((r) => setTimeout(r, 50))
      let form
      let renders = 0
      function Host() {
        form = useForm({ defaultValues: { a: "" } })
        const state = { ...form.formState }
        renders++
        return React.createElement("output", null, String(state.isDirty))
      }
      const host = document.body.appendChild(document.createElement("div"))
      const root = createRoot(host)
      root.render(React.createElement(Host))
      await tick()
      const el = document.createElement("input")
      const type = async (value) => {
        el.value = value
        await form.register("a").onChange({ target: el })
        await tick()
      }
      await type("x")
      const dirty = host.textContent
      const before = renders
      await type("xy")
      await type("xyz")
      const extra = renders - before
      const keys = Object.keys(form.formState).join()
      root.unmount()
      host.remove()
      return { dirty, extra, keys }
    }, formUrl)
    eq(got.dirty, "true", "precondition: the first edit made the form dirty")
    eq(got.extra, 0, "later edits change no slice of formState")
    eq(
      got.keys,
      "errors,isDirty,dirtyFields,touchedFields,isSubmitting,isSubmitted,isValid,submitCount",
      "formState exposes what the docs list"
    )
  })

  await test("a row keeps its error when the list itself has one", async () => {
    const shown = await page.evaluate(async () => {
      const tick = () => new Promise((r) => setTimeout(r, 50))
      const p = window.__ufInputs
      const read = () =>
        [...document.querySelectorAll("[data-uf-row] b")].map((b) => b.textContent).join("|")
      p.form.clearErrors()
      p.rows.replace([{ n: "" }, { n: "good" }])
      await tick()
      p.form.setError("rows", { message: "Too few" })
      await p.form.trigger("rows.0.n")
      await tick()
      const before = read()
      p.rows.swap(0, 1)
      await tick()
      const after = read()
      p.form.clearErrors()
      await tick()
      return { before, after }
    })
    eq(shown.before, "Required|", "precondition: the first row fails")
    eq(shown.after, "|Required", "the error follows its row")
  })

  await test("rows that move while a rule runs show their own errors once it answers", async () => {
    const cases = {
      field: { start: (form) => form.trigger("rows.0.n") },
      form: { start: (form) => form.trigger() },
      resolver: { start: (form) => form.trigger(), resolver: true },
    }
    for (const [name, { start, resolver }] of Object.entries(cases)) {
      const got = await page.evaluate(async ({ url, start, resolver }) => {
        const reactModule = await import("/@id/react")
        const React = reactModule.default ?? reactModule
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { useForm, useFieldArray } = await import(url)
        const h = React.createElement
        const tick = () => new Promise((r) => setTimeout(r, 50))
        const waiting = []
        const judge = async (v) => {
          await new Promise((r) => waiting.push(r))
          return v === "taken" ? "Taken" : true
        }
        const answer = async () => {
          while (waiting.length) {
            waiting.splice(0).forEach((r) => r())
            await tick()
          }
        }
        const options = { defaultValues: { rows: [{ n: "taken" }, { n: "" }, { n: "ok" }] } }
        if (resolver)
          options.resolver = async (values) => {
            const rows = []
            for (const [i, { n }] of values.rows.entries()) {
              const message = n === "" ? "Required" : await judge(n)
              if (message !== true) rows[i] = { n: { type: "x", message } }
            }
            return { values, errors: rows.length ? { rows } : {} }
          }
        let form, rows
        function List() {
          form = useForm(options)
          rows = useFieldArray({ control: form.control, name: "rows" })
          const { errors } = form.formState
          return h("div", null, rows.fields.map((row, i) =>
            h("p", { key: row.id },
              h("input", form.register(`rows.${i}.n`, { required: "Required", validate: judge })),
              h("b", null, errors.rows?.[i]?.n?.message))))
        }
        const host = document.body.appendChild(document.createElement("div"))
        const root = createRoot(host)
        root.render(h(List))
        await tick()
        if (!resolver) await form.trigger("rows.1.n")
        const run = (0, eval)(start)(form)
        await tick()
        const pending = waiting.length > 0
        rows.swap(0, 1)
        await tick()
        await answer()
        await run
        await tick()
        const shown = [...host.querySelectorAll("p")]
          .map((p) => `${p.querySelector("input").value}:${p.querySelector("b").textContent}`).join()
        root.unmount()
        host.remove()
        return { pending, shown }
      }, { url: formUrl, start: String(start), resolver })
      eq(got.pending, true, `${name}: precondition: a rule is running`)
      eq(got.shown, ":Required,taken:Taken,ok:", name)
    }
  })

  await test("a rule that threw is over: later list edits judge nothing", async () => {
    for (const kind of ["form", "resolver", "row"]) {
      const got = await page.evaluate(async ({ url, kind }) => {
        const reactModule = await import("/@id/react")
        const React = reactModule.default ?? reactModule
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { useForm, useFieldArray } = await import(url)
        const h = React.createElement
        const tick = () => new Promise((r) => setTimeout(r, 50))
        let calls = 0
        const offline = async () => {
          calls++
          throw new Error("offline")
        }
        let form, rows
        function List() {
          form = useForm({
            defaultValues: { code: "x", rows: [{ n: "a" }] },
            resolver: kind === "resolver" ? offline : undefined,
          })
          rows = useFieldArray({ control: form.control, name: "rows" })
          const { errors } = form.formState
          form.register("code", { validate: kind === "form" ? offline : undefined })
          const rules = { required: "Required", validate: kind === "row" ? offline : undefined }
          return h("div", null, rows.fields.map((row, i) =>
            h("p", { key: row.id },
              h("input", form.register(`rows.${i}.n`, rules)),
              h("b", null, errors.rows?.[i]?.n?.message))))
        }
        const host = document.body.appendChild(document.createElement("div"))
        const root = createRoot(host)
        root.render(h(List))
        await tick()
        const threw = await (kind === "row" ? form.trigger("rows.0.n") : form.handleSubmit(() => {})())
          .then(() => false, () => true)
        const before = calls
        for (let i = 0; i < 2; i++) {
          rows.append({ n: "" })
          await tick()
        }
        const shown = [...host.querySelectorAll("b")].map((b) => b.textContent).join("|")
        root.unmount()
        host.remove()
        return { threw, more: calls - before, shown }
      }, { url: formUrl, kind })
      eq(got.threw, true, `${kind}: precondition: the run threw`)
      eq(got.shown, "||", `${kind}: no row shows an error`)
      eq(got.more, 0, `${kind}: the rule does not run again`)
    }
  })

  await test("a reset after a list edit shows no error from the run the edit halted", async () => {
    for (const resolver of [false, true]) {
      const got = await page.evaluate(async ({ url, resolver }) => {
        const reactModule = await import("/@id/react")
        const React = reactModule.default ?? reactModule
        const domModule = await import("/@id/react-dom/client")
        const createRoot = domModule.createRoot ?? domModule.default.createRoot
        const { useForm, useFieldArray } = await import(url)
        const h = React.createElement
        const tick = () => new Promise((r) => setTimeout(r, 50))
        const waiting = []
        const judge = async (v) => {
          await new Promise((r) => waiting.push(r))
          return v === "taken" ? "Taken" : true
        }
        const answer = async () => {
          while (waiting.length) {
            waiting.splice(0).forEach((r) => r())
            await tick()
          }
        }
        const options = { defaultValues: { rows: [{ n: "taken" }] } }
        if (resolver)
          options.resolver = async (values) => {
            const message = await judge(values.rows[0].n)
            return { values, errors: message === true ? {} : { rows: [{ n: { type: "x", message } }] } }
          }
        let form, rows
        function List() {
          form = useForm(options)
          rows = useFieldArray({ control: form.control, name: "rows" })
          const { errors } = form.formState
          return h("div", null, rows.fields.map((row, i) =>
            h("p", { key: row.id },
              h("input", form.register(`rows.${i}.n`, { validate: judge })),
              h("b", null, errors.rows?.[i]?.n?.message))))
        }
        const host = document.body.appendChild(document.createElement("div"))
        const root = createRoot(host)
        root.render(h(List))
        await tick()
        const shown = () => host.querySelector("b").textContent
        const run = form.trigger("rows.0.n")
        await tick()
        const pending = waiting.length > 0
        rows.append({ n: "x" })
        form.reset()
        await tick()
        await answer()
        await run
        await tick()
        const afterReset = shown()
        const again = form.trigger()
        await answer()
        await again
        await tick()
        const afterTrigger = shown()
        root.unmount()
        host.remove()
        return { pending, afterReset, afterTrigger }
      }, { url: formUrl, resolver })
      const name = resolver ? "resolver" : "field"
      eq(got.pending, true, `${name}: precondition: a rule is running`)
      eq(got.afterTrigger, "Taken", `${name}: counter-precondition: the default does fail its rule`)
      eq(got.afterReset, "", `${name}: the reset form shows no error`)
    }
  })

  await test("fixing the only failing row after a list edit leaves no errors behind", async () => {
    const edits = { append: [{ n: "x" }], prepend: [{ n: "x" }], insert: [1, { n: "x" }], swap: [0, 1], move: [0, 1] }
    for (const [name, args] of Object.entries(edits)) {
      const keys = await page.evaluate(async ({ name, args }) => {
        const tick = () => new Promise((r) => setTimeout(r, 50))
        const p = window.__ufInputs
        const held = () => Object.keys(p.form.control._formState.errors).join()
        p.form.clearErrors()
        p.rows.replace([{ n: "" }, { n: "ok" }])
        await tick()
        await p.form.trigger("rows.0.n")
        p.rows[name](...args)
        await tick()
        const before = held()
        const at = p.form.getValues("rows").findIndex((row) => row.n === "")
        p.form.setValue(`rows.${at}.n`, "fixed", { shouldValidate: true })
        await tick()
        return `${before}|${held()}`
      }, { name, args })
      eq(keys, "rows|", name)
    }
  })

  await page.evaluate(() => {
    window.__ufInputs.unmount()
    delete window.__ufInputs
  })

  await openRoute(page, baseUrl, "use-form")
  const mount = mounter({ page, repoRoot })

  const rowsForm = ({ h, kit, probe }) => () => {
    const form = kit.useForm({ defaultValues: { items: [{ name: "" }, { name: "ok" }, { name: "fine" }] } })
    const list = kit.useFieldArray({ control: form.control, name: "items" })
    Object.assign(probe, { list, submit: form.handleSubmit(() => {}), errors: () => form.control._formState.errors, fail: (path, message) => form.setError(path, { type: "manual", message }) })
    const { errors, touchedFields } = form.formState
    return list.fields.map((row, i) =>
      h("p", { key: row.id },
        h("input", { ...form.register(`items.${i}.name`, { required: "required" }) }),
        h("b", null, errors.items?.[i]?.name?.message ?? ""),
        h("i", null, touchedFields.items?.[i]?.name ? "touched" : "")))
  }
  const formLib = ["lib/use-form.js"]
  const rowsShown = (at) => at("p").evaluateAll((rows) => rows.map((p) => [p.querySelector("input").value, p.querySelector("b").textContent, p.querySelector("i").textContent].join("/")).join(" "))
  const arrange = async (call) => {
    await page.evaluate((call) => { new Function("list", call)(window.__probe.list) }, call)
    await page.waitForTimeout(60)
  }

  await test("a field array's errors and touched marks follow their rows", async () => {
    const cases = [
      ["list.remove(0)", "ok// fine//"],
      ["list.remove(1)", "/required/touched fine//"],
      ["list.remove([0, 2])", "ok//"],
      ["list.move(0, 2)", "ok// fine// /required/touched"],
      ["list.swap(0, 1)", "ok// /required/touched fine//"],
      ['list.prepend({ name: "new" })', "new// /required/touched ok// fine//"],
      ['list.insert(1, [{ name: "x" }, { name: "y" }])', "/required/touched x// y// ok// fine//"],
      ['list.append({ name: "last" })', "/required/touched ok// fine// last//"],
      ['list.replace([{ name: "p" }, { name: "q" }])', "p// q//"],
      ["list.remove()", ""],
    ]
    for (const [call, shown] of cases) {
      await mount(formLib, rowsForm, async ({ at }) => {
        await at("input").first().focus()
        await at("input").first().blur()
        await page.evaluate(() => window.__probe.submit())
        await page.waitForTimeout(60)
        eq(await rowsShown(at), "/required/touched ok// fine//", "precondition: the first row fails")
        await arrange(call)
        eq(await rowsShown(at), shown, call)
      })
    }
  })

  await test("fixing the last failing row of a rearranged list leaves no errors behind", async () => {
    await mount(formLib, rowsForm, async ({ at }) => {
      await page.evaluate(() => window.__probe.submit())
      await page.waitForTimeout(60)
      await arrange('list.prepend({ name: "new" })')
      eq(await rowsShown(at), "new// /required/ ok// fine//", "precondition: the error moved down")
      await at("input").nth(1).fill("now")
      await page.waitForTimeout(60)
      eq(await page.evaluate(() => JSON.stringify(window.__probe.errors())), "{}")
    })
  })

  await test("an error on the list itself survives its rows moving", async () => {
    await mount(formLib, rowsForm, async () => {
      await page.evaluate(() => window.__probe.fail("items.root", "Pick two"))
      await page.evaluate(() => window.__probe.fail("items.0.name", "Taken"))
      await arrange("list.swap(0, 1)")
      const errors = await page.evaluate(() => { const { items } = window.__probe.errors(); return [items.root?.message, items[0]?.name?.message, items[1]?.name?.message].join() })
      eq(errors, "Pick two,,Taken")
    })
  })

  await test("a Controller's change marks the form dirty at once", async () => {
    await mount(formLib, ({ h, kit }) => () => {
      const form = kit.useForm({ defaultValues: { agree: false } })
      return [
        h(kit.Controller, { key: 1, name: "agree", control: form.control, render: ({ field }) => h("button", { id: "agree", onMouseDown: (event) => event.preventDefault(), onClick: () => field.onChange(!field.value) }, String(field.value)) }),
        h("button", { key: 2, id: "save", disabled: !form.formState.isDirty }, "Save"),
      ]
    }, async ({ at }) => {
      eq(await at("#save").isDisabled(), true, "precondition: clean")
      await at("#agree").click()
      eq(await at("#save").isDisabled(), false, "enabled before any blur")
      await at("#agree").click()
      eq(await at("#save").isDisabled(), true, "and clean again when put back")
    })
  })

  await test("replacing a failing row with a valid one makes the form valid", async () => {
    await mount(["lib/use-form.js"], ({ h, kit, probe }) => () => {
      const form = kit.useForm({ defaultValues: { items: [{ name: "" }] } })
      const list = kit.useFieldArray({ control: form.control, name: "items" })
      Object.assign(probe, { list, submit: form.handleSubmit(() => {}) })
      return [
        ...list.fields.map((row, i) => h("input", { key: row.id, ...form.register(`items.${i}.name`, { required: "required" }) })),
        h("b", { key: "error" }, form.formState.errors.items?.[0]?.name?.message ?? ""),
        h("button", { key: "save", id: "save", disabled: !form.formState.isValid }, "Save"),
      ]
    }, async ({ at }) => {
      await page.evaluate(() => window.__probe.submit())
      await page.waitForFunction(() => document.querySelector("#probe b").textContent === "required")
      await page.evaluate(() => window.__probe.list.replace([{ name: "ok" }]))
      await page.waitForFunction(() => document.querySelector("#probe b").textContent === "")
      eq(await at("input").inputValue(), "ok", "precondition: the row was replaced")
      eq(await at("#save").isDisabled(), false, "valid values enable Save")
      await page.evaluate(() => window.__probe.list.append({ name: "" }))
      await page.waitForTimeout(60)
      eq(await at("#save").isDisabled(), true, "and an empty required row disables it")
    })
  })
}

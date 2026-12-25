import { mounter } from "./helpers/mount.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#form`)
  await page.waitForSelector('[data-pg="form-engine"]')

  /* ────────────────────────────────────────────────────────────────── */
  /*  1. ARIA id wiring                                                */
  /* ────────────────────────────────────────────────────────────────── */

  await test("FormLabel htmlFor matches FormControl id", async () => {
    const form = page.locator('[data-pg="form-engine"]')
    const label = form.locator("label").first()
    const input = page.locator('[data-pg="form-username"]')

    const htmlFor = await label.getAttribute("for")
    const inputId = await input.getAttribute("id")

    eq(!!htmlFor, true, "htmlFor is set")
    eq(htmlFor, inputId, "htmlFor matches control id")
  })

  await test("aria-describedby covers description (no error yet)", async () => {
    const input = page.locator('[data-pg="form-username"]')
    const describedBy = await input.getAttribute("aria-describedby")

    eq(!!describedBy, true, "aria-describedby is set")
    // Should reference the description element
    const descId = describedBy.split(" ")[0]
    const descEl = page.locator(`[id="${descId}"]`)
    const descText = await descEl.textContent()
    eq(descText.includes("public display name"), true, "description text found")
  })

  await test("aria-invalid not set before validation", async () => {
    const input = page.locator('[data-pg="form-username"]')
    const ariaInvalid = await input.getAttribute("aria-invalid")
    eq(ariaInvalid, null, "aria-invalid not set when no error")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  2. Validation failure — message announced, aria-invalid set      */
  /* ────────────────────────────────────────────────────────────────── */

  await test("submit triggers validation, FormMessage appears with role=alert", async () => {
    // Submit empty form to trigger validation errors
    await page.locator('[data-pg="form-engine-submit"]').click()
    await page.waitForTimeout(100)

    const form = page.locator('[data-pg="form-engine"]')
    // Find error messages
    const messages = form.locator('[role="alert"]')
    const count = await messages.count()
    eq(count >= 1, true, "at least one alert message appeared")

    // Check first message content
    const text = await messages.first().textContent()
    eq(text.length > 0, true, "error message has text content")
  })

  await test("aria-describedby includes message id when errored", async () => {
    const input = page.locator('[data-pg="form-username"]')
    const describedBy = await input.getAttribute("aria-describedby")
    const ids = describedBy ? describedBy.split(" ") : []

    eq(ids.length >= 2, true, "aria-describedby has description + message ids")

    // Second id should be the message element
    const msgEl = page.locator(`[id="${ids[1]}"]`)
    const role = await msgEl.getAttribute("role")
    eq(role, "alert", "message element has role=alert")
  })

  await test("aria-invalid set on errored field", async () => {
    const input = page.locator('[data-pg="form-username"]')
    const ariaInvalid = await input.getAttribute("aria-invalid")
    eq(ariaInvalid, "true", "aria-invalid is true on errored field")
  })

  await test("FormLabel gets error styling", async () => {
    const form = page.locator('[data-pg="form-engine"]')
    const label = form.locator("label").first()
    const dataError = await label.getAttribute("data-error")
    eq(dataError, "", "data-error attribute set on label")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  3. Controller-wired Select submits its value                     */
  /* ────────────────────────────────────────────────────────────────── */

  await test("Controller-wired Select submits its value", async () => {
    // Fill username (>= 2 chars)
    const usernameInput = page.locator('[data-pg="form-username"]')
    await usernameInput.fill("testuser")

    // Fill email
    const emailInput = page.locator('[data-pg="form-email"]')
    await emailInput.fill("test@example.com")

    // Open Select and pick a role
    await page.locator('[data-pg="form-role-trigger"]').click()
    await page.waitForTimeout(100)
    // Click "Editor" option
    await page.locator('[role="option"]', { hasText: "Editor" }).click()
    await page.waitForTimeout(100)

    // Submit
    await page.locator('[data-pg="form-engine-submit"]').click()
    await page.waitForTimeout(200)

    // Check the result output
    const result = page.locator('[data-pg="form-engine-result"]')
    await result.waitFor({ state: "visible", timeout: 2000 })
    const text = await result.textContent()
    const parsed = JSON.parse(text)
    eq(parsed.role, "editor", "Select value submitted correctly")
    eq(parsed.username, "testuser", "username submitted")
    eq(parsed.email, "test@example.com", "email submitted")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  4. Engine-agnostic proof — hand-rolled RHF-shaped context        */
  /* ────────────────────────────────────────────────────────────────── */

  await test("engine-agnostic: ARIA wiring works with hand-rolled context", async () => {
    const form = page.locator('[data-pg="form-agnostic"]')
    const label = page.locator('[data-pg="form-agnostic-label"]')
    const input = page.locator('[data-pg="form-agnostic-input"]')
    const desc = page.locator('[data-pg="form-agnostic-desc"]')

    // Check id wiring
    const htmlFor = await label.getAttribute("for")
    const inputId = await input.getAttribute("id")
    eq(htmlFor, inputId, "label htmlFor matches input id in agnostic context")

    // Check description is linked
    const describedBy = await input.getAttribute("aria-describedby")
    eq(!!describedBy, true, "aria-describedby is set")
    const descId = await desc.getAttribute("id")
    eq(describedBy.includes(descId), true, "description id in aria-describedby")

    // No error initially
    const ariaInvalid = await input.getAttribute("aria-invalid")
    eq(ariaInvalid, null, "not invalid initially")
    const msgExists = await page.locator('[data-pg="form-agnostic-msg"]').count()
    eq(msgExists, 0, "no message element when no error")
  })

  await test("engine-agnostic: injected error shows FormMessage", async () => {
    // Click "Inject error" button
    await page.locator('[data-pg="form-agnostic-trigger-error"]').click()
    await page.waitForTimeout(100)

    const input = page.locator('[data-pg="form-agnostic-input"]')

    // aria-invalid should now be set
    const ariaInvalid = await input.getAttribute("aria-invalid")
    eq(ariaInvalid, "true", "aria-invalid set after error injection")

    // FormMessage should appear
    const msg = page.locator('[data-pg="form-agnostic-msg"]')
    await msg.waitFor({ state: "visible", timeout: 1000 })
    const text = await msg.textContent()
    eq(text, "Injected error", "error message from hand-rolled context")

    const role = await msg.getAttribute("role")
    eq(role, "alert", "message is a live region")

    // aria-describedby now includes message id
    const describedBy = await input.getAttribute("aria-describedby")
    const msgId = await msg.getAttribute("id")
    eq(describedBy.includes(msgId), true, "message id added to aria-describedby")
  })

  await test("engine-agnostic: clearing error removes FormMessage", async () => {
    await page.locator('[data-pg="form-agnostic-clear"]').click()
    await page.waitForTimeout(100)

    const input = page.locator('[data-pg="form-agnostic-input"]')
    const ariaInvalid = await input.getAttribute("aria-invalid")
    eq(ariaInvalid, null, "aria-invalid cleared")

    const msgCount = await page.locator('[data-pg="form-agnostic-msg"]').count()
    eq(msgCount, 0, "message element removed when error cleared")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  5. useFormStatus pending state (Actions path)                    */
  /* ────────────────────────────────────────────────────────────────── */

  await test("FormSubmit shows pending state during action", async () => {
    const submitBtn = page.locator('[data-pg="form-action-submit"]')
    const initialText = await submitBtn.textContent()
    eq(initialText.trim(), "Send message", "initial button text")

    // Submit the actions-path form (empty — will trigger validation in action)
    await submitBtn.click()

    // Button should become pending (disabled + pending text)
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-pg="form-action-submit"]')
      return btn?.disabled === true
    }, { timeout: 2000 })

    const pendingText = await submitBtn.textContent()
    eq(pendingText.trim(), "Sending...", "pending content shown")

    // Wait for action to complete (1.5s delay in the action)
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-pg="form-action-submit"]')
      return btn?.disabled === false
    }, { timeout: 5000 })

    const afterText = await submitBtn.textContent()
    eq(afterText.trim(), "Send message", "text restored after action completes")
  })

  await test("Actions path shows errors returned by action", async () => {
    // The previous submission was empty, so errors should appear
    const form = page.locator('[data-pg="form-actions"]')
    const messages = form.locator('[role="alert"]')
    const count = await messages.count()
    eq(count >= 1, true, "error messages from action displayed")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  6. Portalled FormSubmit — useFormStatus boundary                 */
  /* ────────────────────────────────────────────────────────────────── */

  await test("portalled FormSubmit does not read pending state", async () => {
    const innerBtn = page.locator('[data-pg="form-portal-inner"]')
    const outerBtn = page.locator('[data-pg="form-portal-outer"]')

    // Both should be visible and enabled initially
    eq(await innerBtn.isDisabled(), false, "inner button enabled initially")
    eq(await outerBtn.isDisabled(), false, "outer button enabled initially")

    const outerText = await outerBtn.textContent()
    eq(outerText.trim(), "Submit (portalled)", "outer shows normal text")

    // Submit via the inner button
    await innerBtn.click()

    // Inner should go pending
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-pg="form-portal-inner"]')
      return btn?.disabled === true
    }, { timeout: 2000 })

    const innerPendingText = await innerBtn.textContent()
    eq(innerPendingText.trim(), "Submitting...", "inner shows pending text")

    // Outer (portalled) should NOT be pending
    eq(await outerBtn.isDisabled(), false, "outer button still enabled")
    const outerTextDuring = await outerBtn.textContent()
    eq(
      outerTextDuring.trim(),
      "Submit (portalled)",
      "outer button text unchanged during submission"
    )

    // Wait for action to complete
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-pg="form-portal-inner"]')
      return btn?.disabled === false
    }, { timeout: 5000 })
  })

  await test("FormControl props forward through Select to the trigger", async () => {
    // FormControl clones id/aria-describedby onto <Select>, which renders no
    // DOM node; Select forwards leftovers to the trigger. They used to vanish.
    await page.goto(`${baseUrl}/#form`)
    const trigger = page.locator('[data-pg="form-role-trigger"]')
    const id = await trigger.getAttribute("id")
    if (!id) throw new Error("trigger has no id — Select dropped the cloned FormControl props")
    eq(await page.locator(`label[for="${id}"]`).count(), 1, "FormLabel htmlFor resolves to the trigger")
    const describedBy = await trigger.getAttribute("aria-describedby")
    if (!describedBy) throw new Error("trigger has no aria-describedby")
    let found = false
    for (const refId of describedBy.split(/\s+/)) {
      const text = await page.locator(`[id="${refId}"]`).textContent().catch(() => "")
      if (text?.includes("Controls what the user can access")) found = true
    }
    eq(found, true, "aria-describedby resolves to the field description")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  FormItem grouped — a group control takes no `<label for>`         */
  /* ────────────────────────────────────────────────────────────────── */

  await test("grouped FormItem names its control without htmlFor", async () => {
    const label = page.locator('[data-pg="form-grouped-label"]')
    const group = page.locator('[data-pg="form-grouped-control"]')

    eq(await label.getAttribute("for"), null, "label emits no for attribute")

    const labelledBy = await group.getAttribute("aria-labelledby")
    eq(
      labelledBy,
      await label.getAttribute("id"),
      "aria-labelledby points at the label"
    )
    eq(
      await page.locator(`[id="${labelledBy}"]`).textContent(),
      "Tier",
      "and it resolves to the label text"
    )
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  Default and schema demos                                          */
  /* ────────────────────────────────────────────────────────────────── */

  await test("the Default demo reports an empty email and accepts a filled one", async () => {
    const form = page.locator('[data-pg="form-default"]')
    await form.getByRole("button", { name: "Save" }).click()
    eq(await form.getByRole("alert").textContent(), "Enter your email")
    await form.getByLabel("Email").fill("you@example.com")
    await form.getByRole("button", { name: "Save" }).click()
    await form.getByRole("alert").waitFor({ state: "detached" })
  })

  await test("the Schema Validation demo shows each field's schema message", async () => {
    const form = page.locator('[data-pg="form-schema"]')
    await form.getByLabel("Username").fill("a")
    await form.getByLabel("Email").fill("nope")
    await form.getByRole("button", { name: "Save" }).click()
    await form.getByRole("alert").first().waitFor()
    eq((await form.getByRole("alert").allTextContents()).join(), "At least 2 characters,Enter a valid email")
    await form.getByLabel("Username").fill("casey")
    await form.getByLabel("Email").fill("casey@example.com")
    await form.getByRole("button", { name: "Save" }).click()
    await form.getByRole("alert").first().waitFor({ state: "detached" })
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  A caller's id and aria-describedby                               */
  /* ────────────────────────────────────────────────────────────────── */

  const mount = mounter({ page, repoRoot })

  await test("a caller's id and aria-describedby leave the control wired, through `as` and as a child", async () => {
    await mount(["ui/form/form.jsx", "ui/input/input.jsx"], ({ h, kit }) => () => {
      const field = (name, control) =>
        h(kit.FormField, { name }, h(kit.FormItem, null,
          h(kit.FormLabel, null, name),
          control,
          h(kit.FormDescription, null, `${name} help`),
          h(kit.FormMessage)))
      const errors = { as: { message: "as error" }, child: { message: "child error" } }
      return h(kit.Form, { form: { formState: { errors } } },
        h("p", { id: "hint" }, "Hint"),
        h("p", { id: "outer" }, "Outer"),
        field("as", h(kit.FormControl, { as: kit.Input, id: "x-as", "aria-describedby": "hint" })),
        field("child", h(kit.FormControl, { "aria-describedby": "outer" }, h(kit.Input, { id: "x-child", "aria-describedby": "hint" }))),
        field("wrap", h(kit.FormControl, { id: "x-wrap", "aria-describedby": "hint" }, h(kit.Input))),
        field("valid", h(kit.FormControl, { as: kit.Input, id: "x-valid", "aria-describedby": "hint" })))
    }, async ({ at }) => {
      const described = {
        as: "Hint | as help | as error",
        child: "Outer | Hint | child help | child error",
        wrap: "Hint | wrap help",
        valid: "Hint | valid help",
      }
      for (const [i, name] of Object.keys(described).entries()) {
        const input = at("input").nth(i)
        eq(await input.evaluate((el, id) => document.getElementById(id) === el, `x-${name}`), true, `${name}: the caller's id finds the control`)
        eq(await input.evaluate((el) => el.labels.length), 1, `${name}: one label names the control`)
        await at("label").nth(i).click()
        eq(await input.evaluate((el) => el === document.activeElement), true, `${name}: a click on the label focuses it`)
        eq(
          await input.evaluate((el) =>
            el.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id)?.textContent).join(" | ")
          ),
          described[name],
          `${name}: the caller's ids, the description's, then an error's`
        )
      }
    })
  })

  await test("a FormControl's id that changes or goes away keeps the label wired", async () => {
    await mount(["ui/form/form.jsx", "ui/input/input.jsx"], ({ React, h, kit, probe }) => () => {
      const [id, setId] = React.useState("one")
      probe.setId = setId
      const field = (name, control) =>
        h(kit.FormField, { key: name, name }, h(kit.FormItem, null, h(kit.FormLabel, null, name), control))
      return [
        field("as", h(kit.FormControl, { as: kit.Input, id: id && `as-${id}` })),
        field("child", h(kit.FormControl, null, h(kit.Input, { id: id && `child-${id}` }))),
      ]
    }, async ({ at }) => {
      const wired = () =>
        at("input").evaluateAll((inputs) =>
          inputs.map((el) => `${/-form-item$/.test(el.id) ? "generated" : el.id} ${[...el.labels].map((label) => label.textContent)}`).join()
        )
      const setId = (id) => page.evaluate(async (id) => {
        window.__probe.setId(id)
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }, id)
      eq(await wired(), "as-one as,child-one child")
      await setId("two")
      eq(await wired(), "as-two as,child-two child")
      await setId(undefined)
      eq(await wired(), "generated as,generated child")
      await setId("three")
      eq(await wired(), "as-three as,child-three child")
    })
  })

  await test("a second control in a FormItem leaves the label on the first", async () => {
    await mount(["ui/form/form.jsx"], ({ React, h, kit, probe }) => () => {
      const [first, setFirst] = React.useState("first")
      probe.setFirst = setFirst
      const item = (name, id) =>
        h(kit.FormField, { key: name, name }, h(kit.FormItem, null,
          h(kit.FormLabel, null, name),
          h(kit.FormControl, { as: "input", id }),
          h(kit.FormControl, { as: "input", id: `${name}-second`, "aria-label": "Extension" })))
      return [item("generated"), item("given", first)]
    }, async ({ at }) => {
      const labels = () => at("input").evaluateAll((inputs) => inputs.map((el) => el.labels.length).join())
      eq(await labels(), "1,0,1,0")
      await page.evaluate(async () => {
        window.__probe.setFirst("renamed")
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      })
      eq(await at("#renamed").count(), 1, "precondition: the first control took its new id")
      eq(await labels(), "1,0,1,0")
    })
  })

  await test("the label goes to the first control in the item, whichever has an id and whenever it mounts", async () => {
    await mount(["ui/form/form.jsx"], ({ React, h, kit, probe }) => () => {
      const [state, setState] = React.useState({ shown: true })
      probe.setState = setState
      const control = (key, id) => h(kit.FormControl, { key }, h("input", { id, "data-key": key }))
      const item = (name, second) => {
        const phone = state.shown && control("phone", `${name}-phone`)
        return h(kit.FormField, { key: name, name }, h(kit.FormItem, null,
          h(kit.FormLabel, null, name),
          state.swapped ? [second, phone] : [phone, second]))
      }
      return [item("bare", control("ext")), item("given", control("ext", "own-ext"))]
    }, async ({ at }) => {
      const labeled = async (state) => {
        await page.evaluate(async (state) => {
          window.__probe.setState(state)
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }, state)
        return at("input").evaluateAll((inputs) => inputs.map((el) => `${el.dataset.key} ${el.labels.length}`).join())
      }
      eq(await labeled({ shown: true }), "phone 1,ext 0,phone 1,ext 0")
      eq(await labeled({ shown: false }), "ext 1,ext 1")
      eq(await labeled({ shown: true }), "phone 1,ext 0,phone 1,ext 0", "a first control that mounts late takes the label")
      eq(await labeled({ shown: true, swapped: true }), "ext 1,phone 0,ext 1,phone 0", "so does one moved ahead")
    })
  })

  await test("the label names the first of two controls in a shadow root", async () => {
    const labels = await page.evaluate(async (formUrl) => {
      const pick = (module) => (module.createElement || module.createRoot ? module : module.default)
      const { createElement: h } = pick(await import("/@id/react"))
      const { createRoot } = pick(await import("/@id/react-dom/client"))
      const kit = await import(formUrl)
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const host = document.body.appendChild(document.createElement("div"))
      const container = host.attachShadow({ mode: "open" }).appendChild(document.createElement("div"))
      const root = createRoot(container)
      root.render(
        h(kit.FormField, { name: "range" }, h(kit.FormItem, null,
          h(kit.FormLabel, null, "Dates"),
          h(kit.FormControl, null, h("input", { id: "own-from" })),
          h(kit.FormControl, null, h("input", { id: "own-to" })))))
      while (!container.querySelector("input")) await frame()
      await frame()
      await frame()
      const counts = [...container.querySelectorAll("input")].map((el) => el.labels.length).join()
      root.unmount()
      host.remove()
      return counts
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/form/form.jsx`)
    eq(labels, "1,0")
  })

  await test("a FormControl outside a FormItem keeps the caller's id and aria-describedby", async () => {
    await mount(["ui/form/form.jsx", "ui/input/input.jsx"], ({ h, kit }) => () => {
      const own = (id) => ({ id, "aria-describedby": "hint" })
      return h(kit.FormField, { name: "bare" },
        h(kit.FormControl, { as: kit.Input, ...own("x-as") }),
        h(kit.FormControl, null, h(kit.Input, own("x-child"))))
    }, async ({ at }) => {
      eq(
        await at("input").evaluateAll((inputs) => inputs.map((el) => `${el.id} ${el.getAttribute("aria-describedby")}`).join()),
        "x-as hint,x-child hint"
      )
    })
  })
}

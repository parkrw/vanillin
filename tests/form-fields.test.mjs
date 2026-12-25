import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

/**
 * Reduce a control's ARIA wiring to a shape that is comparable across
 * fields: every id is replaced by its role in the field, so a bound field
 * and a hand-wired one only match when they are wired the same way.
 */
async function wiring(page, pgName) {
  const control = page.locator(`[data-pg="${pgName}"]`)
  const id = await control.getAttribute("id")
  const describedBy = await control.getAttribute("aria-describedby")
  const invalid = await control.getAttribute("aria-invalid")

  const item = id?.replace(/-form-item$/, "")
  const label = page.locator(`label[for="${id}"]`)

  return {
    idSuffix: id?.slice(item?.length ?? 0),
    describedBy: (describedBy || "")
      .split(" ")
      .filter(Boolean)
      .map((token) => token.slice(item?.length ?? 0))
      .join(" "),
    invalid,
    labelCount: await label.count(),
    labelText: (await label.count()) ? await label.textContent() : null,
  }
}

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#form-fields`)
  await page.waitForSelector('[data-pg="ff-bound"]')

  /* ────────────────────────────────────────────────────────────────── */
  /*  1. A bound field renders the full ui/form stack                  */
  /* ────────────────────────────────────────────────────────────────── */

  await test("TextField renders label, control and description, wired", async () => {
    const w = await wiring(page, "ff-username")

    eq(w.idSuffix, "-form-item", "control id is the FormItem id")
    eq(w.labelCount, 1, "label points at the control")
    eq(w.labelText, "Username", "label text")
    eq(
      w.describedBy,
      "-form-item-description",
      "aria-describedby is the description only"
    )
    eq(w.invalid, null, "aria-invalid unset before validation")
  })

  await test("TextareaField renders a textarea, not an input", async () => {
    const tag = await page
      .locator('[data-pg="ff-bio"]')
      .evaluate((el) => el.tagName)
    eq(tag, "TEXTAREA", "TextareaField renders a textarea")
  })

  await test("Controller-path fields are wired like the register ones", async () => {
    for (const pg of ["ff-role", "ff-plan", "ff-marketing", "ff-notifications"]) {
      const w = await wiring(page, pg)
      eq(w.idSuffix, "-form-item", `${pg}: control id is the FormItem id`)
      eq(w.invalid, null, `${pg}: aria-invalid unset`)
    }

    const group = page.locator('[data-pg="ff-plan"]')
    const labelledBy = await group.getAttribute("aria-labelledby")
    const labelText = await page
      .locator(`[id="${labelledBy}"]`)
      .textContent()
    eq(labelText, "Plan", "the radiogroup names itself via aria-labelledby")
  })

  await test("no label points `for` at a radiogroup", async () => {
    // `<label for>` cannot bind to <div role="radiogroup">, so the grouped
    // field must not emit one — its name comes from aria-labelledby instead.
    const groupId = await page.locator('[data-pg="ff-plan"]').getAttribute("id")
    eq(
      await page.locator(`label[for="${groupId}"]`).count(),
      0,
      "radiogroup has no label[for] aimed at it"
    )

    const textId = await page
      .locator('[data-pg="ff-username"]')
      .getAttribute("id")
    eq(
      await page.locator(`label[for="${textId}"]`).count(),
      1,
      "a labelable control still gets label[for]"
    )
  })

  await test("typing in a bound field updates form state", async () => {
    await page.locator('[data-pg="ff-username"]').fill("caseynolan")
    await page.locator('[data-pg="ff-bio"]').fill("Builds things.")
    await page.locator('[data-pg="ff-role"]').click()
    await page.locator('[role="option"]', { hasText: "Admin" }).first().click()
    await page.locator('[data-pg="ff-submit"]').click()
    await page.waitForSelector('[data-pg="ff-result"]')

    const data = JSON.parse(
      await page.locator('[data-pg="ff-result"]').textContent()
    )
    eq(data.username, "caseynolan", "username round-tripped")
    eq(data.bio, "Builds things.", "bio round-tripped")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  2. Controller-path fields round-trip through handleSubmit        */
  /* ────────────────────────────────────────────────────────────────── */

  await test("select, radio, checkbox and switch round-trip their values", async () => {
    await page.locator('[data-pg="ff-role"]').click()
    await page.locator('[role="option"]', { hasText: "Editor" }).first().click()
    await page.locator('[data-pg="ff-plan"] [role="radio"]').nth(1).click()
    await page.locator('[data-pg="ff-marketing"]').click()
    await page.locator('[data-pg="ff-notifications"]').click()

    await page.locator('[data-pg="ff-submit"]').click()
    await page.waitForFunction(
      () =>
        JSON.parse(
          document.querySelector('[data-pg="ff-result"]')?.textContent || "{}"
        ).role === "editor"
    )

    const data = JSON.parse(
      await page.locator('[data-pg="ff-result"]').textContent()
    )
    eq(data.role, "editor", "select value")
    eq(data.plan, "pro", "radio value")
    eq(data.marketing, true, "checkbox value")
    eq(data.notifications, false, "switch value")
  })

  await test("a resolver error reaches a Controller-path field", async () => {
    await page.locator('[data-pg="ff-reset"]').click()
    await page.locator('[data-pg="ff-submit"]').click()
    await page.waitForSelector('[data-pg="ff-role"][aria-invalid="true"]')

    const w = await wiring(page, "ff-role")
    eq(
      w.describedBy,
      "-form-item-description -form-item-message",
      "message id joins aria-describedby"
    )

    const id = await page.locator('[data-pg="ff-role"]').getAttribute("id")
    const message = await page
      .locator(`[id="${id}-message"]`)
      .textContent()
    eq(message, "Pick a role", "the schema message rendered itself")
  })

  await test("picking a role clears its error at once when the trigger never took focus", async () => {
    // Safari does not focus a clicked button, so the trigger never blurs and
    // onTouched has no touch to revalidate the pick on. element.click() opens
    // it the same way in Chrome.
    const role = page.locator('[data-pg="ff-role"]')
    await page.locator('[data-pg="ff-reset"]').click()
    await page.locator('[data-pg="ff-username"]').fill("caseynolan")
    await page.locator('[data-pg="ff-bio"]').fill("Builds things.")
    await page.evaluate(() => document.activeElement?.blur())
    await page.waitForSelector('[data-pg="ff-role"][aria-invalid="true"]')

    await role.evaluate((trigger) => {
      window.__roleTriggerFocused = false
      trigger.addEventListener("focus", () => { window.__roleTriggerFocused = true }, { once: true })
      trigger.click()
    })
    await page.waitForSelector('[role="option"]:focus')
    eq(await page.evaluate(() => window.__roleTriggerFocused), false, "precondition: the trigger never took focus")

    await page.locator('[role="option"]', { hasText: "Admin" }).first().click()
    await page.waitForFunction(
      () => document.querySelector('[data-pg="ff-role"]').getAttribute("aria-invalid") === null,
      null,
      { timeout: 2000 }
    )
    const after = await role.evaluate((trigger) => ({
      focused: document.activeElement === trigger,
      message: document.getElementById(`${trigger.id}-message`)?.textContent ?? null,
    }))
    eq(after.focused, true, "the trigger still holds focus: no blur did this")
    eq(after.message, null, "the Pick a role message is gone")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  3. The escape hatch binds a control the layer has never heard of */
  /* ────────────────────────────────────────────────────────────────── */

  await test("FormFieldBinding binds an arbitrary control", async () => {
    const w = await wiring(page, "ff-budget")
    eq(w.idSuffix, "-form-item", "control id is the FormItem id")
    eq(w.labelCount, 0, "a grouped field's label has no for: a thumb is not labelable")

    await page.locator('[data-pg="ff-budget"] [role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await page.locator('[data-pg="ff-hatch-submit"]').click()
    await page.waitForSelector('[data-pg="ff-hatch-result"]')

    const data = JSON.parse(
      await page.locator('[data-pg="ff-hatch-result"]').textContent()
    )
    eq(data.budget, 41, "the adapted value round-tripped as a number")
  })

  await test("a slider field names and describes its thumb from the label and description", async () => {
    const thumb = page.getByRole("slider", { name: "Budget" })
    eq(await thumb.count(), 1, "the thumb takes the field label as its name")
    const description = await thumb.evaluate((el) =>
      el.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).textContent).join(" ")
    )
    eq(description, "Anything from 10 to 100.", "the thumb is described by the field description")
    eq(await thumb.getAttribute("aria-invalid"), null, "aria-invalid unset while valid")
  })

  await test("an invalid slider field marks its thumb invalid and describes it with the error", async () => {
    const thumb = page.getByRole("slider", { name: "Budget" })
    await thumb.focus()
    await page.keyboard.press("Home")
    eq(await thumb.getAttribute("aria-valuenow"), "0", "precondition: the budget is below the minimum")
    await page.locator('[data-pg="ff-hatch-submit"]').click()
    await page.waitForSelector('[data-pg="ff-budget"] [role="slider"][aria-invalid="true"]')

    const described = await thumb.evaluate((el) =>
      el.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).textContent).join(" | ")
    )
    eq(described, "Anything from 10 to 100. | Set a budget of at least 10.", "the error joins the thumb's description")

    await thumb.focus()
    await page.keyboard.press("End")
    await page.waitForSelector('[data-pg="ff-budget"] [role="slider"]:not([aria-invalid])')
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  4. Bound and hand-wired produce the same attributes              */
  /* ────────────────────────────────────────────────────────────────── */

  await test("bound field matches the hand-wired one (no error)", async () => {
    const bound = await wiring(page, "ff-parity-bound")
    const hand = await wiring(page, "ff-parity-hand")
    eq(JSON.stringify(bound), JSON.stringify(hand), "identical wiring")
  })

  await test("bound field matches the hand-wired one (errored)", async () => {
    await page.locator('[data-pg="ff-parity-submit"]').click()
    await page.waitForSelector('[data-pg="ff-parity"] [role="alert"]')

    const bound = await wiring(page, "ff-parity-bound")
    const hand = await wiring(page, "ff-parity-hand")

    eq(bound.invalid, "true", "aria-invalid set on the bound field")
    eq(
      bound.describedBy,
      "-form-item-description -form-item-message",
      "message id joins aria-describedby"
    )
    eq(JSON.stringify(bound), JSON.stringify(hand), "identical wiring")
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  5. schemaResolver errors surface without the caller writing one  */
  /* ────────────────────────────────────────────────────────────────── */

  await test("a schemaResolver error renders itself in a bound field", async () => {
    await page.locator('[data-pg="ff-reset"]').click()
    await page.locator('[data-pg="ff-submit"]').click()
    await page.waitForSelector('[data-pg="ff-username"][aria-invalid="true"]')

    // The page's JSX for this field is a single <TextField />: no FormMessage,
    // no error prop, no message text. Everything below comes from the schema.
    const item = page.locator('[data-pg="ff-username"]').locator("xpath=..")
    const alerts = item.locator('[role="alert"]')
    eq(await alerts.count(), 1, "exactly one message, inside the field")
    eq(
      await alerts.textContent(),
      "Username must be at least 2 characters",
      "the schema's own message"
    )

    const id = await page.locator('[data-pg="ff-username"]').getAttribute("id")
    eq(
      await alerts.getAttribute("id"),
      `${id}-message`,
      "the message is the one aria-describedby points at"
    )
  })

  await test("the message clears itself when the value becomes valid", async () => {
    await page.locator('[data-pg="ff-username"]').fill("caseynolan")
    await page.waitForSelector('[data-pg="ff-username"][aria-invalid="true"]', {
      state: "detached",
    })

    const item = page.locator('[data-pg="ff-username"]').locator("xpath=..")
    eq(await item.locator('[role="alert"]').count(), 0, "message is gone")
    eq(
      (await wiring(page, "ff-username")).describedBy,
      "-form-item-description",
      "message id left aria-describedby"
    )
  })

  /* ────────────────────────────────────────────────────────────────── */
  /*  The other binding path: FormProvider, no `control` prop          */
  /* ────────────────────────────────────────────────────────────────── */

  await test("a field with no control prop binds through FormProvider", async () => {
    const field = page.locator('[data-pg="ff-provider-nickname"]')
    eq(await field.count(), 1, "field rendered")
    eq(
      (await wiring(page, "ff-provider-nickname")).labelText,
      "Nickname",
      "wired to its label like the control-prop path"
    )

    await field.fill("case")
    await page.locator('[data-pg="ff-provider-submit"]').click()
    await page.waitForSelector('[data-pg="ff-provider-result"]')
    eq(
      JSON.parse(
        await page.locator('[data-pg="ff-provider-result"]').textContent()
      ).nickname,
      "case",
      "the value reached the provider's form"
    )
  })

  await test("provider-bound field still validates", async () => {
    await page.locator('[data-pg="ff-provider-nickname"]').fill("")
    await page.locator('[data-pg="ff-provider-submit"]').click()
    await page.waitForSelector(
      '[data-pg="ff-provider-nickname"][aria-invalid="true"]'
    )
    const item = page
      .locator('[data-pg="ff-provider-nickname"]')
      .locator("xpath=..")
    eq(
      await item.locator('[role="alert"]').textContent(),
      "Nickname is required",
      "the rule ran on the provider path"
    )
  })

  await openRoute(page, baseUrl, "form-fields")
  const mount = mounter({ page, repoRoot })

  await test("a caller's handlers and ref join the binding instead of replacing it", async () => {
    await mount(["ui/form-fields/form-fields.jsx", "lib/use-form.js"], ({ React, h, kit, log, probe }) => () => {
      const form = kit.useForm({ defaultValues: { name: "", agree: false, live: false, plan: "a", size: "s" } })
      probe.control = form.control
      probe.nameRef = React.useRef(null)
      const items = (...values) => values.map((value) => ({ value, label: value.toUpperCase() }))
      const say = (tag) => (value) => log.push([tag, value])
      const control = form.control
      return h("form", null,
        h(kit.TextField, { control, name: "name", label: "Name", ref: probe.nameRef, onChange: (event) => log.push(["name", event.target.value]), onBlur: () => log.push(["blur"]) }),
        h(kit.CheckboxField, { control, name: "agree", label: "Agree", onCheckedChange: say("agree") }),
        h(kit.SwitchField, { control, name: "live", label: "Live", onCheckedChange: say("live"), onBlur: () => log.push(["blur"]) }),
        h(kit.SelectField, { control, name: "plan", label: "Plan", items: items("a", "b"), onValueChange: say("plan") }),
        h(kit.RadioGroupField, { control, name: "size", label: "Size", items: items("s", "m"), onValueChange: say("size") }))
    }, async ({ at, log }) => {
      await at("input").first().fill("Al")
      await at("[role=checkbox]").click()
      // Safari does not focus a clicked button, so the blur needs a focus.
      await at("[role=switch]").focus()
      await page.keyboard.press("Space")
      await at("[role=combobox]").focus()
      await page.keyboard.press("b")
      await at("[role=radio]").nth(1).click()
      const state = await page.evaluate(() => ({
        values: JSON.stringify(window.__probe.control._values),
        touched: Object.keys(window.__probe.control._formState.touchedFields).sort().join(),
        ref: window.__probe.nameRef.current?.tagName,
      }))
      eq(state.values, '{"name":"Al","agree":true,"live":true,"plan":"b","size":"m"}', "the form took every value")
      eq(state.touched.includes("name") && state.touched.includes("live"), true, `blur still touches: ${state.touched}`)
      eq(state.ref, "INPUT", "the caller's ref holds the input")
      const heard = JSON.parse(await log())
      for (const entry of [["name", "Al"], ["agree", true], ["live", true], ["plan", "b"], ["size", "m"], ["blur"]])
        eq(heard.some((call) => JSON.stringify(call) === JSON.stringify(entry)), true, `the caller heard ${JSON.stringify(entry)}`)
    })
  })

  await test("a caller that prevents the default keeps the binding's blur from running", async () => {
    await mount(["ui/form-fields/form-fields.jsx", "lib/use-form.js"], ({ h, kit, probe }) => () => {
      const form = kit.useForm({ defaultValues: { name: "", live: false } })
      probe.control = form.control
      const onBlur = (event) => event.preventDefault()
      return h("form", null,
        h(kit.TextField, { control: form.control, name: "name", label: "Name", onBlur }),
        h(kit.SwitchField, { control: form.control, name: "live", label: "Live", onBlur }))
    }, async ({ at }) => {
      for (const field of ["input", "[role=switch]"]) {
        await at(field).first().focus()
        await at(field).first().blur()
      }
      eq(await page.evaluate(() => JSON.stringify(window.__probe.control._formState.touchedFields)), "{}")
    })
  })

  await test("bound controls add nothing of their own to the form's data", async () => {
    await mount(["ui/form-fields/form-fields.jsx", "lib/use-form.js"], ({ h, kit }) => () => {
      const { control } = kit.useForm({ defaultValues: { name: "Al", agree: true, live: true, size: "s" } })
      return h("form", null,
        h(kit.TextField, { control, name: "name", label: "Name" }),
        h(kit.CheckboxField, { control, name: "agree", label: "Agree" }),
        h(kit.SwitchField, { control, name: "live", label: "Live" }),
        h(kit.RadioGroupField, { control, name: "size", label: "Size", items: [{ value: "s", label: "S" }] }))
    }, async ({ at }) => {
      eq(await at('[data-state="checked"]').count(), 3, "precondition: all three hold a value")
      eq(await at("form").evaluate((form) => JSON.stringify([...new FormData(form)])), '[["name","Al"]]')
    })
  })

  const FORM_MODULES = ["ui/form-fields/form-fields.jsx", "ui/form/form.jsx", "lib/use-form.js"]
  const callerIds = ({ h, kit }) => () => {
    const { control } = kit.useForm({ defaultValues: { text: "", area: "", pick: "", check: false, flip: false, radio: "a" } })
    const errors = {}
    const field = (Field, name, props) => {
      errors[name] = { message: `${name} error` }
      return h(Field, { key: name, control, name, label: name, description: `${name} help`, id: `mine-${name}`, "aria-describedby": "hint", ...props })
    }
    const items = [{ value: "a", label: "A" }, { value: "b", label: "B" }]
    const fields = [
      field(kit.TextField, "text"),
      field(kit.TextareaField, "area"),
      field(kit.CheckboxField, "check"),
      field(kit.SwitchField, "flip"),
      field(kit.SelectField, "pick", { items }),
      field(kit.RadioGroupField, "radio", { items }),
    ]
    // The probe is fixed to the viewport, so fields below its edge need a scroller to be clicked.
    const style = { maxHeight: "90vh", overflow: "auto" }
    return h(kit.Form, { form: { formState: { errors } }, style }, h("p", { id: "hint" }, "Hint"), fields)
  }

  await test("a caller's id leaves each bound field's label working", async () => {
    await mount(FORM_MODULES, callerIds, async ({ at }) => {
      const cases = [
        ["text", "input[name=text]", ":focus"],
        ["area", "textarea", ":focus"],
        ["check", "[role=checkbox]", "[aria-checked=true]"],
        ["flip", "[role=switch]", "[aria-checked=true]"],
        ["pick", "[role=combobox]", "[aria-expanded=true]"],
      ]
      for (const [i, [name, control, worked]] of cases.entries()) {
        eq(await at(control).evaluate((el, id) => document.getElementById(id) === el, `mine-${name}`), true, `${name}: the caller's id finds the control`)
        eq(await at(control).evaluate((el) => el.labels.length), 1, `${name}: one label names the control`)
        eq(await at(control + worked).count(), 0, `${name}: precondition: not focused, checked or open yet`)
        await at(".form-label").nth(i).click()
        await at(control + worked).waitFor({ timeout: 2000 })
      }
    })
  })

  await test("a caller's id on a RadioGroupField leaves the group and its options named", async () => {
    await mount(FORM_MODULES, callerIds, async ({ at }) => {
      const group = at("[role=radiogroup]")
      eq(await group.evaluate((el) => document.getElementById(el.getAttribute("aria-labelledby")).textContent), "radio")
      eq(await group.getAttribute("id"), "mine-radio", "the caller's id is the group's")
      eq(await at(".form-label").last().getAttribute("for"), null, "the group's label has no for")
      await at(".form-field-option label").last().click()
      await at(".form-field-option:last-child [role=radio][aria-checked=true]").waitFor({ timeout: 2000 })
    })
  })

  await test("a RadioGroupField's id leaves another control's id and label alone", async () => {
    await mount(FORM_MODULES, ({ h, kit }) => () => {
      const { control } = kit.useForm({ defaultValues: { contact: "phone" } })
      const items = [{ value: "email", label: "Email" }, { value: "phone", label: "Phone" }]
      return h(kit.Form, null,
        h(kit.RadioGroupField, { control, name: "contact", label: "Contact by", id: "contact", items }),
        h("label", { htmlFor: "contact-email", "data-own": "" }, "Email address"),
        h("input", { id: "contact-email" }))
    }, async ({ at }) => {
      eq(await at("[role=radio]").nth(1).getAttribute("aria-checked"), "true", "precondition: phone is picked")
      eq(await at("input").evaluate((el) => el.labels.length), 1, "the input keeps its label")
      await at("label[data-own]").click()
      eq(await at("input").evaluate((el) => el === document.activeElement), true, "the label focuses the input")
      eq(await at("[role=radio]").nth(1).getAttribute("aria-checked"), "true", "the radio is unchanged")
    })
  })

  await test("a label that targets the caller's id names the control", async () => {
    await mount(FORM_MODULES, ({ h, kit }) => () => {
      const { control } = kit.useForm({ defaultValues: { q: "" } })
      return h(kit.Form, null,
        h("label", { htmlFor: "own-q" }, "Search"),
        h(kit.TextField, { control, name: "q", id: "own-q" }),
        h(kit.FormField, { name: "email" },
          h(kit.FormItem, null,
            h(kit.FormLabel, { htmlFor: "own-email" }, "Email"),
            h(kit.FormControl, { as: "input", id: "own-email" }))))
    }, async ({ at }) => {
      eq(await at("input").evaluateAll((inputs) => inputs.map((el) => el.labels.length).join()), "1,1")
    })
  })

  await test("a control id derived from formItemId mounts once and takes the label", async () => {
    await mount(FORM_MODULES, ({ h, kit }) => () => {
      const { control } = kit.useForm({ defaultValues: { q: "" } })
      return h(kit.Form, null,
        h(kit.FormFieldBinding, {
          control,
          name: "q",
          label: "Q",
          render: ({ field, formItemId }) => h(kit.FormControl, { as: "input", id: `${formItemId}-input`, ...field }),
        }))
    }, async ({ at }) => {
      eq(await at("input").evaluate((el) => /-form-item-input$/.test(el.id)), true)
      eq(await at("input").evaluate((el) => el.labels.length), 1)
    })
  })

  await test("a bound field's id that changes or goes away keeps the label wired", async () => {
    await mount(FORM_MODULES, ({ React, h, kit, probe }) => () => {
      const { control } = kit.useForm({ defaultValues: { text: "", check: false } })
      const [id, setId] = React.useState("one")
      probe.setId = setId
      return h(kit.Form, null,
        h(kit.TextField, { control, name: "text", label: "text", id: id && `text-${id}` }),
        h(kit.CheckboxField, { control, name: "check", label: "check", id: id && `check-${id}` }))
    }, async ({ at }) => {
      for (const id of ["one", "two", undefined, "three"]) {
        await page.evaluate(async (id) => {
          window.__probe.setId(id)
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }, id)
        eq(
          await at("input[name=text], #probe [role=checkbox]").evaluateAll((controls) =>
            controls.map((el) => `${/-form-item$/.test(el.id) ? "generated" : el.id} ${[...el.labels].map((label) => label.textContent)}`).join()
          ),
          id ? `text-${id} text,check-${id} check` : "generated text,generated check"
        )
      }
    })
  })

  await test("server HTML wires the label to a bound field's id and to a FormItem's controlId", async () => {
    const { createServer } = await import("vite")
    const { default: react } = await import("@vitejs/plugin-react")
    const { renderToString } = await import("react-dom/server")
    const { createElement: h } = await import("react")
    const vite = await createServer({ root: repoRoot, configFile: false, plugins: [react()], appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
    try {
      const { TextField } = await vite.ssrLoadModule("/ui/form-fields/form-fields.jsx")
      const { FormControl, FormField, FormItem, FormLabel } = await vite.ssrLoadModule("/ui/form/form.jsx")
      const { useForm } = await vite.ssrLoadModule("/lib/use-form.js")
      const Bound = () => h(TextField, { control: useForm({ defaultValues: { q: "" } }).control, name: "q", label: "Q", id: "own-q" })
      const Hand = () =>
        h(FormField, { name: "email" },
          h(FormItem, { controlId: "own-email" }, h(FormLabel, null, "Email"), h(FormControl, { as: "input" })))
      for (const [Field, id] of [[Bound, "own-q"], [Hand, "own-email"]]) {
        const html = renderToString(h(Field))
        eq(html.match(/<label[^>]* for="([^"]*)"/)?.[1], id, "the label's for")
        eq(html.match(/<input[^>]* id="([^"]*)"/)?.[1], id, "the control's id")
      }
    } finally {
      await vite.close()
    }
  })

  await test("a caller's aria-describedby joins the description and the error", async () => {
    await mount(FORM_MODULES, callerIds, async ({ at }) => {
      const controls = { text: "input[name=text]", area: "textarea", check: "[role=checkbox]", flip: "[role=switch]", pick: "[role=combobox]", radio: "[role=radiogroup]" }
      for (const [name, control] of Object.entries(controls))
        eq(
          await at(control).evaluate((el) =>
            el.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id)?.textContent).join(" | ")
          ),
          `Hint | ${name} help | ${name} error`,
          name
        )
    })
  })
}

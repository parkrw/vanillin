import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, repoRoot, test, eq, near }) {
  await openRoute(page, baseUrl, "checkbox-group")

  const url = `/@fs/${repoRoot.replace(/^\//, "")}ui/checkbox-group/checkbox-group.jsx`
  const json = (value) => JSON.stringify(value)
  const group = (pg) => page.locator(`[data-pg="${pg}"]`)
  const box = (pg, name) => group(pg).getByRole("checkbox", { name, exact: true })
  const label = (pg, text) => group(pg).locator("label").filter({ hasText: new RegExp(`^${text}$`) })
  const states = (pg) =>
    group(pg).locator('[role="checkbox"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-checked")).join(","))
  const description = (locator) =>
    locator.evaluate((el) =>
      (el.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent)
        .join(" | "),
    )
  const seen = (pg) => page.evaluate((pg) => JSON.stringify(window.__cgSeen[pg]), pg)

  const machines = [
    { value: "web-1", label: "web-1" },
    { value: "web-2", label: "web-2", hint: "Powered off" },
    { value: "db-1", label: "db-1", disabled: true },
  ]

  const mount = async (pg, props, { owned = false } = {}) => {
    await page.evaluate(
      async ({ url, pg, props, owned }) => {
        const reactMod = await import("/@id/react")
        const React = reactMod.default ?? reactMod
        const domMod = await import("/@id/react-dom/client")
        const createRoot = domMod.createRoot ?? domMod.default.createRoot
        const { CheckboxGroup } = await import(url)
        window.__cgSeen ??= {}
        window.__cgUnmount ??= []
        const seen = (window.__cgSeen[pg] = [])
        function Owner() {
          const [value, setValue] = React.useState(props.value)
          return React.createElement(CheckboxGroup, {
            ...props,
            "data-pg": pg,
            value,
            onValueChange: (next) => {
              seen.push(next)
              setValue(next)
            },
          })
        }
        const host = document.createElement("div")
        document.querySelector("main").appendChild(host)
        const root = createRoot(host)
        window.__cgUnmount.push(() => {
          root.unmount()
          host.remove()
        })
        root.render(
          owned
            ? React.createElement(Owner)
            : React.createElement(CheckboxGroup, { ...props, "data-pg": pg, onValueChange: (next) => seen.push(next) }),
        )
      },
      { url, pg, props, owned },
    )
    await group(pg).waitFor()
  }

  await test("the legend names a fieldset of checkboxes, each named by its label", async () => {
    const regions = page.getByRole("group", { name: "Regions", exact: true })
    eq(await regions.count(), 1, "one group is named by its legend")
    eq(await regions.getAttribute("data-pg"), "cg-all")
    eq(await regions.evaluate((el) => el.tagName), "FIELDSET")
    const names = await group("cg-default").locator('[role="checkbox"]').evaluateAll((els) => els.map((el) => el.labels[0].textContent))
    eq(json(names), json(["web-1", "web-2", "db-1"]))
  })

  await test("a check appends in check order, a second removes, a disabled option keeps its value", async () => {
    const value = page.locator('[data-pg="cg-value"]')
    eq(await value.textContent(), "db-1", "precondition: the disabled option starts checked")
    eq(await box("cg-default", "db-1").isDisabled(), true)
    eq(await box("cg-default", "db-1").getAttribute("aria-checked"), "true")
    await label("cg-default", "web-2").click()
    await label("cg-default", "web-1").click()
    eq(await value.textContent(), "db-1,web-2,web-1")
    await label("cg-default", "web-2").click()
    eq(await value.textContent(), "db-1,web-1")
    await label("cg-default", "db-1").click({ force: true })
    eq(await value.textContent(), "db-1,web-1", "a click on the disabled option changes nothing")
    eq(await states("cg-default"), "true,false,true")
    await label("cg-default", "web-1").click()
    eq(await value.textContent(), "db-1")
  })

  await test("two checks in one task both land, and one option checked twice is never listed twice", async () => {
    await mount("cg-rejects", { label: "Machines", options: machines, value: [] })
    await group("cg-rejects").evaluate((el) => {
      const boxes = el.querySelectorAll('[role="checkbox"]')
      boxes[0].click()
      boxes[1].click()
    })
    eq(await seen("cg-rejects"), json([["web-1"], ["web-1", "web-2"]]))
    eq(await states("cg-rejects"), "false,false,false", "the owner kept its value, so nothing shows checked")
    await box("cg-rejects", "web-1").click()
    eq(await seen("cg-rejects"), json([["web-1"], ["web-1", "web-2"], ["web-1"]]), "a later click starts from the owner's value")
    await group("cg-rejects").evaluate((el) => {
      const first = el.querySelector('[role="checkbox"]')
      first.click()
      first.click()
    })
    eq(json(JSON.parse(await seen("cg-rejects")).slice(3)), json([["web-1"], []]))
  })

  await test("a value no option offers survives every toggle", async () => {
    await mount("cg-unknown", { label: "Machines", options: machines, value: ["retired-3"] }, { owned: true })
    await label("cg-unknown", "web-1").click()
    eq(json(JSON.parse(await seen("cg-unknown")).at(-1)), json(["retired-3", "web-1"]))
    await label("cg-unknown", "web-1").click()
    eq(json(JSON.parse(await seen("cg-unknown")).at(-1)), json(["retired-3"]))
  })

  await test("null reads as none checked, and a check or the select-all lists values", async () => {
    await mount("cg-null", { label: "Machines", options: machines, value: null, all: "Every machine" })
    eq(await states("cg-null"), "false,false,false,false")
    await label("cg-null", "web-1").click()
    await label("cg-null", "Every machine").click()
    eq(await seen("cg-null"), json([["web-1"], ["web-1", "web-2"]]))
  })

  await test("left to itself, the group starts from defaultValue and reports each change", async () => {
    await mount("cg-own", { label: "Machines", options: machines, defaultValue: ["web-1"] })
    eq(await states("cg-own"), "true,false,false")
    await label("cg-own", "web-2").click()
    eq(await states("cg-own"), "true,true,false")
    eq(await seen("cg-own"), json([["web-1", "web-2"]]))
  })

  await test("each enabled option is its own tab stop, in order", async () => {
    const tabIndexes = await group("cg-default").locator('[role="checkbox"]').evaluateAll((els) => els.map((el) => el.tabIndex))
    eq(json(tabIndexes), json([0, 0, 0]), "no roving tabindex")
    await box("cg-default", "web-1").focus()
    await page.keyboard.press("Tab")
    eq(await page.evaluate(() => document.activeElement.id), await box("cg-default", "web-2").getAttribute("id"))
    await page.keyboard.press("Tab")
    eq(
      await page.evaluate(() => document.activeElement.closest('[data-pg="cg-default"]') === null),
      true,
      "Tab skips the disabled option and leaves the group",
    )
    await box("cg-default", "web-2").focus()
    await page.keyboard.press(" ")
    eq(await box("cg-default", "web-2").getAttribute("aria-checked"), "true", "Space toggles the focused option")
    await page.keyboard.press(" ")
    eq(await page.locator('[data-pg="cg-value"]').textContent(), "db-1")
  })

  await test("an option's hint describes its own checkbox, and the group's hint the group", async () => {
    eq(await description(box("cg-default", "web-2")), "Powered off")
    eq(await box("cg-default", "web-1").getAttribute("aria-describedby"), null)
    eq(await description(group("cg-default")), "Restarted together tonight.")
    eq(await group("cg-all").getAttribute("aria-describedby"), null, "no hint leaves the group undescribed")
  })

  await test("no options draws the legend and no checkbox", async () => {
    await mount("cg-empty", { label: "Machines" })
    eq(await group("cg-empty").locator("legend").textContent(), "Machines")
    eq(await group("cg-empty").locator('[role="checkbox"]').count(), 0)
  })

  await test("the select-all reads mixed, checked or off over the options that can change", async () => {
    eq(await states("cg-all"), "mixed,true,false,false,false", "precondition: one of three changeable options checked")
    const every = box("cg-all", "Every region")
    await label("cg-all", "US West").click()
    await label("cg-all", "EU Central").click()
    eq(await every.getAttribute("aria-checked"), "true", "the held option does not count against it")
    await label("cg-all", "Every region").click()
    eq(await states("cg-all"), "false,false,false,false,false")
    await label("cg-all", "Every region").click()
    eq(await states("cg-all"), "true,true,true,true,false", "the held option stays as it was")
    const held = box("cg-all", "AP South")
    eq(await held.isDisabled(), true)
    eq(await description(held), "In a migration")
    await label("cg-all", "US West").click()
    await label("cg-all", "EU Central").click()
  })

  await test("the select-all leaves a disabled option's value alone", async () => {
    await mount("cg-held", { label: "Machines", options: machines, value: ["db-1", "web-2"], all: "Every machine" }, { owned: true })
    await label("cg-held", "Every machine").click()
    await label("cg-held", "Every machine").click()
    eq(await seen("cg-held"), json([["db-1", "web-2", "web-1"], ["db-1"]]))
    eq(await box("cg-held", "Every machine").getAttribute("aria-checked"), "false")
  })

  await test("the select-all appends what it checks in the options' order, after the values already held", async () => {
    await mount("cg-order", { label: "Machines", options: [...machines.slice(0, 2), { value: "web-3", label: "web-3" }], value: ["web-3"], all: "Every machine" })
    await label("cg-order", "Every machine").click()
    eq(await seen("cg-order"), json([["web-3", "web-1", "web-2"]]))
  })

  await test("a disabled group's select-all still reads mixed while some options are checked", async () => {
    await mount("cg-disabled-mixed", { label: "Machines", options: machines, value: ["web-1"], all: "Every machine", disabled: true })
    eq(await box("cg-disabled-mixed", "web-1").getAttribute("aria-checked"), "true", "precondition: an option is checked")
    eq(await box("cg-disabled-mixed", "Every machine").getAttribute("aria-checked"), "mixed")
  })

  await test("the select-all is off when no option can change", async () => {
    await mount("cg-none-free", { label: "Machines", options: [machines[2]], all: "Every machine" })
    eq(await box("cg-none-free", "Every machine").isDisabled(), true)
  })

  await test("a disabled group turns off every option", async () => {
    eq(await group("cg-disabled").evaluate((el) => el.disabled), true)
    const disabled = await group("cg-disabled").locator('[role="checkbox"]').evaluateAll((els) => els.map((el) => el.matches(":disabled")))
    eq(json(disabled), json([true, true, true, true]))
    const fade = await group("cg-disabled").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.opacity = "var(--disabled-opacity)"
      el.append(probe)
      const faded = getComputedStyle(probe).opacity
      probe.remove()
      return { faded, labels: [...el.querySelectorAll("label")].map((label) => getComputedStyle(label).opacity) }
    })
    eq(fade.faded !== "1", true, "precondition: the disabled opacity token fades")
    eq(json(fade.labels), json(Array(4).fill(fade.faded)), "every label fades with the group")
    const before = await states("cg-disabled")
    await label("cg-disabled", "web-2").click({ force: true })
    eq(await states("cg-disabled"), before)
  })

  await test("className and other props reach the fieldset", async () => {
    await mount("cg-props", { label: "Machines", options: machines, className: "privileges-group", title: "Pick" })
    eq(await group("cg-props").getAttribute("class"), "field-set checkbox-group privileges-group")
    eq(await group("cg-props").getAttribute("title"), "Pick")
  })

  await test("an option holding its own checked shows it, mixed included, and a check appends its value", async () => {
    await mount(
      "cg-option-checked",
      { label: "Machines", options: [{ value: "web-1", label: "web-1", checked: "indeterminate" }, { value: "web-2", label: "web-2" }], value: [] },
      { owned: true },
    )
    eq(await states("cg-option-checked"), "mixed,false")
    await label("cg-option-checked", "web-1").click()
    eq(await seen("cg-option-checked"), json([["web-1"]]))
  })

  await test("the select-all reads checked when every option it counts shows checked", async () => {
    await mount(
      "cg-override-all",
      {
        label: "Machines",
        all: "Every machine",
        options: [
          { value: "web-1", label: "web-1", checked: true },
          { value: "web-2", label: "web-2", checked: true },
        ],
        value: [],
      },
      { owned: true },
    )
    eq(await states("cg-override-all"), "true,true,true")
  })

  await test("each checkbox centers on its label's first line, its hint below", async () => {
    const geometry = await group("cg-default").evaluate((el) => {
      const rows = [...el.querySelectorAll(".checkbox-group-item")]
      return rows.map((row) => {
        const box = row.querySelector('[role="checkbox"]').getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(row.querySelector("label"))
        const text = range.getClientRects()[0]
        const hint = row.querySelector(".field-description")?.getBoundingClientRect()
        return { box: box.top + box.height / 2, text: text.top + text.height / 2, textBottom: text.bottom, hintTop: hint?.top ?? null, top: row.getBoundingClientRect().top, bottom: row.getBoundingClientRect().bottom }
      })
    })
    eq(geometry.length, 3)
    eq(geometry[1].hintTop !== null, true, "precondition: the second row has a hint")
    for (const row of geometry) near(row.box, row.text, 1)
    eq(geometry[1].hintTop >= geometry[1].textBottom, true, "the hint sits below the label")
  })

  await test("rows sit var(--space-3) apart, closer than a bare field set's gap", async () => {
    const gaps = await group("cg-default").evaluate((el) => {
      const probe = document.createElement("div")
      probe.style.rowGap = "var(--space-3)"
      const bare = document.createElement("fieldset")
      bare.className = "field-set"
      el.append(probe, bare)
      const out = { space3: getComputedStyle(probe).rowGap, bare: getComputedStyle(bare).rowGap }
      probe.remove()
      bare.remove()
      const rows = [...el.querySelectorAll(".checkbox-group-item")].map((row) => row.getBoundingClientRect())
      out.between = rows[1].top - rows[0].bottom
      return out
    })
    eq(gaps.space3 !== gaps.bare, true, `counter-precondition: a bare field set's gap (${gaps.bare}) differs`)
    near(gaps.between, parseFloat(gaps.space3), 0.5)
  })

  await test("a hint paints in muted text and a disabled option's label fades", async () => {
    const paint = await group("cg-default").evaluate((el) => {
      const probe = document.createElement("span")
      probe.style.color = "var(--muted-foreground)"
      probe.style.opacity = "var(--disabled-opacity)"
      el.append(probe)
      const muted = getComputedStyle(probe).color
      const faded = getComputedStyle(probe).opacity
      probe.remove()
      const labels = [...el.querySelectorAll("label")]
      return {
        muted,
        faded,
        hint: getComputedStyle(el.querySelector(".checkbox-group-item .field-description")).color,
        enabledOpacity: getComputedStyle(labels[0]).opacity,
        disabledOpacity: getComputedStyle(labels[2]).opacity,
        labelColor: getComputedStyle(labels[0]).color,
      }
    })
    eq(paint.labelColor !== paint.muted, true, "counter-precondition: a label is not muted")
    eq(paint.hint, paint.muted)
    eq(paint.enabledOpacity, "1")
    eq(paint.faded !== "1", true, "precondition: the disabled opacity token fades")
    eq(paint.disabledOpacity, paint.faded)
  })

  await test("a checkbox sits at the inline start of its label, right to left included", async () => {
    const side = (pg) =>
      group(pg).evaluate((el) => {
        const row = el.querySelector(".checkbox-group-item")
        const box = row.querySelector('[role="checkbox"]').getBoundingClientRect()
        const text = row.querySelector("label").getBoundingClientRect()
        return box.right <= text.left ? "left" : box.left >= text.right ? "right" : "overlap"
      })
    eq(await side("cg-default"), "left", "precondition: left to right")
    eq(await side("cg-rtl"), "right")
  })

  await page.evaluate(() => {
    for (const unmount of window.__cgUnmount ?? []) unmount()
    window.__cgUnmount = []
  })
}

import { useState } from "react"
import { CheckboxGroup } from "../../ui/checkbox-group/checkbox-group.jsx"
import "../../ui/checkbox/checkbox.css"
import "../../ui/label/label.css"
import "../../ui/field/field.css"
import "../../ui/checkbox-group/checkbox-group.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const machines = [
  { value: "web-1", label: "web-1" },
  { value: "web-2", label: "web-2", hint: "Powered off" },
  { value: "db-1", label: "db-1", disabled: true },
]

const regions = [
  { value: "us-east", label: "US East" },
  { value: "us-west", label: "US West" },
  { value: "eu-central", label: "EU Central", hint: "Ships from Frankfurt" },
  { value: "ap-south", label: "AP South", reason: "In a migration" },
]

export default function CheckboxGroupPage() {
  const [value, setValue] = useState(["db-1"])

  return (
    <>
      <h2>Checkbox Group</h2>
      <p>A set of checkboxes under one legend that holds the checked values as an array, with a hint per option and an optional select-all.</p>

      <InstallSnippet slug="checkbox-group" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const [value, setValue] = useState(["db-1"])

<CheckboxGroup
  label="Machines"
  hint="Restarted together tonight."
  options={[
    { value: "web-1", label: "web-1" },
    { value: "web-2", label: "web-2", hint: "Powered off" },
    { value: "db-1", label: "db-1", disabled: true },
  ]}
  value={value}
  onValueChange={setValue}
/>`}>
          <div style={{ display: "grid", gap: "0.75rem" }}>
            <CheckboxGroup
              data-pg="cg-default"
              label="Machines"
              hint="Restarted together tonight."
              options={machines}
              value={value}
              onValueChange={setValue}
            />
            <p data-pg="cg-value" style={{ margin: 0 }}>{value.join(",")}</p>
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          A check appends its value to the list and a second check removes it; the select-all appends what it checks in the options' order. A disabled option keeps its place in the value, and a value no option offers stays in it untouched. A hint below an option describes that checkbox alone.
        </p>
      </section>

      <section className="pg-section">
        <h3>Select all</h3>
        <ComponentPreview code={`<CheckboxGroup
  label="Regions"
  all="Every region"
  options={regions}
  defaultValue={["us-east"]}
/>`}>
          <CheckboxGroup
            data-pg="cg-all"
            label="Regions"
            all="Every region"
            options={regions}
            defaultValue={["us-east"]}
          />
        </ComponentPreview>
        <p className="pg-desc">
          <code>all</code> adds a checkbox above the options. It counts only the options that can change: it reads mixed while some of them are checked and checked when every one is, and a click checks or clears just those. When none can change, it is disabled and shows the state of every option. An option with a <code>reason</code> is held: it cannot be toggled, and the reason describes it.
        </p>
      </section>

      <section className="pg-section">
        <h3>Disabled</h3>
        <ComponentPreview code={`<CheckboxGroup
  label="Machines"
  all="Every machine"
  options={machines}
  defaultValue={["web-1"]}
  disabled
/>`}>
          <CheckboxGroup
            data-pg="cg-disabled"
            label="Machines"
            all="Every machine"
            options={machines}
            defaultValue={["web-1"]}
            disabled
          />
        </ComponentPreview>
        <p className="pg-desc">
          <code>disabled</code> disables the fieldset, which turns off every checkbox inside it.
        </p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <CheckboxGroup
    label="Machines"
    all="Every machine"
    options={machines}
    defaultValue={["web-1"]}
  />
</div>`}>
          <div dir="rtl">
            <CheckboxGroup
              data-pg="cg-rtl"
              label="Machines"
              all="Every machine"
              options={machines}
              defaultValue={["web-1"]}
            />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Each checkbox sits at the inline start of its label, so in a right-to-left page it moves to the right.
        </p>
      </section>

      <ApiReference props={[
        { name: "label", type: "ReactNode", description: "Legend that names the group" },
        { name: "hint", type: "ReactNode", description: "Text below the legend that describes the group" },
        { name: "options", type: "{ value, label, hint?, disabled?, reason?, checked? }[]", default: "[]", description: "One checkbox each. reason holds the option and describes it; checked overrides what the value says" },
        { name: "value", type: "string[] | null", description: "Checked values (controlled); null reads as none" },
        { name: "defaultValue", type: "string[]", default: "[]", description: "Initial checked values (uncontrolled)" },
        { name: "onValueChange", type: "(value: string[]) => void", description: "Called with the new list on each change" },
        { name: "all", type: "ReactNode", description: "Label of a select-all checkbox; leave it off for none" },
        { name: "disabled", type: "boolean", default: "false", description: "Disables every checkbox" },
        { name: "className", type: "string", description: "Additional CSS classes on the fieldset" },
      ]} />
    </>
  )
}

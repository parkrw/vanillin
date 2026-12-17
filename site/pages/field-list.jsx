import { useRef, useState } from "react"
import { FieldList } from "../../ui/field-list/field-list.jsx"
import { FieldLegend, FieldSet } from "../../ui/field/field.jsx"
import { Input } from "../../ui/input/input.jsx"
import "../../ui/button/button.css"
import "../../ui/input/input.css"
import "../../ui/field/field.css"
import "../../ui/field-list/field-list.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

function useRows(start) {
  const made = useRef(start.length)
  const [items, setItems] = useState(() => start.map((value, at) => ({ key: `row-${at}`, value })))
  return {
    items,
    onAdd: () => setItems((held) => [...held, { key: `row-${made.current++}`, value: "" }]),
    onRemove: (gone) => setItems((held) => held.filter((item) => item.key !== gone.key)),
  }
}

function Servers({ pg, legend = "DNS servers", label = "DNS server", start, ...props }) {
  const rows = useRows(start)
  return (
    <FieldSet style={{ inlineSize: "100%", maxInlineSize: "32rem" }}>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <FieldList
        data-pg={pg}
        label={label}
        {...rows}
        renderItem={(item, index) => (
          <Input aria-label={`${label} ${index + 1}`} defaultValue={item.value} />
        )}
        {...props}
      />
    </FieldSet>
  )
}

function Mounts() {
  const rows = useRows(["/data", "/logs", "/cache"])
  return (
    <FieldSet style={{ inlineSize: "100%", maxInlineSize: "44rem" }}>
      <FieldLegend variant="label">Mount points</FieldLegend>
      <FieldList
        data-pg="fl-cols"
        label="mount point"
        cols={2}
        {...rows}
        renderItem={(item, index) => (
          <Input aria-label={`Mount point ${index + 1}`} defaultValue={item.value} />
        )}
      />
    </FieldSet>
  )
}

export default function FieldListPage() {
  return (
    <>
      <h2>Field List</h2>
      <p>A list of repeated field rows that the user grows with Add and shrinks with Remove, such as DNS servers, tags or environment variables.</p>

      <InstallSnippet slug="field-list" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const [items, setItems] = useState([{ key: "a", value: "1.1.1.1" }])

<FieldList
  label="DNS server"
  items={items}
  onAdd={() => setItems((held) => [...held, { key: crypto.randomUUID(), value: "" }])}
  onRemove={(gone) => setItems((held) => held.filter((item) => item.key !== gone.key))}
  renderItem={(item, index) => (
    <Input aria-label={\`DNS server \${index + 1}\`} defaultValue={item.value} />
  )}
/>`}>
          <Servers pg="fl-default" start={["1.1.1.1", "8.8.8.8"]} />
        </ComponentPreview>
        <p className="pg-desc">
          The list draws what <code>items</code> holds and asks the owner to change it: Add calls <code>onAdd</code> and moves focus to the first control of the row that appears, and Remove calls <code>onRemove</code> with its item. Each item needs a stable <code>key</code>, so a removal leaves what was typed in the other rows where it was. After a removal, focus goes to the previous row's Remove, or the next row's when the previous row has none, or Add when neither has one, or else the first control of the row before or after; an <code>onRemove</code> that moves focus itself, to ask first, keeps it.
        </p>
      </section>

      <section className="pg-section">
        <h3>Limits</h3>
        <ComponentPreview code={`<FieldList label="tag" min={1} max={3} … />`}>
          <Servers pg="fl-limits" legend="Tags" label="tag" start={["web", "prod"]} min={1} max={3} />
        </ComponentPreview>
        <p className="pg-desc">
          The first <code>min</code> rows have no Remove, and their fields keep the width a Remove would take, so every row lines up. At <code>max</code> rows, Add stays in the tab order but is marked disabled, and a line under it says why. <code>addReason</code> turns Add off the same way with your own reason.
        </p>
      </section>

      <section className="pg-section">
        <h3>Pinned rows</h3>
        <ComponentPreview code={`<FieldList label="variable" pinned={(item) => item.value === "PATH"} … />`}>
          <Servers
            pg="fl-pinned"
            legend="Environment"
            label="variable"
            start={["NODE_ENV", "PATH", "PORT"]}
            pinned={(item) => item.value === "PATH"}
          />
        </ComponentPreview>
        <p className="pg-desc">
          <code>pinned</code> takes each item and its index and keeps the rows it answers true for, wherever they stand.
        </p>
      </section>

      <section className="pg-section">
        <h3>Columns</h3>
        <ComponentPreview code={`<FieldList label="mount point" cols={2} … />`}>
          <Mounts />
        </ComponentPreview>
        <p className="pg-desc">
          <code>cols</code> sets the rows that many across. In a list 32rem wide or narrower, they fall back to one column. The list takes its width from its parent, so inside a parent that shrinks to fit its content, give the list a width.
        </p>
      </section>

      <section className="pg-section">
        <h3>Disabled</h3>
        <ComponentPreview code={`<FieldList label="DNS server" disabled … />`}>
          <Servers pg="fl-disabled" start={["1.1.1.1"]} disabled />
        </ComponentPreview>
        <p className="pg-desc">
          <code>disabled</code> turns off Add and every Remove. Disable the fields inside through your own <code>renderItem</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <FieldList label="DNS server" … />
</div>`}>
          <div dir="rtl" style={{ inlineSize: "100%", maxInlineSize: "32rem" }}>
            <Servers pg="fl-rtl" start={["1.1.1.1", "8.8.8.8"]} />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Remove sits at the inline end of its row, so in a right-to-left page it moves to the left.
        </p>
      </section>

      <ApiReference props={[
        { name: "label", type: "string", description: "What one row holds; names Add and each Remove" },
        { name: "items", type: "{ key, … }[]", default: "[]", description: "One row each, keyed by key" },
        { name: "renderItem", type: "(item, index) => ReactNode", description: "Draws the fields of a row" },
        { name: "onAdd", type: "() => void", description: "Called by Add; leave it off for no Add" },
        { name: "onRemove", type: "(item, index) => void", description: "Called by a row's Remove; leave it off for no Remove" },
        { name: "addLabel", type: "ReactNode", default: '"Add " + label', description: "Text of Add" },
        { name: "addVariant", type: "string", default: '"outline"', description: "Button variant of Add" },
        { name: "addReason", type: "string", description: "Turns Add off and says why" },
        { name: "min", type: "number", default: "0", description: "How many leading rows have no Remove" },
        { name: "pinned", type: "(item, index) => boolean", description: "Rows it answers true for have no Remove" },
        { name: "max", type: "number", default: "Infinity", description: "Row count at which Add turns off" },
        { name: "cols", type: "number", default: "1", description: "Rows across; anything but a whole number from 1 reads as 1" },
        { name: "disabled", type: "boolean", default: "false", description: "Turns off Add and every Remove" },
        { name: "className", type: "string", description: "Additional CSS classes on the list" },
      ]} />
    </>
  )
}

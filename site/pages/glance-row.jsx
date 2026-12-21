import { useState } from "react"
import { GlanceRow } from "../../ui/glance-row/glance-row.jsx"
import "../../ui/glance-row/glance-row.css"
import { PanelTools } from "../../ui/panel/panel.jsx"
import { Button } from "../../ui/button/button.jsx"
import { CardRow } from "../../ui/card-row/card-row.jsx"
import "../../ui/card-row/card-row.css"
import { Input } from "../../ui/input/input.jsx"
import "../../ui/input/input.css"
import { StatTile } from "../../ui/stat-tile/stat-tile.jsx"
import "../../ui/stat-tile/stat-tile.css"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../ui/table/table.jsx"
import "../../ui/table/table.css"
import "../../ui/data-table/data-table.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const WIDE = { inlineSize: "100%" }
const RANGES = [
  { value: "1h", label: "1 hour" },
  { value: "1d", label: "1 day" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
]
const MACHINES = ["web-01", "web-02", "db-01", "db-02", "cache-01", "queue-01"]
const DISKS = ["root", "backups"]

const usage = () => (
  <CardRow>
    <StatTile label="vCPU" value="68%" hint="38 of 56" />
    <StatTile label="Memory" value="41%" hint="210 of 512 GB" />
    <StatTile label="Storage" value="7.4 TB" hint="of 18 TB" />
  </CardRow>
)
const spend = () => (
  <CardRow>
    <StatTile label="This month" value="$4,210" hint="Up 6%" />
    <StatTile label="Next charge" value="$4,480" hint="Due January 1" />
  </CardRow>
)

const OVERVIEW = [
  { value: "usage", label: "Usage", render: usage },
  { value: "spend", label: "Spend", render: spend },
]

const text = (words) => <p style={{ margin: 0 }}>{words}</p>
const RANGED = [
  { value: "traffic", label: "Traffic", ranges: ["1h", "1d", "7d"], render: (range) => text(`Traffic over ${range}`) },
  { value: "cost", label: "Cost", ranges: ["7d", "30d"], render: (range) => text(`Cost over ${range}`) },
  { value: "owners", label: "Owners", render: () => text("Three owners") },
]

function RangedDemo() {
  const [range, setRange] = useState("1h")
  return (
    <GlanceRow
      label="Trends"
      views={RANGED}
      range={range}
      onRangeChange={setRange}
      rangeOptions={RANGES}
      style={WIDE}
      data-pg="gr-ranged"
    />
  )
}

function Names({ noun, names }) {
  const [query, setQuery] = useState("")
  return (
    <div>
      <PanelTools>
        <div className="data-table-toolbar">
          <Input
            type="search"
            className="data-table-filter"
            aria-label={`Search ${noun}`}
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </PanelTools>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {names.filter((name) => name.includes(query)).map((name) => (
            <TableRow key={name}>
              <TableCell>{name}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

const TABLES = [
  {
    value: "machines",
    label: "Machines",
    actions: <Button size="sm">New machine</Button>,
    render: () => <Names noun="machines" names={MACHINES} />,
  },
  { value: "disks", label: "Disks", render: () => <Names noun="disks" names={DISKS} /> },
]

function ControlledDemo() {
  const [view, setView] = useState("spend")
  return (
    <div style={{ ...WIDE, display: "grid", gap: "1rem" }}>
      <Button variant="outline" size="sm" style={{ justifySelf: "start" }} onClick={() => setView("usage")} data-pg="gr-show-usage">
        Show usage
      </Button>
      <GlanceRow label="Overview" views={OVERVIEW} value={view} onValueChange={setView} data-pg="gr-controlled" />
    </div>
  )
}

export default function GlanceRowPage() {
  return (
    <>
      <h2>Glance Row</h2>
      <p>
        One row of a dashboard with several views under tabs. The row keeps the tallest height it has drawn at its
        current width, so going back to a shorter tab or filtering a table leaves the page below it in place.
      </p>
      <p>
        From 64rem wide, each view is at least <code>height</code> tall, and so is each row of a grid or a{" "}
        <code>CardRow</code> it renders. Below 640px the row takes the height of the view it shows. The row takes its
        width from its container, so inside a flex or grid parent give it one.
      </p>

      <InstallSnippet slug="glance-row" />

      <section className="pg-section">
        <h3>Default</h3>
        <p>With <code>storageKey</code>, the chosen tab is kept in local storage for the next visit.</p>
        <ComponentPreview code={`<GlanceRow
  label="Overview"
  storageKey="overview:view"
  views={[
    { value: "usage", label: "Usage", render: () => <CardRow>…</CardRow> },
    { value: "spend", label: "Spend", render: () => <CardRow>…</CardRow> },
  ]}
/>`}>
          <GlanceRow label="Overview" storageKey="vanillin-demo:glance" views={OVERVIEW} style={WIDE} data-pg="gr-default" />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Ranges</h3>
        <p>
          The views share one range. Each lists the <code>ranges</code> it can draw, narrowest first, and gets the one to
          draw as <code>render</code>'s argument: the range picked, else the nearest wider one it has, else its widest.
          The pick returns on a view that can draw it.
        </p>
        <ComponentPreview code={`<GlanceRow
  label="Trends"
  range={range}
  onRangeChange={setRange}
  rangeOptions={[{ value: "1h", label: "1 hour" }, { value: "7d", label: "7 days" }]}
  views={[
    { value: "traffic", label: "Traffic", ranges: ["1h", "7d"], render: (range) => <Traffic range={range} /> },
    { value: "cost", label: "Cost", ranges: ["7d"], render: (range) => <Cost range={range} /> },
  ]}
/>`}>
          <RangedDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Tables and actions</h3>
        <p>
          A view's <code>actions</code> stand on the tab line while it is shown, before the row's own. A table's toolbar
          joins them when it is wrapped in <code>PanelTools</code>.
        </p>
        <ComponentPreview code={`<GlanceRow
  label="Inventory"
  height={0}
  actions={<Button size="sm" variant="outline">Export</Button>}
  views={[
    {
      value: "machines",
      label: "Machines",
      actions: <Button size="sm">New machine</Button>,
      render: () => (
        <div>
          <PanelTools>{toolbar}</PanelTools>
          <Table>…</Table>
        </div>
      ),
    },
  ]}
/>`}>
          <GlanceRow
            label="Inventory"
            height={0}
            defaultValue="disks"
            actions={<Button size="sm" variant="outline">Export</Button>}
            views={TABLES}
            style={WIDE}
            data-pg="gr-tables"
          />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>One view</h3>
        <p>A single view draws no tabs. Its actions and tools keep their line.</p>
        <ComponentPreview code={`<GlanceRow views={[machines]} height={0} />`}>
          <GlanceRow views={TABLES.slice(0, 1)} height={0} style={WIDE} data-pg="gr-one" />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Controlled</h3>
        <p>A controlled row leaves local storage alone.</p>
        <ComponentPreview code={`<GlanceRow label="Overview" views={views} value={view} onValueChange={setView} />`}>
          <ControlledDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <GlanceRow label="Inventory" views={views} />
</div>`}>
          <div dir="rtl" style={WIDE}>
            <GlanceRow label="Inventory" height={0} views={TABLES} data-pg="gr-rtl" />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference title="GlanceRow" props={[
        { name: "views", type: "{ value, label, render, ranges?, actions? }[]", description: "One tab each; render(range) draws the view, with null for a view without ranges or a row without a range" },
        { name: "label", type: "string", description: "Accessible name of the tabs" },
        { name: "value", type: "string", description: "Controlled view" },
        { name: "defaultValue", type: "string", description: "First view shown when none is stored; the first in views when unset" },
        { name: "onValueChange", type: "(value: string) => void", description: "Called when a tab is chosen" },
        { name: "storageKey", type: "string", description: "Local storage key that keeps the chosen view, read once on mount" },
        { name: "height", type: "number", default: "290", description: "Least height of a view in pixels, in a row at least 64rem wide" },
        { name: "range", type: "string", description: "The range picked; the group shows when onRangeChange and rangeOptions are set too" },
        { name: "onRangeChange", type: "(range: string) => void", description: "Called when a range is chosen" },
        { name: "rangeOptions", type: "{ value, label }[]", description: "Ranges on offer, narrowest first; value is the button's text, label its tooltip" },
        { name: "actions", type: "ReactNode", description: "Controls at the end of the tab line on every view" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

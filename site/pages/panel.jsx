import { useState } from "react"
import { Panel, PanelTools } from "../../ui/panel/panel.jsx"
import "../../ui/panel/panel.css"
import "../../ui/tooltip/tooltip.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Input } from "../../ui/input/input.jsx"
import "../../ui/input/input.css"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../ui/table/table.jsx"
import "../../ui/table/table.css"
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "../../ui/collapsible/collapsible.jsx"
import "../../ui/collapsible/collapsible.css"
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle } from "../../ui/dialog/dialog.jsx"
import "../../ui/dialog/dialog.css"
import "../../ui/data-table/data-table.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const SERVERS = [
  { name: "web-01", region: "us-east-1" },
  { name: "db-01", region: "eu-west-1" },
  { name: "cache-02", region: "ap-south-1" },
]
const WIDE = { inlineSize: "100%" }
const NARROW = { inlineSize: "15rem", maxInlineSize: "100%" }

function Servers({ query = "" }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Region</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {SERVERS.filter((s) => s.name.includes(query)).map((s) => (
          <TableRow key={s.name}>
            <TableCell>{s.name}</TableCell>
            <TableCell>{s.region}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function Toolbar({ label, query, onQuery }) {
  return (
    <PanelTools>
      <div className="data-table-toolbar">
        <Input
          type="search"
          className="data-table-filter"
          aria-label={label}
          placeholder="Search…"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </div>
    </PanelTools>
  )
}

function FirstHome() {
  return (
    <span
      data-pg="pn-first-home"
      ref={(el) => {
        if (el && !el.dataset.first) el.dataset.first = el.closest(".panel-tools, .panel-tools-anchor").className
      }}
    />
  )
}

function ToolsDemo() {
  const [query, setQuery] = useState("")
  return (
    <Panel level={3} title="Servers" action={<Button size="sm">New server</Button>} data-pg="pn-tools">
      <PanelTools>
        <div className="data-table-toolbar">
          <Input
            type="search"
            className="data-table-filter"
            aria-label="Search servers"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <FirstHome />
        </div>
      </PanelTools>
      <Servers query={query} />
    </Panel>
  )
}

function UntitledDemo() {
  const [query, setQuery] = useState("")
  const [shown, setShown] = useState(true)
  return (
    <div style={{ display: "grid", gap: "0.5rem", justifyItems: "start" }}>
      <Button variant="outline" size="sm" onClick={() => setShown(!shown)} data-pg="pn-untitled-toggle">
        {shown ? "Remove search" : "Add search"}
      </Button>
      <Panel style={WIDE} data-pg="pn-untitled">
        {shown && <Toolbar label="Search untitled" query={query} onQuery={setQuery} />}
        <Servers query={query} />
      </Panel>
    </div>
  )
}

function LooseDemo() {
  const [query, setQuery] = useState("")
  return (
    <div data-pg="pn-loose">
      <Toolbar label="Search loose" query={query} onQuery={setQuery} />
      <Servers query={query} />
    </div>
  )
}

function NestedDemo() {
  const [inner, setInner] = useState("")
  const [cell, setCell] = useState("")
  const [hidden, setHidden] = useState("")
  const [dialog, setDialog] = useState("")
  return (
    <Panel level={3} title="Fleet" style={WIDE} data-pg="pn-nested">
      <Collapsible defaultOpen>
        <CollapsibleTrigger as={Button} variant="outline" size="sm">
          Replicas
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Toolbar label="Search replicas" query={inner} onQuery={setInner} />
          <Servers query={inner} />
        </CollapsibleContent>
      </Collapsible>
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>
              <Toolbar label="Search parts" query={cell} onQuery={setCell} />
              <Servers query={cell} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Toolbar label="Search headers" query={cell} onQuery={setCell} />
            </TableHead>
          </TableRow>
        </TableHeader>
      </Table>
      <div hidden>
        <Toolbar label="Search archived" query={hidden} onQuery={setHidden} />
        <Servers query={hidden} />
      </div>
      <Dialog>
        <DialogTrigger as={Button} variant="outline" size="sm" data-pg="pn-dialog-open">
          Pick servers
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pick servers</DialogTitle>
          </DialogHeader>
          <Toolbar label="Search picker" query={dialog} onQuery={setDialog} />
          <Servers query={dialog} />
        </DialogContent>
      </Dialog>
    </Panel>
  )
}

export default function PanelPage() {
  return (
    <>
      <h2>Panel</h2>
      <p>
        A titled card section. Its head carries a title, an optional note and subtitle, and an action; its body holds
        the content. A data table composed inside it can hoist its toolbar into the head with <code>PanelTools</code>.
      </p>

      <InstallSnippet slug="panel" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Panel title="Storage" subtitle="Usage across all data centers" action={<Button size="sm">Resize</Button>}>
  <p>4.2 TB of 10 TB used.</p>
</Panel>`}>
          <Panel
            level={3}
            title="Storage"
            subtitle="Usage across all data centers"
            action={<Button size="sm">Resize</Button>}
            style={WIDE}
            data-pg="pn-default"
          >
            <p style={{ margin: 0 }}>4.2 TB of 10 TB used.</p>
          </Panel>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Panel } from "./ui/panel/panel"
import "./ui/panel/panel.css"
import "./ui/tooltip/tooltip.css"

<Panel title="Storage">{children}</Panel>`}>
          <Panel level={3} title="Storage" style={WIDE}>
            <p style={{ margin: 0 }}>4.2 TB of 10 TB used.</p>
          </Panel>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Note</h3>
        <ComponentPreview code={`<Panel title="Machines" note="3 running">{children}</Panel>`}>
          <Panel level={3} title="Machines" note="3 running" style={WIDE} data-pg="pn-note">
            <p style={{ margin: 0 }}>web-01, db-01 and cache-02.</p>
          </Panel>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>No head</h3>
        <p>A panel with no title, subtitle or action draws its body alone. One with no children, or only <code>false</code> and <code>null</code>, draws its head alone.</p>
        <ComponentPreview code={`<Panel>{children}</Panel>
<Panel title="Archive">{false}</Panel>`}>
          <div style={{ ...WIDE, display: "grid", gap: "1rem" }}>
            <Panel data-pg="pn-headless">
              <p style={{ margin: 0 }}>Body only.</p>
            </Panel>
            <Panel level={3} title="Archive" data-pg="pn-bodiless">
              {false}
              {null}
            </Panel>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Wrapping</h3>
        <p>A long title wraps, and actions too wide for the head wrap under it instead of widening the page. A string subtitle that does not fit ends in an ellipsis and shows whole on hover or focus.</p>
        <ComponentPreview code={`<Panel
  title="Production East Datacenter 1 primary database cluster"
  subtitle="Replicated nightly to EU West 1 for the finance team's exports"
  action={<>
    <Button size="sm" variant="outline">Snapshot</Button>
    <Button size="sm" variant="outline">Resize</Button>
    <Button size="sm">Restart</Button>
  </>}
/>`}>
          <div style={NARROW} data-pg="pn-wrap-box">
            <Panel
              level={3}
              title="Production East Datacenter 1 primary database cluster"
              subtitle="Replicated nightly to EU West 1 for the finance team's exports"
              action={
                <>
                  <Button size="sm" variant="outline">Snapshot</Button>
                  <Button size="sm" variant="outline">Resize</Button>
                  <Button size="sm">Restart</Button>
                </>
              }
              data-pg="pn-wrap"
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Heading level</h3>
        <p>The title is an <code>h2</code>; <code>level</code> picks another for a panel nested under a heading.</p>
        <ComponentPreview code={`<Panel level={4} title="Password" />`}>
          <Panel level={4} title="Password" style={WIDE} data-pg="pn-level" />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Flush</h3>
        <p><code>flush</code> drops the body's inline padding, so a table meets the card's edges.</p>
        <ComponentPreview code={`<Panel title="Servers" flush>
  <Table>…</Table>
</Panel>`}>
          <Panel level={3} title="Servers" flush style={WIDE} data-pg="pn-flush">
            <Servers />
          </Panel>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Table tools</h3>
        <p>
          <code>PanelTools</code> moves its children into the nearest panel's head, after the action. Wrap a data
          table's toolbar in it. An untitled panel draws a head for the tools alone, and drops it when they unmount. In a <code>GlanceRow</code> view the nearest home is the row's tab line. With neither around them, the children render where they stand.
        </p>
        <ComponentPreview code={`<Panel title="Servers" action={<Button size="sm">New server</Button>}>
  <PanelTools>
    <div className="data-table-toolbar">
      <Input type="search" className="data-table-filter" aria-label="Search servers" />
    </div>
  </PanelTools>
  <Table>…</Table>
</Panel>`}>
          <div style={{ ...WIDE, display: "grid", gap: "1rem" }}>
            <ToolsDemo />
            <UntitledDemo />
            <LooseDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Nested tables</h3>
        <p>
          Tools stay with their table inside a dialog, a disclosure, a table cell or a hidden container, so only the
          panel's own table reaches the head.
        </p>
        <ComponentPreview code={`<Panel title="Fleet">
  <Collapsible defaultOpen>
    <CollapsibleContent>
      <PanelTools>{toolbar}</PanelTools>
      <Table>…</Table>
    </CollapsibleContent>
  </Collapsible>
</Panel>`}>
          <NestedDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Panel title="الخوادم" action={<Button size="sm">خادم جديد</Button>}>{children}</Panel>
</div>`}>
          <div dir="rtl" style={WIDE}>
            <Panel level={3} title="الخوادم" action={<Button size="sm">خادم جديد</Button>} data-pg="pn-rtl">
              <p style={{ margin: 0 }}>ثلاثة خوادم تعمل.</p>
            </Panel>
          </div>
        </ComponentPreview>
      </section>

      <ApiReference title="Panel" props={[
        { name: "title", type: "ReactNode", description: "The heading; with no title, subtitle, action or hoisted tools the panel draws no head" },
        { name: "note", type: "ReactNode", description: "Muted text after the title, behind a dot screen readers skip; not drawn without a title" },
        { name: "subtitle", type: "ReactNode", description: "Muted line under the title; a string is clipped to one line with ui/truncate" },
        { name: "action", type: "ReactNode", description: "Controls at the head's end; they wrap when the head is too narrow" },
        { name: "level", type: "number", default: "2", description: "The heading level of the title" },
        { name: "flush", type: "boolean", default: "false", description: "Drops the body's inline padding" },
        { name: "className", type: "string", description: "Additional CSS classes on the card" },
      ]} />
      <ApiReference title="PanelTools" props={[
        { name: "children", type: "ReactNode", description: "Moved into the head of the nearest panel, or the tab line of the nearest GlanceRow, unless a dialog, popover, details, table cell or header cell, hidden or stateful container (data-state) stands between them and its body; mounted once, where it ends up" },
      ]} />
    </>
  )
}

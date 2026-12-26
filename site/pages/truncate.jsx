import { useState } from "react"
import { Truncate } from "../../ui/truncate/truncate.jsx"
import "../../ui/truncate/truncate.css"
import "../../ui/tooltip/tooltip.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from "../../ui/dropdown-menu/dropdown-menu.jsx"
import "../../ui/dropdown-menu/dropdown-menu.css"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../ui/table/table.jsx"
import "../../ui/table/table.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const LONG = "Production East Datacenter 1 — primary database cluster"
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl"
const REPORTED = "Reporting replica EU West 1 — nightly finance exports"
const RESIZED = "Staging West Datacenter 2 — secondary cache cluster"
const NARROW = { inlineSize: "12rem" }
const RESIZABLE = { inlineSize: "14rem", maxInlineSize: "100%", resize: "horizontal", overflow: "hidden" }
const SERVERS = [
  { name: "web-01", note: "Front door" },
  { name: "reporting-replica-eu-west-1-standby", note: "Nightly exports for the finance team's quarterly reports" },
  { name: "cache-02", note: "" },
]

export default function TruncatePage() {
  const [clipped, setClipped] = useState(null)
  const [short, setShort] = useState(false)
  const [delayed, setDelayed] = useState(true)
  const [shown, setShown] = useState({ region: true, owner: false })

  return (
    <>
      <h2>Truncate</h2>
      <p>
        One line of text that ends in an ellipsis when its box is too narrow. Only clipped text
        shows its whole value, in a tooltip on hover or keyboard focus; text that fits stays plain.
      </p>

      <InstallSnippet slug="truncate" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<div style={{ inlineSize: "12rem" }}>
  <Truncate text="web-01" />
  <Truncate text="Production East Datacenter 1 — primary database cluster" />
</div>`}>
          <div style={NARROW} data-pg="tr-default">
            <Truncate text="web-01" data-pg="tr-fit" />
            <Truncate text={LONG} data-pg="tr-clipped" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Truncate } from "./ui/truncate/truncate"
import "./ui/truncate/truncate.css"
import "./ui/tooltip/tooltip.css"

<Truncate text={server.name} />`}>
          <div style={NARROW}>
            <Truncate text="analytics-warehouse-primary-us-east-1" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Inside a control</h3>
        <p>
          Clipped text inside a button or link takes no tab stop of its own: hovering the
          control or focusing it from the keyboard shows the whole text, after the same <code>delay</code> on hover. A tap
          opens nothing.
        </p>
        <ComponentPreview code={`<Button variant="outline" style={{ inlineSize: "12rem" }}>
  <Truncate text="test.account+billing@example.com" delay={500} />
</Button>`}>
          <div data-pg="tr-control">
            <Button variant="outline" style={NARROW}>
              <Truncate text="test.account+billing@example.com" delay={500} />
            </Button>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>In a menu</h3>
        <ComponentPreview code={`<DropdownMenuCheckboxItem checked={shown} onCheckedChange={setShown}>
  <Truncate text="Region and availability zone of the primary replica" />
</DropdownMenuCheckboxItem>`}>
          <DropdownMenu>
            <DropdownMenuTrigger as={Button} variant="outline" data-pg="tr-menu-trigger">
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent style={NARROW} data-pg="tr-menu">
              <DropdownMenuCheckboxItem
                checked={shown.region}
                onCheckedChange={(region) => setShown({ ...shown, region })}
              >
                <Truncate text="Region and availability zone of the primary replica" />
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={shown.owner}
                onCheckedChange={(owner) => setShown({ ...shown, owner })}
              >
                <Truncate text="Owner" />
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>In a table</h3>
        <ComponentPreview code={`<TableCell style={{ maxInlineSize: "10rem" }}>
  <Truncate text={server.name} />
</TableCell>`}>
          <div data-pg="tr-table" style={{ inlineSize: "100%" }}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SERVERS.map((server) => (
                  <TableRow key={server.name}>
                    <TableCell style={{ maxInlineSize: "10rem" }}>
                      <Truncate text={server.name} />
                    </TableCell>
                    <TableCell style={{ maxInlineSize: "12rem" }}>
                      <Truncate text={server.note} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Delay</h3>
        <p>
          <code>delay</code> holds the hover reveal back by that many milliseconds. Keyboard focus
          still shows it at once.
        </p>
        <ComponentPreview code={`<Truncate text={key} delay={700} />`}>
          <div data-pg="tr-delay-demo">
            <div style={NARROW} data-pg="tr-delay">
              <Truncate text={KEY} delay={delayed ? 700 : undefined} />
            </div>
            <Button variant="outline" size="sm" onClick={() => setDelayed(!delayed)}>
              {delayed ? "Remove delay" : "Add delay"}
            </Button>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Reporting the clip</h3>
        <p>
          With <code>onClipChange</code> the caller hears whether the text is clipped and shows the
          whole text its own way, so the component draws no tooltip. Drag the corner to resize, or swap the name.
        </p>
        <ComponentPreview code={`const [clipped, setClipped] = useState(null)

<Truncate text={name} onClipChange={setClipped} />
<p>{clipped ? "Clipped" : "Fits"}</p>`}>
          <div data-pg="tr-report">
            <div style={RESIZABLE}>
              <Truncate text={short ? "replica-01" : REPORTED} onClipChange={setClipped} />
            </div>
            <Button variant="outline" size="sm" onClick={() => setShort(!short)}>
              {short ? "Long name" : "Short name"}
            </Button>
            <p className="tr-status" style={{ margin: 0 }}>{clipped ? "Clipped" : "Fits"}</p>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Resizing</h3>
        <p>The clip is measured again whenever the box resizes. Drag the corner wider until the tooltip goes away.</p>
        <ComponentPreview code={`<div style={{ resize: "horizontal", overflow: "hidden" }}>
  <Truncate text={name} />
</div>`}>
          <div style={RESIZABLE} data-pg="tr-resize">
            <Truncate text={RESIZED} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Truncate text="مركز بيانات الإنتاج الشرقي الأول — مجموعة قواعد البيانات الأساسية" />
</div>`}>
          <div dir="rtl" style={NARROW} data-pg="tr-rtl">
            <Truncate text="مركز بيانات الإنتاج الشرقي الأول — مجموعة قواعد البيانات الأساسية" />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "text", type: "string", description: "The text shown on one line and, when clipped, in the tooltip" },
        { name: "delay", type: "number", description: "Milliseconds before a hover shows the tooltip; keyboard focus shows it at once" },
        { name: "onClipChange", type: "(clipped: boolean) => void", description: "Called when the clip state changes; when given, no tooltip and no tab stop are drawn" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

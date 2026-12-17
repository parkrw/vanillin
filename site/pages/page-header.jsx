import { useState } from "react"
import { PageHeader, PageHeaderActions, PageHeaderProvider } from "../../ui/page-header/page-header.jsx"
import "../../ui/page-header/page-header.css"
import "../../ui/truncate/truncate.css"
import "../../ui/tooltip/tooltip.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Switch } from "../../ui/switch/switch.jsx"
import "../../ui/switch/switch.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const PLACE = "Dallas, second hall, row three — racks 14 to 22 and the overflow cage"
const NARROW = { inlineSize: "26rem", maxInlineSize: "100%" }
const RESIZABLE = { inlineSize: "100%", maxInlineSize: "100%", resize: "horizontal", overflow: "hidden" }

function Gated() {
  return null
}

function Pencil() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
  )
}

export default function PageHeaderPage() {
  const [headed, setHeaded] = useState(true)
  const [canAdd, setCanAdd] = useState(true)

  return (
    <>
      <h2>Page Header</h2>
      <p>
        A page's title row: one <code>h1</code>, an optional subtitle under it, and actions at the
        inline end. Actions rendered anywhere below the header can move into it, so a page can
        keep a button beside the state it acts on.
      </p>

      <InstallSnippet slug="page-header" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<PageHeader
  title="Billing"
  subtitle="Invoices and payment methods"
  actions={<Button>Add payment method</Button>}
/>`}>
          <div style={{ inlineSize: "100%" }}>
            <PageHeader
              data-pg="ph-default"
              title="Billing"
              subtitle="Invoices and payment methods"
              actions={<Button>Add payment method</Button>}
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { PageHeader, PageHeaderActions, PageHeaderProvider } from "./ui/page-header/page-header"
import "./ui/page-header/page-header.css"
import "./ui/truncate/truncate.css"
import "./ui/tooltip/tooltip.css"
import { Button } from "./ui/button/button"

<PageHeaderProvider>
  <PageHeader title="Backups" />
  <BackupList />
</PageHeaderProvider>

function BackupList() {
  return (
    <>
      <PageHeaderActions>
        <Button onClick={backUp}>Back up now</Button>
      </PageHeaderActions>
      …
    </>
  )
}`}>
          <div style={{ inlineSize: "100%" }}>
            <PageHeader title="Backups" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Title only</h3>
        <p>With no subtitle and no actions, the header draws neither.</p>
        <ComponentPreview code={`<PageHeader title="Billing" />`}>
          <div style={{ inlineSize: "100%" }}>
            <PageHeader data-pg="ph-bare" title="Billing" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Actions from below</h3>
        <p>
          Inside a <code>PageHeaderProvider</code>, <code>PageHeaderActions</code> renders into the
          header's actions, after any passed as <code>actions</code>. With no header to land in,
          they stay where they are written. Turn the header off to see them fall back.
        </p>
        <ComponentPreview code={`<PageHeaderProvider>
  {headed && (
    <PageHeader
      title="Backups"
      subtitle="Nightly snapshots of every volume"
      actions={<Button variant="outline">Schedule</Button>}
    />
  )}
  <div>
    <PageHeaderActions>
      <Button>Back up now</Button>
    </PageHeaderActions>
  </div>
</PageHeaderProvider>`}>
          <div data-pg="ph-portal" style={{ display: "grid", gap: "var(--space-4)", inlineSize: "100%" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <Switch data-pg="ph-portal-toggle" checked={headed} onCheckedChange={setHeaded} />
              Show the header
            </label>
            <PageHeaderProvider>
              {headed && (
                <PageHeader
                  className="pg-ph-backups"
                  title="Backups"
                  subtitle="Nightly snapshots of every volume"
                  actions={<Button variant="outline">Schedule</Button>}
                />
              )}
              <div data-pg="ph-portal-body">
                <PageHeaderActions className="pg-ph-backup-actions" data-pg="ph-portal-actions">
                  <Button>Back up now</Button>
                </PageHeaderActions>
              </div>
            </PageHeaderProvider>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Actions written before the header</h3>
        <p>
          Order in the tree does not matter: actions that mount first still land in the header. When
          every action is withheld, the header's end takes no room.
        </p>
        <ComponentPreview code={`<PageHeaderProvider>
  <PageHeaderActions>
    {canAdd && <Button>New client</Button>}
  </PageHeaderActions>
  <PageHeader title="Clients" />
</PageHeaderProvider>`}>
          <div style={{ display: "grid", gap: "var(--space-6)", inlineSize: "100%" }}>
          <div data-pg="ph-before" style={{ display: "grid", gap: "var(--space-4)" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <Switch data-pg="ph-before-toggle" checked={canAdd} onCheckedChange={setCanAdd} />
              Can add clients
            </label>
            <PageHeaderProvider>
              <PageHeaderActions>{canAdd && <Button>New client</Button>}</PageHeaderActions>
              <PageHeader title="Clients" />
            </PageHeaderProvider>
          </div>
            <div data-pg="ph-gated">
              <PageHeaderProvider>
                <PageHeader title="Clients" />
                <PageHeaderActions>
                  <Gated />
                </PageHeaderActions>
              </PageHeaderProvider>
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Without a provider</h3>
        <p>Outside a <code>PageHeaderProvider</code>, <code>PageHeaderActions</code> renders where it is written.</p>
        <ComponentPreview code={`<PageHeaderActions>
  <Button variant="outline">Export</Button>
</PageHeaderActions>`}>
          <div data-pg="ph-orphan">
            <PageHeaderActions>
              <Button variant="outline">Export</Button>
            </PageHeaderActions>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Actions on the subtitle row</h3>
        <p>
          <code>actionsOn="subtitle"</code> puts the actions after the subtitle, under the title. A
          text subtitle that runs out of room ends in an ellipsis and shows whole on hover or focus.
          A <code>titleAction</code> shares the title's row.
        </p>
        <ComponentPreview code={`<PageHeader
  title="Managed vDC"
  titleAction={<Button size="icon" variant="ghost" aria-label="Rename Managed vDC"><Pencil /></Button>}
  subtitle="Dallas, second hall, row three — racks 14 to 22 and the overflow cage"
  actions={<Button>New machine</Button>}
  actionsOn="subtitle"
/>`}>
          <div style={NARROW}>
            <PageHeader
              data-pg="ph-subtitle"
              title="Managed vDC"
              titleAction={
                <Button size="icon" variant="ghost" aria-label="Rename Managed vDC">
                  <Pencil />
                </Button>
              }
              subtitle={PLACE}
              actions={<Button>New machine</Button>}
              actionsOn="subtitle"
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Composed subtitle</h3>
        <p>A subtitle made of elements keeps its parts and wraps instead of clipping. Without a subtitle, the actions return to the header's end.</p>
        <ComponentPreview code={`<PageHeader
  title="Managed vDC"
  subtitle={<><span>Dallas</span> · <span>4 machines</span></>}
  actions={<Button>New machine</Button>}
  actionsOn="subtitle"
/>
<PageHeader title="Managed vDC" actions={<Button>Ask</Button>} actionsOn="subtitle" />`}>
          <div style={{ display: "grid", gap: "var(--space-6)", inlineSize: "100%" }}>
            <PageHeader
              data-pg="ph-composed"
              title="Managed vDC"
              subtitle={
                <>
                  <span>Dallas</span> · <span>4 machines</span>
                </>
              }
              actions={<Button>New machine</Button>}
              actionsOn="subtitle"
            />
            <PageHeader data-pg="ph-subtitle-none" title="Managed vDC" actions={<Button>Ask</Button>} actionsOn="subtitle" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Narrow</h3>
        <p>The title narrows first; once it reaches its floor, the actions wrap under it. Drag the corner to resize.</p>
        <ComponentPreview code={`<PageHeader
  title="Production East Datacenter 1"
  subtitle="Primary database cluster"
  actions={<><Button variant="outline">Restart</Button><Button>Open console</Button></>}
/>`}>
          <div style={RESIZABLE} data-pg="ph-resize">
            <PageHeader
              title="Production East Datacenter 1"
              subtitle="Primary database cluster"
              actions={
                <>
                  <Button variant="outline">Restart</Button>
                  <Button>Open console</Button>
                </>
              }
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <PageHeader
    title="الفوترة"
    titleAction={<Button size="icon" variant="ghost" aria-label="إعادة التسمية"><Pencil /></Button>}
    subtitle="الفواتير وطرق الدفع"
    actions={<Button>إضافة طريقة دفع</Button>}
  />
</div>`}>
          <div dir="rtl" style={{ inlineSize: "100%" }}>
            <PageHeader
              data-pg="ph-rtl"
              title="الفوترة"
              titleAction={
                <Button size="icon" variant="ghost" aria-label="إعادة التسمية">
                  <Pencil />
                </Button>
              }
              subtitle="الفواتير وطرق الدفع"
              actions={<Button>إضافة طريقة دفع</Button>}
            />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference title="PageHeader" props={[
        { name: "title", type: "ReactNode", description: "Required. The page's name, rendered as its one h1" },
        { name: "subtitle", type: "ReactNode", description: "A line under the title; a string on the subtitle row clips with an ellipsis" },
        { name: "titleAction", type: "ReactNode", description: "A control drawn on the title's row, such as a rename button" },
        { name: "actions", type: "ReactNode", description: "Controls at the header's inline end, before any from PageHeaderActions" },
        { name: "actionsOn", type: '"header" | "subtitle"', default: '"header"', description: "Where the actions sit; \"subtitle\" puts them after the subtitle when there is one" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />

      <ApiReference title="PageHeaderActions" props={[
        { name: "children", type: "ReactNode", description: "Controls moved into the nearest PageHeaderProvider's header, or left in place without one" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />

      <ApiReference title="PageHeaderProvider" props={[
        { name: "children", type: "ReactNode", description: "The page; connects its PageHeader to the PageHeaderActions under it" },
      ]} />
    </>
  )
}

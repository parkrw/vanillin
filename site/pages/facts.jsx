import { Facts } from "../../ui/facts/facts.jsx"
import "../../ui/facts/facts.css"
import { Badge } from "../../ui/badge/badge.jsx"
import "../../ui/badge/badge.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const server = [
  { label: "Status", value: <Badge variant="secondary">Running</Badge> },
  { label: "Region", value: "Dallas" },
  { label: "Plan", value: "4 vCPU, 8 GB" },
  { label: "Restarts", value: 0 },
]

const strip = { inlineSize: "100%" }

export default function FactsPage() {
  return (
    <>
      <h2>Facts</h2>
      <p>A strip of labelled values that summarizes one object, such as the header of a detail page.</p>

      <InstallSnippet slug="facts" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Facts
  aria-label="Server"
  items={[
    { label: "Status", value: <Badge variant="secondary">Running</Badge> },
    { label: "Region", value: "Dallas" },
    { label: "Plan", value: "4 vCPU, 8 GB" },
    { label: "Restarts", value: 0 },
  ]}
/>`}>
          <Facts data-pg="facts-default" style={strip} aria-label="Server" items={server} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Facts } from "./ui/facts/facts"
import "./ui/facts/facts.css"

<Facts
  aria-label="Server"
  items={[
    { label: "Region", value: "Dallas" },
    { label: "Plan", value: "4 vCPU, 8 GB" },
  ]}
/>`}>
          <Facts style={strip} aria-label="Server" items={server.slice(1, 3)} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Unruled</h3>
        <p>Without the rule and the margins around it, for a strip that sits inside a card or a list row.</p>
        <ComponentPreview code={`<Facts aria-label="Invoice" ruled={false} items={[
  { label: "Issued", value: "3 Dec 2026" },
  { label: "Due", value: "17 Dec 2026" },
  { label: "Total", value: "$412.00" },
]} />`}>
          <Facts
            data-pg="facts-unruled"
            style={strip}
            className="invoice-facts"
            aria-label="Invoice"
            ruled={false}
            items={[
              { label: "Issued", value: "3 Dec 2026" },
              { label: "Due", value: "17 Dec 2026" },
              { label: "Total", value: "$412.00" },
            ]}
          />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Verbatim labels</h3>
        <p>Labels print as written, for a label the reader types back, such as a template token.</p>
        <ComponentPreview code={`<Facts aria-label="Template tokens" verbatim items={[
  { label: "{{brand}}", value: "Your company name" },
  { label: "{{firstName}}", value: "The customer's first name" },
]} />`}>
          <Facts
            data-pg="facts-verbatim"
            style={strip}
            aria-label="Template tokens"
            verbatim
            items={[
              { label: "{{brand}}", value: "Your company name" },
              { label: "{{firstName}}", value: "The customer's first name" },
            ]}
          />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Wide facts</h3>
        <p>A wide fact takes a row of its own. An item's className lands on its fact.</p>
        <ComponentPreview code={`<Facts aria-label="Contact" items={[
  { label: "Phone", value: "+1 512 555 0177" },
  { label: "Email", value: "ops@example.com" },
  { label: "Address", value: "4400 North Lamar Boulevard, Austin, TX 78756", wide: true, className: "contact-address" },
]} />`}>
          <Facts
            data-pg="facts-wide"
            style={strip}
            aria-label="Contact"
            items={[
              { label: "Phone", value: "+1 512 555 0177" },
              { label: "Email", value: "ops@example.com" },
              { label: "Address", value: "4400 North Lamar Boulevard, Austin, TX 78756", wide: true, className: "contact-address" },
            ]}
          />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Missing facts</h3>
        <p>A falsy item is skipped, so a fact can be left out inline with `&&`. A list with no facts renders nothing.</p>
        <ComponentPreview code={`<Facts aria-label="Ticket" items={[
  { label: "Status", value: "Open" },
  ticket.assignee && { label: "Assignee", value: ticket.assignee },
  null,
]} />

<Facts aria-label="Nothing" items={[]} /> {/* renders nothing */}`}>
          <div style={strip}>
            <Facts
              data-pg="facts-missing"
              style={strip}
              aria-label="Ticket"
              items={[{ label: "Status", value: "Open" }, false, null, { label: "Priority", value: "High" }]}
            />
            <Facts
              data-pg="facts-falsy"
              style={strip}
              aria-label="Ticket"
              items={[{ label: "Status", value: "Open" }, "" && { label: "Assignee", value: "" }, 0 && { label: "Owner", value: 0 }]}
            />
            <div data-pg="facts-empty">
              <Facts aria-label="Nothing" items={[]} />
              <Facts aria-label="Nothing" />
              <Facts aria-label="Nothing" items={[null, false]} />
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Narrow strip</h3>
        <p>Facts wrap onto new rows as the strip narrows, and a long value breaks anywhere rather than scrolling.</p>
        <ComponentPreview code={`<div style={{ width: 160 }}>
  <Facts aria-label="Machine" items={[
    { label: "Host", value: "web-02.dallas.example.internal" },
    { label: "Zone", value: "Dallas" },
  ]} />
</div>`}>
          <div data-pg="facts-narrow-frame" style={{ inlineSize: 160 }}>
            <Facts
              data-pg="facts-narrow"
              aria-label="Machine"
              items={[
                { label: "Host", value: "web-02.dallas.example.internal" },
                { label: "Zone", value: "Dallas" },
              ]}
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Facts aria-label="الخادم" items={[
    { label: "الحالة", value: "يعمل" },
    { label: "المنطقة", value: "دالاس" },
  ]} />
</div>`}>
          <div dir="rtl" style={strip}>
            <Facts
              data-pg="facts-rtl"
              style={strip}
              aria-label="الخادم"
              items={[
                { label: "الحالة", value: "يعمل" },
                { label: "المنطقة", value: "دالاس" },
              ]}
            />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "items", type: "Array<Fact | falsy>", description: "The facts, in order. Falsy entries are skipped; with none left, nothing renders" },
        { name: "aria-label", type: "string", description: "Names the list for a screen reader" },
        { name: "ruled", type: "boolean", default: "true", description: "Draws a rule above the strip with margin around it. Set false inside a card or row" },
        { name: "verbatim", type: "boolean", default: "false", description: "Prints labels as written instead of uppercase" },
        { name: "className", type: "string", description: "Additional CSS classes on the list" },
      ]} />

      <ApiReference title="Fact" props={[
        { name: "label", type: "ReactNode", description: "The term" },
        { name: "value", type: "ReactNode", description: "The definition. Zero renders" },
        { name: "wide", type: "boolean", default: "false", description: "Spans the whole row" },
        { name: "className", type: "string", description: "Additional CSS classes on this fact" },
      ]} />
    </>
  )
}

import { Timeline } from "../../ui/timeline/timeline.jsx"
import { DirectionProvider } from "../../lib/direction.jsx"
import "../../ui/timeline/timeline.css"
import "../../ui/status-dot/status-dot.css"
import "../../ui/spinner/spinner.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const DEPLOY = [
  { key: "build", title: "Build the image", detail: "142 MB, layers cached", state: "done", at: Date.UTC(2026, 11, 16, 9, 2) },
  { key: "push", title: "Push to the registry", state: "done", at: Date.UTC(2026, 11, 16, 9, 4) },
  { key: "roll", title: "Roll out to eu-west", detail: "3 of 8 instances replaced", state: "running", at: Date.UTC(2026, 11, 16, 9, 5) },
  { key: "verify", title: "Run health checks", state: "waiting" },
]

const FAILED = [
  { key: "snapshot", title: "Take a snapshot", state: "done", at: "2026-12-16T08:40:00Z" },
  { key: "restore", title: "Copy the disks back", detail: "Volume vol-2 is read-only", state: "error", at: "2026-12-16T08:52:00Z" },
  { key: "boot", title: "Start the machine", state: "waiting" },
]

const EDGES = [
  null,
  { key: "long", title: "Migrate every tenant database to the new storage class without taking the primary offline", state: "done", at: Date.UTC(2026, 11, 16, 7, 30) },
  false,
  { key: "queued", title: "Queued, a state it does not know", state: "queued" },
  { key: "unset", title: "No state at all" },
  { key: "inherited", title: "A state named after an object method", state: "toString" },
  { key: "bad-time", title: "A time it cannot read", state: "done", at: "not a date" },
]

const RTL = [
  { key: "a", title: "بناء الصورة", state: "done", at: Date.UTC(2026, 11, 16, 9, 2) },
  { key: "b", title: "النشر", state: "running" },
  { key: "c", title: "الفحص", state: "waiting" },
]

export default function TimelinePage() {
  return (
    <>
      <h2>Timeline</h2>
      <p>
        An ordered list of steps, each with a state mark, a title, an optional detail and an optional time. Use it for
        job, deploy and restore progress.
      </p>

      <InstallSnippet slug="timeline" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Timeline aria-label="Deploy" items={[
  { key: "build", title: "Build the image", detail: "142 MB, layers cached", state: "done", at: buildTime },
  { key: "push", title: "Push to the registry", state: "done", at: pushTime },
  { key: "roll", title: "Roll out to eu-west", detail: "3 of 8 instances replaced", state: "running", at: rollTime },
  { key: "verify", title: "Run health checks", state: "waiting" },
]} />`}>
          <Timeline data-pg="tl-default" aria-label="Deploy" items={DEPLOY} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Timeline } from "./ui/timeline/timeline"
import "./ui/timeline/timeline.css"
import "./ui/status-dot/status-dot.css"
import "./ui/spinner/spinner.css"

<Timeline aria-label="Restore" items={steps} />`}>
          <Timeline aria-label="Restore" items={FAILED} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>A failed step</h3>
        <ComponentPreview code={`<Timeline aria-label="Restore" items={[
  { key: "snapshot", title: "Take a snapshot", state: "done", at: "2026-12-16T08:40:00Z" },
  { key: "restore", title: "Copy the disks back", detail: "Volume vol-2 is read-only", state: "error", at: "2026-12-16T08:52:00Z" },
  { key: "boot", title: "Start the machine", state: "waiting" },
]} />`}>
          <Timeline data-pg="tl-error" aria-label="Restore after failure" items={FAILED} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Horizontal</h3>
        <ComponentPreview code={`<Timeline aria-label="Deploy" orientation="horizontal" items={steps} />`}>
          <Timeline data-pg="tl-horizontal" aria-label="Deploy across" orientation="horizontal" items={DEPLOY} />
        </ComponentPreview>
        <p className="pg-desc">The steps run across and scroll sideways when they do not fit. Each title sits over its time. The list takes a Tab stop; once focused, Chrome scrolls it with the arrow keys, while Safari scrolls only the box last clicked.</p>
        <div data-pg="tl-narrow" style={{ inlineSize: "16rem" }}>
          <Timeline aria-label="Deploy, narrow" orientation="horizontal" items={DEPLOY} />
        </div>
      </section>

      <section className="pg-section">
        <h3>Formatting the time</h3>
        <ComponentPreview code={`<Timeline
  aria-label="Deploy"
  formatAt={(at) => new Date(at).toISOString().slice(11, 16) + " UTC"}
  items={steps}
/>`}>
          <Timeline
            data-pg="tl-format"
            aria-label="Deploy in UTC"
            formatAt={(at) => new Date(at).toISOString().slice(11, 16) + " UTC"}
            items={DEPLOY}
          />
        </ComponentPreview>
        <p className="pg-desc">
          Without <code>formatAt</code>, a time reads through <code>Intl.DateTimeFormat</code> in the locale of the nearest{" "}
          <code>DirectionProvider</code>, or the browser&apos;s, and a time it cannot read shows none. A <code>formatAt</code> of
          your own receives every <code>at</code> that is not null. In server-rendered markup the default time is left out
          until the page hydrates, since the server does not know the reader&apos;s time zone; a <code>formatAt</code> renders
          on both sides, so give it a fixed zone.
        </p>
      </section>

      <section className="pg-section">
        <h3>Edge cases</h3>
        <ComponentPreview code={`<Timeline aria-label="Edge cases" items={[
  null,
  { key: "long", title: "Migrate every tenant database to the new storage class without taking the primary offline", state: "done", at },
  false,
  { key: "queued", title: "Queued, a state it does not know", state: "queued" },
  { key: "unset", title: "No state at all" },
  { key: "inherited", title: "A state named after an object method", state: "toString" },
  { key: "bad-time", title: "A time it cannot read", state: "done", at: "not a date" },
]} />`}>
          <div data-pg="tl-edges" style={{ maxInlineSize: "20rem" }}>
            <Timeline aria-label="Edge cases" items={EDGES} />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Missing steps are skipped, a state it does not know reads as waiting, and a long title wraps with the time on
          its own line. A single step draws no connector; an empty list renders nothing.
        </p>
        <div className="pg-row" data-pg="tl-single">
          <Timeline aria-label="One step" items={[{ key: "only", title: "Only step", state: "done" }]} />
          <Timeline aria-label="Nothing" items={[]} />
          <Timeline aria-label="Only gaps" items={[null, false]} />
        </div>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl" locale="ar-EG">
  <Timeline aria-label="النشر" items={steps} />
</DirectionProvider>`}>
          <DirectionProvider dir="rtl" locale="ar-EG">
            <div className="pg-row" data-pg="tl-rtl">
              <Timeline aria-label="النشر" items={RTL} />
              <Timeline aria-label="النشر أفقيا" orientation="horizontal" items={RTL} />
            </div>
          </DirectionProvider>
        </ComponentPreview>
        <p className="pg-desc">The track and the connectors mirror, times read in the provider&apos;s locale, and each time stays isolated from the reading direction.</p>
      </section>

      <ApiReference props={[
        { name: "items", type: "{ key?, title, detail?, state?, at? }[]", description: "The steps, in order. null and false entries are skipped; an empty list renders nothing" },
        { name: "items[].key", type: "string | number", default: "index", description: "React key for the step; give one when steps can be inserted or removed" },
        { name: "items[].title", type: "ReactNode", description: "What the step does" },
        { name: "items[].detail", type: "ReactNode", description: "A muted line under the title" },
        { name: "items[].state", type: '"done" | "running" | "error" | "waiting"', default: '"waiting"', description: "Draws the mark and names it to assistive technology. Any other value reads as waiting" },
        { name: "items[].at", type: "number | string | Date", description: "When the step happened, shown after the title" },
        { name: "orientation", type: '"vertical" | "horizontal"', default: '"vertical"', description: "Stack the steps, or run them across" },
        { name: "formatAt", type: "(at) => ReactNode", default: "Intl.DateTimeFormat", description: "Turns an item's at into the text shown" },
        { name: "className", type: "string", description: "Additional CSS classes" },
        { name: "...props", type: "OlHTMLAttributes", description: "Reach the <ol>; name the list with aria-label" },
      ]} />
    </>
  )
}

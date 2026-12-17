import { useRef, useState } from "react"
import { TourCallout } from "../../ui/tour-callout/tour-callout.jsx"
import { Button } from "../../ui/button/button.jsx"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../../ui/dialog/dialog.jsx"
import { Input } from "../../ui/input/input.jsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select/select.jsx"
import { DirectionProvider } from "../../lib/direction.jsx"
import "../../ui/tour-callout/tour-callout.css"
import "../../ui/button/button.css"
import "../../ui/dialog/dialog.css"
import "../../ui/input/input.css"
import "../../ui/select/select.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const chart =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="288" height="96" viewBox="0 0 288 96"><rect width="288" height="96" fill="#e0e7ff"/><path d="M0 80 L60 60 L120 70 L180 30 L240 40 L288 12" fill="none" stroke="#4f46e5" stroke-width="4"/></svg>'
  )

function useTour(of) {
  const [step, setStep] = useState(0)
  return {
    step,
    start: () => setStep(1),
    props: {
      step,
      of,
      onNext: () => setStep((s) => (s < of ? s + 1 : 0)),
      onSkip: () => setStep(0),
    },
  }
}

function DefaultDemo() {
  const newRef = useRef(null)
  const filterRef = useRef(null)
  const exportRef = useRef(null)
  const [followed, setFollowed] = useState(null)
  const { step, start, props } = useTour(3)
  return (
    <div data-pg="tour-default">
      <div className="pg-row">
        <Button ref={newRef} variant="outline" data-pg="tour-new">New</Button>
        {step === 1 && (
          <TourCallout {...props} anchorRef={newRef} title="Create a project">
            Start here: a project holds your boards and their members.
          </TourCallout>
        )}
        <Button ref={filterRef} variant="outline" data-pg="tour-filter">Filter</Button>
        {step === 2 && (
          <TourCallout
            {...props}
            anchorRef={filterRef}
            title="Narrow the list"
            image={{ src: chart, alt: "A line chart that climbs to the right" }}
            links={[
              { label: "Filter syntax", href: "#popover" },
              { label: "Example dashboards", href: "https://example.com/dashboards" },
              { label: "Mirror", href: " https://example.com/mirror" },
              { label: "Email us", href: "mailto:tours@example.com" },
            ]}
            onFollow={setFollowed}
          >
            Filters keep their place in the address bar, so a filtered view can be shared.
          </TourCallout>
        )}
        <Button ref={exportRef} variant="outline" data-pg="tour-export">Export</Button>
        {step === 3 && (
          <TourCallout {...props} anchorRef={exportRef} title="Take it with you">
            Export writes the current view, filters included, as CSV.
          </TourCallout>
        )}
      </div>
      <div className="pg-row">
        <Button onClick={start} disabled={step > 0} data-pg="tour-start">Start tour</Button>
        {followed && <span data-pg="tour-followed">Followed {followed}</span>}
      </div>
    </div>
  )
}

function UsageDemo() {
  const ref = useRef(null)
  const { step, start, props } = useTour(1)
  return (
    <div className="pg-row" data-pg="tour-usage">
      <Button ref={ref} variant="outline">Export</Button>
      {step > 0 && (
        <TourCallout {...props} anchorRef={ref} title="Export">
          Export writes the current view as CSV.
        </TourCallout>
      )}
      <Button onClick={start} disabled={step > 0}>Start tour</Button>
    </div>
  )
}

function WaitingDemo() {
  const syncRef = useRef(null)
  const [synced, setSynced] = useState(false)
  const { step, start, props } = useTour(1)
  return (
    <div className="pg-row" data-pg="tour-waiting">
      <Button
        ref={syncRef}
        variant="outline"
        data-pg="tour-sync"
        onClick={() => {
          setSynced(true)
          if (step === 1) props.onNext()
        }}
      >
        {synced ? "Synced" : "Sync now"}
      </Button>
      {step === 1 && (
        <TourCallout {...props} anchorRef={syncRef} title="Sync your data" waiting>
          Press Sync now to finish.
        </TourCallout>
      )}
      <Button onClick={start} disabled={step > 0} data-pg="tour-waiting-start">Start tour</Button>
    </div>
  )
}

function ImageDemo() {
  const ref = useRef(null)
  const [src, setSrc] = useState("/tour-callout-missing.png")
  const { step, start, props } = useTour(3)
  const images = [
    { src, alt: "The weekly report" },
    { src: chart, alt: "A rising trend line" },
    { src: "/tour-callout-missing-archive.png" },
  ]
  return (
    <div className="pg-row" data-pg="tour-image">
      <Button ref={ref} variant="outline" data-pg="tour-image-anchor">Reports</Button>
      {step > 0 && (
        <TourCallout
          {...props}
          anchorRef={ref}
          title={["Weekly report", "Trends", "Archive"][step - 1]}
          image={images[step - 1]}
        >
          {["<b>Reports</b> arrive every Monday.", "Each report charts the week's trend.", "Past reports stay a year."][step - 1]}
        </TourCallout>
      )}
      <Button
        onClick={() => {
          setSrc("/tour-callout-missing.png")
          start()
        }}
        disabled={step > 0}
        data-pg="tour-image-start"
      >
        Start tour
      </Button>
    </div>
  )
}

function SideDemo() {
  const ref = useRef(null)
  const { step, start, props } = useTour(1)
  return (
    <div className="pg-row" data-pg="tour-top">
      <Button ref={ref} variant="outline" data-pg="tour-top-anchor">Share</Button>
      {step > 0 && (
        <TourCallout {...props} anchorRef={ref} side="top" title="Share a view">
          Anyone with the link sees what you see.
        </TourCallout>
      )}
      <Button onClick={start} disabled={step > 0} data-pg="tour-top-start">Start tour</Button>
    </div>
  )
}

function DialogDemo() {
  const nameRef = useRef(null)
  const { step, start, props } = useTour(1)
  return (
    <Dialog onOpenChange={(open) => (open ? start() : props.onSkip())}>
      <DialogTrigger as={Button} variant="outline" data-pg="tour-dialog-open">
        Open dialog
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New board</DialogTitle>
          <DialogDescription>Name the board and pick who sees it.</DialogDescription>
        </DialogHeader>
        <Input ref={nameRef} aria-label="Board name" placeholder="Board name" data-pg="tour-dialog-name" />
        {step > 0 && (
          <TourCallout {...props} anchorRef={nameRef} title="Name it">
            Names show in the sidebar.
          </TourCallout>
        )}
        <Select defaultValue="team">
          <SelectTrigger aria-label="Visibility" data-pg="tour-dialog-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="team">Team</SelectItem>
            <SelectItem value="private">Private</SelectItem>
            <SelectItem value="public">Public</SelectItem>
          </SelectContent>
        </Select>
      </DialogContent>
    </Dialog>
  )
}

function RtlDemo() {
  const ref = useRef(null)
  const { step, start, props } = useTour(2)
  return (
    <DirectionProvider dir="rtl">
      <div className="pg-row" data-pg="tour-rtl">
        <Button onClick={start} disabled={step > 0} data-pg="tour-rtl-start">ابدأ الجولة</Button>
        <Button ref={ref} variant="outline" data-pg="tour-rtl-anchor">تصدير</Button>
        {step > 0 && (
          <TourCallout {...props} anchorRef={ref} title="خذه معك">
            يحفظ التصدير العرض الحالي بصيغة CSV.
          </TourCallout>
        )}
      </div>
    </DirectionProvider>
  )
}

export default function TourCalloutPage() {
  return (
    <>
      <h2>Tour Callout</h2>
      <p>A non-modal step of a product tour, pinned to the control it explains, with a notch pointing at it.</p>

      <InstallSnippet slug="tour-callout" />

      <section className="pg-section">
        <h3>Default</h3>
        <p>
          The caller owns the step and renders each callout right after its control. The callout
          paints above the page but keeps that place in the tab order, takes no focus, and rings the
          control while it shows. It hangs below the control, flush with its end, and flips above when
          there is no room below.
        </p>
        <ComponentPreview code={`const [step, setStep] = useState(1)
const next = () => setStep((s) => (s < 3 ? s + 1 : 0))

<Button ref={filterRef}>Filter</Button>
{step === 2 && (
  <TourCallout
    anchorRef={filterRef}
    step={2}
    of={3}
    title="Narrow the list"
    onNext={next}
    onSkip={() => setStep(0)}
  >
    Filters keep their place in the address bar.
  </TourCallout>
)}`}>
          <DefaultDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { TourCallout } from "./ui/tour-callout/tour-callout"
import "./ui/tour-callout/tour-callout.css"

<Button ref={ref}>Export</Button>
<TourCallout anchorRef={ref} step={1} of={1} title="Export" onNext={end}>
  Export writes the current view as CSV.
</TourCallout>`}>
          <UsageDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Waiting for the control</h3>
        <p>
          <code>waiting</code> drops Next, so the step moves on when the caller sees the control used.
          Skip still ends the tour, on the last step too. When a step's button takes focus with it,
          focus returns to the step's control.
        </p>
        <ComponentPreview code={`<TourCallout anchorRef={syncRef} step={1} of={1} title="Sync your data" waiting onSkip={end}>
  Press Sync now to finish.
</TourCallout>`}>
          <WaitingDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Images and links</h3>
        <p>
          An image shows under the body at the callout's width; one that fails to load leaves its alt
          text. A same-origin link's plain click goes to <code>onFollow</code> in place of a page load,
          and a web link (http or https) to another origin opens a new tab with no opener. The body renders as text, so
          markup in a string shows as written.
        </p>
        <ComponentPreview code={`<TourCallout
  anchorRef={ref}
  step={1}
  of={2}
  title="Weekly report"
  image={{ src: "/report.png", alt: "The weekly report" }}
  links={[
    { label: "Filter syntax", href: "#popover" },
    { label: "Example dashboards", href: "https://example.com/dashboards" },
  ]}
  onFollow={(href) => navigate(href)}
  onNext={next}
  onSkip={end}
>
  Reports arrive every Monday.
</TourCallout>`}>
          <ImageDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Above the control</h3>
        <ComponentPreview code={`<TourCallout anchorRef={ref} side="top" title="Share a view" onNext={end}>
  Anyone with the link sees what you see.
</TourCallout>`}>
          <SideDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Inside a dialog</h3>
        <p>
          Rendered inside a modal dialog, the callout stacks above it and joins its focus trap: Tab
          passes into the callout and out again, and Escape still closes the dialog. A listbox opened
          after it paints over it.
        </p>
        <ComponentPreview code={`<DialogContent>
  <Input ref={nameRef} aria-label="Board name" />
  <TourCallout anchorRef={nameRef} title="Name it" onNext={end}>
    Names show in the sidebar.
  </TourCallout>
  <Select>…</Select>
</DialogContent>`}>
          <DialogDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <p>Under <code>DirectionProvider dir="rtl"</code> the callout lines up with the control's end on the left.</p>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  <Button ref={ref}>تصدير</Button>
  <TourCallout anchorRef={ref} step={1} of={2} title="خذه معك" onNext={next} onSkip={end}>
    يحفظ التصدير العرض الحالي بصيغة CSV.
  </TourCallout>
</DirectionProvider>`}>
          <RtlDemo />
        </ComponentPreview>
      </section>

      <ApiReference title="TourCallout" props={[
        { name: "anchorRef", type: "RefObject<Element>", description: "The control the callout points at; it wears a ring while the callout shows" },
        { name: "step", type: "number", default: "1", description: "This step's place in the tour, from 1" },
        { name: "of", type: "number", default: "1", description: "How many steps the tour has" },
        { name: "children", type: "ReactNode", description: "The step's body, rendered as text and elements, never as HTML" },
        { name: "title", type: "ReactNode", description: "The step's heading; with the step count, it names the dialog" },
        { name: "onNext", type: "() => void", description: "Next, or Done on the last step" },
        { name: "onSkip", type: "() => void", description: "Skip, shown on every step but the last, and on a waiting step" },
        { name: "waiting", type: "boolean", default: "false", description: "Hide Next while the step waits on the control" },
        { name: "image", type: "{ src: string, alt?: string }", description: "An image under the body; on error the alt text shows instead" },
        { name: "links", type: "{ label: string, href: string }[]", default: "[]", description: "Links under the body" },
        { name: "onFollow", type: "(href: string) => void", description: "Takes a plain click on a same-origin link in place of navigation" },
        { name: "side", type: '"bottom" | "top"', default: '"bottom"', description: "Preferred side; flips when there is no room" },
        { name: "sideOffset", type: "number", default: "12", description: "Gap between the control and the callout, in px, with room for the notch" },
        { name: "className", type: "string", description: "Additional CSS classes" },
        { name: "...props", type: "HTMLAttributes", description: "Spread onto the callout's root element" },
      ]} />
    </>
  )
}

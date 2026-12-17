import { useState } from "react"
import { Stepper } from "../../ui/stepper/stepper.jsx"
import "../../ui/stepper/stepper.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const LABELS = ["Compute", "Storage", "Access", "Review"]

const at = (current) =>
  LABELS.map((label, index) => ({
    label,
    status: index < current ? "done" : index === current ? "current" : "upcoming",
  }))

export default function StepperPage() {
  const [current, setCurrent] = useState(1)
  const [pressed, setPressed] = useState("Press a step.")
  const steps = at(current).map((step, index) =>
    index === 3 && current < 2 ? { ...step, held: true, reason: "Pick an access key first." } : step,
  )
  const onStep = (index) => {
    if (steps[index].held) setPressed(steps[index].reason)
    else {
      setCurrent(index)
      setPressed(`On ${LABELS[index]}.`)
    }
  }

  return (
    <>
      <h2>Stepper</h2>
      <p>
        A row of numbered steps joined by rules, for a flow that runs in order. Each step is a button, so a reader can go back to one already done, and each carries one of four states: done, current, upcoming or error. A step can also be held until something earlier is finished.
      </p>

      <InstallSnippet slug="stepper" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Stepper
  aria-label="Create instance"
  steps={[
    { label: "Compute", status: "done" },
    { label: "Storage", status: "current" },
    { label: "Access", status: "upcoming" },
    { label: "Review", status: "upcoming" },
  ]}
  onStep={(index) => goTo(index)}
/>`}>
          <Stepper data-pg="stepper-default" className="pg-stepper-demo" aria-label="Create instance" steps={at(1)} />
        </ComponentPreview>
        <p className="pg-desc">
          The current step carries <code>aria-current="step"</code> and a filled tile. Rules up to it fill with the primary color, and the rest stay muted.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Stepper } from "./ui/stepper/stepper"
import "./ui/stepper/stepper.css"

<Stepper aria-label="Checkout" steps={steps} onStep={setStep} />`}>
          <Stepper aria-label="Checkout" steps={at(0).slice(0, 3)} />
        </ComponentPreview>
        <p className="pg-desc">
          The stepper holds no state of its own. You pass each step's status, and <code>onStep</code> tells you which step was pressed.
        </p>
      </section>

      <section className="pg-section">
        <h3>Held and error</h3>
        <ComponentPreview code={`<Stepper
  aria-label="Deploy"
  steps={[
    { label: "Source", status: "error", reason: "" },
    { label: "Build", status: "done", reason: "Built 2 minutes ago." },
    { label: "Configure", status: "current" },
    { label: "Release", held: true, reason: "Approve the change first." },
    { label: "Verify", status: "skipped" },
    { label: "Notify", status: "error", reason: "No webhook is set." },
  ]}
/>`}>
          <Stepper
            data-pg="stepper-states"
            aria-label="Deploy"
            steps={[
              { label: "Source", status: "error", reason: "" },
              { label: "Build", status: "done", reason: "Built 2 minutes ago." },
              { label: "Configure", status: "current" },
              { label: "Release", held: true, reason: "Approve the change first." },
              { label: "Verify", status: "skipped" },
              { label: "Notify", status: "error", reason: "No webhook is set." },
            ]}
          />
        </ComponentPreview>
        <p className="pg-desc">
          A held step stays focusable and pressable with <code>aria-disabled</code>, and its <code>reason</code> becomes its description. A done step describes itself as done, ahead of any reason. A step in error describes itself with its reason, or with "Needs attention" when it has none. A status the stepper does not know reads as upcoming.
        </p>
      </section>

      <section className="pg-section">
        <h3>Moving between steps</h3>
        <ComponentPreview code={`const [current, setCurrent] = useState(1)

<Stepper
  aria-label="Create instance"
  steps={steps}
  onStep={(index) => {
    if (steps[index].held) showReason(steps[index].reason)
    else setCurrent(index)
  }}
/>`}>
          <div>
            <Stepper data-pg="stepper-live" aria-label="Create instance, live" steps={steps} onStep={onStep} />
            <p className="pg-desc" data-pg="stepper-readout" aria-live="polite">{pressed}</p>
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          <code>onStep</code> fires for a held step too, so the page can say why it waits. Review stays held until you reach Access.
        </p>
      </section>

      <section className="pg-section">
        <h3>Finished</h3>
        <ComponentPreview code={`<Stepper aria-label="Checkout" steps={steps.map((step) => ({ ...step, status: "done" }))} />`}>
          <Stepper
            data-pg="stepper-finished"
            aria-label="Checkout, finished"
            steps={LABELS.slice(0, 3).map((label) => ({ label, status: "done" }))}
          />
        </ComponentPreview>
        <p className="pg-desc">
          With no current step, the rules fill up to the last step that is done.
        </p>
      </section>

      <section className="pg-section">
        <h3>Narrow</h3>
        <ComponentPreview code={`<div style={{ maxWidth: "16rem" }}>
  <Stepper aria-label="Create instance" steps={steps} />
</div>`}>
          <div data-pg="stepper-narrow" style={{ maxWidth: "16rem" }}>
            <Stepper aria-label="Create instance, narrow" steps={at(2)} />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Labels stay on one line. When the steps outgrow their box, the row scrolls sideways inside itself and the page does not.
        </p>
      </section>

      <section className="pg-section">
        <h3>Single step and none</h3>
        <ComponentPreview code={`<Stepper aria-label="Upload" steps={[{ label: "Upload", status: "current" }]} />
<Stepper aria-label="Nothing" steps={[]} />`}>
          <div data-pg="stepper-single">
            <Stepper aria-label="Upload" steps={[{ label: "Upload", status: "current" }]} />
          </div>
          <div data-pg="stepper-empty">
            <Stepper aria-label="Nothing" steps={[]} />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          One step draws no rule, and an empty list draws nothing at all.
        </p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Stepper aria-label="إنشاء خادم" steps={steps} />
</div>`}>
          <div dir="rtl" data-pg="stepper-rtl">
            <Stepper
              aria-label="إنشاء خادم"
              steps={[
                { label: "الحوسبة", status: "done" },
                { label: "التخزين", status: "current" },
                { label: "الوصول", status: "upcoming" },
              ]}
            />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          The row runs from the inline start, so under <code>dir="rtl"</code> the first step sits on the right.
        </p>
      </section>

      <ApiReference props={[
        { name: "steps", type: "{ label, status?, held?, reason? }[]", description: "The steps in order. status is done, current, upcoming or error; any other value reads as upcoming" },
        { name: "steps[].held", type: "boolean", default: "false", description: "Marks the step aria-disabled; it stays focusable and still calls onStep" },
        { name: "steps[].reason", type: "ReactNode", description: "The step's description, read by assistive technology; a step in error with none, or an empty one, reads \"Needs attention\"" },
        { name: "onStep", type: "(index: number) => void", description: "Called with the pressed step's index, held steps included" },
        { name: "className", type: "string", description: "Additional CSS classes on the list" },
      ]} />
    </>
  )
}

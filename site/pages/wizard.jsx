import { useState } from "react"
import { Wizard, WizardPanel } from "../../ui/wizard/wizard.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "../../ui/dialog/dialog.jsx"
import { Field, FieldLabel } from "../../ui/field/field.jsx"
import { Input } from "../../ui/input/input.jsx"
import { Label } from "../../ui/label/label.jsx"
import "../../ui/wizard/wizard.css"
import "../../ui/stepper/stepper.css"
import "../../ui/dialog/dialog.css"
import "../../ui/button/button.css"
import "../../ui/checkbox/checkbox.css"
import "../../ui/field/field.css"
import "../../ui/input/input.css"
import "../../ui/label/label.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const STEPS = [
  { id: "name", label: "Name" },
  { id: "size", label: "Size" },
  { id: "review", label: "Review" },
]

const FOUR = [STEPS[0], STEPS[1], { id: "tags", label: "Tags" }, STEPS[2]]

const TAGS = ["Team", "Owner", "Cost center", "Region", "Backup window", "Maintenance window", "Ticket"]

function ServerWizard({ pg, steps = STEPS, initialName = "", blocked = {}, tags = false, onSubmit, ...props }) {
  const [name, setName] = useState(initialName)
  const [cpus, setCpus] = useState("2")
  const [said, setSaid] = useState("")
  const [refusals, setRefusals] = useState(0)
  const named = name.trim() !== ""
  return (
    <>
      <Wizard
        data-pg={pg}
        steps={steps}
        canPass={(id) => !blocked[id] && (id !== "name" || named)}
        reasonOf={(id) => blocked[id] ?? (id === "name" && !named ? "Name the server first." : null)}
        onBlocked={({ held, asked }) => {
          setSaid(`Held at ${held}, asked for ${asked}.`)
          setRefusals((n) => n + 1)
        }}
        onSubmit={onSubmit ?? (() => setSaid(`Created ${name.trim()}.`))}
        onCancel={() => setSaid("Canceled.")}
        submitLabel="Create"
        {...props}
      >
        <WizardPanel step="name" keepMounted className="pg-wizard-panel">
          <Field>
            <FieldLabel htmlFor={`${pg}-name`}>Name</FieldLabel>
            <Input id={`${pg}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="web-1" />
          </Field>
          {tags &&
            TAGS.map((tag) => (
              <Field key={tag}>
                <FieldLabel htmlFor={`${pg}-${tag}`}>{tag}</FieldLabel>
                <Input id={`${pg}-${tag}`} />
              </Field>
            ))}
        </WizardPanel>
        <WizardPanel step="size" keepMounted>
          <Field>
            <FieldLabel htmlFor={`${pg}-cpus`}>vCPUs</FieldLabel>
            <Input id={`${pg}-cpus`} type="number" min="1" value={cpus} onChange={(event) => setCpus(event.target.value)} />
          </Field>
        </WizardPanel>
        <WizardPanel step="tags">
          <Field>
            <FieldLabel htmlFor={`${pg}-team`}>Team</FieldLabel>
            <Input id={`${pg}-team`} />
          </Field>
        </WizardPanel>
        <WizardPanel step="review">
          <p className="pg-desc">
            {named ? name.trim() : "An unnamed server"} with {cpus} vCPUs.
          </p>
        </WizardPanel>
      </Wizard>
      <p className="pg-desc" data-pg={`${pg}-readout`} data-refusals={refusals} aria-live="polite">
        {said}
      </p>
    </>
  )
}

const DEMO = { inlineSize: "100%", maxInlineSize: "32rem" }

function HeldDemo() {
  const [quota, setQuota] = useState(true)
  const [quick, setQuick] = useState(false)
  const [terms, setTerms] = useState(true)
  const [step, setStep] = useState("review")
  return (
    <div style={DEMO}>
      <ServerWizard
        pg="wz-held"
        initialName="web-1"
        steps={quick ? STEPS.filter((s) => s.id !== "size") : STEPS}
        step={step}
        onStepChange={setStep}
        blocked={{ ...(quota && { size: "Over the vCPU quota." }), ...(!terms && { review: "Accept the terms first." }) }}
      />
      <p className="pg-desc" data-pg="wz-held-step">
        The page holds step {step}.
      </p>
      <div className="pg-row">
        <Checkbox id="wz-quota" checked={quota} onCheckedChange={setQuota} />
        <Label htmlFor="wz-quota">Over quota</Label>
        <Checkbox id="wz-quick" checked={quick} onCheckedChange={setQuick} />
        <Label htmlFor="wz-quick">Skip sizing</Label>
        <Checkbox id="wz-terms" checked={terms} onCheckedChange={setTerms} />
        <Label htmlFor="wz-terms">Terms accepted</Label>
      </div>
    </div>
  )
}

function RefusingDemo() {
  const [step, setStep] = useState("name")
  return (
    <div data-pg="wz-refuse" style={DEMO}>
      <Wizard steps={STEPS} step={step} onStepChange={() => {}} submitLabel="Create">
        {STEPS.map((s) => (
          <WizardPanel key={s.id} step={s.id}>
            <p className="pg-desc">The {s.label.toLowerCase()} panel.</p>
          </WizardPanel>
        ))}
      </Wizard>
      <Button type="button" variant="outline" id="wz-refuse-size" onClick={() => setStep("size")}>
        Show size
      </Button>
    </div>
  )
}

function SendDemo() {
  const [busy, setBusy] = useState(false)
  const [hold, setHold] = useState(false)
  const [sent, setSent] = useState(0)
  const [error, setError] = useState(null)
  const send = () => {
    setSent((n) => n + 1)
    setBusy(true)
    setError(null)
    setTimeout(() => {
      setBusy(false)
      setError("The name web-1 is taken.")
    }, 1500)
  }
  return (
    <div style={DEMO}>
      <ServerWizard
        pg="wz-send"
        initialName="web-1"
        defaultStep="review"
        busy={busy || hold}
        error={error}
        submitLabel={busy ? "Creating…" : "Create"}
        onSubmit={send}
      />
      <p className="pg-desc" data-pg="wz-sent">
        Sent {sent} {sent === 1 ? "time" : "times"}.
      </p>
      <div className="pg-row">
        <Checkbox id="wz-busy" checked={hold} onCheckedChange={setHold} />
        <Label htmlFor="wz-busy">Busy</Label>
      </div>
    </div>
  )
}

function LateDemo() {
  const [loaded, setLoaded] = useState(false)
  return (
    <div data-pg="wz-late" style={DEMO}>
      <Button type="button" variant="outline" onClick={() => setLoaded((was) => !was)}>
        {loaded ? "Clear steps" : "Load steps"}
      </Button>
      <Wizard steps={loaded ? STEPS : []} defaultStep="gone">
        {STEPS.map((s) => (
          <WizardPanel key={s.id} step={s.id}>
            <p className="pg-desc">The {s.label.toLowerCase()} panel.</p>
          </WizardPanel>
        ))}
      </Wizard>
    </div>
  )
}

function LateOwnedDemo() {
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState("review")
  return (
    <div data-pg="wz-late-owned" style={DEMO}>
      <Button type="button" variant="outline" onClick={() => setLoaded((was) => !was)}>
        {loaded ? "Clear draft" : "Load saved draft"}
      </Button>
      <p className="pg-desc" data-pg="wz-late-owned-step">
        The page holds step {step}.
      </p>
      <Wizard steps={loaded ? STEPS : []} step={step} onStepChange={setStep}>
        {STEPS.map((s) => (
          <WizardPanel key={s.id} step={s.id}>
            <p className="pg-desc">The {s.label.toLowerCase()} panel.</p>
          </WizardPanel>
        ))}
      </Wizard>
    </div>
  )
}

export default function WizardPage() {
  return (
    <>
      <h2>Wizard</h2>
      <p>
        A form split into steps over a stepper rail. Continue moves on only while the step can be passed, Back returns, and the last step submits. Steps on the rail are jumps once every step before them can be passed, and a panel can stay mounted while hidden so what was typed in it survives a trip to another step.
      </p>

      <InstallSnippet slug="wizard" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const [name, setName] = useState("")

<Wizard
  steps={[
    { id: "name", label: "Name" },
    { id: "size", label: "Size" },
    { id: "review", label: "Review" },
  ]}
  canPass={(id) => id !== "name" || name.trim() !== ""}
  reasonOf={(id) => (id === "name" ? "Name the server first." : null)}
  onCancel={close}
  onSubmit={create}
  submitLabel="Create"
>
  <WizardPanel step="name" keepMounted>…</WizardPanel>
  <WizardPanel step="size" keepMounted>…</WizardPanel>
  <WizardPanel step="review">…</WizardPanel>
</Wizard>`}>
          <div style={DEMO}>
            <ServerWizard pg="wz-default" />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Continue stays focusable while the step is held, with its reason shown above the footer and read as its description. Enter in a field does what Continue does, and an Enter that ends an IME composition does nothing. The first step offers Cancel where later steps offer Back.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Wizard, WizardPanel } from "./ui/wizard/wizard"
import "./ui/wizard/wizard.css"

<Wizard steps={steps} step={step} onStepChange={setStep} onSubmit={send} submitLabel="Send">
  <WizardPanel step="details">…</WizardPanel>
  <WizardPanel step="confirm">…</WizardPanel>
</Wizard>`}>
          <Wizard aria-label="Usage" steps={[{ id: "only", label: "Only" }]} submitLabel="Send">
            <WizardPanel step="only">
              <p className="pg-desc">One step, so the footer offers only Send.</p>
            </WizardPanel>
          </Wizard>
        </ComponentPreview>
        <p className="pg-desc">
          The wizard is a form. Pass <code>step</code> and <code>onStepChange</code> to own the step, or <code>defaultStep</code> to let it keep its own. Panels match steps by <code>id</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>Held and in error</h3>
        <ComponentPreview code={`<Wizard
  steps={steps}
  defaultStep="review"
  canPass={(id) => id !== "size" || !overQuota}
  reasonOf={(id) => (id === "size" ? "Over the vCPU quota." : null)}
  onBlocked={({ held, asked }) => say(\`Held at \${held}, asked for \${asked}.\`)}
  submitLabel="Create"
>…</Wizard>`}>
          <HeldDemo />
        </ComponentPreview>
        <p className="pg-desc">
          A step behind the current one that can no longer be passed shows as in error, with its reason. Create, or a press on any step past it, lands on that step and calls <code>onBlocked</code> with the step that holds and the step asked for. When the list drops the shown step, the wizard shows the first and hands it to <code>onStepChange</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>Sending</h3>
        <ComponentPreview code={`<Wizard busy={sending} error={refusal} submitLabel={sending ? "Creating…" : "Create"} onSubmit={send}>…</Wizard>`}>
          <SendDemo />
        </ComponentPreview>
        <ComponentPreview code={`<Wizard steps={steps} defaultStep="size" canPass={canPass}>…</Wizard>`}>
          <div style={DEMO}>
            <ServerWizard pg="wz-four" steps={FOUR} defaultStep="size" />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Continue past a step behind that cannot be passed lands on that step too.
        </p>
        <ComponentPreview code={`<Wizard steps={steps} step={step} onStepChange={() => {}}>…</Wizard>`}>
          <RefusingDemo />
        </ComponentPreview>
        <p className="pg-desc">
          An owner that ignores <code>onStepChange</code> keeps the step where it is, and a later change of its own takes no focus.
        </p>
        <p className="pg-desc">
          The last step submits once per press, so a double click sends once. While <code>busy</code>, Back, the submit and the rail hold. An <code>error</code> shows above the footer as an alert.
        </p>
      </section>

      <section className="pg-section">
        <h3>In a dialog</h3>
        <ComponentPreview code={`<Dialog>
  <DialogTrigger as={Button}>New server</DialogTrigger>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>New server</DialogTitle>
    </DialogHeader>
    <Wizard steps={steps} submitLabel="Create">…</Wizard>
  </DialogContent>
</Dialog>`}>
          <div data-pg="wz-dialog">
            <Dialog>
              <DialogTrigger as={Button} variant="outline">
                New server
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New server</DialogTitle>
                </DialogHeader>
                <ServerWizard pg="wz-dialog-wizard" tags />
              </DialogContent>
            </Dialog>
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          Inside a dialog the panels scroll on their own, under a rail and footer that stay put.
        </p>
      </section>

      <section className="pg-section">
        <h3>Rail actions and your own footer</h3>
        <ComponentPreview code={`<Wizard steps={steps} railActions={<Button type="button" variant="outline" size="sm">Save draft</Button>} footer={<Button type="submit">Save now</Button>}>…</Wizard>
<Wizard steps={steps} footer={null}>…</Wizard>`}>
          <div style={DEMO}>
            <ServerWizard
              pg="wz-actions"
              className="pg-wizard-demo"
              initialName="web-1"
              railActions={
                <Button type="button" variant="outline" size="sm">
                  Save draft
                </Button>
              }
              footer={<Button type="submit">Save now</Button>}
            />
            <ServerWizard
              pg="wz-bare"
              initialName="web-1"
              footer={null}
              onKeyDown={(event) => event.key === "Escape" && event.currentTarget.dispatchEvent(new CustomEvent("wz-escape"))}
            />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          <code>railActions</code> sit beside the rail, ahead of the panel in tab order. A <code>footer</code> replaces Back, Cancel and Continue, and <code>null</code> draws none.
        </p>
      </section>

      <section className="pg-section">
        <h3>Single step and none</h3>
        <ComponentPreview code={`<Wizard steps={[{ id: "upload", label: "Upload" }, needsReview && { id: "review", label: "Review" }]} submitLabel="Upload">…</Wizard>
<Wizard steps={[]} />`}>
          <div data-pg="wz-single" style={DEMO}>
            <Wizard
              steps={[{ id: "upload", label: "Upload" }, false]}
              submitLabel="Upload"
              onSubmit={() => document.dispatchEvent(new CustomEvent("wz-upload"))}
            >
              <WizardPanel step="upload">
                <p className="pg-desc">Nothing to choose.</p>
              </WizardPanel>
            </Wizard>
          </div>
          <div data-pg="wz-empty">
            <Wizard steps={[]} />
            <Wizard />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          One step offers only its submit, with Cancel beside it when <code>onCancel</code> is set, and a falsy entry in the list is skipped, so a step can be conditional. An empty or missing list draws nothing.
        </p>
        <ComponentPreview code={`<Wizard steps={loaded ? steps : []} defaultStep="gone">…</Wizard>`}>
          <LateDemo />
        </ComponentPreview>
        <ComponentPreview code={`<Wizard steps={loaded ? steps : []} step={savedStep} onStepChange={setStep}>…</Wizard>`}>
          <LateOwnedDemo />
        </ComponentPreview>
        <p className="pg-desc">
          Steps that arrive after mount show the owner's <code>step</code> or <code>defaultStep</code>, or the first step when the list lacks it, and take no focus from the page. Uncontrolled, a list that empties and refills starts over the same way; a controlled owner's <code>step</code> stands whenever the list holds it. A step change made from outside the wizard leaves focus where it is.
        </p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Wizard steps={steps} submitLabel="إنشاء">…</Wizard>
</div>`}>
          <div dir="rtl" style={DEMO}>
            <ServerWizard pg="wz-rtl" initialName="web-1" submitLabel="إنشاء" cancelLabel="إلغاء" />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          The rail runs from the inline start, and the footer's buttons sit at the inline end, so under <code>dir="rtl"</code> both mirror.
        </p>
      </section>

      <ApiReference props={[
        { name: "steps", type: "{ id, label }[]", description: "The steps in order, each id unique. No steps draws nothing" },
        { name: "step", type: "string", description: "The shown step's id, when controlled. An id the list lacks shows the first step and hands it to onStepChange" },
        { name: "defaultStep", type: "string", description: "The first step shown, when uncontrolled" },
        { name: "onStepChange", type: "(id: string) => void", description: "Called with the step to show, and with the first step when step or defaultStep names none in the list" },
        { name: "canPass", type: "(id: string) => boolean", default: "() => true", description: "Whether a step can be left forward; Continue, Enter, the rail and the submit all ask it" },
        { name: "reasonOf", type: "(id: string) => ReactNode", description: "Why a step cannot be passed; shown above the footer as a held Continue's description, and read on held rail steps" },
        { name: "onBlocked", type: "({ held, asked }) => void", description: "Called when a press asks past a step that cannot be passed; held is that step, asked the step pressed" },
        { name: "onSubmit", type: "() => void", description: "Called once per press on the last step, when every step can be passed" },
        { name: "submitLabel", type: "ReactNode", default: '"Submit"', description: "The last step's button" },
        { name: "onCancel", type: "() => void", description: "Shows Cancel on the first step" },
        { name: "cancelLabel", type: "ReactNode", default: '"Cancel"', description: "The Cancel button's label" },
        { name: "busy", type: "boolean", default: "false", description: "Holds Back, the submit and the rail; nothing is sent" },
        { name: "error", type: "ReactNode", description: "A refusal, shown above the footer with role=\"alert\"" },
        { name: "footer", type: "ReactNode", description: "Replaces the footer's buttons; null draws none" },
        { name: "railActions", type: "ReactNode", description: "Controls beside the rail" },
        { name: "WizardPanel step", type: "string", description: "The step a panel belongs to; the panel is a region named for the step's label" },
        { name: "WizardPanel keepMounted", type: "boolean", default: "false", description: "Keeps the panel mounted and hidden while another step shows" },
      ]} />
    </>
  )
}

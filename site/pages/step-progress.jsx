import { useState } from "react"
import { StepProgress } from "../../ui/step-progress/step-progress.jsx"
import "../../ui/progress/progress.css"
import "../../ui/spinner/spinner.css"
import "../../ui/step-progress/step-progress.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ui/table/table.jsx"
import "../../ui/table/table.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const stack = { display: "flex", flexDirection: "column", gap: "1rem" }
const jobs = [
  { name: "Nightly backup", step: 3, steps: 9, live: true },
  { name: "Restore staging", step: 1, steps: 4, pct: 40, live: true },
  { name: "Rotate keys", step: 5, steps: 5, tone: "success" },
  { name: "Migrate volumes", step: 2, steps: 6, tone: "error" },
]
const edges = [
  ["No steps yet", { step: 0, steps: 0, live: true }],
  ["Step past the end", { step: 12, steps: 9 }],
  ["Negative step", { step: -2, steps: 9 }],
  ["No step given", { steps: 9 }],
  ["One step short", { step: 399, steps: 400, live: true }],
  ["Percent past 100", { step: 1, steps: 4, pct: 140 }],
  ["Percent below 0", { step: 1, steps: 4, pct: -10 }],
]

function Advance() {
  const [step, setStep] = useState(1)
  return (
    <div data-pg="sp-advance" style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
      <StepProgress label="Deploy" step={step} steps={4} live={step < 4} />
      <Button variant="outline" size="sm" onClick={() => setStep((s) => (s >= 4 ? 1 : s + 1))}>
        {step >= 4 ? "Restart" : "Next step"}
      </Button>
    </div>
  )
}

export default function StepProgressPage() {
  return (
    <>
      <h2>Step Progress</h2>
      <p>
        A compact &quot;step N of M&quot; bar for a job that runs in steps, with a spinner beside it while the job is
        still running. It is small enough to sit in a table cell.
      </p>

      <InstallSnippet slug="step-progress" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<StepProgress step={3} steps={9} live />`}>
          <div data-pg="sp-live">
            <StepProgress step={3} steps={9} live />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { StepProgress } from "./ui/step-progress/step-progress"
import "./ui/progress/progress.css"
import "./ui/spinner/spinner.css"
import "./ui/step-progress/step-progress.css"

<StepProgress step={3} steps={9} live />`}>
          <StepProgress step={3} steps={9} live />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Running and finished</h3>
        <p>
          Pass <code>live</code> while the job runs: the spinner shows beside the bar and the bar is marked busy for
          screen readers. Leave it off once the job has stopped and the bar shows alone. A screen reader hears the
          label and then &quot;Step 3 of 9&quot;.
        </p>
        <ComponentPreview code={`<StepProgress step={3} steps={9} live />
<StepProgress step={9} steps={9} />`}>
          <div data-pg="sp-states" style={stack}>
            <StepProgress label="Running" step={3} steps={9} live />
            <StepProgress label="Finished" step={9} steps={9} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Label and percent</h3>
        <p>
          <code>label</code> names the bar (&quot;Progress&quot; by default). A step can take far longer than the
          others, so <code>pct</code> sets the fill directly when the job knows its own percentage; the step count
          still says which step it is on.
        </p>
        <ComponentPreview code={`<StepProgress label="Restore" step={1} steps={4} pct={40} live />`}>
          <div data-pg="sp-pct">
            <StepProgress label="Restore" step={1} steps={4} pct={40} live />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Tone</h3>
        <p>
          <code>tone</code> takes the same <code>success</code>, <code>warning</code> and <code>error</code> colors
          as Progress.
        </p>
        <ComponentPreview code={`<StepProgress step={5} steps={5} tone="success" />
<StepProgress step={4} steps={6} tone="warning" live />
<StepProgress step={2} steps={6} tone="error" />`}>
          <div data-pg="sp-tone" style={stack}>
            <StepProgress label="Succeeded" step={5} steps={5} tone="success" />
            <StepProgress label="Retrying" step={4} steps={6} tone="warning" live />
            <StepProgress label="Failed" step={2} steps={6} tone="error" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>In a table</h3>
        <p>The bar keeps a fixed width, so a column of them lines up whatever the step counts are.</p>
        <ComponentPreview code={`<TableCell>
  <StepProgress className="job-progress" label={job.name} step={job.step} steps={job.steps} pct={job.pct} live={job.live} />
</TableCell>`}>
          <div data-pg="sp-table" style={{ width: "100%" }}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Progress</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map(({ name, ...job }) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell>
                      <StepProgress className="job-progress" label={name} {...job} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Moving on</h3>
        <p>
          The fill slides to its new length over <code>--motion-medium</code>. With reduced motion it jumps
          straight there.
        </p>
        <ComponentPreview code={`<StepProgress label="Deploy" step={step} steps={4} live={step < 4} />`}>
          <Advance />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Out of range</h3>
        <p>
          With no steps the bar is empty and reads &quot;No steps&quot;. A step past the end shows a full bar, a
          negative or missing step an empty one, and a percentage stays between 0 and 100.
        </p>
        <ComponentPreview code={`<StepProgress step={0} steps={0} live />
<StepProgress step={12} steps={9} />`}>
          <div data-pg="sp-edges" style={stack}>
            {edges.map(([name, props]) => (
              <StepProgress key={name} label={name} {...props} />
            ))}
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <p>The fill grows from the right in right-to-left text.</p>
        <ComponentPreview code={`<div dir="rtl"><StepProgress step={3} steps={10} live /></div>`}>
          <div data-pg="sp-rtl" dir="rtl">
            <StepProgress label="Right to left" step={3} steps={10} live />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "step", type: "number", description: "The step the job is on. Held between 0 and steps" },
        { name: "steps", type: "number", description: "How many steps the job has. 0 reads \"No steps\" and, without pct, shows an empty bar" },
        { name: "pct", type: "number", description: "Sets the fill as a percentage instead of step / steps. Held between 0 and 100" },
        { name: "label", type: "string", default: '"Progress"', description: "The bar's accessible name" },
        { name: "live", type: "boolean", default: "false", description: "Shows the spinner and marks the bar busy" },
        { name: "tone", type: '"success" | "warning" | "error"', description: "Colors the bar, as on Progress" },
        { name: "className", type: "string", description: "Additional CSS classes on the root" },
      ]} />
    </>
  )
}

import { useState } from "react"
import { TimePicker } from "../../ui/time-picker/time-picker.jsx"
import "../../ui/time-picker/time-picker.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const pad = (n) => String(n).padStart(2, "0")

export default function TimePickerPage() {
  const [time, setTime] = useState({ hour: 14, minute: 30, second: 0 })
  const [time24, setTime24] = useState({ hour: 14, minute: 30, second: 0 })
  const [timeSec, setTimeSec] = useState({ hour: 9, minute: 15, second: 45 })

  return (
    <>
      <h2>Time Picker</h2>
      <p>Segmented hour / minute / second fields you type digits into or step with the arrow keys, with locale-aware 12- or 24-hour display. The value is a plain <code>{"{ hour, minute, second }"}</code> object, not a <code>Date</code>. A typed time outside <code>min</code> and <code>max</code> stays on screen while you finish it; Enter or leaving the picker moves it to the nearest bound. The time reads left to right on a right-to-left page too.</p>

      <InstallSnippet slug="time-picker" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`import { TimePicker } from "./ui/time-picker/time-picker"
import "./ui/time-picker/time-picker.css"

const [time, setTime] = useState({ hour: 14, minute: 30, second: 0 })

<TimePicker value={time} onValueChange={setTime} />`}>
          <div className="pg-row">
            <TimePicker value={time} onValueChange={setTime} data-pg="dp-time-12h" />
            <span className="pg-detail" data-pg="dp-time-12h-state">
              {pad(time.hour)}:{pad(time.minute)}
            </span>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { TimePicker } from "./ui/time-picker/time-picker"
import "./ui/time-picker/time-picker.css"

const [time, setTime] = useState({ hour: 9, minute: 30, second: 0 })

<TimePicker value={time} onValueChange={setTime} />`}>
          <p style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }}>See the live demos below.</p>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>24-hour (forced)</h3>
        <ComponentPreview code={`<TimePicker value={time24} onValueChange={setTime24} hour12={false} />`}>
          <div className="pg-row">
            <TimePicker value={time24} onValueChange={setTime24} hour12={false} data-pg="dp-time-24h" />
            <span className="pg-detail" data-pg="dp-time-24h-state">
              {pad(time24.hour)}:{pad(time24.minute)}
            </span>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>With seconds</h3>
        <ComponentPreview code={`<TimePicker value={timeSec} onValueChange={setTimeSec} showSeconds />`}>
          <div className="pg-row">
            <TimePicker value={timeSec} onValueChange={setTimeSec} showSeconds data-pg="dp-time-sec" />
            <span className="pg-detail" data-pg="dp-time-sec-state">
              {pad(timeSec.hour)}:{pad(timeSec.minute)}:{pad(timeSec.second)}
            </span>
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "value", type: "{ hour, minute, second }", description: "Controlled value (24h internal)" },
        { name: "defaultValue", type: "{ hour, minute, second }", description: "Initial value (uncontrolled)" },
        { name: "onValueChange", type: "(value) => void", description: "Called on every change; a typed time outside min and max is not reported until it is back inside or clamped" },
        { name: "locale", type: "string", default: '"en-US"', description: "BCP 47 locale tag; derives the 12h or 24h default. Unset, it follows the nearest DirectionProvider's" },
        { name: "hour12", type: "boolean", description: "Override locale's hour cycle" },
        { name: "showSeconds", type: "boolean", default: "false", description: "Show seconds segment" },
        { name: "step", type: "number", default: "1", description: "Minutes step" },
        { name: "min", type: "{ hour, minute }", description: "Minimum clamp bound (24h)" },
        { name: "max", type: "{ hour, minute }", description: "Maximum clamp bound (24h)" },
        { name: "disabled", type: "boolean", description: "Disables all segments" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

import { useState } from "react"
import { InputGroup, InputGroupAddon, InputGroupText } from "../../ui/input-group/input-group.jsx"
import { Slider, SliderInput } from "../../ui/slider/slider.jsx"
import "../../ui/input/input.css"
import "../../ui/input-group/input-group.css"
import "../../ui/slider/slider.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

export default function SliderPage() {
  const [volume, setVolume] = useState([50])
  return (
    <>
      <h2>Slider</h2>
      <p>Selects a value or range from a continuous scale. Drag, click the track, or use arrow keys.</p>

      <InstallSnippet slug="slider" />

      <section className="pg-section">
        <h3>Default</h3>
        <div className="pg-row" style={{ width: "60%" }}>
          <Slider defaultValue={[33]} aria-label="Default" />
        </div>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Slider } from "./ui/slider/slider"
import "./ui/slider/slider.css"

<Slider defaultValue={[33]} aria-label="Volume" />`}>
          <div style={{ width: "60%" }}>
            <Slider defaultValue={[50]} aria-label="Usage demo" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Range (two thumbs)</h3>
        <p>
          Pass two entries in the value array for a range slider. Each
          thumb clamps at the other so they cannot cross: dragging one into
          the other hands the drag over, which also pulls two thumbs on the
          same value apart. Clicking the track moves the nearest thumb.
        </p>
        <div className="pg-row" style={{ width: "60%" }}>
          <Slider defaultValue={[25, 75]} aria-label="Range" />
        </div>
      </section>

      <section className="pg-section">
        <h3>Accessible name</h3>
        <p>
          Each thumb takes its name from <code>aria-label</code> or{" "}
          <code>aria-labelledby</code>. With two thumbs the names end in
          "minimum" and "maximum"; with more, in "1 of 3" and so on.
        </p>
        <ComponentPreview code={`<span id="price-label">Price</span>
<Slider defaultValue={[20, 80]} aria-labelledby="price-label" />`}>
          <div style={{ width: "60%" }}>
            <span id="slider-price-label">Price</span>
            <Slider defaultValue={[20, 80]} aria-labelledby="slider-price-label" />
            <span id="slider-zoom-label">Zoom</span>
            <Slider defaultValue={[50]} aria-labelledby="slider-zoom-label" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Controlled</h3>
        <p>
          Wire <code>value</code> and <code>onValueChange</code> for a
          controlled slider. The value is always an array (one entry per
          thumb), even for single-thumb sliders.
        </p>
        <div className="pg-row" style={{ width: "60%" }}>
          <Slider value={volume} onValueChange={setVolume} aria-label="Volume" />
          <span style={{ minWidth: "3ch" }}>{volume[0]}</span>
        </div>
      </section>

      <section className="pg-section">
        <h3>Step + disabled</h3>
        <p>
          <code>step</code> snaps the value to a grid. <code>disabled</code>{" "}
          prevents pointer and keyboard interaction and removes the thumb
          from the tab order.
        </p>
        <div className="pg-row" style={{ width: "60%", flexDirection: "column", alignItems: "stretch", gap: "1.5rem" }}>
          <Slider defaultValue={[40]} step={10} aria-label="Step 10" />
          <Slider defaultValue={[60]} disabled aria-label="Disabled" />
        </div>
      </section>

      <section className="pg-section">
        <h3>Vertical</h3>
        <p>
          Set <code>orientation=&quot;vertical&quot;</code> for a vertical
          axis. ArrowUp increments and ArrowDown decrements, matching the
          visual direction.
        </p>
        <div className="pg-row" style={{ height: "12rem" }}>
          <Slider defaultValue={[30]} orientation="vertical" aria-label="Vertical" />
        </div>
      </section>

      <section className="pg-section">
        <h3>Custom Bounds</h3>
        <p>
          Override <code>min</code> and <code>max</code> to set the value
          range. The thumb position, keyboard steps, and ARIA attributes
          all reflect the custom bounds.
        </p>
        <ComponentPreview code={`<Slider defaultValue={[2023]} min={2000} max={2030} aria-label="Year" />`}>
          <div style={{ width: "60%" }}>
            <Slider defaultValue={[2023]} min={2000} max={2030} aria-label="Year" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Fine Step</h3>
        <p>
          A fractional <code>step</code> works for precision controls.
          The value is rounded to the step's decimal places so 0.1 steps
          never produce 0.30000000000000004.
        </p>
        <ComponentPreview code={`<Slider defaultValue={[0.5]} min={0} max={1} step={0.1} aria-label="Opacity" />`}>
          <div style={{ width: "60%" }}>
            <Slider defaultValue={[0.5]} min={0} max={1} step={0.1} aria-label="Opacity" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Ticks</h3>
        <p>
          <code>tickStep</code> draws a mark at each multiple of the number you
          pass; <code>tickCount</code> draws that many, evenly spaced. The
          marks include <code>min</code> and <code>max</code>; another mark
          closer than half a spacing to either is left out. <code>tickLabels</code> writes
          the values beside the marks, shortened for large numbers. Marks are
          hidden from screen readers, which read the value from the thumb.
        </p>
        <ComponentPreview code={`<Slider defaultValue={[2500]} max={10000} step={50} tickStep={2500} tickLabels aria-label="Storage" />
<Slider defaultValue={[50]} tickCount={5} aria-label="Balance" />
<Slider defaultValue={[50]} tickStep={25} tickLabels orientation="vertical" aria-label="Level" />`}>
          <div style={{ width: "60%", display: "flex", flexDirection: "column", gap: "2rem" }}>
            <Slider defaultValue={[2500]} max={10000} step={50} tickStep={2500} tickLabels aria-label="Storage" />
            <Slider defaultValue={[50]} tickCount={5} aria-label="Balance" />
            <div style={{ height: "12rem", display: "flex" }}>
              <Slider defaultValue={[50]} tickStep={25} tickLabels orientation="vertical" aria-label="Level" />
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>With an input</h3>
        <p>
          <code>SliderInput</code> is a number input for typing an exact value.
          Give it the same <code>value</code> and <code>onValueChange</code> as
          the slider. A typed number moves the thumb on Enter or when the field
          loses focus, rounded to <code>step</code> and kept between{" "}
          <code>min</code> and <code>max</code>. Escape brings the current value
          back. The field is an <code>Input</code>, so import{" "}
          <code>input.css</code> too.
        </p>
        <p>
          On a range, <code>index</code> picks the thumb, and each input stops at
          the other's value. Point the slider and its inputs at one label. An{" "}
          <code>InputGroup</code> holds a unit beside the number.
        </p>
        <ComponentPreview code={`import { InputGroup, InputGroupAddon, InputGroupText } from "./ui/input-group/input-group"
import { Slider, SliderInput } from "./ui/slider/slider"
import "./ui/input/input.css"
import "./ui/input-group/input-group.css"
import "./ui/slider/slider.css"

const [memory, setMemory] = useState([16])
const [budget, setBudget] = useState([100, 400])

<span id="memory-label">Memory</span>
<Slider value={memory} onValueChange={setMemory} min={4} max={128} step={4} aria-labelledby="memory-label" />
<InputGroup style={{ width: "7rem" }}>
  <SliderInput value={memory} onValueChange={setMemory} min={4} max={128} step={4} aria-labelledby="memory-label" />
  <InputGroupAddon align="inline-end">
    <InputGroupText>GB</InputGroupText>
  </InputGroupAddon>
</InputGroup>

<span id="budget-label">Budget</span>
<SliderInput value={budget} onValueChange={setBudget} max={500} step={10} index={0} aria-labelledby="budget-label" />
<Slider value={budget} onValueChange={setBudget} max={500} step={10} aria-labelledby="budget-label" />
<SliderInput value={budget} onValueChange={setBudget} max={500} step={10} index={1} aria-labelledby="budget-label" />`}>
          <WithInput />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>onValueCommit</h3>
        <p>
          <code>onValueChange</code> fires on every move (drag, click,
          key). <code>onValueCommit</code> fires only when the interaction
          ends (pointer release, after each keypress). Use it for
          expensive operations like network requests.
        </p>
        <ComponentPreview code={`<Slider
  defaultValue={[50]}
  onValueChange={v => setLive(v)}
  onValueCommit={v => setCommitted(v)}
  aria-label="Commit demo"
/>`}>
          <div style={{ width: "60%" }}>
            <Slider defaultValue={[50]} aria-label="Commit demo" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Density</h3>
        <p>
          Track height and thumb size scale with{" "}
          <code>--density-scale</code>. A tighter density suits inline
          controls; a larger one gives the thumb a bigger hit target.
        </p>
        <ComponentPreview code={`<div data-density="comfortable" style={{ "--density-scale": "0.75" }}>
  <Slider defaultValue={[40]} aria-label="Compact slider" />
</div>
<Slider defaultValue={[40]} aria-label="Default slider" />
<div data-density="comfortable" style={{ "--density-scale": "1.5" }}>
  <Slider defaultValue={[40]} aria-label="Spacious slider" />
</div>`}>
          <div style={{ width: "60%", display: "flex", flexDirection: "column", gap: "2rem" }}>
            <div data-density="comfortable" style={{ "--density-scale": "0.75" }}>
              <Slider defaultValue={[40]} aria-label="Compact slider" />
            </div>
            <Slider defaultValue={[40]} aria-label="Default slider" />
            <div data-density="comfortable" style={{ "--density-scale": "1.5" }}>
              <Slider defaultValue={[40]} aria-label="Spacious slider" />
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Range with Labels</h3>
        <ComponentPreview code={`const [price, setPrice] = useState([20, 80])

<Slider value={price} onValueChange={setPrice} aria-label="Price range" />
<span>\${price[0]} – \${price[1]}</span>`}>
          <PriceRange />
        </ComponentPreview>
      </section>

      <ApiReference title="Slider" props={[
        { name: "value", type: "number[]", description: "Controlled value. One entry per thumb." },
        { name: "defaultValue", type: "number[]", description: "Initial value (uncontrolled)" },
        { name: "onValueChange", type: "(value: number[]) => void", description: "Called on every value change (drag, click, key)" },
        { name: "onValueCommit", type: "(value: number[]) => void", description: "Called on pointer-up and after each key change" },
        { name: "min", type: "number", default: "0", description: "Minimum value" },
        { name: "max", type: "number", default: "100", description: "Maximum value" },
        { name: "step", type: "number", default: "1", description: "Step increment" },
        { name: "tickStep", type: "number", description: "Draws a mark at each multiple of this value, and at min and max; a multiple closer than half a spacing to either is left out. Wins over tickCount. 0 or less draws none" },
        { name: "tickCount", type: "number", description: "Draws this many evenly spaced marks, min and max included. Below 2 draws none" },
        { name: "tickLabels", type: "boolean", default: "false", description: "Writes each mark's value beside it, shortened (2.5K) in the DirectionProvider's locale" },
        { name: "orientation", type: '"horizontal" | "vertical"', default: '"horizontal"', description: "Axis of the slider" },
        { name: "disabled", type: "boolean", default: "false", description: "Prevents interaction" },
        { name: "aria-label", type: "string", description: "Names each thumb; a range appends \"minimum\" and \"maximum\"" },
        { name: "aria-labelledby", type: "string", description: "Names each thumb from the referenced element, with the same range suffix" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />

      <ApiReference title="SliderInput" props={[
        { name: "value", type: "number | number[]", description: "The slider's current value" },
        { name: "onValueChange", type: "(value: number | number[]) => void", description: "Called on Enter or blur when the typed number changes the value, in the form value has: a number, or the whole array" },
        { name: "index", type: "number", default: "0", description: "The thumb this input sets" },
        { name: "min", type: "number", default: "0", description: "Minimum value; pass the slider's" },
        { name: "max", type: "number", default: "100", description: "Maximum value; pass the slider's" },
        { name: "step", type: "number", default: "1", description: "Typed numbers round to this step; pass the slider's" },
        { name: "aria-label", type: "string", description: "Names the input; on a range, \"minimum\" or \"maximum\" follows, as on the thumb" },
        { name: "aria-labelledby", type: "string", description: "Names the input from the referenced element, with the same range suffix" },
        { name: "...props", type: "InputProps", description: "Passed to the Input, className and disabled included" },
      ]} />

      <section className="pg-section">
        <h3>Keyboard</h3>
        <p>
          Arrow keys move by one step, Shift+Arrow by 10, and Home/End jump to the
          extremes. Clicking the track jumps the nearest thumb to that position.
        </p>
      </section>
    </>
  )
}

function WithInput() {
  const [memory, setMemory] = useState([16])
  const [budget, setBudget] = useState([100, 400])
  const row = { display: "flex", alignItems: "center", gap: "1rem" }
  return (
    <div style={{ width: "min(100%, 26rem)", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div>
        <span id="slider-memory-label">Memory</span>
        <div style={row}>
          <Slider value={memory} onValueChange={setMemory} min={4} max={128} step={4} aria-labelledby="slider-memory-label" />
          <InputGroup style={{ width: "7rem", flexShrink: 0 }}>
            <SliderInput value={memory} onValueChange={setMemory} min={4} max={128} step={4} aria-labelledby="slider-memory-label" />
            <InputGroupAddon align="inline-end">
              <InputGroupText>GB</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </div>
      </div>
      <div>
        <span id="slider-budget-label">Budget</span>
        <div style={row}>
          <SliderInput value={budget} onValueChange={setBudget} max={500} step={10} index={0} aria-labelledby="slider-budget-label" style={{ width: "4.5rem", flexShrink: 0 }} />
          <Slider value={budget} onValueChange={setBudget} max={500} step={10} aria-labelledby="slider-budget-label" />
          <SliderInput value={budget} onValueChange={setBudget} max={500} step={10} index={1} aria-labelledby="slider-budget-label" style={{ width: "4.5rem", flexShrink: 0 }} />
        </div>
      </div>
    </div>
  )
}

function PriceRange() {
  const [price, setPrice] = useState([20, 80])
  return (
    <div style={{ width: "60%" }}>
      <Slider value={price} onValueChange={setPrice} aria-label="Price range" />
      <span style={{ fontSize: "0.875rem", marginTop: "0.5rem", display: "block" }}>
        ${price[0]} – ${price[1]}
      </span>
    </div>
  )
}

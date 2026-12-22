import { Label } from "../ui/label/label.jsx"
import { Slider } from "../ui/slider/slider.jsx"
import { RadioGroup, RadioGroupItem } from "../ui/radio-group/radio-group.jsx"
import { CodeBlock } from "./code-example.jsx"
import { BRANDS, RADIUS_MAX, presetSets, themeConfig } from "./theme.js"

import "../ui/label/label.css"
import "../ui/slider/slider.css"
import "../ui/radio-group/radio-group.css"
import "./theme-controls.css"

export function ThemeControls({ theme, onThemeChange }) {
  const sets = presetSets(theme.preset)

  return (
    <>
      <fieldset className="pg-ss-control">
        <legend>Brand</legend>
        <div className="pg-ss-swatches">
          {BRANDS.map((b) => (
            <button
              key={b.id}
              type="button"
              className="pg-ss-swatch"
              aria-pressed={b.id === theme.brand}
              aria-label={b.name}
              title={b.name}
              style={{ "--sw": `light-dark(${b.light}, ${b.dark})` }}
              onClick={() => onThemeChange({ brand: b.id })}
            />
          ))}
        </div>
      </fieldset>
      <div className="pg-ss-control">
        <div className="pg-ss-row"><Label>Radius</Label><span className="pg-ss-readout pg-hd-num">{theme.radius}px</span></div>
        <Slider value={[theme.radius]} onValueChange={([radius]) => onThemeChange({ radius })} min={0} max={RADIUS_MAX} disabled={sets.radius} aria-label="Corner radius" />
      </div>
      <div className="pg-ss-control">
        <Label>Density</Label>
        <RadioGroup variant="segmented" value={theme.density} onValueChange={(density) => onThemeChange({ density })} aria-label="Density">
          <RadioGroupItem value="compact" disabled={sets.density}>Compact</RadioGroupItem>
          <RadioGroupItem value="comfortable" disabled={sets.density}>Comfy</RadioGroupItem>
          <RadioGroupItem value="spacious" disabled={sets.density}>Roomy</RadioGroupItem>
        </RadioGroup>
      </div>
    </>
  )
}

export function ThemeConfig({ theme }) {
  return (
    <div className="pg-ss-control">
      <span className="pg-ss-file">van.config.json</span>
      <CodeBlock code={themeConfig(theme)} language="json" />
      <CodeBlock code="npx --no van build" language="bash" />
    </div>
  )
}

import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Input } from "../../../ui/input/input.jsx"
import { Label } from "../../../ui/label/label.jsx"
import { Switch } from "../../../ui/switch/switch.jsx"
import { Checkbox } from "../../../ui/checkbox/checkbox.jsx"
import { Slider } from "../../../ui/slider/slider.jsx"
import { RadioGroup, RadioGroupItem } from "../../../ui/radio-group/radio-group.jsx"
import { Badge } from "../../../ui/badge/badge.jsx"
import { Progress } from "../../../ui/progress/progress.jsx"
import { Calendar } from "../../../ui/calendar/calendar.jsx"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../../ui/tabs/tabs.jsx"
import { Alert, AlertTitle, AlertDescription } from "../../../ui/alert/alert.jsx"
import { Avatar, AvatarFallback } from "../../../ui/avatar/avatar.jsx"
import { ChartContainer, ChartTooltip, ChartTooltipContent, BarChart, Bar, XAxis, CartesianGrid } from "../../../ui/chart/chart.jsx"
import { CodeBlock } from "../../code-example.jsx"

import "../../../ui/button/button.css"
import "../../../ui/input/input.css"
import "../../../ui/label/label.css"
import "../../../ui/switch/switch.css"
import "../../../ui/checkbox/checkbox.css"
import "../../../ui/slider/slider.css"
import "../../../ui/radio-group/radio-group.css"
import "../../../ui/badge/badge.css"
import "../../../ui/progress/progress.css"
import "../../../ui/calendar/calendar.css"
import "../../../ui/tabs/tabs.css"
import "../../../ui/alert/alert.css"
import "../../../ui/avatar/avatar.css"
import "../../../ui/chart/chart.css"

/* `brand` is what van.config.json takes; light/dark are the --primary pair it
   would generate, close enough for a preview. */
const BRANDS = [
  { id: "ink", name: "Ink", brand: null, light: "oklch(0.205 0 0)", dark: "oklch(0.922 0 0)", fgLight: "oklch(0.985 0 0)", fgDark: "oklch(0.205 0 0)" },
  { id: "teal", name: "Teal", brand: "oklch(0.52 0.13 175)", light: "oklch(0.52 0.13 175)", dark: "oklch(0.8 0.15 172)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.03 175)" },
  { id: "orange", name: "Orange", brand: "oklch(0.64 0.17 45)", light: "oklch(0.6 0.17 45)", dark: "oklch(0.76 0.16 50)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.03 45)" },
  { id: "violet", name: "Violet", brand: "oklch(0.55 0.2 295)", light: "oklch(0.55 0.2 295)", dark: "oklch(0.76 0.15 295)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 295)" },
  { id: "blue", name: "Blue", brand: "oklch(0.55 0.2 265)", light: "oklch(0.55 0.2 265)", dark: "oklch(0.74 0.14 262)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 265)" },
  { id: "rose", name: "Rose", brand: "oklch(0.6 0.2 10)", light: "oklch(0.58 0.2 10)", dark: "oklch(0.76 0.15 10)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 10)" },
]

const weekly = [
  { day: "Mon", builds: 12 }, { day: "Tue", builds: 19 }, { day: "Wed", builds: 15 },
  { day: "Thu", builds: 24 }, { day: "Fri", builds: 21 }, { day: "Sat", builds: 8 }, { day: "Sun", builds: 6 },
]

function Preview() {
  const [date, setDate] = useState(new Date(2026, 11, 3))
  const [notify, setNotify] = useState(true)
  return (
    <div className="pg-ss-preview">
      <div className="pg-ss-card">
        <h4>New project</h4>
        <div className="pg-ss-field">
          <Label htmlFor="pg-ss-name">Name</Label>
          <Input id="pg-ss-name" defaultValue="vanilla-storefront" />
        </div>
        <div className="pg-ss-field">
          <Label>Plan</Label>
          <RadioGroup variant="segmented" defaultValue="team" aria-label="Plan">
            <RadioGroupItem value="starter">Starter</RadioGroupItem>
            <RadioGroupItem value="team">Team</RadioGroupItem>
            <RadioGroupItem value="scale">Scale</RadioGroupItem>
          </RadioGroup>
        </div>
        <div className="pg-ss-row">
          <Label htmlFor="pg-ss-notify">Deploy notifications</Label>
          <Switch id="pg-ss-notify" checked={notify} onCheckedChange={setNotify} />
        </div>
        <div className="pg-ss-row pg-ss-row--start">
          <Checkbox id="pg-ss-terms" defaultChecked />
          <Label htmlFor="pg-ss-terms">Create a preview for every branch</Label>
        </div>
        <div className="pg-ss-actions">
          <Button variant="outline">Cancel</Button>
          <Button>Create project</Button>
        </div>
      </div>

      <div className="pg-ss-card pg-ss-card--calendar">
        <Calendar mode="single" selected={date} onSelect={setDate} defaultMonth={new Date(2026, 11, 1)} locale="en-US" />
      </div>

      <div className="pg-ss-card pg-ss-card--stats">
        <Tabs defaultValue="builds">
          <TabsList>
            <TabsTrigger value="builds">Builds</TabsTrigger>
            <TabsTrigger value="team">Team</TabsTrigger>
          </TabsList>
          <TabsContent value="builds">
            <ChartContainer config={{ builds: { label: "Builds", color: "var(--primary)" } }} style={{ aspectRatio: "auto", height: 150 }}>
              <BarChart data={weekly} accessibilityLayer aria-label="Builds by day">
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={6} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="builds" fill="var(--color-builds)" radius={4} />
              </BarChart>
            </ChartContainer>
          </TabsContent>
          <TabsContent value="team">
            <div className="pg-ss-team">
              {["PW", "AK", "RM", "JL"].map((n) => <Avatar key={n}><AvatarFallback>{n}</AvatarFallback></Avatar>)}
              <Badge variant="secondary">+5</Badge>
            </div>
          </TabsContent>
        </Tabs>
        <div className="pg-ss-field">
          <div className="pg-ss-row"><Label>Storage</Label><span className="pg-hd-muted">68%</span></div>
          <Progress value={68} aria-label="Storage used" />
        </div>
        <div className="pg-ss-badges">
          <Badge>Production</Badge>
          <Badge variant="secondary">Preview</Badge>
          <Badge variant="outline">v2.4.1</Badge>
          <Badge variant="success">Healthy</Badge>
        </div>
        <Alert>
          <AlertTitle>Deploy finished</AlertTitle>
          <AlertDescription>main went live 4 minutes ago.</AlertDescription>
        </Alert>
      </div>
    </div>
  )
}

export function ShowcaseStudio() {
  const [brandId, setBrandId] = useState("teal")
  const [radius, setRadius] = useState([10])
  const [density, setDensity] = useState("comfortable")
  const brand = BRANDS.find((b) => b.id === brandId)
  const r = radius[0]

  const vars = {
    "--primary": `light-dark(${brand.light}, ${brand.dark})`,
    "--primary-foreground": `light-dark(${brand.fgLight}, ${brand.fgDark})`,
    "--primary-hover": "oklch(from var(--primary) calc(l - 0.05) c h)",
    "--ring": `light-dark(${brand.light}, ${brand.dark})`,
    "--radius": `${r}px`,
    "--radius-sm": `${Math.round(r * 0.6)}px`,
    "--radius-md": `${Math.round(r * 0.8)}px`,
    "--radius-lg": `${r}px`,
    "--radius-xl": `${Math.round(r * 1.4)}px`,
    "--radius-control": `${Math.round(r * 0.8)}px`,
    "--radius-item": `${Math.round(r * 0.6)}px`,
    "--radius-overlay": `${Math.round(r * 0.8)}px`,
    "--radius-dialog": `${r}px`,
    "--radius-surface": `${Math.round(r * 1.4)}px`,
    "--radius-panel": `${r}px`,
    "--radius-badge": `${Math.round(r * 0.8)}px`,
    "--radius-indicator": `${Math.round(r * 0.6)}px`,
  }

  const theme = {
    ...(brand.brand ? { brand: brand.brand } : {}),
    radius: `${r / 16}rem`,
    density,
  }
  const config = JSON.stringify({ theme }, null, 2)

  return (
    <section className="pg-ss">
      <header className="pg-sc-head">
        <h2 className="pg-hd-h2">Make it yours before you install it</h2>
        <p className="pg-hd-caption">Three settings, one config file. The components on the right restyle as you go.</p>
      </header>
      <div className="pg-ss-grid">
        <aside className="pg-ss-controls">
          <fieldset className="pg-ss-control">
            <legend>Brand</legend>
            <div className="pg-ss-swatches">
              {BRANDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="pg-ss-swatch"
                  aria-pressed={b.id === brandId}
                  aria-label={b.name}
                  title={b.name}
                  style={{ "--sw": `light-dark(${b.light}, ${b.dark})` }}
                  onClick={() => setBrandId(b.id)}
                />
              ))}
            </div>
          </fieldset>
          <div className="pg-ss-control">
            <div className="pg-ss-row"><Label>Radius</Label><span className="pg-hd-muted pg-hd-num">{r}px</span></div>
            <Slider value={radius} onValueChange={setRadius} min={0} max={20} aria-label="Corner radius" />
          </div>
          <div className="pg-ss-control">
            <Label>Density</Label>
            <RadioGroup variant="segmented" value={density} onValueChange={setDensity} aria-label="Density">
              <RadioGroupItem value="compact">Compact</RadioGroupItem>
              <RadioGroupItem value="comfortable">Comfy</RadioGroupItem>
              <RadioGroupItem value="spacious">Roomy</RadioGroupItem>
            </RadioGroup>
          </div>
          <div className="pg-ss-control">
            <span className="pg-ss-file">van.config.json</span>
            <CodeBlock code={config} language="json" />
            <CodeBlock code="van build" language="bash" />
          </div>
        </aside>
        <div className="pg-ss-stage" style={vars} data-density={density}>
          <Preview />
        </div>
      </div>
    </section>
  )
}

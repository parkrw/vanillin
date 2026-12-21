import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Input } from "../../../ui/input/input.jsx"
import { Label } from "../../../ui/label/label.jsx"
import { Switch } from "../../../ui/switch/switch.jsx"
import { Checkbox } from "../../../ui/checkbox/checkbox.jsx"
import { RadioGroup, RadioGroupItem } from "../../../ui/radio-group/radio-group.jsx"
import { Badge } from "../../../ui/badge/badge.jsx"
import { Progress } from "../../../ui/progress/progress.jsx"
import { Calendar } from "../../../ui/calendar/calendar.jsx"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../../ui/tabs/tabs.jsx"
import { Alert, AlertTitle, AlertDescription } from "../../../ui/alert/alert.jsx"
import { Avatar, AvatarFallback } from "../../../ui/avatar/avatar.jsx"
import { ChartContainer, ChartTooltip, ChartTooltipContent, BarChart, Bar, XAxis, CartesianGrid } from "../../../ui/chart/chart.jsx"
import { ThemeConfig, ThemeControls } from "../../theme-controls.jsx"
import { DEFAULT_THEME, themeVars } from "../../theme.js"

import "../../../ui/button/button.css"
import "../../../ui/input/input.css"
import "../../../ui/label/label.css"
import "../../../ui/switch/switch.css"
import "../../../ui/checkbox/checkbox.css"
import "../../../ui/radio-group/radio-group.css"
import "../../../ui/badge/badge.css"
import "../../../ui/progress/progress.css"
import "../../../ui/calendar/calendar.css"
import "../../../ui/tabs/tabs.css"
import "../../../ui/alert/alert.css"
import "../../../ui/avatar/avatar.css"
import "../../../ui/chart/chart.css"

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
  const [theme, setTheme] = useState({ ...DEFAULT_THEME, brand: "teal" })

  return (
    <section className="pg-ss">
      <header className="pg-sc-head">
        <h2 className="pg-hd-h2">Make it yours before you install it</h2>
        <p className="pg-hd-caption">Three settings, one config file. The components on the right restyle as you go.</p>
      </header>
      <div className="pg-ss-grid">
        <aside className="pg-ss-controls">
          <ThemeControls theme={theme} onThemeChange={(patch) => setTheme((current) => ({ ...current, ...patch }))} />
          <ThemeConfig theme={theme} />
        </aside>
        <div className="pg-ss-stage" style={themeVars(theme)} data-density={theme.density}>
          <Preview />
        </div>
      </div>
    </section>
  )
}

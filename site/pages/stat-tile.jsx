import { useState } from "react"
import { StatTile } from "../../ui/stat-tile/stat-tile.jsx"
import "../../ui/stat-tile/stat-tile.css"
import "../../ui/tooltip/tooltip.css"
import { Avatar, AvatarFallback } from "../../ui/avatar/avatar.jsx"
import "../../ui/avatar/avatar.css"
import { Badge } from "../../ui/badge/badge.jsx"
import "../../ui/badge/badge.css"
import { Button } from "../../ui/button/button.jsx"
import { Progress } from "../../ui/progress/progress.jsx"
import "../../ui/progress/progress.css"
import { Sparkline } from "../../ui/sparkline/sparkline.jsx"
import "../../ui/sparkline/sparkline.css"
import { Switch } from "../../ui/switch/switch.jsx"
import "../../ui/switch/switch.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))",
  gap: "1rem",
  inlineSize: "100%",
}
const ONE = { inlineSize: "18rem", maxInlineSize: "100%" }
const LOAD = [32, 41, 38, 52, 47, 61, 58, 66]

function Server() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>
  )
}

function OpenDemo() {
  const [opened, setOpened] = useState("nothing")
  return (
    <div style={{ display: "grid", gap: "1rem", inlineSize: "100%" }}>
      <div style={GRID}>
        <StatTile label="Networks" value={3} hint="1 public" href="#card" data-pg="st-link" />
        <StatTile label="Tunnels" value={2} hint="both up" onOpen={() => setOpened("tunnels")} data-pg="st-open" />
        <StatTile label="Volumes" value={14} hint="2 detached" href="#card" onOpen={() => setOpened("volumes")} data-pg="st-both" />
      </div>
      <p style={{ margin: 0 }} data-pg="st-opened">Opened: {opened}</p>
    </div>
  )
}

function SideDemo() {
  const [on, setOn] = useState(true)
  return (
    <div style={GRID}>
      <StatTile
        icon={<Server />}
        label="CPU"
        value="66%"
        hint="of 48 cores"
        side={<Sparkline points={LOAD} max={100} />}
        data-pg="st-spark"
      />
      <StatTile
        icon={<Server />}
        label="Members"
        value={2}
        hint="1 owner"
        side={
          <>
            <Avatar><AvatarFallback>JA</AvatarFallback></Avatar>
            <Avatar><AvatarFallback>MK</AvatarFallback></Avatar>
          </>
        }
        data-pg="st-people"
      />
      <StatTile
        icon={<Server />}
        label="Private networking"
        value={on ? "On" : "Off"}
        hint={on ? "traffic stays inside" : "machines use public addresses"}
        side={<Switch aria-label="Private networking" checked={on} onCheckedChange={setOn} />}
        data-pg="st-switch"
      />
      <StatTile
        icon={<Server />}
        label="Account credit"
        value="$50.00"
        hint="spent oldest first"
        side={
          <>
            <Button type="button" variant="outline" size="sm">Redeem</Button>
            <Button type="button" size="sm">Add funds</Button>
          </>
        }
        data-pg="st-buttons"
      />
    </div>
  )
}

export default function StatTilePage() {
  return (
    <>
      <h2>Stat Tile</h2>
      <p>
        A card for one figure: an icon, a label, the value and a hint, with one <code>side</code> slot
        at the top inline end for a sparkline, avatars, a switch or buttons.
      </p>

      <InstallSnippet slug="stat-tile" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<StatTile icon={<ServerIcon />} label="Virtual machines" value={12} hint="9 running" />`}>
          <div style={ONE}>
            <StatTile icon={<Server />} label="Virtual machines" value={12} hint="9 running" data-pg="st-default" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { StatTile } from "./ui/stat-tile/stat-tile"
import "./ui/stat-tile/stat-tile.css"
import "./ui/tooltip/tooltip.css"

<StatTile label="Virtual machines" value={12} />`}>
          <div style={ONE}>
            <StatTile label="Virtual machines" value={12} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Tone</h3>
        <p><code>tone</code> leads the hint with a status dot.</p>
        <ComponentPreview code={`<StatTile label="Open alerts" value={4} hint="on 2 machines" tone="warning" />
<StatTile label="Failed backups" value={1} hint="db-01, last night" tone="error" />`}>
          <div style={GRID}>
            <StatTile label="Open alerts" value={4} hint="on 2 machines" tone="warning" data-pg="st-tone" />
            <StatTile label="Failed backups" value={1} hint="db-01, last night" tone="error" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Opening a view</h3>
        <p>
          With <code>href</code> the label is a link, and with <code>onOpen</code> alone it is a button. With both, a
          plain click runs <code>onOpen</code>, and a click with a modifier key is left to the browser.
        </p>
        <ComponentPreview code={`<StatTile label="Networks" value={3} hint="1 public" href="/networks" />
<StatTile label="Tunnels" value={2} hint="both up" onOpen={openTunnels} />
<StatTile label="Volumes" value={14} hint="2 detached" href="/volumes" onOpen={openVolumes} />`}>
          <OpenDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Side</h3>
        <p>
          <code>side</code> takes any node. It comes before the label in reading and tab order, so give a control
          there its own name.
        </p>
        <ComponentPreview code={`<StatTile icon={<ServerIcon />} label="CPU" value="66%" hint="of 48 cores" side={<Sparkline points={load} max={100} />} />
<StatTile icon={<ServerIcon />} label="Members" value={2} hint="1 owner" side={avatars} />
<StatTile
  icon={<ServerIcon />}
  label="Private networking"
  value={on ? "On" : "Off"}
  side={<Switch aria-label="Private networking" checked={on} onCheckedChange={setOn} />}
/>
<StatTile
  icon={<ServerIcon />}
  label="Account credit"
  value="$50.00"
  side={<>
    <Button type="button" variant="outline" size="sm">Redeem</Button>
    <Button type="button" size="sm">Add funds</Button>
  </>}
/>`}>
          <SideDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Long lines</h3>
        <p>
          A string or number that does not fit ends in an ellipsis and shows whole on hover or focus; a node renders
          as given. Only the lines beside <code>side</code> get shorter.
        </p>
        <ComponentPreview code={`<StatTile
  label="Replication to the second datacenter"
  value="Waiting for the first snapshot"
  hint="Every volume in Dallas is copied nightly"
  side={<Badge variant="outline">Beta</Badge>}
/>`}>
          <div style={ONE}>
            <StatTile
              label="Replication to the second datacenter"
              value="Waiting for the first snapshot"
              hint="Every volume in Dallas is copied nightly"
              side={<Badge variant="outline">Beta</Badge>}
              data-pg="st-long"
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Copy</h3>
        <p>
          <code>copy</code> adds a button that copies the value, or the string you give it. <code>mono</code> sets the
          value in the mono face and keeps it left to right.
        </p>
        <ComponentPreview code={`<StatTile label="Gateway IP" value="203.0.113.10" mono copy />
<StatTile label="Machine" value={<b>web-01</b>} copy="vm-7f3a" />`}>
          <div style={GRID}>
            <StatTile label="Gateway IP" value="203.0.113.10" mono copy data-pg="st-copy" />
            <StatTile label="Machine" value={<b>web-01</b>} copy="vm-7f3a" data-pg="st-copy-text" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Aside, legend and children</h3>
        <p>
          <code>aside</code> fills the rest of the icon's row, <code>legend</code> ends the value's row, and children
          follow the hint.
        </p>
        <ComponentPreview code={`<StatTile
  icon={<ServerIcon />}
  aside={<Badge variant="outline">us-east-1</Badge>}
  label="Storage"
  value="4.2 TB"
  legend={<Badge variant="secondary">42%</Badge>}
  hint="of 10 TB"
>
  <Progress value={42} aria-label="Storage used" />
</StatTile>`}>
          <div style={ONE}>
            <StatTile
              icon={<Server />}
              aside={<Badge variant="outline">us-east-1</Badge>}
              label="Storage"
              value="4.2 TB"
              legend={<Badge variant="secondary">42%</Badge>}
              hint="of 10 TB"
              data-pg="st-parts"
            >
              <Progress value={42} aria-label="Storage used" />
            </StatTile>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Loading</h3>
        <p>
          <code>loading</code> keeps the icon and label and draws bars for the value, the hint and the side.
        </p>
        <ComponentPreview code={`<StatTile loading icon={<ServerIcon />} label="CPU" href="/cpu" side={<Button type="button" size="sm">Resize</Button>} copy="cpu" />`}>
          <div style={ONE}>
            <StatTile
              loading
              icon={<Server />}
              label="CPU"
              href="#card"
              side={<Button type="button" size="sm">Resize</Button>}
              copy="cpu"
              data-pg="st-loading"
            />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <StatTile
    icon={<ServerIcon />}
    label="عنوان البوابة"
    value="10.0.0.0/16"
    mono
    copy
    hint="شبكة خاصة"
    tone="success"
    side={<Switch aria-label="الشبكة" defaultChecked />}
  />
</div>`}>
          <div dir="rtl" style={ONE}>
            <StatTile
              icon={<Server />}
              label="عنوان البوابة"
              value="10.0.0.0/16"
              mono
              copy
              hint="شبكة خاصة"
              tone="success"
              side={<Switch aria-label="الشبكة" defaultChecked />}
              data-pg="st-rtl"
            />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference title="StatTile" props={[
        { name: "label", type: "ReactNode", description: "Names the figure; a string or number is clipped to one line with ui/truncate, here and in value and hint" },
        { name: "value", type: "ReactNode", description: "The figure; 0 shows" },
        { name: "hint", type: "ReactNode", description: "Muted line under the value" },
        { name: "tone", type: '"success" | "warning" | "error" | "info" | "neutral" | "pending"', description: "Leads the hint with a ui/status-dot of this status; not drawn without a hint" },
        { name: "icon", type: "ReactNode", description: "Drawn in a box above the label, hidden from assistive tech" },
        { name: "href", type: "string", description: "Makes the label a link" },
        { name: "onOpen", type: "(event) => void", description: "Makes the label a button; with href, runs on a plain click in place of the navigation" },
        { name: "side", type: "ReactNode", description: "Any node at the top inline end; only the lines it overlaps get shorter. Comes first in reading and tab order" },
        { name: "aside", type: "ReactNode", description: "Fills the rest of the icon's row" },
        { name: "legend", type: "ReactNode", description: "Ends the value's row" },
        { name: "copy", type: "boolean | string", default: "false", description: "Adds a button that copies the value, or this string. With true, a value that is not a string or number draws no button" },
        { name: "mono", type: "boolean", default: "false", description: "Sets the value in the mono face; a string or number keeps left-to-right order" },
        { name: "loading", type: "boolean", default: "false", description: "Draws bars for the value, hint and side and sets aria-busy; the icon and label stay" },
        { name: "children", type: "ReactNode", description: "Follow the hint, below the side however tall it is" },
        { name: "className", type: "string", description: "Additional CSS classes on the card" },
      ]} />
    </>
  )
}

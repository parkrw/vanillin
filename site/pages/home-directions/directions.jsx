import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Checkbox } from "../../../ui/checkbox/checkbox.jsx"
import { LiveValue } from "../../../ui/live-value/live-value.jsx"
import { CodeBlock } from "../../code-example.jsx"
import { categories } from "../../registry.js"
import { Circuit } from "./circuit.jsx"
import {
  AddCommandBuilder,
  InvoicesTable,
  RevenueChart,
  REVENUE_TOTAL,
  ActivityHeatmap,
  CommandShowcase,
  RegionPicker,
  LiveMetrics,
  FileContextMenu,
  StorageMeters,
  VerifyCode,
  COMPONENT_COUNT,
  useFeatured,
} from "./showpieces.jsx"

import "../../../ui/checkbox/checkbox.css"
import "./directions.css"

export const DIRECTIONS = {
  e: { name: "Circuit", accent: "Orange" },
  f: { name: "Wash banner", accent: "Blue" },
  g: { name: "Glow", accent: "Violet" },
  h: { name: "Setup wizard", accent: "Gold" },
}

function DirectionSwitcher({ current }) {
  return (
    <nav className="pg-hd-switcher" aria-label="Home page directions">
      <span className="pg-hd-switcher-label">Direction</span>
      {Object.entries(DIRECTIONS).map(([id, d]) => (
        <a key={id} href={`#home-${id}`} className="pg-hd-switcher-link" data-direction={id} aria-current={id === current ? "page" : undefined}>
          <span className="pg-hd-swatch" aria-hidden="true" />
          {id.toUpperCase()} · {d.name}
        </a>
      ))}
      <a href="#home" className="pg-hd-switcher-link">Current home</a>
    </nav>
  )
}

const QUICK = "npx van add data-table chart command"

function CopyPill({ code = QUICK, className = "" }) {
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(code).then(() => {
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  })
  return (
    <div className={`pg-hd-pill ${className}`}>
      <span className="pg-hd-pill-prompt" aria-hidden="true">$</span>
      <code>{code}</code>
      <button type="button" className="pg-hd-pill-copy" onClick={copy} aria-label={copied ? "Copied" : "Copy command"}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  )
}

function WashCTA({ children = "Get started", href = "#installation" }) {
  return <Button as="a" href={href} size="lg" className="pg-hd-wash">{children}</Button>
}

function Panel({ slug, title, tag, className = "", children }) {
  return (
    <section className={`pg-hd-panel2 ${className}`}>
      <header className="pg-hd-panel2-head">
        <span className="pg-hd-panel2-title">{title}</span>
        {tag && <code className="pg-hd-tag">{tag}</code>}
        <a className="pg-hd-tile-link" href={`#${slug}`}>Docs →</a>
      </header>
      <div className="pg-hd-panel2-body">{children}</div>
    </section>
  )
}

const FEATURED_DEMOS = {
  "data-table": () => <InvoicesTable pageSize={5} />,
  chart: () => <RevenueChart height={240} />,
  command: () => <CommandShowcase />,
  combobox: () => <RegionPicker />,
  "live-value": () => <LiveMetrics layout="stack" />,
  "context-menu": () => <FileContextMenu />,
}
const TAGS = {
  "data-table": "<DataTable />",
  chart: "<AreaChart />",
  command: "<Command />",
  combobox: "<Combobox />",
  "live-value": "<LiveValue />",
  "context-menu": "<ContextMenu />",
}

/* ── E · Circuit ─────────────────────────────────────────────────── */

function DirectionE() {
  const featured = useFeatured()
  return (
    <>
      <section className="pg-hd-circuit-hero">
        <Circuit />
        <div className="pg-hd-circuit-copy">
          <h1 className="pg-hd-title">Components,<br /><span className="pg-hd-accent2">wired into your repo.</span></h1>
          <p className="pg-hd-sub">Copy accessible React components into your project. Plain CSS, zero runtime dependencies, every line yours.</p>
          <div className="pg-hd-ctas">
            <WashCTA />
            <Button as="a" href="#data-table" variant="outline" size="lg" className="pg-hd-cta-wide">Browse components</Button>
          </div>
        </div>
        <CopyPill className="pg-hd-circuit-bus" />
      </section>

      <section className="pg-hd-surface">
        <div className="pg-hd-surface-head">
          <h2 className="pg-hd-h2">The parts on the board</h2>
          <p className="pg-hd-caption">All live. Sort the table, run a command, right-click a file.</p>
        </div>
        <div className="pg-hd-panels">
          {featured.map((f) => {
            const Demo = FEATURED_DEMOS[f.slug]
            return (
              <Panel key={f.slug} slug={f.slug} title={f.title} tag={TAGS[f.slug]} className={f.slug === "data-table" || f.slug === "chart" ? "pg-hd-span-wide" : ""}>
                <Demo />
              </Panel>
            )
          })}
        </div>
      </section>

      <AllComponents />
    </>
  )
}

/* ── F · Wash banner ─────────────────────────────────────────────── */

function Terminal() {
  const lines = [
    { cmd: "npm i -D github:parkrw/vanillin" },
    { cmd: "npx van init", out: "✓ wrote van.config.json · styles/globals.css" },
    { cmd: "npx van add data-table chart", out: "✓ ui/data-table  ✓ ui/chart  ✓ lib/use-data-table.js" },
  ]
  return (
    <div className="pg-hd-terminal" role="group" aria-label="Install in three commands">
      <div className="pg-hd-terminal-bar" aria-hidden="true"><i /><i /><i /></div>
      <ol className="pg-hd-terminal-body">
        {lines.map((l, i) => (
          <li key={l.cmd}>
            <span className="pg-hd-terminal-step">{i + 1}</span>
            <code><span className="pg-hd-pill-prompt">$</span> {l.cmd}</code>
            {l.out && <code className="pg-hd-terminal-out">{l.out}</code>}
          </li>
        ))}
      </ol>
    </div>
  )
}

function DirectionF() {
  return (
    <>
      <section className="pg-hd-banner">
        <div className="pg-hd-banner-copy">
          <h1 className="pg-hd-title">Your interface,<br />in your hands.</h1>
          <p className="pg-hd-sub">{COMPONENT_COUNT} accessible React components you copy, not install. Plain CSS and zero runtime dependencies.</p>
          <div className="pg-hd-ctas">
            <Button as="a" href="#installation" size="lg" className="pg-hd-on-wash">Get started</Button>
            <Button as="a" href="#data-table" size="lg" variant="ghost" className="pg-hd-on-wash-ghost">Browse components →</Button>
          </div>
        </div>
        <Terminal />
      </section>

      <section className="pg-hd-rise">
        <Panel slug="live-value" title="Live Value" tag="<LiveValue />"><LiveMetrics layout="stack" /></Panel>
        <Panel slug="chart" title={`Revenue · ${REVENUE_TOTAL}`} tag="<AreaChart />" className="pg-hd-span-wide"><RevenueChart height={210} /></Panel>
      </section>

      <section className="pg-hd-panels">
        <Panel slug="data-table" title="Data Table" tag="<DataTable />" className="pg-hd-span-wide"><InvoicesTable pageSize={5} /></Panel>
        <Panel slug="command" title="Command" tag="<Command />"><CommandShowcase /></Panel>
        <Panel slug="combobox" title="Combobox" tag="<Combobox />"><RegionPicker /></Panel>
        <Panel slug="context-menu" title="Context Menu" tag="<ContextMenu />"><FileContextMenu /></Panel>
        <Panel slug="meter" title="Meter" tag="<Meter />"><StorageMeters /></Panel>
      </section>

      <AllComponents />
    </>
  )
}

/* ── G · Glow ────────────────────────────────────────────────────── */

const wander = (base, spread, phase) => (t) =>
  Math.round(base + (Math.sin((t + phase) / 2) * 0.6 + Math.sin((t + phase) / 5) * 0.4) * spread)

function GlowNumbers() {
  const nums = [
    { label: "requests / s", sample: wander(1840, 220, 0), fmt: (v) => v.toLocaleString("en-US") },
    { label: "p95 latency", sample: wander(128, 18, 3), fmt: (v) => `${v}ms` },
    { label: "uptime", sample: wander(9994, 4, 7), fmt: (v) => `${(v / 100).toFixed(2)}%` },
  ]
  return (
    <dl className="pg-hd-glow-nums">
      {nums.map((n) => (
        <div key={n.label}>
          <dd><LiveValue interval={2000} sample={n.sample} format={n.fmt} /></dd>
          <dt>{n.label}</dt>
        </div>
      ))}
    </dl>
  )
}

function DirectionG() {
  const groups = [
    { n: "01", label: "Find", items: [["command", "Command", <CommandShowcase key="c" />], ["combobox", "Combobox", <RegionPicker key="b" />]] },
    { n: "02", label: "See", items: [["chart", "Chart", <RevenueChart key="r" height={240} />], ["chart-heatmap", "Calendar Heatmap", <ActivityHeatmap key="h" />]] },
    { n: "03", label: "Act", items: [["data-table", "Data Table", <InvoicesTable key="t" pageSize={5} />], ["context-menu", "Context Menu", <FileContextMenu key="m" />]] },
  ]
  return (
    <>
      <section className="pg-hd-glow-hero">
        <div className="pg-hd-halo" aria-hidden="true" />
        <h1 className="pg-hd-title">Every component.<br /><span className="pg-hd-accent2">In your repo.</span></h1>
        <p className="pg-hd-sub">Accessible React components you copy in and own. Plain CSS, no runtime dependencies.</p>
        <div className="pg-hd-ctas">
          <WashCTA />
          <Button as="a" href="#data-table" variant="outline" size="lg" className="pg-hd-cta-wide">Browse components</Button>
        </div>
        <CopyPill className="pg-hd-pill--glow" />
        <GlowNumbers />
      </section>

      {groups.map((g) => (
        <section key={g.n} className="pg-hd-group">
          <h2 className="pg-hd-group-label"><span>{g.n}</span> {g.label}</h2>
          <div className="pg-hd-panels pg-hd-panels--two">
            {g.items.map(([slug, title, demo]) => (
              <Panel key={slug} slug={slug} title={title}>{demo}</Panel>
            ))}
          </div>
        </section>
      ))}

      <AllComponents />
    </>
  )
}

/* ── H · Setup wizard ────────────────────────────────────────────── */

const WIZARD_PICKS = [
  { slug: "data-table", title: "Data Table", wide: true, demo: <InvoicesTable pageSize={3} /> },
  { slug: "chart", title: "Chart", wide: true, demo: <RevenueChart height={200} /> },
  { slug: "command", title: "Command", demo: <CommandShowcase /> },
  { slug: "combobox", title: "Combobox", demo: <RegionPicker /> },
  { slug: "live-value", title: "Live Value", demo: <LiveMetrics layout="stack" /> },
  { slug: "context-menu", title: "Context Menu", demo: <FileContextMenu /> },
  { slug: "input-otp", title: "Input OTP", demo: <VerifyCode /> },
  { slug: "meter", title: "Meter", demo: <StorageMeters /> },
]

function DirectionH() {
  const [step, setStep] = useState(2)
  const [picked, setPicked] = useState(["data-table", "chart", "command"])
  const toggle = (slug, on) => setPicked((p) => (on ? [...new Set([...p, slug])] : p.filter((s) => s !== slug)))
  const steps = [
    { title: "Add the CLI", hint: "One dev dependency" },
    { title: "Set up", hint: "Config and tokens" },
    { title: "Pick components", hint: `${picked.length} selected` },
    { title: "Import", hint: "Use them" },
  ]
  const cmd = `npx van add ${picked.join(" ") || "<component>"}`
  return (
    <>
      <section className="pg-hd-wizard-hero">
        <h1 className="pg-hd-title">Set up in four steps.<br /><span className="pg-hd-accent2">Ship the same afternoon.</span></h1>
        <p className="pg-hd-sub">Copy accessible React components into your project. Plain CSS, zero runtime dependencies.</p>
      </section>

      <section className="pg-hd-wizard">
        <ol className="pg-hd-stepnav">
          {steps.map((s, i) => (
            <li key={s.title}>
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} data-done={i < step ? "true" : undefined}>
                <span className="pg-hd-step-num">{i < step ? "✓" : i + 1}</span>
                <span><strong>{s.title}</strong><small>{s.hint}</small></span>
              </button>
            </li>
          ))}
        </ol>

        <div className="pg-hd-wizard-body">
          {step === 0 && (
            <div className="pg-hd-wizard-pane">
              <h2 className="pg-hd-h2">Add the CLI</h2>
              <p className="pg-hd-caption">It only copies files. Nothing from vanillin is imported at runtime.</p>
              <CodeBlock code="npm i -D github:parkrw/vanillin" language="bash" />
            </div>
          )}
          {step === 1 && (
            <div className="pg-hd-wizard-pane">
              <h2 className="pg-hd-h2">Set up your project</h2>
              <p className="pg-hd-caption">Finds your framework, writes van.config.json and the design tokens.</p>
              <CodeBlock code="npx van init" language="bash" />
            </div>
          )}
          {step === 2 && (
            <div className="pg-hd-wizard-pane">
              <h2 className="pg-hd-h2">Pick components</h2>
              <p className="pg-hd-caption">Try each one, tick the ones you want. Or search all {COMPONENT_COUNT}:</p>
              <AddCommandBuilder value={picked} onValueChange={setPicked} />
              <div className="pg-hd-picks">
                {WIZARD_PICKS.map((p) => {
                  const on = picked.includes(p.slug)
                  return (
                    <section key={p.slug} className="pg-hd-pick" data-on={on ? "true" : undefined} data-wide={p.wide ? "true" : undefined}>
                      <label className="pg-hd-pick-head">
                        <Checkbox checked={on} onCheckedChange={(v) => toggle(p.slug, !!v)} />
                        <strong>{p.title}</strong>
                        <a className="pg-hd-tile-link" href={`#${p.slug}`}>Docs →</a>
                      </label>
                      <div className="pg-hd-pick-body">{p.demo}</div>
                    </section>
                  )
                })}
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="pg-hd-wizard-pane">
              <h2 className="pg-hd-h2">Import and ship</h2>
              <p className="pg-hd-caption">Each component is a .jsx and a .css in your tree. Edit them like your own code — they are.</p>
              <CodeBlock language="jsx" code={`import { Command, CommandInput, CommandList, CommandItem } from "./ui/command/command"
import "./ui/command/command.css"`} />
            </div>
          )}
          <div className="pg-hd-wizard-nav">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
            {step < 3 ? <Button className="pg-hd-wash" onClick={() => setStep((s) => s + 1)}>Continue</Button> : <WashCTA>Read the docs</WashCTA>}
          </div>
        </div>

        <aside className="pg-hd-summary" aria-label="Your setup">
          <span className="pg-hd-summary-label">Your setup</span>
          <div className="pg-hd-summary-total">
            <strong><LiveValue value={picked.length} /></strong>
            <span>components</span>
          </div>
          <ul className="pg-hd-summary-list">
            <li><span>Runtime dependencies</span><strong>0</strong></li>
            <li><span>Peer</span><strong>React</strong></li>
            <li><span>Styling</span><strong>Plain CSS</strong></li>
          </ul>
          <CopyPill code={cmd} className="pg-hd-pill--wrap" />
        </aside>
      </section>

      <AllComponents />
    </>
  )
}

/* ── Shared tail ─────────────────────────────────────────────────── */

function AllComponents() {
  return (
    <section className="pg-hd-section pg-hd-all">
      <h2 className="pg-hd-h2">All {COMPONENT_COUNT} components</h2>
      <div className="pg-hd-all-grid">
        {categories.map((c) => (
          <div key={c.label} className="pg-hd-all-cat">
            <h3 className="pg-hd-all-label">{c.label}</h3>
            <ul>
              {Object.entries(c.entries).map(([slug, { title }]) => (
                <li key={slug}><a href={`#${slug}`}>{title}</a></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

const VIEWS = { e: DirectionE, f: DirectionF, g: DirectionG, h: DirectionH }

export default function HomeDirections({ direction }) {
  const id = direction in VIEWS ? direction : "e"
  const View = VIEWS[id]
  return (
    <div className="pg-hd" data-direction={id}>
      <DirectionSwitcher current={id} />
      <View />
    </div>
  )
}

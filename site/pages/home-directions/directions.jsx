import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Badge } from "../../../ui/badge/badge.jsx"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../../ui/tabs/tabs.jsx"
import { CodeBlock } from "../../code-example.jsx"
import { categories } from "../../registry.js"
import {
  InstallSteps,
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

import "../../../ui/tabs/tabs.css"
import "./directions.css"

export const DIRECTIONS = {
  a: { name: "Bento", accent: "Amber" },
  b: { name: "Split hero + tour", accent: "Violet" },
  c: { name: "Spotlight", accent: "Coral" },
  d: { name: "Quickstart builder", accent: "Magenta" },
}

function DirectionSwitcher({ current }) {
  return (
    <nav className="pg-hd-switcher" aria-label="Home page directions">
      <span className="pg-hd-switcher-label">Direction</span>
      {Object.entries(DIRECTIONS).map(([id, d]) => (
        <a
          key={id}
          href={`#home-${id}`}
          className="pg-hd-switcher-link"
          data-direction={id}
          aria-current={id === current ? "page" : undefined}
        >
          <span className="pg-hd-swatch" aria-hidden="true" />
          {id.toUpperCase()} · {d.name}
        </a>
      ))}
      <a href="#home" className="pg-hd-switcher-link">Current home</a>
    </nav>
  )
}

function Tile({ title, slug, desc, className = "", children }) {
  return (
    <section className={`pg-hd-tile ${className}`}>
      <header className="pg-hd-tile-head">
        <div>
          <h3 className="pg-hd-tile-title">{title}</h3>
          {desc && <p className="pg-hd-tile-desc">{desc}</p>}
        </div>
        <a className="pg-hd-tile-link" href={`#${slug}`} aria-label={`${title} docs`}>Docs →</a>
      </header>
      <div className="pg-hd-tile-body">{children}</div>
    </section>
  )
}

function CTAs() {
  return (
    <div className="pg-hd-ctas">
      <Button as="a" href="#installation" size="lg">Get started</Button>
      <Button as="a" href="#data-table" variant="outline" size="lg">Browse components</Button>
    </div>
  )
}

/* ── A · Bento ───────────────────────────────────────────────────── */

function DirectionA() {
  return (
    <>
      <section className="pg-hd-hero pg-hd-hero--center">
        <Badge variant="outline" className="pg-hd-eyebrow">{COMPONENT_COUNT} components · React only · plain CSS</Badge>
        <h1 className="pg-hd-title">Components you <span className="pg-hd-grad">own</span>.</h1>
        <p className="pg-hd-lede">
          Copy accessible React components straight into your project. No Tailwind, no runtime dependencies — every line is yours to change.
        </p>
        <CTAs />
        <div className="pg-hd-install-card">
          <InstallSteps />
        </div>
      </section>

      <section className="pg-hd-section">
        <h2 className="pg-hd-h2">Everything below is live. Click it, type in it, right-click it.</h2>
        <div className="pg-hd-bento">
          <Tile className="pg-hd-span-8 pg-hd-row-2" title="Data Table" slug="data-table" desc="Search, faceted filter, sort, select, paginate.">
            <InvoicesTable pageSize={6} />
          </Tile>
          <Tile className="pg-hd-span-4" title="Live Value" slug="live-value" desc="Ticks on a shared timer and flashes the direction.">
            <LiveMetrics layout="stack" />
          </Tile>
          <Tile className="pg-hd-span-4" title="Combobox" slug="combobox" desc="Pick one or many.">
            <RegionPicker />
          </Tile>
          <Tile className="pg-hd-span-7" title="Chart" slug="chart" desc={`Revenue, Jan–Aug · ${REVENUE_TOTAL}`}>
            <RevenueChart height={220} />
          </Tile>
          <Tile className="pg-hd-span-5" title="Command" slug="command">
            <CommandShowcase />
          </Tile>
          <Tile className="pg-hd-span-6" title="Context Menu" slug="context-menu">
            <FileContextMenu />
          </Tile>
          <Tile className="pg-hd-span-6" title="Meter" slug="meter" desc="Thresholds turn amber, then red.">
            <StorageMeters />
          </Tile>
          <Tile className="pg-hd-span-12" title="Calendar Heatmap" slug="chart-heatmap" desc="A year of activity, one cell per day.">
            <ActivityHeatmap />
          </Tile>
        </div>
      </section>

      <FeatureStrip />
      <AllComponents />
    </>
  )
}

/* ── B · Split hero + tour ───────────────────────────────────────── */

function DirectionB() {
  const featured = useFeatured()
  const demos = {
    "data-table": <InvoicesTable pageSize={5} />,
    chart: <RevenueChart height={280} />,
    command: <CommandShowcase />,
    combobox: <RegionPicker />,
    "live-value": <LiveMetrics />,
    "context-menu": <FileContextMenu />,
  }
  return (
    <>
      <section className="pg-hd-hero pg-hd-hero--split">
        <div className="pg-hd-split-copy">
          <Badge variant="outline" className="pg-hd-eyebrow">Zero runtime dependencies</Badge>
          <h1 className="pg-hd-title">Copy the component.<br /><span className="pg-hd-grad">Keep the code.</span></h1>
          <p className="pg-hd-lede">
            {COMPONENT_COUNT} accessible React components in plain CSS. Three commands and they live in your repo.
          </p>
          <InstallSteps />
          <CTAs />
        </div>
        <div className="pg-hd-collage" aria-label="Component preview">
          <div className="pg-hd-collage-back pg-hd-panel">
            <div className="pg-hd-panel-head">
              <span>Revenue</span>
              <strong>{REVENUE_TOTAL}</strong>
            </div>
            <RevenueChart height={200} />
          </div>
          <div className="pg-hd-collage-front pg-hd-panel">
            <CommandShowcase />
          </div>
          <div className="pg-hd-collage-chip pg-hd-panel">
            <LiveMetrics layout="chip" />
          </div>
        </div>
      </section>

      <section className="pg-hd-section">
        <h2 className="pg-hd-h2">Take the tour</h2>
        <Tabs defaultValue="data-table" className="pg-hd-tour">
          <TabsList className="pg-hd-tour-list">
            {featured.map((f) => <TabsTrigger key={f.slug} value={f.slug}>{f.title}</TabsTrigger>)}
          </TabsList>
          {featured.map((f) => (
            <TabsContent key={f.slug} value={f.slug} className="pg-hd-tour-panel">
              <div className="pg-hd-tour-copy">
                <h3 className="pg-hd-tile-title">{f.title}</h3>
                <p className="pg-hd-tile-desc">{f.blurb}</p>
                <CodeBlock code={`npx van add ${f.slug}`} language="bash" />
                <a className="pg-hd-tile-link" href={`#${f.slug}`}>Read the docs →</a>
              </div>
              <div className="pg-hd-tour-demo pg-hd-panel">{demos[f.slug]}</div>
            </TabsContent>
          ))}
        </Tabs>
      </section>

      <AllComponents />
    </>
  )
}

/* ── C · Spotlight ───────────────────────────────────────────────── */

function DirectionC() {
  const featured = useFeatured()
  const demos = {
    "data-table": <InvoicesTable pageSize={5} />,
    chart: <RevenueChart height={260} />,
    command: <CommandShowcase />,
    combobox: <RegionPicker />,
    "live-value": <LiveMetrics layout="stack" />,
    "context-menu": <FileContextMenu />,
  }
  return (
    <>
      <section className="pg-hd-hero pg-hd-hero--editorial">
        <h1 className="pg-hd-title pg-hd-title--xl">
          Build the interface.<br />
          <span className="pg-hd-grad">Own every line.</span>
        </h1>
        <div className="pg-hd-editorial-row">
          <p className="pg-hd-lede">
            vanillin copies accessible React components into your project — plain CSS, no runtime dependencies, nothing to upgrade around.
          </p>
          <div className="pg-hd-editorial-start">
            <CodeBlock code="npx github:parkrw/vanillin add data-table" language="bash" />
            <p className="pg-hd-caption">
              That's it. Or <a href="#installation">install the CLI</a> for <code>init</code>, <code>diff</code> and <code>update</code>.
            </p>
          </div>
        </div>
      </section>

      <section className="pg-hd-spotlights">
        {featured.map((f, i) => (
          <article key={f.slug} className="pg-hd-spotlight" data-flip={i % 2 ? "true" : undefined}>
            <div className="pg-hd-spotlight-copy">
              <span className="pg-hd-index">{String(i + 1).padStart(2, "0")}</span>
              <h2 className="pg-hd-spotlight-title">{f.title}</h2>
              <p className="pg-hd-tile-desc">{f.blurb}</p>
              <a className="pg-hd-tile-link" href={`#${f.slug}`}>{f.title} docs →</a>
            </div>
            <div className="pg-hd-spotlight-demo pg-hd-panel">{demos[f.slug]}</div>
          </article>
        ))}
      </section>

      <AllComponents heading={`And ${COMPONENT_COUNT - 6} more`} />
    </>
  )
}

/* ── D · Quickstart builder ──────────────────────────────────────── */

function DirectionD() {
  const [picked, setPicked] = useState(["data-table", "chart"])
  const add = (slug) => setPicked((p) => (p.includes(slug) ? p : [...p, slug]))
  const cards = [
    { slug: "data-table", title: "Data Table", wide: true, demo: <InvoicesTable pageSize={4} compact /> },
    { slug: "live-value", title: "Live Value", demo: <LiveMetrics layout="stack" /> },
    { slug: "chart", title: "Chart", wide: true, demo: <RevenueChart height={220} /> },
    { slug: "command", title: "Command", demo: <CommandShowcase /> },
    { slug: "combobox", title: "Combobox", demo: <RegionPicker /> },
    { slug: "context-menu", title: "Context Menu", demo: <FileContextMenu /> },
    { slug: "input-otp", title: "Input OTP", demo: <VerifyCode /> },
    { slug: "chart-heatmap", title: "Calendar Heatmap", full: true, demo: <ActivityHeatmap /> },
  ]
  return (
    <>
      <section className="pg-hd-hero pg-hd-hero--center">
        <h1 className="pg-hd-title">Pick components.<br /><span className="pg-hd-grad">Get one command.</span></h1>
        <p className="pg-hd-lede">
          vanillin copies accessible React components into your repo — plain CSS, zero runtime dependencies.
        </p>
        <div className="pg-hd-quickstart pg-hd-panel">
          <ol className="pg-hd-qs-steps">
            <li><span className="pg-hd-step-num">1</span><div><strong>Add the CLI</strong><CodeBlock code="npm i -D github:parkrw/vanillin && npx van init" language="bash" /></div></li>
            <li><span className="pg-hd-step-num">2</span><div><strong>Choose what you need</strong><AddCommandBuilder value={picked} onValueChange={setPicked} /></div></li>
            <li><span className="pg-hd-step-num">3</span><div><strong>Import and ship</strong><CodeBlock code={`import { DataTable } from "./ui/data-table/data-table"`} language="jsx" /></div></li>
          </ol>
        </div>
      </section>

      <section className="pg-hd-section">
        <div className="pg-hd-gallery-head">
          <h2 className="pg-hd-h2">Try them first</h2>
          <p className="pg-hd-caption">Hit <strong>+ Add</strong> to drop one into your command above.</p>
        </div>
        <div className="pg-hd-gallery">
          {cards.map((c) => (
            <section key={c.slug} className={`pg-hd-tile${c.wide ? " pg-hd-span-wide" : ""}${c.full ? " pg-hd-span-full" : ""}`}>
              <header className="pg-hd-tile-head">
                <h3 className="pg-hd-tile-title"><a href={`#${c.slug}`}>{c.title}</a></h3>
                <Button
                  size="sm"
                  variant={picked.includes(c.slug) ? "secondary" : "outline"}
                  onClick={() => add(c.slug)}
                  aria-pressed={picked.includes(c.slug)}
                  className="pg-hd-add"
                >
                  {picked.includes(c.slug) ? "✓ Added" : "+ Add"}
                </Button>
              </header>
              <div className="pg-hd-tile-body">{c.demo}</div>
            </section>
          ))}
        </div>
      </section>

      <AllComponents />
    </>
  )
}

/* ── Shared tail sections ────────────────────────────────────────── */

function FeatureStrip() {
  const features = [
    ["Zero runtime deps", "React is the only peer. Nothing else ships in your bundle."],
    ["Copy, don't install", "Files land in your repo. No version lock, no breaking upgrade."],
    ["Plain CSS", "Design tokens in custom properties. Light and dark built in."],
    ["Theme via config", "van.config.json drives colour, radius, density and motion."],
  ]
  return (
    <section className="pg-hd-features">
      {features.map(([t, d]) => (
        <div key={t} className="pg-hd-feature">
          <strong>{t}</strong>
          <span className="pg-hd-muted">{d}</span>
        </div>
      ))}
    </section>
  )
}

function AllComponents({ heading = `All ${COMPONENT_COUNT} components` }) {
  return (
    <section className="pg-hd-section pg-hd-all">
      <h2 className="pg-hd-h2">{heading}</h2>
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

const VIEWS = { a: DirectionA, b: DirectionB, c: DirectionC, d: DirectionD }

export default function HomeDirections({ direction }) {
  const View = VIEWS[direction] ?? DirectionA
  return (
    <div className="pg-hd" data-direction={direction in VIEWS ? direction : "a"}>
      <DirectionSwitcher current={direction} />
      <View />
    </div>
  )
}

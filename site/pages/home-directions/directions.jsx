import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { categories } from "../../registry.js"
import { Circuit } from "./circuit.jsx"
import { COMPONENT_COUNT } from "./showpieces.jsx"
import { ShowcaseBoard } from "./showcase-board.jsx"
import { ShowcaseStudio } from "./showcase-studio.jsx"
import { ShowcaseData } from "./showcase-data.jsx"
import { ShowcaseLauncher } from "./showcase-launcher.jsx"

import "../../../ui/button/button.css"
import "./directions.css"

/* The hero is settled; these are candidates for the section under it. */
const SHOWCASES = {
  1: { name: "Plug in a part", View: ShowcaseBoard },
  2: { name: "Theme studio", View: ShowcaseStudio },
  3: { name: "One dataset", View: ShowcaseData },
  4: { name: "Press a key", View: ShowcaseLauncher },
}

function Switcher({ current }) {
  return (
    <nav className="pg-hd-switcher" aria-label="Showcase options">
      <span className="pg-hd-switcher-label">Below the hero</span>
      {Object.entries(SHOWCASES).map(([id, s]) => (
        <a key={id} href={`#home-${id}`} className="pg-hd-switcher-link" aria-current={id === current ? "page" : undefined}>
          {id} · {s.name}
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

function Hero() {
  return (
    <section className="pg-hd-circuit-hero">
      <Circuit />
      <div className="pg-hd-circuit-copy">
        <h1 className="pg-hd-title">Components,<br /><span className="pg-hd-accent2">wired into your repo.</span></h1>
        <p className="pg-hd-sub">Copy accessible React components into your project. Plain CSS, React as the only dependency, every line yours.</p>
        <div className="pg-hd-ctas">
          <Button as="a" href="#installation" size="lg" className="pg-hd-wash">Get started</Button>
          <Button as="a" href="#data-table" variant="outline" size="lg" className="pg-hd-cta-wide">Browse components</Button>
        </div>
      </div>
      <CopyPill className="pg-hd-circuit-bus" />
    </section>
  )
}

function AllComponents() {
  return (
    <section className="pg-hd-all">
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

export default function HomeDirections({ direction }) {
  const id = direction in SHOWCASES ? direction : "1"
  const { View } = SHOWCASES[id]
  return (
    <div className="pg-hd">
      <Switcher current={id} />
      <Hero />
      <View />
      <AllComponents />
    </div>
  )
}

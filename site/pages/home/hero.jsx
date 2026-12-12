import { useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Circuit } from "./circuit.jsx"
import { openDemoVideo } from "../../demo-video.jsx"

import "../../../ui/button/button.css"

const QUICK = "van add data-table chart command"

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

export function Hero() {
  return (
    <section className="pg-hd-circuit-hero">
      <Circuit />
      <div className="pg-hd-circuit-copy">
        <h1 className="pg-hd-title">Components,<br /><span className="pg-hd-accent2">wired into your repo.</span></h1>
        <p className="pg-hd-sub">Copy accessible React components into your project. Plain CSS, React as the only dependency, every line yours.</p>
        <div className="pg-hd-ctas">
          <Button as="a" href="#installation" size="lg" className="pg-hd-wash">Get started</Button>
          <Button as="a" href="#data-table" variant="outline" size="lg" className="pg-hd-cta-wide">Browse components</Button>
          <Button variant="ghost" size="lg" onClick={openDemoVideo} data-pg="demo-hero">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
            Watch the demo
          </Button>
        </div>
      </div>
      <CopyPill className="pg-hd-circuit-bus" />
    </section>
  )
}

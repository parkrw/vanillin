import { Button } from "../../../ui/button/button.jsx"
import { CopyField } from "../../../ui/copy-field/copy-field.jsx"
import { Circuit, CircuitStrip } from "./circuit.jsx"
import { openDemoVideo } from "../../demo-video.jsx"

import "../../../ui/button/button.css"
import "../../../ui/copy-field/copy-field.css"

const INSTALL = "git clone https://github.com/parkrw/vanillin ~/vanillin && npm i -g ~/vanillin"

export function Hero() {
  return (
    <section className="pg-hd-circuit-hero">
      <Circuit />
      <div className="pg-hd-circuit-copy">
        <h1 className="pg-hd-title">Components,<br /><span className="pg-hd-accent2">wired into your repo.</span></h1>
        <p className="pg-hd-sub">Accessible React components your AI agent can read and edit. Plain JSX and CSS, no dependency but React.</p>
        <div className="pg-hd-ctas">
          <Button as="a" href="#installation" size="lg" className="pg-hd-wash">Get started</Button>
          <Button as="a" href="#data-table" variant="outline" size="lg" className="pg-hd-cta-wide">Browse components</Button>
          <Button variant="ghost" size="lg" onClick={(event) => openDemoVideo(event.currentTarget)} data-pg="demo-hero">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
            Watch the demo
          </Button>
        </div>
      </div>
      <CircuitStrip />
      <CopyField
        value={INSTALL}
        truncate={false}
        copyLabel="Copy install command"
        className="pg-hd-install pg-hd-circuit-bus"
      />
    </section>
  )
}

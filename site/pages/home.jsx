import { lazy, Suspense } from "react"
import { Button } from "../../ui/button/button.jsx"
import { Skeleton } from "../../ui/skeleton/skeleton.jsx"
import { categories } from "../registry.js"
import { COMPONENT_COUNT, isComponent } from "../kit.js"
import { Hero } from "./home/hero.jsx"

import "../../ui/button/button.css"
import "../../ui/skeleton/skeleton.css"
import "./home/home.css"

const named = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })))

/* Each section is its own chunk. Its skeleton holds the section's height as
   measured at 1440, so nothing below it moves when the section arrives. */
const SECTIONS = [
  { id: "board", height: "44.5rem", View: named(() => import("./home/showcase-board.jsx"), "ShowcaseBoard") },
  { id: "studio", height: "38.156rem", View: named(() => import("./home/showcase-studio.jsx"), "ShowcaseStudio") },
  { id: "data", height: "76.172rem", View: named(() => import("./home/showcase-data.jsx"), "ShowcaseData") },
  { id: "launcher", height: "32.875rem", View: named(() => import("./home/showcase-launcher.jsx"), "ShowcaseLauncher") },
]

const INDEX = categories
  .map(({ label, entries }) => ({ label, links: Object.entries(entries).filter(([slug]) => isComponent(slug)) }))
  .filter(({ links }) => links.length)

const AGENT_POINTS = [
  { title: "Source in the repo", body: <>Each component is a <code>.jsx</code> and a <code>.css</code> file in your tree. The agent reads the implementation it is about to change.</> },
  { title: "Names it already knows", body: <>Subcomponents are named as in shadcn/ui: <code>DialogTrigger</code>, <code>TabsContent</code>. Every part has one class and a <code>data-state</code> to style.</> },
  { title: "A CLI with no prompts", body: <><code>van add button dialog</code> takes names, writes files and exits 0 or 1. <code>--dry-run</code> prints the plan and writes nothing.</> },
  { title: "Edits survive updates", body: <>A hash of every copied file sits beside it. <code>van add</code> skips a component the agent edited, and <code>van update</code> merges kit changes into it.</> },
]

function Agents() {
  return (
    <section className="pg-ha">
      <header className="pg-sc-head pg-sd-head">
        <div>
          <h2 className="pg-hd-h2">Your agent can read every line</h2>
          <p className="pg-hd-caption">The components are files in your project, so an AI agent works on them like the rest of your code.</p>
        </div>
        <Button as="a" href="#agents" variant="outline">Set up your agent</Button>
      </header>
      <ul className="pg-ha-grid">
        {AGENT_POINTS.map(({ title, body }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AllComponents() {
  return (
    <section className="pg-hd-all">
      <h2 className="pg-hd-h2">All {COMPONENT_COUNT} components</h2>
      <div className="pg-hd-all-grid">
        {INDEX.map((c) => (
          <div key={c.label} className="pg-hd-all-cat">
            <h3 className="pg-hd-all-label">{c.label}</h3>
            <ul>
              {c.links.map(([slug, { title }]) => (
                <li key={slug}><a href={`#${slug}`}>{title}</a></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function HomePage() {
  return (
    <div className="pg-home pg-hd">
      <Hero />
      <Agents />
      {SECTIONS.map(({ id, height, View }) => (
        <Suspense key={id} fallback={<Skeleton className="pg-hd-skeleton" data-section={id} style={{ blockSize: height }} />}>
          <View />
        </Suspense>
      ))}
      <AllComponents />
    </div>
  )
}

import { lazy, Suspense } from "react"
import { Skeleton } from "../../ui/skeleton/skeleton.jsx"
import { categories } from "../registry.js"
import { Hero } from "./home/hero.jsx"

import "../../ui/skeleton/skeleton.css"
import "./home/home.css"

const named = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })))

/* Each section is its own chunk. Its skeleton holds the section's height as
   measured at 1440, so nothing below it moves when the section arrives. */
const SECTIONS = [
  { id: "board", height: "44.5rem", View: named(() => import("./home/showcase-board.jsx"), "ShowcaseBoard") },
  { id: "studio", height: "59.469rem", View: named(() => import("./home/showcase-studio.jsx"), "ShowcaseStudio") },
  { id: "data", height: "76.172rem", View: named(() => import("./home/showcase-data.jsx"), "ShowcaseData") },
  { id: "launcher", height: "32.875rem", View: named(() => import("./home/showcase-launcher.jsx"), "ShowcaseLauncher") },
]

const COMPONENT_COUNT = categories.reduce((n, c) => n + Object.keys(c.entries).length, 0)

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

export default function HomePage() {
  return (
    <div className="pg-home pg-hd">
      <Hero />
      {SECTIONS.map(({ id, height, View }) => (
        <Suspense key={id} fallback={<Skeleton className="pg-hd-skeleton" data-section={id} style={{ blockSize: height }} />}>
          <View />
        </Suspense>
      ))}
      <AllComponents />
    </div>
  )
}

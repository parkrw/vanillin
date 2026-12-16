import { DirectionProvider } from "../../lib/direction.jsx"
import { SkipLink } from "../../ui/skip-link/skip-link.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Input } from "../../ui/input/input.jsx"
import "../../ui/skip-link/skip-link.css"
import "../../ui/button/button.css"
import "../../ui/input/input.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const frame = { position: "relative", display: "grid", gap: "0.75rem", inlineSize: "100%" }

function Chrome() {
  return (
    <nav className="pg-row" aria-label="Demo navigation">
      <Button variant="ghost" size="sm">Home</Button>
      <Button variant="ghost" size="sm">Projects</Button>
      <Button variant="ghost" size="sm">Settings</Button>
    </nav>
  )
}

export default function SkipLinkPage() {
  return (
    <>
      <h2>Skip Link</h2>
      <p>A link that stays hidden until it takes keyboard focus, then jumps past repeated navigation to the main content.</p>

      <InstallSnippet slug="skip-link" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<SkipLink target="#content" />
<nav>…</nav>
<main id="content">…</main>`}>
          <div style={frame} data-pg="skip-link-default">
            <SkipLink target="#skip-link-demo-main" />
            <Chrome />
            <div id="skip-link-demo-main" data-pg="skip-link-default-target">
              <p style={{ margin: 0 }}>Tab into this preview: the first stop is the skip link. Activate it and focus lands here, past the navigation.</p>
            </div>
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          A target with no tab stop of its own takes <code>tabindex="-1"</code> on activation, so it can hold focus without joining the tab order.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { SkipLink } from "./ui/skip-link/skip-link"
import "./ui/skip-link/skip-link.css"

<body>
  <SkipLink />
  <header>…</header>
  <main id="main">…</main>
</body>`}>
          <p style={{ margin: 0 }}>Render it first in the page, so it is the first tab stop.</p>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Several targets</h3>
        <ComponentPreview code={`<SkipLink target="#content" />
<SkipLink target="#search">Skip to search</SkipLink>`}>
          <div style={frame} data-pg="skip-link-several">
            <SkipLink target="#skip-link-demo-content" />
            <SkipLink target="#skip-link-demo-search">Skip to search</SkipLink>
            <Chrome />
            <Input id="skip-link-demo-search" placeholder="Search" aria-label="Search" style={{ maxInlineSize: "16rem" }} />
            <div id="skip-link-demo-content">
              <p style={{ margin: 0 }}>Each link reveals in the same spot as it takes focus. A target that already takes focus, like the search field, keeps its place in the tab order.</p>
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>RTL</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  <SkipLink target="#content">تخطَّ إلى المحتوى الرئيسي</SkipLink>
</DirectionProvider>`}>
          <DirectionProvider dir="rtl">
            <div style={frame} data-pg="skip-link-rtl">
              <SkipLink target="#skip-link-demo-main-rtl">تخطَّ إلى المحتوى الرئيسي</SkipLink>
              <Chrome />
              <div id="skip-link-demo-main-rtl">
                <p style={{ margin: 0 }}>المحتوى الرئيسي</p>
              </div>
            </div>
          </DirectionProvider>
        </ComponentPreview>
        <p className="pg-desc">
          The link sits on the inline-start edge, so under RTL it appears on the right.
        </p>
      </section>

      <ApiReference title="SkipLink" props={[
        { name: "target", type: "string", default: '"#main"', description: "Hash (#id) of the element to focus. A missing or unfocusable target makes activation do nothing; a value without # navigates as a plain link" },
        { name: "onClick", type: "(event) => void", description: "Runs before the skip; calling event.preventDefault() cancels it" },
        { name: "children", type: "ReactNode", default: '"Skip to main content"', description: "Link text" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

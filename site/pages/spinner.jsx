import { Spinner } from "../../ui/spinner/spinner.jsx"
import "../../ui/spinner/spinner.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

export default function SpinnerPage() {
  return (
    <>
      <h2>Spinner</h2>
      <p>An indeterminate loading indicator that announces itself to assistive technology and spins at a fixed cadence immune to motion-scale.</p>

      <InstallSnippet slug="spinner" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Spinner />`}>
          <Spinner />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Spinner } from "./ui/spinner/spinner"
import "./ui/spinner/spinner.css"

<Spinner />`}>
          <Spinner />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Sizes</h3>
        <ComponentPreview code={`<Spinner style={{ width: "0.75rem", height: "0.75rem" }} />
<Spinner />
<Spinner style={{ width: "1.5rem", height: "1.5rem" }} />
<Spinner style={{ width: "2rem", height: "2rem" }} />`}>
          <div className="pg-row">
            <Spinner style={{ width: "0.75rem", height: "0.75rem" }} />
            <Spinner />
            <Spinner style={{ width: "1.5rem", height: "1.5rem" }} />
            <Spinner style={{ width: "2rem", height: "2rem" }} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Inline with text</h3>
        <ComponentPreview code={`<Button variant="outline" disabled>
  <Spinner />
  Loading…
</Button>`}>
          <Button variant="outline" disabled>
            <Spinner />
            Loading…
          </Button>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

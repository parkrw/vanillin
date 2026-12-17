import { useRef, useState } from "react"
import { DirectionProvider } from "../../lib/direction.jsx"
import { ErrorBoundary } from "../../ui/error-boundary/error-boundary.jsx"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/alert/alert.css"
import "../../ui/button/button.css"
import "../../ui/error-boundary/error-boundary.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const LONG_ERROR =
  "GET https://api.example.com/v2/accounts/acct_7f3a91c2e8/subscriptions?expand=items.price failed: vms.map is not a function"

function Screen({ thrown, children }) {
  if (thrown) throw thrown.value
  return <p className="pg-prose">{children}</p>
}

function DefaultDemo() {
  const [thrown, setThrown] = useState(null)
  return (
    <div style={{ display: "grid", gap: "0.75rem", maxWidth: "32rem" }}>
      <div className="pg-row" data-pg="eb-default-controls">
        <Button size="sm" variant="secondary" onClick={() => setThrown({ value: new Error(LONG_ERROR) })}>Throw an Error</Button>
        <Button size="sm" variant="secondary" onClick={() => setThrown({ value: "quota exceeded" })}>Throw a string</Button>
        <Button size="sm" variant="secondary" onClick={() => setThrown({ value: null })}>Throw null</Button>
        <Button size="sm" variant="secondary" onClick={() => setThrown(null)}>Fix</Button>
      </div>
      <p className="pg-prose" data-pg="eb-chrome">The page around the boundary keeps working.</p>
      <div data-pg="eb-default">
        <ErrorBoundary>
          <Screen thrown={thrown}>Invoices load here.</Screen>
        </ErrorBoundary>
      </div>
    </div>
  )
}

function RetryDemo() {
  const [payload, setPayload] = useState("good")
  const attempts = useRef(0)
  const corrupt = () => {
    attempts.current = 0
    setPayload("bad")
  }
  const refetch = async () => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    attempts.current++
    if (attempts.current === 1) throw new Error("The account could not be re-read")
    setPayload("good")
  }
  return (
    <div style={{ display: "grid", gap: "0.75rem", maxWidth: "32rem" }}>
      <div className="pg-row">
        <Button size="sm" variant="secondary" data-pg="eb-corrupt" onClick={corrupt}>Corrupt the payload</Button>
      </div>
      <div data-pg="eb-retry">
        <ErrorBoundary name="Billing" onRetry={refetch} describe={(error) => error.message}>
          <Screen thrown={payload === "bad" && { value: new TypeError("account.subscriptions is undefined") }}>
            Billing is up to date.
          </Screen>
        </ErrorBoundary>
      </div>
    </div>
  )
}

function ResetDemo() {
  const [screen, setScreen] = useState("overview")
  const reload = () => new Promise((_, reject) => setTimeout(() => reject(new Error("Usage could not be reloaded")), 300))
  return (
    <div style={{ display: "grid", gap: "0.75rem", maxWidth: "32rem" }}>
      <div className="pg-row" data-pg="eb-reset-nav">
        {["overview", "usage"].map((s) => (
          <Button key={s} size="sm" variant={screen === s ? "default" : "secondary"} aria-pressed={screen === s} onClick={() => setScreen(s)}>
            {s === "overview" ? "Overview" : "Usage"}
          </Button>
        ))}
      </div>
      <div data-pg="eb-reset">
        <ErrorBoundary resetKey={screen} onRetry={reload} describe={(error) => error.message}>
          <Screen thrown={screen === "usage" && { value: new TypeError("usage.series is not iterable") }}>
            The overview renders.
          </Screen>
        </ErrorBoundary>
      </div>
    </div>
  )
}

function RtlDemo() {
  const [broken, setBroken] = useState(false)
  return (
    <DirectionProvider dir="rtl">
      <div style={{ display: "grid", gap: "0.75rem", maxWidth: "32rem" }}>
        <div className="pg-row">
          <Button size="sm" variant="secondary" data-pg="eb-rtl-break" onClick={() => setBroken((b) => !b)}>
            {broken ? "Fix" : "Break"}
          </Button>
        </div>
        <div data-pg="eb-rtl">
          <ErrorBoundary name="Usage" id="eb-rtl-panel" className="pg-eb-panel" data-state="idle">
            <Screen thrown={broken && { value: new Error("usage.series is not iterable") }}>The usage chart renders.</Screen>
          </ErrorBoundary>
        </div>
      </div>
    </DirectionProvider>
  )
}

export default function ErrorBoundaryPage() {
  return (
    <>
      <h2>Error Boundary</h2>
      <p>Catches an error thrown while its children render or run effects, and shows it in place, with a Try again button, while the rest of the page keeps working.</p>

      <InstallSnippet slug="error-boundary" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<ErrorBoundary>
  <Invoices />
</ErrorBoundary>`}>
          <div>
            <p className="pg-prose">
              Throw something, then press Try again: the children render again and throw again while the fault stands. Press Fix, then Try again, and the screen comes back. Anything thrown is caught, a string or null included, and the panel keeps the thrown text to itself.
            </p>
            <DefaultDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Refetch before retrying</h3>
        <ComponentPreview code={`<ErrorBoundary
  name="Billing"
  describe={(error) => error.message}
  onRetry={async () => {
    await refetchAccount()
  }}
>
  <Billing account={account} />
</ErrorBoundary>`}>
          <div>
            <p className="pg-prose">
              When the fault is in data the owner holds, rendering again throws again. <code>onRetry</code> runs first and the children render once it resolves. Here the first refetch fails: the panel stays, says why, and Try again can be pressed again. <code>name</code> names the screen in the heading, and <code>describe</code> shows the thrown text.
            </p>
            <RetryDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Reset on navigation</h3>
        <ComponentPreview code={`<ErrorBoundary resetKey={route}>
  <Outlet />
</ErrorBoundary>`}>
          <div>
            <p className="pg-prose">
              The boundary holds its error until <code>resetKey</code> changes, so moving away from a broken screen does not land on the same error. A retry still running when the key changes is dropped: here Usage's reload fails, and leaving while it runs keeps that failure off the next panel.
            </p>
            <ResetDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  <ErrorBoundary name="Usage">
    <UsageChart />
  </ErrorBoundary>
</DirectionProvider>`}>
          <RtlDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { ErrorBoundary } from "./ui/error-boundary/error-boundary"
import "./ui/alert/alert.css"
import "./ui/button/button.css"
import "./ui/error-boundary/error-boundary.css"

<ErrorBoundary name="Billing" resetKey={route} onRetry={refetch}>
  <Billing />
</ErrorBoundary>`}>
          <p className="pg-prose">The panel says only that an unexpected error occurred, so URLs and vendor replies in a thrown message stay off a customer's screen. Pass <code>describe</code> to word it yourself, or <code>{"(error) => error.message"}</code> to show the thrown text.</p>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "children", type: "ReactNode", description: "Rendered until one of them throws while rendering or in an effect" },
        { name: "name", type: "string", description: 'Names the screen; the heading reads "<name> stopped working" instead of "Something went wrong"' },
        { name: "resetKey", type: "unknown", description: "A new value clears a caught error and renders the children again" },
        { name: "onRetry", type: "() => void | Promise<void>", description: "Runs when Try again is pressed, before the children render again. A rejection keeps the panel up and says the retry failed" },
        { name: "describe", type: "(error: Error) => ReactNode", default: '"An unexpected error occurred."', description: "Words what the panel says about a caught error or a failed retry. A thrown value that is not an Error arrives as one, so (error) => error.message shows the thrown text" },
        { name: "className", type: "string", description: "Additional CSS classes on the panel" },
      ]} />
    </>
  )
}

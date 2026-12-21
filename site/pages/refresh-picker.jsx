import { useCallback, useEffect, useRef, useState } from "react"
import { RefreshPicker, useRefreshInterval } from "../../ui/refresh-picker/refresh-picker.jsx"
import "../../ui/refresh-picker/refresh-picker.css"
import { DirectionProvider } from "../../lib/direction.jsx"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import "../../ui/checkbox/checkbox.css"
import { Label } from "../../ui/label/label.jsx"
import "../../ui/label/label.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const FAILED_AT = new Date(2026, 11, 12, 14, 5).getTime()
const timeOf = (at) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })

function useSimulatedRead(takesMs, failing) {
  const [reads, setReads] = useState({ started: 0, finished: 0, at: null, failedAt: null })
  const [reading, setReading] = useState(false)
  const timers = useRef(new Set())
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const reload = useCallback(() => {
    setReading(true)
    setReads((r) => ({ ...r, started: r.started + 1 }))
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setReading(false)
      const now = Date.now()
      setReads((r) =>
        failing.current
          ? { ...r, finished: r.finished + 1, failedAt: now }
          : { ...r, finished: r.finished + 1, at: now, failedAt: null },
      )
    }, takesMs)
    timers.current.add(timer)
  }, [takesMs, failing])
  return { reads, reading, reload }
}

function LiveDemo({ storageKey, takesMs, pg, children }) {
  const failing = useRef(false)
  const [fail, setFail] = useState(false)
  const { reads, reading, reload } = useSimulatedRead(takesMs, failing)
  const [every, setEvery] = useRefreshInterval(storageKey, reload, reading)
  return (
    <div className="pg-row" data-pg={pg}>
      <RefreshPicker value={every} onValueChange={setEvery} failedAt={reads.failedAt} />
      <Button variant="outline" size="sm" onClick={reload} data-pg={`${pg}-now`}>
        Read now
      </Button>
      <span className="pg-prose" data-pg={`${pg}-reads`} data-started={reads.started} data-reading={reading}>
        {reading ? "Reading…" : reads.at ? `Read at ${timeOf(reads.at)}` : "Not read yet"}
      </span>
      {children?.({
        fail,
        setFail: (next) => {
          failing.current = next
          setFail(next)
        },
      })}
    </div>
  )
}

export default function RefreshPickerPage() {
  return (
    <>
      <h2>Refresh Picker</h2>

      <p>
        An auto-refresh interval for a live table or dashboard: Manual, 15 seconds, 30 seconds or 1 minute.
        The pick is kept per key in local storage, a hidden tab waits until it is shown, and a tick that lands
        during a slow read waits until that read has run past its deadline.
      </p>

      <InstallSnippet slug="refresh-picker" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const [every, setEvery] = useRefreshInterval("instances:refresh", reload, loading)

<RefreshPicker value={every} onValueChange={setEvery} failedAt={error ? errorAt : null} />`}>
          <LiveDemo storageKey="vanillin-demo:refresh" takesMs={800} pg="rp-default" />
        </ComponentPreview>
        <p className="pg-desc">
          Each read here takes under a second. Pick an interval and the text beside the picker updates on every tick;
          the pick survives a reload of this page.
        </p>
      </section>

      <section className="pg-section">
        <h3>Slow reads</h3>
        <ComponentPreview code={`useRefreshInterval(key, reload, loading) // loading: a read is in flight`}>
          <LiveDemo storageKey="vanillin-demo:refresh-slow" takesMs={45_000} pg="rp-slow" />
        </ComponentPreview>
        <p className="pg-desc">
          Each read here takes 45 seconds. A tick that arrives while a read runs is skipped until the read has run
          a second short of its interval, or of 30 seconds when the interval is shorter, and is then read past.
        </p>
      </section>

      <section className="pg-section">
        <h3>Failed read</h3>
        <ComponentPreview code={`<RefreshPicker value={every} onValueChange={setEvery} failedAt={failedAt} />`}>
          <LiveDemo storageKey="vanillin-demo:refresh-failing" takesMs={800} pg="rp-failing">
            {({ fail, setFail }) => (
              <Label className="pg-row">
                <Checkbox checked={fail} onCheckedChange={setFail} data-pg="rp-fail-toggle" />
                Reads fail
              </Label>
            )}
          </LiveDemo>
        </ComponentPreview>
        <p className="pg-desc">
          <code>failedAt</code> shows the time of the last failed read beside the picker and announces it politely.
          On Manual it says when the read failed, but not that it is retrying.
        </p>
        <div className="pg-row" data-pg="rp-failed-manual">
          <RefreshPicker defaultValue="manual" failedAt={FAILED_AT} />
        </div>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl" locale="ar-EG">
  <RefreshPicker defaultValue="30" failedAt={failedAt} />
</DirectionProvider>`}>
          <DirectionProvider dir="rtl" locale="ar-EG">
            <div className="pg-row" data-pg="rp-rtl">
              <RefreshPicker defaultValue="30" failedAt={FAILED_AT} />
            </div>
          </DirectionProvider>
        </ComponentPreview>
      </section>

      <ApiReference title="RefreshPicker" props={[
        { name: "value", type: '"manual" | "15" | "30" | "60"', description: "The interval, in seconds, when controlled" },
        { name: "defaultValue", type: "string", default: '"manual"', description: "The interval when uncontrolled" },
        { name: "onValueChange", type: "(value: string) => void", description: "Called with the picked interval" },
        { name: "failedAt", type: "number | Date | null", default: "null", description: "When the last read failed; shown beside the picker and announced, with \"retrying\" unless the value is manual" },
        { name: "className", type: "string", description: "Additional CSS classes on the root" },
      ]} />

      <ApiReference title="useRefreshInterval(key, reload, reading)" props={[
        { name: "key", type: "string", description: "Local storage key the pick is kept under; storage that throws or holds an unknown value reads as manual" },
        { name: "reload", type: "() => void", description: "Called on each tick while the tab is shown, and once when a hidden tab that missed a tick is shown again" },
        { name: "reading", type: "boolean", default: "false", description: "True while a read runs; a tick is skipped until it has run a second short of max(interval, 30 seconds)" },
        { name: "returns", type: "[value, setValue]", description: "Pass to RefreshPicker's value and onValueChange" },
      ]} />
    </>
  )
}

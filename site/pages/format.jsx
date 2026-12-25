import { useState } from "react"
import { RelativeTime, Bytes, Compact, Duration, Cost } from "../../ui/format/format.jsx"
import { DirectionProvider } from "../../lib/direction.jsx"
import "../../ui/format/format.css"
import { Label } from "../../ui/label/label.jsx"
import "../../ui/label/label.css"
import { NativeSelect } from "../../ui/native-select/native-select.jsx"
import "../../ui/native-select/native-select.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const FIVE_MIN = 5 * 60 * 1000
const ONE_HOUR = 60 * 60 * 1000
const ONE_DAY = 24 * ONE_HOUR

export default function FormatPage() {
  const [locale, setLocale] = useState("")
  const now = Date.now()

  const wrap = (children) =>
    locale ? (
      <DirectionProvider locale={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        {children}
      </DirectionProvider>
    ) : (
      children
    )

  return (
    <>
      <h2>Format</h2>
      <p>
        Five display components for the values every console renders:
        relative timestamps, byte counts, compact numbers, durations, and costs. Each is a
        thin wrapper over a pure function in <code>lib/format.js</code>,
        which you can also call directly from a table-cell formatter or a{" "}
        <code>title</code> attribute.
      </p>

      <InstallSnippet slug="format" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<RelativeTime date={Date.now() - 300_000} />
<Bytes value={1024} />
<Compact value={10500} />
<Duration value={90_000} />
<Cost value={12.40} />`}>
          <div className="pg-row" style={{ gap: "1.5rem" }}>
            <span><RelativeTime date={now - FIVE_MIN} /></span>
            <span><Bytes value={1024} /></span>
            <span><Compact value={10500} /></span>
            <span><Duration value={90_000} /></span>
            <span><Cost value={12.40} /></span>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { RelativeTime, Bytes, Compact, Duration, Cost } from "./ui/format/format"
import "./ui/format/format.css"

<RelativeTime date={Date.now() - 300_000} />
<Bytes value={1024} />
<Compact value={10500} />
<Duration value={90_000} />
<Cost value={12.40} />`}>
          <div className="pg-row" style={{ gap: "1.5rem" }}>
            <span><RelativeTime date={now - FIVE_MIN} /></span>
            <span><Bytes value={1024} /></span>
            <span><Compact value={10500} /></span>
            <span><Duration value={90_000} /></span>
            <span><Cost value={12.40} /></span>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Locale override</h3>
        <p>
          Locale is inherited from the nearest <code>DirectionProvider</code>.
          When no provider is present, <code>Intl</code> uses the
          runtime's default locale, so the components work without any
          setup. Switch below to preview non-English output across all
          demos on this page.
        </p>
        <div className="pg-row">
          <Label htmlFor="format-locale">Locale</Label>
          <NativeSelect
            id="format-locale"
            value={locale}
            onChange={(e) => setLocale(e.target.value)}
            style={{ inlineSize: "auto" }}
            data-pg="locale-select"
          >
            <option value="">Runtime default</option>
            <option value="en-US">en-US</option>
            <option value="de-DE">de-DE</option>
            <option value="ar">ar (RTL)</option>
            <option value="ja">ja</option>
          </NativeSelect>
        </div>
      </section>

      {wrap(
        <>
          <section className="pg-section" data-pg="rt">
            <h3>RelativeTime</h3>
            <ComponentPreview code={`<RelativeTime date={Date.now() - 300_000} />
<RelativeTime date={Date.now() - 3_600_000} />
<RelativeTime date={Date.now() - 86_400_000} />
<RelativeTime date={Date.now() - 30_000} live />`}>
              <div>
                <p>
                  Renders a <code>&lt;time dateTime&gt;</code> element with the
                  absolute ISO timestamp in the <code>dateTime</code> attribute
                  and a human-readable relative string as content. The absolute
                  date appears in the <code>title</code> tooltip, in the reader's
                  time zone, once the page has hydrated.
                </p>
                <p>
                  The <code>live</code> prop enables automatic updates. All live
                  instances share a single interval rather than scheduling one
                  timer per component. Tick cadence backs off with magnitude: every 5 s for
                  seconds, 30 s for minutes, 5 min for hours and above.
                </p>
                <div className="pg-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.25rem" }}>
                  <span>5 min ago: <RelativeTime date={now - FIVE_MIN} data-pg="rt-5m" /></span>
                  <span>1 hour ago: <RelativeTime date={now - ONE_HOUR} data-pg="rt-1h" /></span>
                  <span>Yesterday: <RelativeTime date={now - ONE_DAY} data-pg="rt-1d" /></span>
                  <span>Live (30 s ago): <RelativeTime date={now - 30_000} live data-pg="rt-live" /></span>
                </div>
              </div>
            </ComponentPreview>
          </section>

          <section className="pg-section" data-pg="bytes">
            <h3>Bytes</h3>
            <ComponentPreview code={`<Bytes value={0} />
<Bytes value={1024} />
<Bytes value={1000} base="si" />
<Bytes value={1024 * 1024 * 1024 * 1.5} />`}>
              <div>
                <p>
                  Defaults to <code>base=&quot;iec&quot;</code> (1024, KiB/MiB)
                  because that matches how operating systems, cloud dashboards,
                  and most dev tools report storage and memory. The SI option
                  (<code>base=&quot;si&quot;</code>, 1000, kB/MB) is there for
                  network throughput and disk-manufacturer specs where decimal
                  powers are standard.
                </p>
                <div className="pg-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.25rem" }}>
                  <span>0 B: <Bytes value={0} data-pg="b-zero" /></span>
                  <span>1024 (iec): <Bytes value={1024} data-pg="b-1k-iec" /></span>
                  <span>1000 (si): <Bytes value={1000} base="si" data-pg="b-1k-si" /></span>
                  <span>1.5 GiB: <Bytes value={1024 * 1024 * 1024 * 1.5} data-pg="b-gib" /></span>
                  <span>5 TB (si): <Bytes value={5e12} base="si" data-pg="b-5tb" /></span>
                </div>
              </div>
            </ComponentPreview>
          </section>

          <section className="pg-section" data-pg="compact">
            <h3>Compact</h3>
            <ComponentPreview code={`<Compact value={1500} />
<Compact value={10500} />
<Compact value={10500} decimals={0} />
<Compact value={1024} decimals={2} />`}>
              <div>
                <p>
                  Shortens a number for an axis, a tick or a badge, with the
                  suffix the locale uses. A locale with no short form for a
                  magnitude writes the number out: German shows 10500 as{" "}
                  <code>10.500</code>.
                </p>
                <div className="pg-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.25rem" }}>
                  {[0, 999, 1000, 1500, 10500, 999950, 1000000, -10500].map((n) => (
                    <span key={n}>{n}: <Compact value={n} data-pg={`n-${n}`} /></span>
                  ))}
                  <span>10500 (decimals 0): <Compact value={10500} decimals={0} data-pg="n-10500-d0" /></span>
                  <span>1024 (decimals 2): <Compact value={1024} decimals={2} data-pg="n-1024-d2" /></span>
                </div>
              </div>
            </ComponentPreview>
          </section>

          <section className="pg-section" data-pg="dur">
            <h3>Duration</h3>
            <ComponentPreview code={`<Duration value={0} />
<Duration value={90_000} />
<Duration value={(2 * 3600 + 14 * 60) * 1000} unitDisplay="long" />
<Duration value={-45_000} />`}>
              <div>
                <p>
                  Formats milliseconds as a human-readable duration. By default
                  it composes <code>Intl.NumberFormat</code> +{" "}
                  <code>Intl.ListFormat</code>, which is locale-correct and which
                  every supported runtime has, so server-rendered output
                  hydrates cleanly wherever the server and the browser share
                  locale data. <code>engine="auto"</code> uses{" "}
                  <code>Intl.DurationFormat</code> where the runtime has it
                  (Chrome 129+, Safari 16.4+, Node 22), which words some values
                  differently. <code>v0.1.0</code> behaved as{" "}
                  <code>"auto"</code>; pass it to keep that output.
                </p>
                <div className="pg-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.25rem" }}>
                  <span>0 ms: <Duration value={0} data-pg="d-zero" /></span>
                  <span>90 s (narrow): <Duration value={90_000} data-pg="d-90s" /></span>
                  <span>2 h 14 m (long): <Duration value={(2 * 3600 + 14 * 60) * 1000} unitDisplay="long" data-pg="d-long" /></span>
                  <span>Negative (-45 s): <Duration value={-45_000} data-pg="d-neg" /></span>
                </div>
              </div>
            </ComponentPreview>
          </section>

          <section className="pg-section" data-pg="cost">
            <h3>Cost</h3>
            <ComponentPreview code={`<Cost value={12.40} />
<Cost value={0.0035} />
<Cost value={0.0000012} />
<Cost value={99.99} currency="EUR" />`}>
              <div>
                <p>
                  Wraps <code>Intl.NumberFormat</code> currency style. The
                  default is the currency's own count of fraction digits, 2 for
                  USD and 0 for JPY, scaling up automatically below its
                  smallest unit so cloud per-request billing
                  like <code>$0.0000012/req</code> renders all significant
                  digits instead of rounding to <code>$0.00</code>. A currency{" "}
                  <code>Intl</code> rejects, such as <code>null</code>, shows the
                  number alone.
                </p>
                <div className="pg-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.25rem" }}>
                  <span>$12.40: <Cost value={12.40} data-pg="c-normal" /></span>
                  <span>$0.0035/call: <Cost value={0.0035} data-pg="c-milli" /></span>
                  <span>$0.0000012/req: <Cost value={0.0000012} data-pg="c-micro" /></span>
                  <span>EUR 99.99: <Cost value={99.99} currency="EUR" data-pg="c-eur" /></span>
                </div>
              </div>
            </ComponentPreview>
          </section>
        </>
      )}

      <section className="pg-section">
        <h3>SSR and Hydration</h3>
        <p>
          <code>RelativeTime</code> reads the clock unless you give it a basis, and the server&apos;s reading is never the browser&apos;s — so the markup says &ldquo;2 minutes ago&rdquo; and hydration says &ldquo;3 minutes ago&rdquo;. Take one timestamp on the server and pass it as <code>now</code> to every instance. Live ticking switches to the real clock after mount, which is past hydration.
        </p>
        <ComponentPreview defaultTab="code" code={`const now = Date.now() // once, on the server

<RelativeTime date={post.createdAt} now={now} />
<RelativeTime date={post.updatedAt} now={now} />`}>
          <p style={{ fontSize: "0.8125rem", color: "var(--muted-foreground)" }}>
            Server-side example — nothing to render here.
          </p>
        </ComponentPreview>
        <p>
          <code>Duration</code> has the same problem for a different reason: <code>Intl.DurationFormat</code> exists on Node 22 but not in every browser, so the two would word the same value differently. It composes <code>Intl.NumberFormat</code> and <code>Intl.ListFormat</code> instead, which every runtime has. Pass <code>engine=&quot;auto&quot;</code> to use <code>Intl.DurationFormat</code> where available, once you know the output is not hydrated.
        </p>
      </section>

      <ApiReference props={[
        { name: "RelativeTime: date", type: "number | Date", description: "Timestamp to format relative to now" },
        { name: "RelativeTime: live", type: "boolean", default: "false", description: "Auto-update on a shared interval, reading the real clock" },
        { name: "RelativeTime: now", type: "number | Date", description: "Basis for the comparison — pass one server timestamp so hydration matches" },
        { name: "Bytes: value", type: "number", description: "Byte count to format" },
        { name: "Bytes: base", type: '"iec" | "si"', default: '"iec"', description: "Binary (1024, KiB) or decimal (1000, kB) units" },
        { name: "Compact: value", type: "number", description: "Number to shorten" },
        { name: "Compact: decimals", type: "number", default: "1", description: "Most fraction digits to show; trailing zeros are dropped" },
        { name: "Duration: value", type: "number", description: "Duration in milliseconds" },
        { name: "Duration: unitDisplay", type: '"narrow" | "short" | "long" | "digital"', default: '"narrow"', description: 'Label width: 1m vs 1 min vs 1 minute. "digital" is a clock, 1:02:03, from one second up where engine="auto" finds Intl.DurationFormat, and narrow otherwise' },
        { name: "Duration: engine", type: '"portable" | "auto"', default: '"portable"', description: 'Composition path; "auto" uses Intl.DurationFormat where present' },
        { name: "Cost: value", type: "number", description: "Amount to format" },
        { name: "Cost: currency", type: "string", default: '"USD"', description: "ISO 4217 currency code; one Intl rejects shows the number alone" },
      ]} />
    </>
  )
}

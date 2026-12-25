import {
  TileChartBars,
  TileChartGauge,
  TileChartGauges,
  TileChartLegend,
  TileChartRing,
  TileChartRuns,
  TileChartTooltip,
  TileChartTrend,
} from "../../ui/tile-chart/tile-chart.jsx"
import { ChartContainer, Pie, PieChart } from "../../ui/chart/chart.jsx"
import "../../ui/chart/chart.css"
import "../../ui/tooltip/tooltip.css"
import "../../ui/tile-chart/tile-chart.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const servers = [
  [7, "success", "running"],
  [2, "muted", "stopped"],
]
const tones = [
  [1, "success", "passed"],
  [1, "warning", "late"],
  [1, "destructive", "failed"],
  [1, "info", "queued"],
  [1, "muted", "skipped"],
]
const crowd = Array.from({ length: 40 }, (_, i) => [i ? 1 : 100, "info", "shard " + (i + 1)])
const months = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]
const spend = [980, 1050, 1120, 1210, 1180, 1240]
const dollars = (v) => (v < 0 ? "-" : "") + "$" + Math.abs(v).toLocaleString("en-US")
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const traffic = [
  { name: "Out", points: [12, 14, 11, 16, 15, 18, 10] },
  { name: "In", points: [5, 6, 4, 7, 6, 8, 5] },
]
const load = [24, 32, 28, 45, 70, 68, 94, 72]
const free = [85, 80, 72, 60, 45, 30, 25, 15]
const disks = [
  { tier: "ssd", gb: 300 },
  { tier: "hdd", gb: 600 },
  { tier: "archive", gb: 100 },
]
const diskConfig = {
  ssd: { label: "SSD", color: "var(--chart-1)" },
  hdd: { label: "HDD", color: "var(--chart-2)" },
  archive: { label: "Archive", color: "var(--chart-3)" },
}

const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1.5rem", inlineSize: "100%" }

export default function TileChartPage() {
  return (
    <>
      <h2>Tile Chart</h2>
      <p>Charts at one small fixed size for a stat tile or a card corner, each a single named image with a tooltip on hover.</p>

      <InstallSnippet slug="tile-chart" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const servers = [
  [7, "success", "running"],
  [2, "muted", "stopped"],
]

<TileChartRing title="Servers" parts={servers} />
<TileChartLegend parts={servers} />`}>
          <div data-pg="tile-default" style={row}>
            <TileChartRing title="Servers" parts={servers} />
            <TileChartLegend parts={servers} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { TileChartGauge } from "./ui/tile-chart/tile-chart"
import "./ui/chart/chart.css"
import "./ui/tooltip/tooltip.css"
import "./ui/tile-chart/tile-chart.css"

<TileChartGauge title="Networks" used={38} of={254} />`}>
          <TileChartGauge title="Networks" used={38} of={254} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Ring</h3>
        <p>
          Parts run clockwise from 12 o'clock with a gap between them, and a tiny part still shows. The center reads the first part's share,
          its count with <code>lead</code>, its count of the total with <code>lead of</code>, or nothing with <code>mixed</code>. A center too long for the hole is abbreviated,
          then shrunk, and the name and tooltip keep the full figures.
        </p>
        <ComponentPreview code={`<TileChartRing title="Servers" parts={[[999, "success", "running"], [1, "destructive", "failed"]]} />
<TileChartRing title="Alerts" lead parts={[[2, "destructive", "urgent"], [2, "warning", "minor"]]} />
<TileChartRing title="Setup" lead of parts={[[2, "info", "steps done"], [2, "muted", "steps to go"]]} />
<TileChartRing title="Checks" mixed parts={[
  [1, "success", "passed"],
  [1, "warning", "late"],
  [1, "destructive", "failed"],
  [1, "info", "queued"],
  [1, "muted", "skipped"],
]} />
<TileChartRing title="Disk" parts={[[3200, "info", "used", "3.2 TB"], [800, "muted", "free", "0.8 TB"]]} />`}>
          <div data-pg="tile-ring" style={row}>
            <TileChartRing title="Servers" parts={[[999, "success", "running"], [1, "destructive", "failed"]]} />
            <TileChartRing title="Alerts" lead parts={[[2, "destructive", "urgent"], [2, "warning", "minor"]]} />
            <TileChartRing title="Setup" lead of parts={[[2, "info", "steps done"], [2, "muted", "steps to go"]]} />
            <TileChartRing title="Checks" mixed parts={tones} />
            <TileChartRing title="Disk" parts={[[3200, "info", "used", "3.2 TB"], [800, "muted", "free", "0.8 TB"]]} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Gauge</h3>
        <p>
          <code>used</code> of <code>of</code> on a half circle: the success tone below 65%, warning from 65%, destructive from 85%, judged on the whole percent it shows. A
          gauge past its total fills the arc and reads its true share.
        </p>
        <ComponentPreview code={`<TileChartGauge title="Networks" used={64} of={100} />
<TileChartGauge title="Networks" used={65} of={100} />
<TileChartGauge title="Networks" used={85} of={100} />
<TileChartGauge title="Networks" used={10} of={8} />
<TileChartGauge title="Networks" used={0} of={4} />`}>
          <div data-pg="tile-gauge" style={row}>
            <TileChartGauge title="Networks" used={64} of={100} />
            <TileChartGauge title="Networks" used={65} of={100} />
            <TileChartGauge title="Networks" used={85} of={100} />
            <TileChartGauge title="Networks" used={10} of={8} />
            <TileChartGauge title="Networks" used={0} of={4} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Double gauge</h3>
        <p>Two gauges nested, each toned by its own share. The upper figure is the outer arc's.</p>
        <ComponentPreview code={`<TileChartGauges title="Compute" outer={["vCPU", 28, 48]} inner={["Memory", 150, 192, "GB"]} />`}>
          <div data-pg="tile-gauges" style={row}>
            <TileChartGauges title="Compute" outer={["vCPU", 28, 48]} inner={["Memory", 150, 192, "GB"]} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Bars</h3>
        <p>The latest bar is solid and the rest are a faint fill inside an edge in the full color. A small bar keeps a minimum height, and a missing reading leaves its slot empty.</p>
        <ComponentPreview code={`const dollars = (v) => (v < 0 ? "-" : "") + "$" + Math.abs(v).toLocaleString("en-US")

<TileChartBars
  title="Spend"
  values={[980, 1050, 1120, 1210, 1180, 1240]}
  labels={["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]}
  format={dollars}
/>
<TileChartBars title="Alerts" tone="destructive" values={[100, 1, null, 40]} />`}>
          <div data-pg="tile-bars" style={row}>
            <TileChartBars title="Spend" values={spend} labels={months} format={dollars} />
            <TileChartBars title="Alerts" tone="destructive" values={[100, 1, null, 40]} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Trend</h3>
        <p>
          One or more series on one scale, from the lowest reading to the highest, with a dot on each latest reading. The line breaks at a
          missing reading, and a shorter series lines up with the others' latest.
        </p>
        <ComponentPreview code={`<TileChartTrend
  title="GB a day"
  unit=" GB"
  labels={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]}
  series={[
    { name: "Out", points: [12, 14, 11, 16, 15, 18, 10] },
    { name: "In", points: [5, 6, 4, 7, 6, 8, 5] },
  ]}
/>
<TileChartTrend title="Copies" type="linear" points={[1, 3, null, 4, 2, null]} />
<TileChartTrend title="Restores" series={[{ name: "web", points: [1, 2, 3] }, { name: "db", points: [2, 1] }]} />`}>
          <div data-pg="tile-trend" style={row}>
            <TileChartTrend title="GB a day" unit=" GB" labels={days} series={traffic} />
            <TileChartTrend title="Copies" type="linear" points={[1, 3, null, 4, 2, null]} />
            <TileChartTrend title="Restores" series={[{ name: "web", points: [1, 2, 3] }, { name: "db", points: [2, 1] }]} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Thresholds</h3>
        <p>
          <code>thresholds</code> takes a warning and a critical value and tones each stretch of the line by the band it sits in. A
          descending pair reads lower as worse. <code>max</code> holds the scale from zero to a fixed top, unless a reading passes either end.
        </p>
        <ComponentPreview code={`<TileChartTrend title="Load" unit="%" max={100} thresholds={[60, 80]} points={[24, 32, 28, 45, 70, 68, 94, 72]} />
<TileChartTrend title="Free space" unit="%" max={100} thresholds={[40, 20]} points={[85, 80, 72, 60, 45, 30, 25, 15]} />`}>
          <div data-pg="tile-thresholds" style={row}>
            <TileChartTrend title="Load" unit="%" max={100} thresholds={[60, 80]} points={load} />
            <TileChartTrend title="Free space" unit="%" max={100} thresholds={[40, 20]} points={free} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Runs</h3>
        <p>
          One cell per run, oldest first: <code>o</code> succeeded, <code>x</code> failed, anything else is unknown. A failed run stands
          tallest, so the outcome does not rest on color. Fewer than 14 runs keep to the end of the strip, and a strip too narrow for its runs
          clips the oldest.
        </p>
        <ComponentPreview code={`<TileChartRuns title="Last 14 copies" runs="ooooooooxooooo" />
<TileChartRuns title="Restores" runs={["o", "?", "x"]} />
<TileChartRuns style={{ inlineSize: "5rem" }} title="Checks" runs={"x".repeat(30) + "o".repeat(30)} />`}>
          <div data-pg="tile-runs" style={row}>
            <TileChartRuns title="Last 14 copies" runs="ooooooooxooooo" />
            <TileChartRuns title="Restores" runs={["o", "?", "x"]} />
            <TileChartRuns style={{ inlineSize: "5rem" }} title="Checks" runs={"x".repeat(30) + "o".repeat(30)} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Your own chart</h3>
        <p>
          <code>TileChartTooltip</code> goes inside a chart from <code>ui/chart</code> drawn at tile size. It opens above the chart instead of
          inside its box, and lists every slice with the one under the pointer marked.
        </p>
        <ComponentPreview code={`const disks = [
  { tier: "ssd", gb: 300 },
  { tier: "hdd", gb: 600 },
  { tier: "archive", gb: 100 },
]
const diskConfig = {
  ssd: { label: "SSD", color: "var(--chart-1)" },
  hdd: { label: "HDD", color: "var(--chart-2)" },
  archive: { label: "Archive", color: "var(--chart-3)" },
}

<ChartContainer config={diskConfig} style={{ inlineSize: 64, blockSize: 64, aspectRatio: "auto" }}>
  <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }} aria-label="Storage: SSD 300 GB, HDD 600 GB, Archive 100 GB">
    <Pie data={disks} dataKey="gb" nameKey="tier" innerRadius="70%" outerRadius="100%" />
    <TileChartTooltip title="Storage" unit=" GB" />
  </PieChart>
</ChartContainer>`}>
          <div data-pg="tile-own">
            <ChartContainer config={diskConfig} style={{ inlineSize: 64, blockSize: 64, aspectRatio: "auto" }}>
              <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }} aria-label="Storage: SSD 300 GB, HDD 600 GB, Archive 100 GB">
                <Pie data={disks} dataKey="gb" nameKey="tier" innerRadius="70%" outerRadius="100%" />
                <TileChartTooltip title="Storage" unit=" GB" />
              </PieChart>
            </ChartContainer>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>No data</h3>
        <p>
          A chart with nothing to draw keeps its box and is named as having no data. Parts that all count zero draw the bare track, and a
          gauge with no total or no reading shows a dash.
        </p>
        <ComponentPreview code={`<TileChartRing title="Servers" parts={[]} />
<TileChartRing title="Servers" parts={[[0, "success", "running"], [NaN, "muted", "stopped"]]} />
<TileChartGauge title="Networks" used={3} of={0} />
<TileChartGauges title="Compute" outer={["vCPU", NaN, 48]} inner={["Memory", 96, 256, "GB"]} />
<TileChartBars title="Spend" values={[]} />
<TileChartTrend title="Copies" points={[]} />
<TileChartRuns title="Restores" runs="" />`}>
          <div data-pg="tile-empty" style={row}>
            <TileChartRing title="Servers" parts={[]} />
            <TileChartRing title="Servers" parts={[[0, "success", "running"], [NaN, "muted", "stopped"]]} />
            <TileChartGauge title="Networks" used={3} of={0} />
            <TileChartGauges title="Compute" outer={["vCPU", NaN, 48]} inner={["Memory", 96, 256, "GB"]} />
            <TileChartBars title="Spend" values={[]} />
            <TileChartTrend title="Copies" points={[]} />
            <TileChartRuns title="Restores" runs="" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Odd readings</h3>
        <p>
          A negative bar stands at the minimum height and keeps its figure in the tooltip. Equal readings draw a level line at mid-height,
          zeros one on the floor. Past 16 parts the ring narrows its gaps so every part still shows.
        </p>
        <ComponentPreview code={`const crowd = Array.from({ length: 40 }, (_, i) => [i ? 1 : 100, "info", "shard " + (i + 1)])

<TileChartBars title="Balance" values={[-40, NaN, 200, -20]} format={dollars} />
<TileChartBars title="Alerts" values={[0, 0, 0]} />
<TileChartTrend title="Flat" points={[5, 5, 5]} />
<TileChartTrend title="Idle" points={[0, 0, 0]} />
<TileChartTrend title="First" points={[3]} />
<TileChartRing title="Shards" mixed parts={crowd} />`}>
          <div data-pg="tile-odd" style={row}>
            <TileChartBars title="Balance" values={[-40, NaN, 200, -20]} format={dollars} />
            <TileChartBars title="Alerts" values={[0, 0, 0]} />
            <TileChartTrend title="Flat" points={[5, 5, 5]} />
            <TileChartTrend title="Idle" points={[0, 0, 0]} />
            <TileChartTrend title="First" points={[3]} />
            <TileChartRing title="Shards" mixed parts={crowd} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <p>Time still runs left to right and a ring still runs clockwise. The legend follows the page.</p>
        <ComponentPreview code={`<div dir="rtl">
  <TileChartRing title="Servers" parts={servers} />
  <TileChartGauge title="Networks" used={1} of={4} />
  <TileChartBars title="Spend" values={[1, 2, 3]} />
  <TileChartTrend title="Copies" points={[1, 2, 3]} />
  <TileChartRuns title="Restores" runs="ox" />
  <TileChartLegend parts={servers} />
</div>`}>
          <div dir="rtl" data-pg="tile-rtl" style={row}>
            <TileChartRing title="Servers" parts={servers} />
            <TileChartGauge title="Networks" used={1} of={4} />
            <TileChartBars title="Spend" values={[1, 2, 3]} />
            <TileChartTrend title="Copies" points={[1, 2, 3]} />
            <TileChartRuns title="Restores" runs="ox" />
            <TileChartLegend parts={servers} />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "title", type: "string", description: "Every chart. Leads the image's name and heads the tooltip, or names its row in bars and trend" },
        { name: "aria-label", type: "string", description: "Every chart. Replaces the generated name, which is in English" },
        { name: "className, style", type: "string, object", description: "On the chart's box. --tile-chart-size sizes a ring or gauge; --tile-chart-width and --tile-chart-height size a trend or runs, and --tile-chart-height the bars" },
      ]} />
      <ApiReference title="Ring and Legend" props={[
        { name: "parts", type: "[count, tone, label, text?][]", description: "tone is success, warning, error, info or muted, and destructive is the same red as error; any other reads as muted. text stands in for the count wherever it is read. A count that is not a positive number counts as 0" },
        { name: "lead", type: "boolean", default: "false", description: "Ring only. The center reads the first part's count" },
        { name: "of", type: "boolean", default: "false", description: "Ring only. With lead, the total follows the count" },
        { name: "mixed", type: "boolean", default: "false", description: "Ring only. Leaves the center empty" },
      ]} />
      <ApiReference title="Gauge and Double gauge" props={[
        { name: "used, of", type: "number", description: "Gauge only. The amount used and its total" },
        { name: "outer, inner", type: "[label, used, of, unit?]", description: "Double gauge only. One arc each" },
      ]} />
      <ApiReference title="Bars" props={[
        { name: "values", type: "(number | null)[]", description: "Oldest first" },
        { name: "labels", type: "string[]", description: "Heads the tooltip of each bar" },
        { name: "format", type: "(value: number) => string", description: "Writes a figure; defaults to toLocaleString" },
        { name: "tone", type: "string", description: "One of the ring's tones; the first chart color otherwise" },
      ]} />
      <ApiReference title="Trend" props={[
        { name: "points", type: "(number | null)[]", description: "One series, oldest first. Ignored when series is given" },
        { name: "series", type: "{ name?, points }[]", description: "Several series, colored from the chart palette in order. An item's readings may also come as pts; points wins" },
        { name: "labels", type: "string[]", description: "Heads the tooltip of each point" },
        { name: "unit", type: "string", default: '""', description: "Follows each figure, with its own leading space" },
        { name: "max", type: "number", description: "Runs the scale from zero to max; a reading past either end extends it" },
        { name: "thresholds", type: "[warning, critical]", description: "Tones every series by band; a reading on a threshold is in the worse band" },
        { name: "type", type: '"monotone" | "linear" | "step"', default: '"monotone"', description: "The line's shape" },
      ]} />
      <ApiReference title="Runs" props={[
        { name: "runs", type: 'string | string[]', description: '"o" for a success and "x" for a failure, oldest first' },
      ]} />
      <ApiReference title="TileChartTooltip" props={[
        { name: "title", type: "string", description: "Heading; without one, a bar, line or area chart is headed by its category axis's dataKey value (the YAxis when layout is vertical), and a pie or scatter by nothing" },
        { name: "unit", type: "string", default: '""', description: "Follows each figure" },
      ]} />
    </>
  )
}

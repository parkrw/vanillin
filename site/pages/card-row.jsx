import { Fragment, useState } from "react"
import { CardRow, CardRowItem } from "../../ui/card-row/card-row.jsx"
import { Card, CardHeader, CardTitle, CardDescription } from "../../ui/card/card.jsx"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/card-row/card-row.css"
import "../../ui/card/card.css"
import "../../ui/button/button.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const STATS = [
  ["Instances", "42"],
  ["vCPUs", "168"],
  ["Memory", "512 GB"],
  ["Storage", "18 TB"],
  ["Monthly spend", "$4,210"],
  ["Snapshots", "96"],
  ["Volumes", "57"],
  ["Networks", "12"],
]

function Stat({ name }) {
  const [label, value] = STATS.find(([l]) => l === name) ?? [name, "—"]
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle>{value}</CardTitle>
      </CardHeader>
    </Card>
  )
}

const stats = (n) => STATS.slice(0, n).map(([label]) => <Stat key={label} name={label} />)

function Reorder() {
  const [flipped, setFlipped] = useState(false)
  const groups = [
    ["compute", ["Instances", "vCPUs"]],
    ["storage", ["Storage", "Volumes"]],
  ]
  const shown = flipped ? [...groups].reverse() : groups
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", inlineSize: "100%" }}>
      <Button data-pg="cr-reorder" variant="outline" size="sm" style={{ alignSelf: "start" }} onClick={() => setFlipped((f) => !f)}>
        Swap groups
      </Button>
      <CardRow data-pg="cr-fragments">
        {shown.map(([group, names]) => (
          <Fragment key={group}>
            {names.map((name) => <Stat key={name} name={name} />)}
          </Fragment>
        ))}
        {false}
        {null}
        Updated hourly
      </CardRow>
    </div>
  )
}

const full = { inlineSize: "100%" }

export default function CardRowPage() {
  return (
    <>
      <h2>Card Row</h2>
      <p>
        A centered row of cards that wraps into balanced rows as it narrows: five across, then three over two, then
        two, two and one. It steps on its own width, so the same row fits a main column and a side panel.
      </p>
      <p>
        Cards share the row's width up to <code>--card-row-card-max</code> (18.125rem by default); set that property
        on the row to change the widest card. A second card steps up beside the first only where both fit at 13.75rem
        or wider, at any density the theme allows, and so on up to five. The row takes its width from its container,
        never from its cards, so inside a flex or grid parent give it one.
      </p>

      <InstallSnippet slug="card-row" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<CardRow>
  <Card>…</Card>
  <Card>…</Card>
  <Card>…</Card>
  <Card>…</Card>
  <Card>…</Card>
</CardRow>`}>
          <div style={full}>
          <CardRow data-pg="cr-five">
            {stats(4)}
            <Card>
              <CardHeader>
                <CardDescription>Monthly spend</CardDescription>
                <CardTitle>$4,210</CardTitle>
                <CardDescription>Up 6% on last month, mostly from the new storage tier.</CardDescription>
              </CardHeader>
            </Card>
          </CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Balanced rows</h3>
        <p>Rows of single cards hold the same number or one fewer, and a short row sits in the middle.</p>
        <ComponentPreview code={`<CardRow>{threeCards}</CardRow>
<CardRow>{sixCards}</CardRow>
<CardRow>{sevenCards}</CardRow>`}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", inlineSize: "100%" }}>
            <CardRow data-pg="cr-three" className="cr-own" style={{ marginBlockEnd: "0.5rem" }}>{stats(3)}</CardRow>
            <CardRow data-pg="cr-six">{stats(6)}</CardRow>
            <CardRow data-pg="cr-seven">{stats(7)}</CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Spans</h3>
        <p>
          Wrap a card in <code>CardRowItem</code> and give it a <code>span</code>. It takes that many columns and the
          gaps between them, counts as that many cards, and narrows to the columns that fit.
        </p>
        <ComponentPreview code={`<CardRow>
  <CardRowItem span={2}>
    <Card>…</Card>
  </CardRowItem>
  <Card>…</Card>
</CardRow>`}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", inlineSize: "100%" }}>
            <CardRow data-pg="cr-span">
              <CardRowItem span={2} className="cr-wide" data-pg="cr-span-item" style={{ minBlockSize: "6rem" }}>
                <Stat name="Instances" />
              </CardRowItem>
              <Stat name="vCPUs" />
            </CardRow>
            <CardRow data-pg="cr-span-wide">
              <CardRowItem span={4}><Stat name="Storage" /></CardRowItem>
              <Stat name="Volumes" />
            </CardRow>
            <CardRow data-pg="cr-span-pairs">
              {["Instances", "Memory", "Storage"].map((name) => (
                <CardRowItem key={name} span={2}><Stat name={name} /></CardRowItem>
              ))}
            </CardRow>
            <CardRow data-pg="cr-span-full">
              <CardRowItem span={5}><Stat name="Monthly spend" /></CardRowItem>
              <Stat name="Snapshots" />
            </CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Max across</h3>
        <p>
          <code>max</code> caps how many cards stand side by side, from 1 to 5. A fraction rounds down, a larger number
          holds at 5, and a value that is not a number of at least 1 leaves the default of 5.
        </p>
        <ComponentPreview code={`<CardRow max={2}>{threeCards}</CardRow>
<CardRow max={1}>{twoCards}</CardRow>`}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", inlineSize: "100%" }}>
            <CardRow data-pg="cr-max-2" max={2}>{stats(3)}</CardRow>
            <CardRow data-pg="cr-max-1" max={1}>{stats(2)}</CardRow>
            <CardRow data-pg="cr-max-8" max={8}>{stats(8)}</CardRow>
            <CardRow data-pg="cr-fallback" max={0}>
              <CardRowItem span={2.7}><Stat name="Instances" /></CardRowItem>
              <CardRowItem span={-1}><Stat name="vCPUs" /></CardRowItem>
              <Stat name="Memory" />
              <Stat name="Storage" />
              <CardRowItem span="wide"><Stat name="Snapshots" /></CardRowItem>
              <Stat name="Volumes" />
            </CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>One card</h3>
        <ComponentPreview code={`<CardRow>
  <Card>…</Card>
</CardRow>`}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", inlineSize: "100%" }}>
            <CardRow data-pg="cr-one">{stats(1)}</CardRow>
            <CardRow data-pg="cr-none">{[]}</CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Fragments</h3>
        <p>Each card inside a fragment, and each bare string, is a cell of its own and keeps its place across a reorder.</p>
        <ComponentPreview code={`<CardRow>
  <>
    <Card>…</Card>
    <Card>…</Card>
  </>
  Updated hourly
</CardRow>`}>
          <Reorder />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <CardRow>{fiveCards}</CardRow>
</div>`}>
          <div dir="rtl" style={full}>
            <CardRow data-pg="cr-rtl">{stats(5)}</CardRow>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { CardRow, CardRowItem } from "./ui/card-row/card-row"
import "./ui/card-row/card-row.css"

<CardRow max={4}>
  <CardRowItem span={2}>
    <Card>…</Card>
  </CardRowItem>
  <Card>…</Card>
  <Card>…</Card>
</CardRow>`}>
          <CardRow max={4} style={full}>
            <CardRowItem span={2}><Stat name="Monthly spend" /></CardRowItem>
            <Stat name="Instances" />
            <Stat name="Storage" />
          </CardRow>
        </ComponentPreview>
      </section>

      <ApiReference title="CardRow" props={[
        { name: "max", type: "number", default: "5", description: "Most cards side by side, up to 5; a fraction rounds down, a value below 1 or not a number gives 5" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />

      <ApiReference title="CardRowItem" props={[
        { name: "span", type: "number", default: "1", description: "Columns the card takes, narrowed to those that fit" },
        { name: "className", type: "string", description: "Additional CSS classes on the cell" },
      ]} />
    </>
  )
}

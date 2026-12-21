import { useMemo, useRef, useState } from "react"
import { RadioGroup, RadioGroupItem } from "../../../ui/radio-group/radio-group.jsx"
import { LiveValue } from "../../../ui/live-value/live-value.jsx"
import { Sparkline } from "../../../ui/sparkline/sparkline.jsx"
import { Meter } from "../../../ui/meter/meter.jsx"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../../ui/table/table.jsx"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  BarChart,
  Bar,
  XAxis,
  CartesianGrid,
  TreemapChart,
  SankeyChart,
  FunnelChart,
  GaugeChart,
  useElementSize,
} from "../../../ui/chart/chart.jsx"

import "../../../ui/radio-group/radio-group.css"
import "../../../ui/live-value/live-value.css"
import "../../../ui/sparkline/sparkline.css"
import "../../../ui/meter/meter.css"
import "../../../ui/table/table.css"
import "../../../ui/chart/chart.css"

const REGIONS = [
  { id: "am", name: "Americas", weight: 1, quota: 430 },
  { id: "eu", name: "Europe", weight: 0.72, quota: 330 },
  { id: "ap", name: "Asia-Pacific", weight: 0.48, quota: 190 },
]
const PLANS = [
  { id: "starter", name: "Starter", base: 4, price: 0.4 },
  { id: "team", name: "Team", base: 9, price: 1.8 },
  { id: "scale", name: "Scale", base: 13, price: 6 },
  { id: "enterprise", name: "Enterprise", base: 16, price: 24 },
]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"]

/* One fact table: revenue in $k for every region × plan × month. Every view
   below is a different fold of these 96 rows. */
const FACTS = REGIONS.flatMap((r, ri) =>
  PLANS.flatMap((p, pi) =>
    MONTHS.map((month, mi) => ({
      region: r.id,
      plan: p.id,
      month,
      revenue: Math.round(p.base * r.weight * (1 + mi * 0.07) * (1 + Math.sin(mi * 1.3 + ri * 2 + pi) * 0.18) * 10) / 10,
    }))
  )
)

const sum = (rows, f = (r) => r.revenue) => rows.reduce((n, r) => n + f(r), 0)
const roundToSum = (values) => {
  let run = 0
  return values.map((v) => {
    const from = Math.round(run)
    run += v
    return Math.round(run) - from
  })
}
const usdK = (v) => `$${Math.round(v).toLocaleString("en-US")}k`

const planConfig = {
  starter: { label: "Starter", color: "color-mix(in oklab, var(--pg-hd-a1) 45%, var(--background))" },
  team: { label: "Team", color: "var(--pg-hd-a1)" },
  scale: { label: "Scale", color: "color-mix(in oklab, var(--pg-hd-a2) 55%, var(--background))" },
  enterprise: { label: "Enterprise", color: "var(--pg-hd-a2)" },
}
const flowConfig = {
  ...planConfig,
  revenue: { label: "Revenue", color: "var(--muted-foreground)" },
  am: { label: "Americas", color: "var(--pg-hd-a1)" },
  eu: { label: "Europe", color: "color-mix(in oklab, var(--pg-hd-a1) 60%, var(--background))" },
  ap: { label: "Asia-Pacific", color: "color-mix(in oklab, var(--pg-hd-a1) 32%, var(--background))" },
}
const bands = [{ to: 60, label: "Behind" }, { to: 90, label: "On pace" }, { to: 120, label: "Ahead" }]

function useViews(region) {
  return useMemo(() => {
    const rows = region === "all" ? FACTS : FACTS.filter((f) => f.region === region)
    const regions = region === "all" ? REGIONS : REGIONS.filter((r) => r.id === region)
    const total = sum(rows)
    const orders = Math.round(sum(rows, (r) => r.revenue / PLANS.find((p) => p.id === r.plan).price))
    const monthly = MONTHS.map((month) => {
      const m = rows.filter((r) => r.month === month)
      return { month, ...Object.fromEntries(PLANS.map((p) => [p.id, Math.round(sum(m.filter((r) => r.plan === p.id)))])) }
    })
    const byPlan = PLANS.map((p) => {
      const pr = rows.filter((r) => r.plan === p.id)
      return { ...p, revenue: sum(pr), trend: MONTHS.map((month) => sum(pr.filter((r) => r.month === month))) }
    })
    const tree = {
      name: "Revenue",
      children: PLANS.map((p) => ({
        name: p.name,
        children: regions.map((r) => ({ name: r.name, value: Math.round(sum(rows.filter((f) => f.plan === p.id && f.region === r.id))) })),
      })),
    }
    const nodes = [{ id: "revenue", name: "Revenue" }, ...[...regions, ...PLANS].map(({ id, name }) => ({ id, name }))]
    const inflow = roundToSum(regions.map((r) => sum(rows.filter((f) => f.region === r.id))))
    const outflow = roundToSum(byPlan.map((p) => p.revenue))
    const links = [
      ...regions.map((r, i) => ({ source: r.id, target: "revenue", value: inflow[i] })),
      ...PLANS.map((p, i) => ({ source: "revenue", target: p.id, value: outflow[i] })),
    ]
    const list = (items, values) => items.map((item, i) => `${item.name} ${usdK(values[i])}`).join(", ")
    const flow = `${usdK(total)} of revenue. From ${list(regions, inflow)}. To ${list(PLANS, outflow)}.`
    const funnel = [
      { name: "Visits", value: orders * 42 },
      { name: "Sign-ups", value: orders * 9 },
      { name: "Trials", value: Math.round(orders * 2.6) },
      { name: "Paid", value: orders },
    ]
    const attainment = Math.round((total / sum(regions, (r) => r.quota)) * 100)
    return { total, orders, monthly, byPlan, tree, nodes, links, flow, funnel, attainment, trend: MONTHS.map((m) => sum(rows.filter((r) => r.month === m))) }
  }, [region])
}

function View({ title, tag, className = "", children }) {
  return (
    <figure className={`pg-sd-view ${className}`}>
      <figcaption><span>{title}</span><code>{tag}</code></figcaption>
      {children}
    </figure>
  )
}

function StatSpark({ tone, ...props }) {
  const ref = useRef(null)
  const { width } = useElementSize(ref, { width: 140, height: 36 })
  return <span ref={ref} className="pg-sd-spark" data-tone={tone}><Sparkline width={width} height={36} {...props} /></span>
}

const box = (height) => ({ aspectRatio: "auto", height, width: "100%" })

export function ShowcaseData() {
  const [region, setRegion] = useState("all")
  const v = useViews(region)
  return (
    <section className="pg-sd">
      <header className="pg-sc-head pg-sd-head">
        <div>
          <h2 className="pg-hd-h2">One dataset. Every way to look at it.</h2>
          <p className="pg-hd-caption">96 rows of revenue. Switch the region and all nine views re-fold together.</p>
        </div>
        <RadioGroup variant="segmented" value={region} onValueChange={setRegion} aria-label="Region">
          <RadioGroupItem value="all">All regions</RadioGroupItem>
          {REGIONS.map((r) => <RadioGroupItem key={r.id} value={r.id}>{r.name}</RadioGroupItem>)}
        </RadioGroup>
      </header>

      <div className="pg-sd-grid">
        <div className="pg-sd-kpis">
          <div className="pg-sd-kpi">
            <span>Revenue</span>
            <strong><LiveValue value={Math.round(v.total)} format={usdK} /></strong>
            <StatSpark tone="a1" points={v.trend} type="monotone" />
          </div>
          <div className="pg-sd-kpi">
            <span>Orders</span>
            <strong><LiveValue value={v.orders} format={(n) => n.toLocaleString("en-US")} /></strong>
            <StatSpark tone="a2" points={v.byPlan[0].trend} type="monotone" />
          </div>
          <div className="pg-sd-kpi">
            <span>Average order</span>
            <strong><LiveValue value={Math.round((v.total / v.orders) * 1000)} format={(n) => `$${n.toLocaleString("en-US")}`} /></strong>
            <StatSpark tone="a1" points={v.byPlan[3].trend} type="step" />
          </div>
        </div>

        <View title="By month" tag="<BarChart />" className="pg-sd-span-7">
          <ChartContainer config={planConfig} style={box(260)}>
            <BarChart data={v.monthly} accessibilityLayer aria-label="Revenue by month and plan">
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {PLANS.map((p, i) => (
                <Bar key={p.id} dataKey={p.id} stackId="rev" fill={`var(--color-${p.id})`} radius={i === PLANS.length - 1 ? [4, 4, 0, 0] : 0} />
              ))}
              <ChartLegend content={<ChartLegendContent />} />
            </BarChart>
          </ChartContainer>
        </View>

        <View title="Against quota" tag="<GaugeChart />" className="pg-sd-span-5">
          <ChartContainer style={{ aspectRatio: "2 / 1", width: "min(100%, 20rem)", marginInline: "auto" }}>
            <GaugeChart value={v.attainment} max={120} bands={bands} label="Attainment" formatter={(n) => `${n}%`} accessibilityLayer aria-label="Quota attainment" />
          </ChartContainer>
        </View>

        <View title="Where it flows" tag="<SankeyChart />" className="pg-sd-span-6 pg-sd-flow">
          <ChartContainer config={flowConfig} style={box(250)}>
            <SankeyChart nodes={v.nodes} links={v.links} margin={{ left: 1, right: 0 }} accessibilityLayer aria-label="Revenue from region to plan" aria-describedby="pg-sd-flow">
              <ChartTooltip content={<ChartTooltipContent />} />
            </SankeyChart>
          </ChartContainer>
          <p id="pg-sd-flow" hidden>{v.flow}</p>
        </View>

        <View title="Share of revenue" tag="<TreemapChart />" className="pg-sd-span-6">
          <ChartContainer config={{ value: { label: "Revenue" } }} style={box(250)}>
            <TreemapChart data={v.tree} formatter={usdK} accessibilityLayer aria-label="Revenue by plan and region">
              <ChartTooltip content={<ChartTooltipContent />} />
            </TreemapChart>
          </ChartContainer>
        </View>

        <View title="From visit to paid" tag="<FunnelChart />" className="pg-sd-span-5">
          <ChartContainer config={{ funnel: { label: "People", color: "var(--pg-hd-a1)" } }} style={box(220)}>
            <FunnelChart data={v.funnel} accessibilityLayer aria-label="Conversion funnel">
              <ChartTooltip content={<ChartTooltipContent />} />
            </FunnelChart>
          </ChartContainer>
        </View>

        <View title="By plan" tag="<Table /> · <Meter /> · <Sparkline />" className="pg-sd-span-7">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>Share</TableHead>
                <TableHead>Trend</TableHead>
                <TableHead style={{ textAlign: "end" }}>Revenue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {v.byPlan.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell style={{ inlineSize: "34%" }}>
                    <Meter value={p.revenue} max={v.total} aria-label={`${p.name} share`} aria-valuetext={`${Math.round((p.revenue / v.total) * 100)}%`} />
                  </TableCell>
                  <TableCell><span className="pg-sd-spark" data-tone="a1"><Sparkline points={p.trend} width={96} height={24} type="monotone" /></span></TableCell>
                  <TableCell className="pg-hd-num" style={{ textAlign: "end" }}><LiveValue value={Math.round(p.revenue)} format={usdK} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </View>
      </div>
    </section>
  )
}

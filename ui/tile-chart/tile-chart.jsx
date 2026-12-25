import { useContext, useId, useLayoutEffect, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { extent } from "../../lib/chart-math.js"
import { useAnchorPosition } from "../../lib/use-anchor-position.js"
import {
  ActiveIndexContext,
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  ChartContainer,
  ChartTooltipContent,
  Dot,
  LayoutContext,
  Line,
  Pie,
  PieChart,
  ReferenceDot,
  YAxis,
} from "../chart/chart.jsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "../tooltip/tooltip.jsx"

const NO_CONFIG = {}
const NO_MARGIN = { top: 0, right: 0, bottom: 0, left: 0 }
const TREND_MARGIN = { top: 6, right: 6, bottom: 6, left: 6 }
const RING_SIZE = { width: 84, height: 84 }
const GAUGE_SIZE = { width: 118, height: 59 }
const STRIP_SIZE = { width: 160, height: 56 }

const TONES = {
  success: "var(--success)",
  warning: "var(--tile-chart-warning)",
  destructive: "var(--destructive)",
  error: "var(--destructive)",
  info: "var(--info)",
  muted: "var(--muted-foreground)",
}
const TRACK = "var(--tile-chart-track)"
const PALETTE_SIZE = 5

const isNum = (v) => typeof v === "number" && Number.isFinite(v)
const toCount = (v) => (isNum(v) && v > 0 ? v : 0)
const read = (v) => (typeof v === "number" ? v.toLocaleString() : String(v))
const readShort = (v) => v.toLocaleString(undefined, { notation: "compact" })
const toneColor = (tone, fallback = TONES.muted) => (Object.hasOwn(TONES, tone) ? TONES[tone] : fallback)
const nameOf = (title, figures) => [title, figures || "no data"].filter(Boolean).join(": ")

function percentOf(share) {
  const whole = Math.round(share * 100)
  if (share > 0 && whole === 0) return 1
  if (share < 1 && whole === 100) return 99
  return whole
}

function Tip({ label, rows, cursor, defaultIndex, trigger, ...props }) {
  const layout = useContext(LayoutContext)
  const index = useContext(ActiveIndexContext)
  const ref = useRef(null)
  const plotRef = useRef(null)
  const payload = layout && index != null && index < layout.category.count ? rows(layout, index) : []
  const open = payload.length > 0

  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return
    plotRef.current = el.parentElement
    if (!el.matches(":popover-open")) el.showPopover()
  }, [open])
  useAnchorPosition(open, plotRef, ref, { side: "top", sideOffset: 6 })

  if (!open) return null
  const heading = typeof label === "function" ? label(layout, index) : label
  return (
    <div ref={ref} popover="manual" aria-hidden="true" className="tile-chart-tooltip">
      <ChartTooltipContent active payload={payload} label={String(heading)} hideLabel={heading == null} {...props} />
    </div>
  )
}
Tip.chartRole = "tooltip"

const isPie = (layout) => layout.kind === "pie"

export function TileChartTooltip({ title, unit = "", ...props }) {
  const rows = (layout, index) => {
    const items = isPie(layout)
      ? layout.category.labels.flatMap((_, i) => layout.payloadAt(i).map((item) => ({ ...item, focused: i === index })))
      : layout.payloadAt(index)
    return items.filter((item) => item.value != null).map((item) => ({ ...item, value: read(item.value) + unit }))
  }
  const label = (layout, index) =>
    title ?? (isPie(layout) || layout.category.dataKey == null ? undefined : layout.category.labels[index])
  return <Tip label={label} rows={rows} {...props} />
}
TileChartTooltip.chartRole = "tooltip"

const RING_GAP = 3
const RING_LEAST = 1.5
const CENTER_LARGE = 4.8
const CENTER_FITS = 7
const WIDE_FROM = 0x2e80
const WIDE = /[^\p{ASCII}\p{N}\p{Z}\p{P}]/u
const widthOf = (text) =>
  Array.from(text).reduce((sum, c) => sum + (c.codePointAt(0) >= WIDE_FROM || WIDE.test(c) ? 2 : /[MWmw%@]/.test(c) ? 1.8 : /[A-Z+<=>~#&]/.test(c) ? 1.2 : 1), 0)

function ringArcs(counts) {
  const drawn = counts.filter((n) => n > 0).length
  const gap = drawn > 1 ? Math.min(RING_GAP, 50 / drawn) : 0
  const room = 100 - drawn * gap
  const least = Math.min(RING_LEAST, room / drawn)
  const raised = new Set()
  for (;;) {
    const total = counts.reduce((sum, n, i) => (raised.has(i) ? sum : sum + n), 0)
    const left = room - raised.size * least
    const arc = (n, i) => (raised.has(i) ? least : n > 0 ? (n / total) * left : 0)
    const short = counts.findIndex((n, i) => n > 0 && !raised.has(i) && arc(n, i) < least)
    if (short < 0) return { gap, arcs: counts.map(arc) }
    raised.add(short)
  }
}

const readParts = (parts) =>
  (parts ?? []).map(([n, tone, label, text]) => ({ count: toCount(n), text, name: label, value: text ?? read(toCount(n)), color: toneColor(tone) }))

export function TileChartRing({ parts, title, lead = false, of = false, mixed = false, className, "aria-label": ariaLabel, ...props }) {
  const rows = readParts(parts)
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const { gap, arcs } = ringArcs(rows.map((row) => row.count))
  const data = total > 0 ? rows.map((row, i) => ({ arc: arcs[i], fill: row.color })) : [{ arc: 1, fill: TRACK }]
  const centerOf = (write) => {
    if (!lead) return [`${percentOf(rows[0].count / total)}%`, ""]
    return [rows[0].text ?? write(rows[0].count), of ? `/${write(total)}` : ""]
  }
  const centered = total > 0 && !mixed
  const exact = centered ? centerOf(read) : []
  const [first, rest] = widthOf(exact.join("")) > CENTER_FITS ? centerOf(readShort) : exact
  const width = centered ? widthOf(first + rest) : 0
  return (
    <ChartContainer config={NO_CONFIG} initialDimension={RING_SIZE} className={cn("tile-chart tile-chart--ring", className)} {...props}>
      <PieChart
        margin={NO_MARGIN}
        startAngle={90}
        endAngle={-270}
        aria-label={ariaLabel ?? nameOf(title, rows.map((row) => `${row.value} ${row.name}`).join(" · "))}
      >
        {centered && (
          <text
            className="tile-chart-center"
            style={width > CENTER_LARGE ? { "--tile-chart-center-scale": CENTER_LARGE / width } : undefined}
            x="50%"
            y="50%"
            dy="0.35em"
            textAnchor="middle"
          >
            {first}
            {rest && <tspan className="tile-chart-center-total">{rest}</tspan>}
          </text>
        )}
        <Pie data={data} dataKey="arc" innerRadius="75%" outerRadius="100%" paddingAngle={gap * 3.6} />
        <Tip label={title} rows={(_, index) => rows.map((row, i) => ({ ...row, focused: total > 0 && i === index }))} />
      </PieChart>
    </ChartContainer>
  )
}

function gaugeReading(used, of) {
  if (!isNum(used) || !isNum(of) || used < 0 || of <= 0) return null
  const share = percentOf(used / of)
  return { share, free: Math.max(0, of - used), color: TONES[share >= 85 ? "destructive" : share >= 65 ? "warning" : "success"] }
}

const gaugeArc = (key, used, of, reading, innerRadius, outerRadius) => (
  <Pie
    key={key}
    dataKey={key}
    data={[
      { [key]: reading ? Math.min(used, of) : 0, fill: reading?.color },
      { [key]: reading ? reading.free : 1, fill: TRACK },
    ]}
    innerRadius={innerRadius}
    outerRadius={outerRadius}
  />
)

const gaugeShare = (reading) => (reading ? `${reading.share}%` : "–")

function HalfDial({ label, className, children, ...props }) {
  return (
    <ChartContainer config={NO_CONFIG} initialDimension={GAUGE_SIZE} className={cn("tile-chart tile-chart--gauge", className)} {...props}>
      <PieChart margin={NO_MARGIN} cy="100%" startAngle={180} endAngle={0} aria-label={label}>
        {children}
      </PieChart>
    </ChartContainer>
  )
}

export function TileChartGauge({ used, of, title, "aria-label": ariaLabel, ...props }) {
  const reading = gaugeReading(used, of)
  const rows = reading
    ? [
        { name: "Used", value: read(used), color: reading.color },
        { name: "Free", value: read(reading.free), color: TRACK },
      ]
    : []
  return (
    <HalfDial label={ariaLabel ?? nameOf(title, reading && `${reading.share}% used, ${read(used)} of ${read(of)}`)} {...props}>
      <text className="tile-chart-center" x="50%" y="78%" dy="0.35em" textAnchor="middle">
        {gaugeShare(reading)}
      </text>
      {gaugeArc("used", used, of, reading, "162%", "200%")}
      <Tip label={title} rows={(_, index) => rows.map((row, i) => ({ ...row, focused: i === index }))} />
    </HalfDial>
  )
}

export function TileChartGauges({ outer, inner, title, "aria-label": ariaLabel, ...props }) {
  const [over, under] = [outer, inner].map((tuple) => {
    const [name, used, of, unit] = tuple ?? []
    const reading = gaugeReading(used, of)
    const value = reading ? `${read(used)} of ${read(of)}${unit ? ` ${unit}` : ""}` : "no data"
    return { name, used, of, reading, value, color: reading?.color ?? TRACK }
  })
  const figures = [over, under].map(({ name, value, reading }) => [name, value].filter(Boolean).join(" ") + (reading ? `, ${reading.share}%` : "")).join("; ")
  return (
    <HalfDial label={ariaLabel ?? nameOf(title, figures)} {...props}>
      <text className="tile-chart-center tile-chart-center--stacked" x="50%" y="62%" dy="0.35em" textAnchor="middle">
        {gaugeShare(over.reading)}
      </text>
      <text className="tile-chart-center tile-chart-center--stacked" x="50%" y="88%" dy="0.35em" textAnchor="middle">
        {gaugeShare(under.reading)}
      </text>
      {gaugeArc("inner", under.used, under.of, under.reading, "124%", "155%")}
      {gaugeArc("outer", over.used, over.of, over.reading, "169%", "200%")}
      <Tip
        label={title}
        rows={(layout) => [
          { ...over, focused: layout.activeSeries === 1 },
          { ...under, focused: layout.activeSeries === 0 },
        ]}
      />
    </HalfDial>
  )
}

const BAR_LEAST = 0.06
const SOLID = { fillOpacity: 1 }

export function TileChartBars({ values, labels, title, format = read, tone, className, style, "aria-label": ariaLabel, ...props }) {
  const list = values ?? []
  const color = toneColor(tone, "var(--chart-1)")
  const peak = Math.max(0, ...list.filter(isNum))
  const latest = list.findLastIndex(isNum)
  const data = list.map((v) => ({ height: isNum(v) ? Math.max(BAR_LEAST, peak > 0 ? v / peak : 0) : null }))
  return (
    <ChartContainer
      config={NO_CONFIG}
      initialDimension={STRIP_SIZE}
      className={cn("tile-chart tile-chart--bars", className)}
      style={{ "--tile-chart-bars": Math.max(1, list.length), ...style }}
      {...props}
    >
      <BarChart
        data={data}
        margin={NO_MARGIN}
        barCategoryGap="16%"
        aria-label={ariaLabel ?? nameOf(title, latest >= 0 && `latest ${format(list[latest])}`)}
      >
        <YAxis hide domain={[0, 1]} allowDataOverflow />
        <Bar dataKey="height" fill={color} stroke={color} strokeWidth={1} radius={[2, 2, 0, 0]} activeBar={SOLID}>
          {data.map((_, i) => (
            <Cell key={i} fillOpacity={i === latest ? 1 : 0.45} />
          ))}
        </Bar>
        <Tip
          label={(_, index) => labels?.[index]}
          rows={(_, index) => (isNum(list[index]) ? [{ name: title, value: format(list[index]), color }] : [])}
        />
      </BarChart>
    </ChartContainer>
  )
}

const BANDS = ["success", "warning", "destructive"]
const LINE_WIDTH = 2
const HALF_LINE = LINE_WIDTH / 2

function bandOf(v, [warn, critical]) {
  const past = warn <= critical ? (t) => v >= t : (t) => v <= t
  return past(critical) ? "destructive" : past(warn) ? "warning" : "success"
}

function BandClips({ id, thresholds: [warn, critical], readings }) {
  const { width, height, value } = useContext(LayoutContext)
  const rising = warn <= critical
  const toBetter = rising ? 1 : -1
  const at = (t) => {
    const y = value.scale(t)
    const past = (v) => (rising ? v >= t : v <= t)
    const offsets = (list) => list.map((v) => (value.scale(v) - y) * toBetter)
    const least = Math.max(...offsets(readings.filter(past))) + HALF_LINE
    const most = Math.min(...offsets(readings.filter((v) => !past(v)))) - HALF_LINE
    const shift = least > most ? (least + most) / 2 : Math.min(most, Math.max(least, 0))
    return Math.min(2 * height, Math.max(-height, y + shift * toBetter))
  }
  const edges = [-height, at(Math.max(warn, critical)), at(Math.min(warn, critical)), 2 * height]
  const topDown = rising ? BANDS.toReversed() : BANDS
  return topDown.map((band, i) => (
    <clipPath key={band} id={`${id}-${band}`}>
      <rect x={-width} y={edges[i]} width={3 * width} height={Math.max(0, edges[i + 1] - edges[i])} />
    </clipPath>
  ))
}

function trendDomain(columns, max) {
  const [low, high] = extent(columns)
  const [bottom, top] = isNum(max) ? [Math.min(0, low), Math.max(max, high)] : [low, high]
  return bottom === 0 && top === 0 ? [0, 1] : [bottom, top]
}

export function TileChartTrend({ points, series, labels, title, unit = "", max, thresholds, type = "monotone", className, "aria-label": ariaLabel, ...props }) {
  const id = `tile-chart-${useId().replace(/[^\w-]/g, "")}`
  const drawn = (series ?? [{ points }]).map(({ name, points, pts }) => ({ name, pts: points ?? pts ?? [] }))
  const length = Math.max(0, ...drawn.map(({ pts }) => pts.length))
  const banded = thresholds?.length === 2 && thresholds.every(isNum)
  const lines = drawn.map(({ name, pts }, i) => {
    const readings = [...Array(length - pts.length).fill(null), ...pts].map((v) => (isNum(v) ? v : null))
    const own = `var(--chart-${(i % PALETTE_SIZE) + 1})`
    return {
      name,
      readings,
      latest: readings.findLastIndex(isNum),
      colorOf: (v) => (banded ? TONES[bandOf(v, thresholds)] : own),
      key: `s${i}`,
      passes: banded
        ? BANDS.map((band) => ({ key: `s${i}-${band}`, color: TONES[band], clipPath: `url(#${id}-${band})`, activeDot: false }))
        : [{ key: `s${i}`, color: own }],
    }
  })
  const data = Array.from({ length }, (_, j) =>
    Object.fromEntries(lines.flatMap(({ key, passes, readings }) => [key, ...passes.map((pass) => pass.key)].map((dataKey) => [dataKey, readings[j]]))),
  )
  const shown = lines.filter((line) => line.latest >= 0)
  const figures = shown.map((line) => [line.name, read(line.readings[line.latest]) + unit].filter(Boolean).join(" ")).join(", ")
  return (
    <ChartContainer config={NO_CONFIG} initialDimension={STRIP_SIZE} className={cn("tile-chart tile-chart--trend", className)} {...props}>
      <AreaChart data={data} margin={TREND_MARGIN} aria-label={ariaLabel ?? nameOf(title, figures && `latest ${figures}`)}>
        {banded && (
          <defs>
            <BandClips id={id} thresholds={thresholds} readings={lines.flatMap((line) => line.readings.filter(isNum))} />
          </defs>
        )}
        <YAxis hide domain={trendDomain(lines.map((line) => line.readings), max)} allowDataOverflow />
        {lines.flatMap(({ passes }, i) =>
          passes.map(({ key, color, ...pass }) =>
            i === 0 ? (
              <Area key={key} dataKey={key} type={type} stroke={color} fill={color} fillOpacity={0.12} strokeWidth={LINE_WIDTH} {...pass} />
            ) : (
              <Line key={key} dataKey={key} type={type} stroke={color} strokeWidth={LINE_WIDTH} dot={false} {...pass} />
            ),
          ),
        )}
        {banded &&
          lines.map(({ key, colorOf }) => (
            <Line key={key} dataKey={key} stroke="none" dot={false} activeDot={(point) => <Dot {...point} fill={colorOf(point.value)} />} />
          ))}
        {shown.map(({ readings, latest, colorOf }, i) => (
          <ReferenceDot key={i} x={latest} y={readings[latest]} r={4} fill={colorOf(readings[latest])} stroke="var(--background)" strokeWidth={2} />
        ))}
        <Tip
          label={(_, index) => labels?.[index]}
          rows={(_, index) =>
            lines.flatMap(({ name, readings, colorOf }) =>
              readings[index] == null ? [] : [{ name: name ?? title, value: read(readings[index]) + unit, color: colorOf(readings[index]) }],
            )
          }
        />
      </AreaChart>
    </ChartContainer>
  )
}

const OUTCOMES = { success: "succeeded", failure: "failed", unknown: "unknown" }
const outcomeOf = (run) => (run === "o" ? "success" : run === "x" ? "failure" : "unknown")
const RUN_SLOTS = 14

export function TileChartRuns({ runs, title, className, style, "aria-label": ariaLabel, ...props }) {
  const outcomes = Array.from(runs ?? [], outcomeOf)
  const tally = Object.keys(OUTCOMES).flatMap((outcome) => {
    const n = outcomes.filter((o) => o === outcome).length
    return n ? [`${read(n)} ${OUTCOMES[outcome]}`] : []
  })
  const name = ariaLabel ?? nameOf(title, outcomes.length > 0 && [...tally, `latest ${OUTCOMES[outcomes.at(-1)]}`].join(", "))
  return (
    <Tooltip>
      <TooltipTrigger
        as="div"
        role="img"
        aria-label={name}
        aria-describedby={undefined}
        className={cn("tile-chart tile-chart--runs", className)}
        style={{ "--tile-chart-slots": Math.max(RUN_SLOTS, outcomes.length), ...style }}
        {...props}
      >
        {outcomes.map((outcome, i) => (
          <span key={i} className="tile-chart-run" data-outcome={outcome} />
        ))}
      </TooltipTrigger>
      <TooltipContent aria-hidden="true">{name}</TooltipContent>
    </Tooltip>
  )
}

export function TileChartLegend({ parts, className, ...props }) {
  const rows = readParts(parts)
  if (!rows.length) return null
  return (
    <ul role="list" className={cn("tile-chart-legend", className)} {...props}>
      {rows.map((row, i) => (
        <li key={i} className="tile-chart-legend-item">
          <span className="tile-chart-legend-dot" aria-hidden="true" style={{ backgroundColor: row.color }} />
          {`${row.value} ${row.name}`}
        </li>
      ))}
    </ul>
  )
}

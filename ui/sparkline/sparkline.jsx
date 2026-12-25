import { useId } from "react"
import { cn } from "../../lib/cn.js"
import {
  areaPath,
  extent,
  linePath,
  linearScale,
  logScale,
  pointScale,
  splitRuns,
  sqrtScale,
} from "../../lib/chart-math.js"

// The chart's default series palette, so a series gets the same colour at either size.
const PALETTE_SIZE = 5
const paletteColor = (i) => `var(--chart-${(i % PALETTE_SIZE) + 1})`

const isNum = (v) => typeof v === "number" && Number.isFinite(v)
const toTime = (t) => (t instanceof Date ? t.getTime() : t)

const SCALES = { linear: linearScale, log: logScale, sqrt: sqrtScale }

/* An unset end falls back to the data's, and never crosses a pinned one. */
function fitDomain([least, most], min, max) {
  return [min ?? Math.min(least, max ?? least), max ?? Math.max(most, min ?? most)]
}

/*
 * A log axis has no zero: each unset or non-positive end falls back to the
 * smallest or largest positive reading, then to the other end, then to 1.
 */
function logDomain(columns, min, max) {
  const positive = columns.map((c) => c.filter((v) => isNum(v) && v > 0))
  const lo = min > 0 ? min : undefined
  const hi = max > 0 ? max : undefined
  return fitDomain(positive.some((c) => c.length) ? extent(positive) : [lo ?? hi ?? 1, hi ?? lo ?? 1], lo, hi)
}

/*
 * Where a reading sits, 0 to 1 up the box, on a domain that is the single value
 * `at`: past it at that edge, on it in the middle. With one end pinned there
 * and readings past the pin, the pin is an edge, and a reading on it sits there.
 */
function flatShare(v, at, [least, most], min, max) {
  if (v < at || (min === at && max !== at && least < at)) return 0
  if (v > at || (max === at && min !== at && most > at)) return 1
  return 0.5
}

/* `theme` mirrors a chart config item: one value, or a light-dark() pair. */
function themed(color, theme) {
  const light = theme?.light ?? color
  const dark = theme?.dark ?? color
  if (theme && light && dark && light !== dark) return `light-dark(${light}, ${dark})`
  return light ?? dark
}

/*
 * Only the props that were passed become declarations, so an ancestor's
 * `color` or `--sparkline-*` still reaches the parts this element leaves unset.
 */
function colourStyle({ color, theme, dotColor, areaColor, areaOpacity }) {
  const style = {}
  const line = themed(color, theme)
  if (line) style.color = line
  if (dotColor) style["--sparkline-dot"] = dotColor
  if (areaColor) style["--sparkline-area"] = areaColor
  if (areaOpacity != null) style["--sparkline-area-opacity"] = areaOpacity
  return style
}

/*
 * Ascending thresholds read higher-is-worse, descending lower-is-worse (free
 * space, a success rate). A value on a threshold is in the worse band.
 */
function zoneOf(v, [warn, critical]) {
  const past = warn <= critical ? (t) => v >= t : (t) => v <= t
  return past(critical) ? "critical" : past(warn) ? "warn" : "ok"
}

/*
 * One band per zone, top down, as [zone, from, to] fractions of the height.
 * A flat domain holds one value, so the whole line is in that value's zone.
 */
function meterBands(y, height, thresholds) {
  const [warn, critical] = thresholds
  const [d0, d1] = y.domain
  const topDown = warn <= critical ? ["critical", "warn", "ok"] : ["ok", "warn", "critical"]
  let edges
  if (d0 === d1) {
    const k = topDown.indexOf(zoneOf(d0, thresholds))
    edges = [k < 1 ? 1 : 0, k < 2 ? 1 : 0]
  } else {
    edges = [Math.max(warn, critical), Math.min(warn, critical)].map((t) => Math.min(1, Math.max(0, y(t) / height)))
  }
  return topDown.map((zone, i) => [zone, i ? edges[i - 1] : 0, i < 2 ? edges[i] : 1])
}

/*
 * The wash fills with a gradient, hard stops at each threshold's height.
 * userSpaceOnUse: a bounding-box gradient on a flat line has zero height and
 * paints nothing.
 *
 * The line instead draws once per band, clipped to it: WebKit resolves a
 * gradient on a non-scaling stroke outside the viewBox's space and paints the
 * whole line in one band. The outer bands run past the box, as the gradient's
 * end colours do. The clips abut rather than overlap: WebKit composites each
 * overlapping copy's anti-aliased edge, fringing a band with the colours
 * under it.
 */
function MeterDefs({ id, bands, width, height }) {
  return (
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
        {bands.flatMap(([zone, from, to]) => [
          <stop key={`${zone}-from`} className="sparkline-stop" data-zone={zone} offset={from} />,
          <stop key={`${zone}-to`} className="sparkline-stop" data-zone={zone} offset={to} />,
        ])}
      </linearGradient>
      {bands.map(([zone, from, to], i) => {
        const top = i > 0 ? from * height : -height
        const bottom = i < bands.length - 1 ? to * height : 2 * height
        return (
          <clipPath key={zone} id={`${id}-${zone}`}>
            <rect x={-width} y={top} width={3 * width} height={bottom - top} />
          </clipPath>
        )
      })}
    </defs>
  )
}

/**
 * Sparkline — an inline trend line for the figure beside it.
 *
 *   <Sparkline points={[12, 18, 9, 24, 20, 35, 27, 31]} />
 *   <Sparkline points={cpu} color="var(--chart-2)" dotColor="var(--chart-1)" />
 *   <Sparkline series={[{ points: inbound }, { points: outbound }]} />
 *
 * Draws the series as a stroke in `currentColor`, a wash of the same colour
 * under it (`area`) and a dot on the latest point (`dot`). The y domain runs
 * `min` → `max`, each defaulting to the data's end folded with 0, so a
 * positive series rises from a zero baseline and a negative one hangs from
 * it; a series of percentages wants `max={100}` to keep its scale steady as
 * it moves. A value past either end pegs to that edge, as a gauge does, and an
 * unset end never crosses a pinned one.
 *
 * A sample that is not a finite number is a gap: the line and wash break
 * there, and the dot marks the latest reading. A reading with a gap on both
 * sides draws nothing.
 *
 * `type` is the line's shape, as `Line`/`Area` on the chart take it:
 * `"linear"` segments by default; `"monotone"` a curve through every reading
 * that never overshoots one, so it stays inside the inset; `"step"`,
 * `"stepBefore"` or `"stepAfter"` holds a reading until the next. The wash
 * follows the same shape.
 *
 * `scale` is the y mapping: `"linear"` by default; `"sqrt"` plots the square
 * root, so a spike squashes the small readings less and zero stays on the
 * floor; `"log"` plots the logarithm, so each step up the box is the same
 * ratio. A log axis has no zero: `min` and `max` must be positive, an unset
 * end is the smallest or largest positive reading, or the pinned end where
 * that lies past it, and a reading at or below zero sits on the floor.
 *
 * `times` places each reading on x by its timestamp (ms or `Date`), index
 * for index with `points`, instead of evenly by index, so a stretch the
 * poller missed reads as a long segment. Readings go in time order. Given
 * `times`, a reading without a finite time is a gap.
 *
 * Colour: `color` (or a `theme` light/dark pair) sets the stroke, and with it
 * the wash and dot; `dotColor`, `areaColor` and `areaOpacity` override those
 * parts. Each is optional, and the matching CSS (`color`, `--sparkline-dot`,
 * `--sparkline-area`, `--sparkline-area-opacity`) set on an ancestor works too.
 *
 * `series` draws several lines on one shared x and y scale, index for index,
 * first at the back. An item takes `points`, its own `times` in place of the
 * shared one, and the same colour props; an item without `color` or `theme`
 * takes the chart palette (`--chart-1…5`) by position. Given `series`,
 * `points`, `color` and `theme` are ignored.
 *
 * An item with `hide` is not drawn but keeps its palette slot and its share of
 * the scales, so toggling a line moves neither the colours nor the others.
 * `rescale` fits the scales to the drawn lines instead.
 *
 * `thresholds={[warn, critical]}` colours it like a meter: green, then amber
 * from `warn`, then red from `critical`. Ascending reads higher-is-worse,
 * descending lower-is-worse, so `[40, 20]` turns amber at 40 and red at 20.
 * Each stretch of line and wash takes the band it sits in, and the dot the
 * band of the latest reading, in place of `color`/`theme`; `dotColor` and
 * `areaColor` still win. The bands read `--sparkline-ok`, `--sparkline-warn`
 * and `--sparkline-critical`.
 *
 * Always `aria-hidden`: the number it illustrates is the accessible content,
 * so the svg has no name to give. `inset` keeps the stroke and the dot inside
 * the box — the dot's radius is the inset, so a dot on the first, last, top
 * or bottom point still paints whole. One point draws only the dot, centred;
 * no points draw an empty box of the same size.
 */
export function Sparkline({
  points = [],
  series,
  width = 72,
  height = 24,
  inset = 2,
  min,
  max,
  area = true,
  dot = true,
  type = "linear",
  scale = "linear",
  times,
  color,
  theme,
  dotColor,
  areaColor,
  areaOpacity,
  thresholds,
  rescale = false,
  className,
  style,
  ...props
}) {
  const meterId = `sparkline-meter-${useId().replace(/[^\w-]/g, "")}`
  const timed = Boolean(times || series?.some((item) => item.times))
  const lines = (series ?? [{ points }]).map((item, i) => {
    const at = timed ? (item.times ?? times ?? []).map(toTime) : null
    return {
      points: (item.points ?? []).map((v, j) => (at && !isNum(at[j]) ? null : v)),
      at,
      hidden: Boolean(series && item.hide),
      style: series && colourStyle({ ...item, color: item.color ?? (item.theme ? undefined : paletteColor(i)) }),
    }
  })
  const shared = series ? { dotColor, areaColor, areaOpacity } : { color, theme, dotColor, areaColor, areaOpacity }

  const scaled = rescale ? lines.filter((l) => !l.hidden) : lines
  const count = Math.max(0, ...scaled.map((l) => l.points.length))
  const slots = pointScale(count, [inset, width - inset])
  const clock = timed && linearScale(extent(scaled.map((l) => l.at)), [inset, width - inset])
  const xOf = (line, j) => (clock ? clock(line.at[j]) : slots.center(j))
  const columns = scaled.map((l) => l.points)
  const domain = scale === "log" ? logDomain(columns, min, max) : fitDomain(extent(columns, true), min, max)
  const y = (SCALES[scale] ?? linearScale)(domain, [height - inset, inset])
  const lo = Math.min(...y.domain)
  const hi = Math.max(...y.domain)
  const readings = extent(columns)
  const rowOf = (v) =>
    lo === hi ? height - inset - flatShare(v, lo, readings, min, max) * (height - 2 * inset) : y(Math.min(hi, Math.max(lo, v)))
  // The wash fills to the zero line; with zero at or past an end, to that box edge.
  const floor = lo >= 0 ? height : hi <= 0 ? 0 : y(0)
  const bands = thresholds && count > 0 ? meterBands(y, height, thresholds) : null

  return (
    <svg
      className={cn("sparkline", className)}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        ...colourStyle(shared),
        ...(thresholds && { "--sparkline-meter": `url(#${meterId})` }),
        ...style,
      }}
      {...props}
      aria-hidden="true"
    >
      {bands && <MeterDefs id={meterId} bands={bands} width={width} height={height} />}
      {lines.map((line, i) => {
        const latest = line.points.findLastIndex(isNum)
        if (line.hidden || latest < 0) return null
        const upper = line.points.map((v, j) => (isNum(v) ? [xOf(line, j), rowOf(v)] : null))
        const spans = splitRuns(upper).filter((run) => run.length > 1)
        const [cx, cy] = upper[latest]
        const trace = spans.map((run) => linePath(run, type)).join(" ")
        return (
          <g
            key={i}
            className="sparkline-series"
            data-zone={thresholds && zoneOf(line.points[latest], thresholds)}
            style={line.style}
          >
            {area && spans.length > 0 && (
              <path
                className="sparkline-area"
                d={spans.map((run) => areaPath(run, [[run[0][0], floor], [run[run.length - 1][0], floor]], type)).join(" ")}
              />
            )}
            {spans.length > 0 && !bands && <path className="sparkline-line" d={trace} />}
            {spans.length > 0 &&
              bands &&
              bands.map(([zone]) => (
                <path
                  key={zone}
                  className="sparkline-line"
                  data-zone={zone}
                  clipPath={`url(#${meterId}-${zone})`}
                  d={trace}
                />
              ))}
            {dot && <circle className="sparkline-dot" cx={cx} cy={cy} r={inset} />}
          </g>
        )
      })}
    </svg>
  )
}

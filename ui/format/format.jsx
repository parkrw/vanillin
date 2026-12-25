import { useEffect, useState, useSyncExternalStore } from "react"
import { useLocale } from "../../lib/direction.jsx"
import {
  formatRelativeTime,
  formatBytes as fmtBytes,
  formatCompact as fmtCompact,
  formatDuration as fmtDuration,
  formatCost as fmtCost,
} from "../../lib/format.js"
import { cn } from "../../lib/cn.js"

// ---------------------------------------------------------------------------
// Shared tick scheduler
//
// One interval for all mounted live RelativeTime instances. Cadence backs off
// with magnitude: seconds -> 5 s, minutes -> 30 s, hours+ -> 5 min.
// ---------------------------------------------------------------------------

const subscribers = new Set()
let tickTimer
let tickMs = 0

function schedule(ms) {
  clearInterval(tickTimer)
  tickMs = ms
  tickTimer = setInterval(tick, ms)
}

function tickCadence(unit) {
  if (unit === "second") return 5_000
  if (unit === "minute") return 30_000
  return 300_000
}

function tick() {
  let nextMs = 300_000
  for (const fn of subscribers) {
    const ms = fn()
    if (ms < nextMs) nextMs = ms
  }
  schedule(nextMs)
}

function subscribe(fn) {
  subscribers.add(fn)
  if (tickMs !== 5_000) schedule(5_000)
  return () => {
    subscribers.delete(fn)
    if (subscribers.size === 0) {
      clearInterval(tickTimer)
      tickMs = 0
    }
  }
}

// ---------------------------------------------------------------------------
// RelativeTime
// ---------------------------------------------------------------------------

const subscribeNever = () => () => {}

/**
 * Renders a relative time string inside a <time> element.
 * `date` is a Date or epoch ms. When `live` is true the display updates
 * automatically via one shared interval (not a per-instance timer).
 *
 * Under SSR, pass `now` — one timestamp taken on the server and handed to
 * every instance. Without it each render reads its own clock, so the server's
 * "2 minutes ago" hydrates against the browser's "3 minutes ago". A `live`
 * instance switches to the real clock once it starts ticking; `now` only fixes
 * the render that has to match the server's.
 *
 * `title` is the absolute time in the reader's zone and locale, set after
 * hydration because the server knows neither.
 */
export function RelativeTime({
  date,
  live = false,
  now,
  className,
  ...rest
}) {
  const locale = useLocale()
  const at = new Date(date ?? NaN)
  const dateMs = at.getTime()
  const known = !Number.isNaN(dateMs)
  const nowMs = now == null ? undefined : +now
  const read = () => (known ? formatRelativeTime(dateMs, locale, nowMs) : { text: "", unit: "second" })

  const [result, setResult] = useState(read)
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)
  const ticking = live && known

  useEffect(() => {
    if (!ticking) setResult(read())
  }, [dateMs, locale, nowMs]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ticking) return
    const update = () => {
      const r = formatRelativeTime(dateMs, locale)
      setResult(r)
      return tickCadence(r.unit)
    }
    update()
    return subscribe(update)
  }, [ticking, dateMs, locale])

  return (
    <time
      dateTime={known ? at.toISOString() : undefined}
      title={known && hydrated ? at.toLocaleString(locale) : undefined}
      className={cn("format-relative", className)}
      {...rest}
    >
      {result.text}
    </time>
  )
}

// ---------------------------------------------------------------------------
// Bytes
// ---------------------------------------------------------------------------

/**
 * Display a byte count with correct IEC or SI suffixes.
 * Defaults to `iec` (base 1024, KiB/MiB) — the correct labelling for
 * binary-based values.
 */
export function Bytes({
  value,
  base = "iec",
  decimals,
  className,
  ...rest
}) {
  const locale = useLocale()
  const text = fmtBytes(value, { locale, base, decimals })
  return (
    <span className={cn("format-bytes", className)} {...rest}>
      {text}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Compact
// ---------------------------------------------------------------------------

export function Compact({ value, decimals, className, ...rest }) {
  const locale = useLocale()
  const text = fmtCompact(value, { locale, decimals })
  return (
    <span className={cn("format-compact", className)} {...rest}>
      {text}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Duration
// ---------------------------------------------------------------------------

/**
 * Display a duration in milliseconds as a human-readable string.
 *
 * Composes Intl.NumberFormat + Intl.ListFormat by default, because
 * `Intl.DurationFormat` is present on some runtimes and not others — a server
 * that has it and a browser that does not render different words for the same
 * value. Pass `engine="auto"` to use it where available, once you know the
 * output is not being hydrated.
 *
 * `unitDisplay` is the width of the unit labels; `style` is the span's own.
 */
export function Duration({
  value,
  unitDisplay = "narrow",
  engine = "portable",
  className,
  ...rest
}) {
  const locale = useLocale()
  const text = fmtDuration(value, { locale, style: unitDisplay, engine })
  return (
    <span className={cn("format-duration", className)} {...rest}>
      {text}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Cost
// ---------------------------------------------------------------------------

function bareAmount(value, locale, { minimumFractionDigits, maximumFractionDigits }) {
  const least = minimumFractionDigits ?? 0
  const most = Math.max(Math.abs(value) < 0.01 ? 7 : 3, least)
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: least,
    maximumFractionDigits: maximumFractionDigits ?? most,
  }).format(value)
}

/**
 * Display a currency value. Automatically picks extra fraction digits for
 * micro-prices (cloud per-request billing), overridable via props. A currency
 * `Intl.NumberFormat` would reject shows the number alone.
 */
export function Cost({
  value,
  currency = "USD",
  minimumFractionDigits,
  maximumFractionDigits,
  className,
  ...rest
}) {
  const locale = useLocale()
  const bounds = { minimumFractionDigits, maximumFractionDigits }
  const text = /^[a-z]{3}$/i.test(currency)
    ? fmtCost(value, { locale, currency, ...bounds })
    : bareAmount(value, locale, bounds)
  return (
    <span className={cn("format-cost", className)} {...rest}>
      {text}
    </span>
  )
}

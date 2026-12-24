/**
 * Parse a date string into a Date, supporting natural-language keywords,
 * relative expressions, and locale-aware numeric dates.
 *
 * Pure function — no global state, no side effects. Clock is injectable
 * via `referenceDate` for deterministic testing.
 *
 * @param {string} input        — the raw string the user typed
 * @param {object} [opts]
 * @param {string} [opts.locale]         — BCP 47 locale tag (default "en-US")
 * @param {Date}   [opts.referenceDate]  — "now" for relative calculations
 * @returns {{ date: Date } | null}
 */
export function parseDate(input, { locale = "en-US", referenceDate } = {}) {
  if (typeof input !== "string") return null
  const trimmed = input.trim()
  if (!trimmed) return null

  const ref = referenceDate ?? new Date()

  return (
    tryKeyword(trimmed, ref) ??
    tryRelativeExpression(trimmed, ref) ??
    tryWeekday(trimmed, ref, locale) ??
    tryLocaleFormat(trimmed, ref, locale) ??
    tryMonthName(trimmed, ref, locale) ??
    tryNumeric(trimmed, ref, locale)
  )
}

/* ------------------------------------------------------------------ */
/*  Keyword: today, tomorrow, yesterday                               */
/* ------------------------------------------------------------------ */

function tryKeyword(s, ref) {
  const lower = s.toLowerCase()
  if (lower === "today") return toResult(cloneDay(ref, 0))
  if (lower === "tomorrow") return toResult(cloneDay(ref, 1))
  if (lower === "yesterday") return toResult(cloneDay(ref, -1))
  return null
}

/* ------------------------------------------------------------------ */
/*  Relative: "in N days/weeks/months", "N days/weeks/months ago"     */
/* ------------------------------------------------------------------ */

const RE_IN_N = /^in\s+(\d+)\s+(day|days|week|weeks|month|months)$/i
const RE_N_AGO = /^(\d+)\s+(day|days|week|weeks|month|months)\s+ago$/i

function tryRelativeExpression(s, ref) {
  const lower = s.toLowerCase()
  let m = lower.match(RE_IN_N)
  if (m) return toResult(shiftDate(ref, +parseInt(m[1], 10), normalizeUnit(m[2])))
  m = lower.match(RE_N_AGO)
  if (m) return toResult(shiftDate(ref, -parseInt(m[1], 10), normalizeUnit(m[2])))
  return null
}

function normalizeUnit(u) {
  if (u.startsWith("day")) return "day"
  if (u.startsWith("week")) return "week"
  if (u.startsWith("month")) return "month"
  return u
}

function shiftDate(ref, n, unit) {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate())
  if (unit === "day") d.setDate(d.getDate() + n)
  else if (unit === "week") d.setDate(d.getDate() + n * 7)
  else if (unit === "month") {
    d.setMonth(d.getMonth() + n)
    if (d.getDate() !== ref.getDate()) d.setDate(0)
  }
  return d
}

/* ------------------------------------------------------------------ */
/*  Weekday: "friday", "next friday", "last monday"                   */
/* ------------------------------------------------------------------ */

function tryWeekday(s, ref, locale) {
  const lower = s.toLowerCase().trim()
  const weekdayNames = getWeekdayNames(locale)

  let modifier = "next" // bare weekday name means "next occurrence"
  let weekdayStr = lower

  if (lower.startsWith("next ")) {
    modifier = "next"
    weekdayStr = lower.slice(5).trim()
  } else if (lower.startsWith("last ")) {
    modifier = "last"
    weekdayStr = lower.slice(5).trim()
  }

  const targetDay = weekdayNames.get(weekdayStr)
  if (targetDay === undefined) return null

  const refDay = ref.getDay()
  let diff

  if (modifier === "next") {
    diff = ((targetDay - refDay + 7) % 7) || 7 // always forward, at least 1
  } else {
    diff = -(((refDay - targetDay + 7) % 7) || 7) // always backward, at least -1
  }

  return toResult(cloneDay(ref, diff))
}

/** Map of lowercase weekday name (long + short) -> JS day index. Cached per locale. */
const weekdayCache = new Map()
function getWeekdayNames(locale) {
  if (weekdayCache.has(locale)) return weekdayCache.get(locale)
  const map = new Map()
  // Generate names from a known Sunday (Jan 4 1970 is a Sunday)
  for (let i = 0; i < 7; i++) {
    const d = new Date(1970, 0, 4 + i)
    const long = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(d).toLowerCase()
    const short = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(d).toLowerCase()
    map.set(long, i)
    if (short !== long) map.set(short, i)
    // Also strip trailing period from short forms (e.g. "lun." in French)
    const noDot = short.replace(/\.$/, "")
    if (noDot !== short) map.set(noDot, i)
  }
  weekdayCache.set(locale, map)
  return map
}

/* ------------------------------------------------------------------ */
/*  Month-name forms: "4 mar", "mar 4", "march 4 2025"               */
/* ------------------------------------------------------------------ */

function tryMonthName(s, ref, locale) {
  const months = getMonthNames(locale)
  const tokens = s.toLowerCase().split(/[\s,]+/).filter(Boolean)

  if (tokens.length < 2 || tokens.length > 3) return null

  let monthIdx = null
  let dayNum = null
  let yearNum = null

  // Try to identify month name and day number in any order
  for (const t of tokens) {
    if (months.has(t) && monthIdx === null) {
      monthIdx = months.get(t)
    } else {
      const n = parseInt(t, 10)
      if (!isNaN(n) && String(n) === t) {
        if (dayNum === null && n >= 1 && n <= 31) {
          dayNum = n
        } else if (yearNum === null) {
          yearNum = n
        }
      } else if (/\d/.test(t)) {
        // "2o25" or "4th" was meant as a number; skipping it guesses the date.
        return null
      }
    }
  }

  if (monthIdx === null || dayNum === null) return null

  let year
  if (yearNum !== null) {
    year = resolveYear(yearNum, ref, locale)
  } else {
    year = ref.getFullYear()
  }

  if (!isValidDate(year, monthIdx, dayNum)) return null
  return toResult(new Date(year, monthIdx, dayNum))
}

const GREGORIAN_MONTH_CALENDARS = new Set(["gregory", "iso8601", "buddhist", "japanese", "roc"])

function hasGregorianMonths(locale) {
  return GREGORIAN_MONTH_CALENDARS.has(new Intl.DateTimeFormat(locale).resolvedOptions().calendar)
}

/** Map of lowercase month name (long + short) -> month index. Cached per locale. */
const monthCache = new Map()
function getMonthNames(locale) {
  if (monthCache.has(locale)) return monthCache.get(locale)
  const map = new Map()
  if (!hasGregorianMonths(locale)) {
    monthCache.set(locale, map)
    return map
  }
  const longs = []
  for (let i = 0; i < 12; i++) {
    const d = new Date(2000, i, 15)
    const long = new Intl.DateTimeFormat(locale, { month: "long" }).format(d).toLowerCase()
    longs.push(long)
    const short = new Intl.DateTimeFormat(locale, { month: "short" }).format(d).toLowerCase()
    map.set(long, i)
    if (short !== long) map.set(short, i)
    const noDot = short.replace(/\.$/, "")
    if (noDot !== short) map.set(noDot, i)
  }
  longs.forEach((long, i) => {
    const stem = long.slice(0, 3)
    const abbreviated = [...map].some(([name, j]) => j === i && name !== long && name.length > 3 && name.startsWith(stem))
    if (abbreviated && longs.filter((l) => l.startsWith(stem)).length === 1) map.set(stem, i)
  })
  monthCache.set(locale, map)
  return map
}

/* ------------------------------------------------------------------ */
/*  The locale's own medium format, as formatDateLocale writes it     */
/* ------------------------------------------------------------------ */

const FIELDS = ["day", "month", "year"]
const SEP = "[\\s\\p{P}\\p{Cf}]"

function tryLocaleFormat(s, ref, locale) {
  const reader = getLocaleReader(locale)
  if (!reader) return null
  const m = reader.toAscii(s).match(reader.re)
  if (!m) return null
  const fields = reader.read(m.slice(1))
  const year =
    fields.year < 100 && reader.fixedYearOffset !== null ? resolveYear(fields.year, ref, locale) : fields.year + reader.yearOffset
  if (fields.month === undefined || !isValidDate(year, fields.month, fields.day)) return null
  const date = new Date(year, fields.month, fields.day)
  const back = reader.read(reader.fieldValues(date))
  const typed = { ...fields, year: year - reader.yearOffset }
  return FIELDS.every((f) => back[f] === typed[f]) ? toResult(date) : null
}

const readerCache = new Map()
function getLocaleReader(locale) {
  if (readerCache.has(locale)) return readerCache.get(locale)
  if (!hasGregorianMonths(locale)) {
    readerCache.set(locale, null)
    return null
  }
  const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium" })
  const digitFormat = new Intl.NumberFormat(locale, {
    numberingSystem: format.resolvedOptions().numberingSystem,
    useGrouping: false,
  })
  const native = new Map(Array.from({ length: 10 }, (_, n) => [digitFormat.format(n), String(n)]))
  const toAscii = (t) => t.replace(/\p{Nd}/gu, (c) => native.get(c) ?? c)
  const monthKey = (t) => toAscii(t).toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ")

  const sample = format.formatToParts(new Date(2000, 0, 15))
  const order = sample.filter((p) => FIELDS.includes(p.type)).map((p) => p.type)
  if (!FIELDS.every((f) => order.includes(f))) {
    readerCache.set(locale, null)
    return null
  }
  const fieldValues = (date) => format.formatToParts(date).filter((p) => FIELDS.includes(p.type)).map((p) => p.value)
  const numericMonth = /^\d+$/.test(toAscii(sample.find((p) => p.type === "month").value))

  const months = new Map()
  for (let i = 0; i < 12; i++) {
    const name = format.formatToParts(new Date(2000, i, 15)).find((p) => p.type === "month").value
    months.set(monthKey(name), i)
  }
  for (const [name, i] of getMonthNames(locale)) {
    if (!months.has(monthKey(name))) months.set(monthKey(name), i)
  }

  const read = (values) => {
    const fields = {}
    order.forEach((type, i) => {
      const t = toAscii(values[i])
      if (type === "month" && !numericMonth) fields.month = months.get(monthKey(t))
      else fields[type] = parseInt(t, 10) - (type === "month" ? 1 : 0)
    })
    return fields
  }

  const names = [...months.keys()].map((n) => escapeRegExp(n).replace(/ /g, "\\s+") + "\\.?")
  const fieldPattern = {
    day: "(\\d{1,2})",
    month: numericMonth ? "(\\d{1,2})" : `(${names.join("|")})`,
    year: "(\\d+)",
  }
  const source = sample
    .map((p, i) => {
      if (FIELDS.includes(p.type)) return fieldPattern[p.type]
      const words = toAscii(p.value).split(new RegExp(`${SEP}+`, "u")).filter(Boolean).map(escapeRegExp)
      const literal = words.length ? `${SEP}*${words.join(`${SEP}+`)}${SEP}*` : `${SEP}+`
      return i === 0 || i === sample.length - 1 ? `(?:${literal})?` : literal
    })
    .join("")

  const yearOffsetAt = (date) => date.getFullYear() - read(fieldValues(date)).year
  const yearOffset = yearOffsetAt(new Date(2000, 0, 15))
  const reader = {
    re: new RegExp(`^${source}$`, "iu"),
    toAscii,
    read,
    fieldValues,
    yearOffset,
    fixedYearOffset: yearOffsetAt(new Date(2025, 11, 15)) === yearOffset ? yearOffset : null,
  }
  readerCache.set(locale, reader)
  return reader
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/* ------------------------------------------------------------------ */
/*  Numeric: locale-derived field order via Intl.DateTimeFormat        */
/* ------------------------------------------------------------------ */

function tryNumeric(s, ref, locale) {
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (iso) {
    const [year, month, day] = iso.slice(1).map(Number)
    return isValidDate(year, month - 1, day) ? toResult(new Date(year, month - 1, day)) : null
  }

  // Accept separators: / - .
  const parts = s.split(/[/\-.]/).map((p) => p.trim()).filter(Boolean)
  if (parts.length < 2 || parts.length > 3) return null

  // Every part must be numeric
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null
  }

  const nums = parts.map((p) => parseInt(p, 10))
  const order = getFieldOrder(locale)

  let month, day, year

  if (nums.length === 2) {
    // Two-part: month and day in locale order, year = reference year
    const fields = order.filter((f) => f !== "year")
    month = nums[fields.indexOf("month")]
    day = nums[fields.indexOf("day")]
    year = ref.getFullYear()
  } else {
    // Three-part: full date
    month = nums[order.indexOf("month")]
    day = nums[order.indexOf("day")]
    year = nums[order.indexOf("year")]
  }

  if (month === undefined || day === undefined) return null
  if (year !== undefined) year = resolveYear(year, ref, locale)
  if (year === undefined) year = ref.getFullYear()

  // month is 1-based from user input
  if (!isValidDate(year, month - 1, day)) return null
  return toResult(new Date(year, month - 1, day))
}

/** Derive field order from Intl — the critical locale-aware bit. Cached. */
const orderCache = new Map()
function getFieldOrder(locale) {
  if (orderCache.has(locale)) return orderCache.get(locale)

  const parts = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(2000, 0, 15))

  const order = []
  if (!hasGregorianMonths(locale) && /^[\d\s/.\-]+$/.test(formatDateLocale(new Date(2000, 0, 15), locale))) {
    orderCache.set(locale, order)
    return order
  }
  for (const p of parts) {
    if (p.type === "month" || p.type === "day" || p.type === "year") {
      order.push(p.type)
    }
  }
  orderCache.set(locale, order)
  return order
}

/* ------------------------------------------------------------------ */
/*  Two-digit year: sliding window (current year −80 / +20)           */
/* ------------------------------------------------------------------ */

function resolveYear(y, ref, locale) {
  const offset = getLocaleReader(locale)?.fixedYearOffset ?? 0
  const refYear = ref.getFullYear() - offset
  return y < 100 && (offset <= 0 || refYear >= 1000) ? resolveShortYear(y, refYear) + offset : y + offset
}

function resolveShortYear(y, refYear) {
  const century = Math.floor(refYear / 100) * 100
  const candidate = century + y
  const cutoff = refYear + 20
  return candidate > cutoff ? candidate - 100 : candidate
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function cloneDay(ref, offset) {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate())
  if (offset) d.setDate(d.getDate() + offset)
  return d
}

function toResult(date) {
  // "in 999999999 days" lands past the last day a Date can hold.
  return Number.isNaN(date.getTime()) ? null : { date }
}

function isValidDate(year, month, day) {
  if (month < 0 || month > 11 || day < 1) return false
  const d = new Date(year, month, day)
  return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
}

/**
 * Format a date in the locale's medium style — used by date-input for
 * blur canonicalisation. Exported for consistency.
 */
export function formatDateLocale(date, locale = "en-US") {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date)
}

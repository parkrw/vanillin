import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useDirection, useLocale } from "../../lib/direction.jsx"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

/* ---------- dates: native Date at local midnight, no library ---------- */

const isDate = (date) => !!date && !isNaN(date)
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const startOfMonth = (date) => new Date(date.getFullYear(), date.getMonth(), 1)
const addDays = (date, count) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + count)
const daysInMonth = (date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
const isSameDay = (a, b) => !!a && !!b && startOfDay(a).getTime() === startOfDay(b).getTime()
const isSameMonth = (a, b) =>
  !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()

/** Month arithmetic that keeps the day of month, clamped to the target month. */
function addMonths(date, count) {
  const target = new Date(date.getFullYear(), date.getMonth() + count, 1)
  target.setDate(Math.min(date.getDate(), daysInMonth(target)))
  return target
}

const monthKey = (date) => date.getFullYear() * 12 + date.getMonth()
const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

/** Locale's first weekday as 0=Sunday. `getWeekInfo` counts 1=Monday…7=Sunday. */
function firstDayOfWeek(locale) {
  try {
    const info = new Intl.Locale(locale ?? navigator.language).getWeekInfo?.()
    return info ? info.firstDay % 7 : 0
  } catch {
    return 0
  }
}

function gridCalendar(locale) {
  const { calendar } = new Intl.DateTimeFormat(locale).resolvedOptions()
  return ["buddhist", "japanese", "roc"].includes(calendar) ? calendar : "gregory"
}

/**
 * react-day-picker's matcher shapes: a date, a list, a predicate, an
 * inclusive `{ from, to }` range, an exclusive `{ before, after }` interval,
 * or `{ dayOfWeek }`.
 */
function matches(date, matcher) {
  if (!matcher) return false
  if (Array.isArray(matcher)) return matcher.some((entry) => matches(date, entry))
  if (typeof matcher === "function") return matcher(date)
  if (matcher instanceof Date) return isSameDay(date, matcher)

  const time = startOfDay(date).getTime()
  if (matcher.dayOfWeek !== undefined)
    return [].concat(matcher.dayOfWeek).includes(date.getDay())
  if (matcher.from || matcher.to) {
    const from = matcher.from ? startOfDay(matcher.from).getTime() : -Infinity
    const to = matcher.to ? startOfDay(matcher.to).getTime() : Infinity
    return time >= Math.min(from, to) && time <= Math.max(from, to)
  }
  const afterOk = matcher.after ? time > startOfDay(matcher.after).getTime() : true
  const beforeOk = matcher.before ? time < startOfDay(matcher.before).getTime() : true
  return matcher.after || matcher.before ? afterOk && beforeOk : false
}

/** ISO-8601 week number: weeks belong to the year holding their Thursday. */
function weekNumber(date) {
  const thursday = startOfDay(date)
  thursday.setDate(thursday.getDate() - ((thursday.getDay() + 6) % 7) + 3)
  const firstThursday = new Date(thursday.getFullYear(), 0, 4)
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3)
  return 1 + Math.round((thursday - firstThursday) / (7 * 86400000))
}

function buildWeeks(month, weekStartsOn) {
  const first = startOfMonth(month)
  const lead = (first.getDay() - weekStartsOn + 7) % 7
  const start = addDays(first, -lead)
  const weekCount = Math.ceil((lead + daysInMonth(month)) / 7)
  return Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day))
  )
}

/* ---------- component ---------- */

/**
 * Month grid with a roving tabindex, driven by native `Date`/`Intl`.
 * `mode="single"` for now; `selected` shape follows the mode.
 */
export function Calendar({
  mode = "single",
  defaultSelected,
  onSelect,
  month,
  defaultMonth,
  onMonthChange,
  numberOfMonths = 1,
  showOutsideDays = true,
  showWeekNumber = false,
  captionLayout = "label",
  startMonth,
  endMonth,
  disabled,
  locale: localeProp,
  weekStartsOn,
  buttonVariant = "ghost",
  className,
  ...rest
}) {
  const { selected, ...props } = rest
  const rootRef = useRef(null)
  const refs = useComposedRefs(rootRef, props.ref)
  const pendingFocusRef = useRef(null)
  const captionId = useId()
  const direction = useDirection()
  const providerLocale = useLocale()
  const locale = localeProp ?? providerLocale
  const today = useMemo(() => startOfDay(new Date()), [])

  const [value, setValue] = useControllableState({
    value: "selected" in rest ? datesIn(mode, selected) : undefined,
    defaultValue: datesIn(mode, defaultSelected),
    onChange: onSelect,
  })

  const [displayed, setDisplayed] = useControllableState({
    value: isDate(month) ? startOfMonth(month) : undefined,
    defaultValue: startOfMonth([defaultMonth, firstSelectedDate(mode, value), today].find(isDate)),
    onChange: onMonthChange,
  })

  const [focused, setFocused] = useState(null)
  const [hovered, setHovered] = useState(null)
  const weekStart = weekStartsOn ?? firstDayOfWeek(locale)

  const formatters = useMemo(() => {
    const calendar = gridCalendar(locale)
    return {
      caption: new Intl.DateTimeFormat(locale, { calendar, month: "long", year: "numeric" }),
      weekdayShort: new Intl.DateTimeFormat(locale, { weekday: "short" }),
      weekdayLong: new Intl.DateTimeFormat(locale, { weekday: "long" }),
      day: new Intl.DateTimeFormat(locale, { calendar, dateStyle: "long" }),
    }
  }, [locale])

  const outOfBounds = useCallback(
    (date) =>
      (isDate(startMonth) && monthKey(date) < monthKey(startMonth)) ||
      (isDate(endMonth) && monthKey(date) > monthKey(endMonth)),
    [endMonth, startMonth]
  )

  const isDisabled = useCallback(
    (date) => outOfBounds(date) || matches(date, disabled),
    [disabled, outOfBounds]
  )

  const months = useMemo(
    () =>
      Array.from({ length: numberOfMonths }, (_, index) =>
        addMonths(startOfMonth(displayed), index)
      ),
    [displayed, numberOfMonths]
  )

  const inView = useCallback(
    (date) => months.some((entry) => isSameMonth(date, entry)),
    [months]
  )

  /** Selection state plus the visual range attributes for one day. */
  const dayModifiers = useCallback(
    (date, monthStart) => {
      const modifiers = {
        outside: !isSameMonth(date, monthStart),
        today: isSameDay(date, today),
        disabled: isDisabled(date),
        selected: selectionMatches(mode, value, date),
        rangeStart: false,
        rangeEnd: false,
        rangeMiddle: false,
      }

      if (mode === "range" && value?.from) {
        // an in-progress range previews against the hovered day
        const other = value.to ?? hovered
        const flipped = other && other < value.from
        const start = flipped ? other : value.from
        const end = flipped ? value.from : other
        modifiers.rangeStart = isSameDay(date, start)
        modifiers.rangeEnd = end ? isSameDay(date, end) : isSameDay(date, start)
        modifiers.rangeMiddle =
          !!end && !modifiers.rangeStart && !modifiers.rangeEnd && matches(date, { from: start, to: end })
      }

      return modifiers
    },
    [hovered, isDisabled, mode, today, value]
  )

  // The roving tab stop: wherever focus was left, else the selection, else
  // today, else the first enabled day — as long as it is in view and enabled.
  const activeDate = useMemo(() => {
    const reachable = (date) => !!date && inView(date) && !isDisabled(date)
    const preferred = [focused, firstSelectedDate(mode, value), today].find(reachable)
    if (preferred) return preferred
    for (let date = startOfMonth(displayed); inView(date); date = addDays(date, 1))
      if (!isDisabled(date)) return date
    return startOfMonth(displayed)
  }, [displayed, focused, inView, isDisabled, mode, today, value])

  useEffect(() => {
    const key = pendingFocusRef.current
    if (!key) return
    pendingFocusRef.current = null
    rootRef.current?.querySelector(`[data-day-key="${key}"]`)?.focus()
  })

  const goToMonth = useCallback(
    (next) => {
      let target = startOfMonth(next)
      const last = endMonth && addMonths(startOfMonth(endMonth), 1 - numberOfMonths)
      if (last && target > last) target = last
      if (startMonth && target < startOfMonth(startMonth)) target = startOfMonth(startMonth)
      setDisplayed(target)
    },
    [endMonth, numberOfMonths, setDisplayed, startMonth]
  )

  const moveFocus = useCallback(
    (start, step) => {
      let target = start
      for (let tries = 0; isDisabled(target); tries++) {
        if (tries === 366) return
        target = addDays(target, step)
      }
      setFocused(target)
      pendingFocusRef.current = dayKey(target)
      if (inView(target)) return
      // scroll the window of displayed months by the smallest amount that
      // brings the target into view
      const before = monthKey(target) < monthKey(months[0])
      setDisplayed(before ? startOfMonth(target) : addMonths(startOfMonth(target), 1 - months.length))
    },
    [inView, isDisabled, months, setDisplayed]
  )

  const focusDay = useCallback((date) => {
    setFocused((prev) => (isSameDay(prev, date) ? prev : date))
  }, [])

  const selectDay = useCallback(
    (date) => {
      setFocused(date)
      if (mode === "multiple") {
        setValue((prev) => {
          const list = prev ?? []
          return list.some((entry) => isSameDay(entry, date))
            ? list.filter((entry) => !isSameDay(entry, date))
            : [...list, date].sort((a, b) => a - b)
        })
        return
      }
      if (mode === "range") {
        setValue((prev) => {
          if (!prev?.from || prev.to) return { from: date, to: undefined }
          return date < prev.from ? { from: date, to: prev.from } : { from: prev.from, to: date }
        })
        return
      }
      setValue((prev) => (isSameDay(prev, date) ? undefined : date))
    },
    [mode, setValue]
  )

  const onKeyDown = (event) => {
    if (event.target.dataset?.day === undefined) return
    const horizontal = direction === "rtl" ? -1 : 1
    const steps = {
      ArrowLeft: -horizontal,
      ArrowRight: horizontal,
      ArrowUp: -7,
      ArrowDown: 7,
    }

    if (steps[event.key] !== undefined) {
      event.preventDefault()
      moveFocus(addDays(activeDate, steps[event.key]), steps[event.key])
      return
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      const offset = (activeDate.getDay() - weekStart + 7) % 7
      const home = event.key === "Home"
      moveFocus(addDays(activeDate, home ? -offset : 6 - offset), home ? 1 : -1)
      return
    }
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault()
      const step = event.key === "PageUp" ? -1 : 1
      moveFocus(addMonths(activeDate, event.shiftKey ? step * 12 : step), step)
    }
  }

  const previousMonth = addMonths(startOfMonth(displayed), -1)
  const nextMonth = addMonths(startOfMonth(displayed), 1)
  // with several months on screen the *last* one has to stay within endMonth
  const nextOutOfBounds = outOfBounds(addMonths(nextMonth, months.length - 1))

  return (
    <div
      data-slot="calendar"
      className={cn("calendar", className)}
      {...props}
      ref={refs}
      onKeyDown={composeHandlers(props.onKeyDown, onKeyDown)}
    >
      <div className="calendar-nav">
        <button
          type="button"
          aria-label="Previous month"
          className={cn("btn", `btn--${buttonVariant}`, "calendar-nav-button")}
          disabled={outOfBounds(previousMonth)}
          onClick={() => goToMonth(previousMonth)}
        >
          <ChevronIcon orientation="start" />
        </button>
        <button
          type="button"
          aria-label="Next month"
          className={cn("btn", `btn--${buttonVariant}`, "calendar-nav-button")}
          disabled={nextOutOfBounds}
          onClick={() => goToMonth(nextMonth)}
        >
          <ChevronIcon orientation="end" />
        </button>
      </div>

      <div className="calendar-months">
        {months.map((monthStart, index) => (
          <CalendarMonth
            key={index}
            multiselectable={mode === "multiple" || mode === "range"}
            month={monthStart}
            captionId={`${captionId}-${index}`}
            captionLayout={captionLayout}
            formatters={formatters}
            weekStart={weekStart}
            showOutsideDays={showOutsideDays}
            showWeekNumber={showWeekNumber}
            activeDate={activeDate}
            inView={inView}
            dayModifiers={dayModifiers}
            onSelectDay={selectDay}
            onFocusDay={focusDay}
            onHoverDay={mode === "range" ? setHovered : undefined}
            // a dropdown in the Nth caption moves the whole window
            onMonthChange={(next) => goToMonth(addMonths(next, -index))}
            startMonth={startMonth}
            endMonth={endMonth}
            locale={locale}
          />
        ))}
      </div>
    </div>
  )
}

function CalendarMonth({
  multiselectable,
  month,
  captionId,
  captionLayout,
  formatters,
  weekStart,
  showOutsideDays,
  showWeekNumber,
  activeDate,
  inView,
  dayModifiers,
  onSelectDay,
  onFocusDay,
  onHoverDay,
  onMonthChange,
  startMonth,
  endMonth,
  locale,
}) {
  const weeks = useMemo(() => buildWeeks(month, weekStart), [month, weekStart])
  const weekdays = useMemo(
    () => weeks[0].map((date) => ({
      short: formatters.weekdayShort.format(date),
      long: formatters.weekdayLong.format(date),
    })),
    [formatters, weeks]
  )

  return (
    <div className="calendar-month">
      <div className="calendar-month-caption">
        {captionLayout === "label" ? (
          <span id={captionId} className="calendar-caption-label">
            {formatters.caption.format(month)}
          </span>
        ) : (
          <CalendarDropdowns
            month={month}
            captionId={captionId}
            locale={locale}
            startMonth={startMonth}
            endMonth={endMonth}
            onMonthChange={onMonthChange}
          />
        )}
      </div>

      <table
        role="grid"
        aria-labelledby={captionId}
        aria-multiselectable={multiselectable ? "true" : undefined}
        className="calendar-month-grid"
      >
        <thead className="calendar-weekdays">
          <tr>
            {showWeekNumber ? (
              <th scope="col" abbr="Week number" className="calendar-week-number-header" />
            ) : null}
            {weekdays.map((weekday) => (
              <th key={weekday.long} scope="col" abbr={weekday.long} className="calendar-weekday">
                {weekday.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={dayKey(week[0])} className="calendar-week">
              {showWeekNumber ? (
                <th scope="row" className="calendar-week-number">
                  {/* label the row by its Thursday, so a Sunday-start row of
                      late December still reads as week 1 of January */}
                  {weekNumber(week.find((date) => date.getDay() === 4))}
                </th>
              ) : null}
              {week.map((date) => {
                const modifiers = dayModifiers(date, month)
                const shadowed = modifiers.outside && inView(date)
                if (modifiers.outside && !showOutsideDays)
                  return <td key={dayKey(date)} className="calendar-day calendar-day--hidden" />
                return (
                  <td
                    key={dayKey(date)}
                    role="presentation"
                    data-outside={modifiers.outside ? "" : undefined}
                    data-selected={modifiers.selected ? "" : undefined}
                    data-today={modifiers.today ? "" : undefined}
                    data-range-start={modifiers.rangeStart ? "" : undefined}
                    data-range-end={modifiers.rangeEnd ? "" : undefined}
                    data-range-middle={modifiers.rangeMiddle ? "" : undefined}
                    className="calendar-day"
                  >
                    <CalendarDayButton
                      date={date}
                      label={formatters.day.format(date)}
                      modifiers={modifiers}
                      tabIndex={!shadowed && isSameDay(date, activeDate) ? 0 : -1}
                      data-day-key={shadowed ? undefined : dayKey(date)}
                      onClick={() => onSelectDay(date)}
                      // keeps arrow keys relative to wherever focus actually
                      // is, not just to where we last put it
                      onFocus={() => onFocusDay(date)}
                      onPointerEnter={onHoverDay ? () => onHoverDay(date) : undefined}
                      onPointerLeave={onHoverDay ? () => onHoverDay(null) : undefined}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CalendarDropdowns({ month, captionId, locale, startMonth, endMonth, onMonthChange }) {
  const monthNames = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { calendar: gridCalendar(locale), month: "short" })
    return Array.from({ length: 12 }, (_, index) => format.format(new Date(2024, index, 1)))
  }, [locale])

  const firstYear = isDate(startMonth) ? startMonth.getFullYear() : month.getFullYear() - 10
  const lastYear = isDate(endMonth) ? endMonth.getFullYear() : month.getFullYear() + 10
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index)

  return (
    <span id={captionId} className="calendar-dropdowns">
      <select
        aria-label="Month"
        className="native-select calendar-dropdown"
        value={month.getMonth()}
        onChange={(event) => onMonthChange(new Date(month.getFullYear(), Number(event.target.value), 1))}
      >
        {monthNames.map((name, index) => (
          <option key={name} value={index}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Year"
        className="native-select calendar-dropdown"
        value={month.getFullYear()}
        onChange={(event) => onMonthChange(new Date(Number(event.target.value), month.getMonth(), 1))}
      >
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </span>
  )
}

export function CalendarDayButton({ date, label, modifiers, className, ...props }) {
  return (
    <button
      type="button"
      role="gridcell"
      aria-label={label}
      aria-selected={modifiers.selected ? "true" : undefined}
      aria-disabled={modifiers.disabled ? "true" : undefined}
      disabled={modifiers.disabled}
      data-day={label}
      data-day-key={dayKey(date)}
      data-outside={modifiers.outside ? "" : undefined}
      data-today={modifiers.today ? "" : undefined}
      data-selected-single={
        modifiers.selected && !modifiers.rangeStart && !modifiers.rangeEnd && !modifiers.rangeMiddle
          ? "true"
          : undefined
      }
      data-range-start={modifiers.rangeStart ? "true" : undefined}
      data-range-end={modifiers.rangeEnd ? "true" : undefined}
      data-range-middle={modifiers.rangeMiddle ? "true" : undefined}
      className={cn("calendar-day-button", className)}
      {...props}
    >
      {date.getDate()}
    </button>
  )
}

function ChevronIcon({ orientation }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={orientation === "start" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  )
}

function datesIn(mode, value) {
  if (!value) return null
  if (mode === "multiple") return value.filter(isDate)
  if (mode === "range")
    return { from: isDate(value.from) ? value.from : undefined, to: isDate(value.to) ? value.to : undefined }
  return isDate(value) ? value : null
}

function firstSelectedDate(mode, value) {
  if (!value) return undefined
  if (mode === "multiple") return value[0]
  if (mode === "range") return value.from
  return value
}

function selectionMatches(mode, value, date) {
  if (!value) return false
  if (mode === "multiple") return value.some((entry) => isSameDay(entry, date))
  if (mode === "range") {
    if (!value.from) return false
    if (!value.to) return isSameDay(value.from, date)
    return matches(date, { from: value.from, to: value.to })
  }
  return isSameDay(value, date)
}

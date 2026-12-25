import { useRef, useState, useCallback } from "react"
import { cn } from "../../lib/cn.js"
import { useLocale } from "../../lib/direction.jsx"
import { useControllableState } from "../../lib/use-controllable-state.js"

/**
 * TimePicker — segmented hour / minute / (second) / (meridiem) input.
 *
 * Props:
 *   value / defaultValue  — controlled / uncontrolled { hour, minute, second }
 *                           (24h internal, always)
 *   onValueChange         — ({ hour, minute, second }) => void
 *   locale                — BCP 47 tag; derives 12h/24h default
 *   hour12                — override locale's hour cycle
 *   showSeconds           — show seconds segment (default false)
 *   step                  — minutes step (default 1)
 *   min / max             — { hour, minute } clamp bounds (24h)
 *   disabled              — disables all segments
 *   className             — extra class on the wrapper
 */
export function TimePicker({
  value,
  defaultValue,
  onValueChange,
  locale,
  hour12: hour12Prop,
  showSeconds = false,
  step = 1,
  min,
  max,
  disabled,
  className,
  onBlur,
  ...rest
}) {
  const providerLocale = useLocale()
  const is12h = hour12Prop ?? getLocaleHour12(locale ?? providerLocale ?? "en-US")

  const [time, setTime] = useControllableState({
    value,
    defaultValue: defaultValue ?? { hour: 0, minute: 0, second: 0 },
    onChange: onValueChange,
  })

  const [draft, setDraft] = useState(null)
  const draftRef = useRef(null)
  const owned = `${time.hour}:${time.minute}:${time.second}`
  if (draft && (disabled || draft.from !== owned)) setDraft(null)
  draftRef.current = draft
  const shown = draft ?? time

  const hourRef = useRef(null)
  const minuteRef = useRef(null)
  const secondRef = useRef(null)
  const meridiemRef = useRef(null)
  const typed = useRef("")
  const resetTyped = () => { typed.current = "" }

  const refs = [hourRef, minuteRef]
  if (showSeconds) refs.push(secondRef)
  if (is12h) refs.push(meridiemRef)

  const focusNext = useCallback((currentRef) => {
    const idx = refs.indexOf(currentRef)
    if (idx < refs.length - 1) refs[idx + 1].current?.focus()
  }, [refs])

  const focusPrev = useCallback((currentRef) => {
    const idx = refs.indexOf(currentRef)
    if (idx > 0) refs[idx - 1].current?.focus()
  }, [refs])

  function clampTime(t) {
    let { hour, minute, second } = t
    if (min) {
      if (hour < min.hour || (hour === min.hour && minute < (min.minute ?? 0))) {
        hour = min.hour
        minute = min.minute ?? 0
      }
    }
    if (max) {
      if (hour > max.hour || (hour === max.hour && minute > (max.minute ?? 59))) {
        hour = max.hour
        minute = max.minute ?? 59
      }
    }
    return { hour, minute, second }
  }

  function hold(next) {
    draftRef.current = next
    setDraft(next)
  }

  function stepTo(patch) {
    hold(null)
    setTime(clampTime({ ...shown, ...patch }))
  }

  function type(patch) {
    const next = { ...shown, ...patch }
    const clamped = clampTime(next)
    const inside = clamped.hour === next.hour && clamped.minute === next.minute
    hold(inside ? null : { ...next, from: owned })
    if (inside) setTime(clamped)
  }

  function commitDraft() {
    const held = draftRef.current
    if (!held) return
    resetTyped()
    hold(null)
    setTime(clampTime(held))
  }

  function handleBlur(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) commitDraft()
    onBlur?.(e)
  }

  // Display values
  const displayHour = is12h ? (shown.hour % 12 || 12) : shown.hour
  const meridiem = shown.hour >= 12 ? "PM" : "AM"
  const hourMax = is12h ? 12 : 23
  const hourMin = is12h ? 1 : 0

  function handleSegmentKeyDown(e, segment, ref) {
    const { key } = e
    if (key === "ArrowUp" || key === "ArrowDown") {
      e.preventDefault()
      resetTyped()
      const dir = key === "ArrowUp" ? 1 : -1

      if (segment === "hour") {
        let h = shown.hour + dir
        if (h < 0) h = 23
        if (h > 23) h = 0
        stepTo({ hour: h })
      } else if (segment === "minute") {
        let m = shown.minute + dir * step
        let h = shown.hour
        if (m < 0) { m = 60 + m; h = (h - 1 + 24) % 24 }
        if (m >= 60) { m = m - 60; h = (h + 1) % 24 }
        stepTo({ hour: h, minute: m })
      } else if (segment === "second") {
        let s = shown.second + dir
        let m = shown.minute
        let h = shown.hour
        if (s < 0) { s = 59; m--; if (m < 0) { m = 59; h = (h - 1 + 24) % 24 } }
        if (s > 59) { s = 0; m++; if (m > 59) { m = 0; h = (h + 1) % 24 } }
        stepTo({ hour: h, minute: m, second: s })
      } else if (segment === "meridiem") {
        stepTo({ hour: (shown.hour + 12) % 24 })
      }
    } else if (key === "ArrowRight") {
      e.preventDefault()
      focusNext(ref)
    } else if (key === "ArrowLeft") {
      e.preventDefault()
      focusPrev(ref)
    } else if (key === "Enter") {
      commitDraft()
    } else if (key === "Tab") {
      // let default tab happen
    }
  }

  function handleSegmentInput(e, segment, ref) {
    const d = e.nativeEvent.data
    if (!/^\d$/.test(d ?? "")) return
    const max = segment === "hour" ? hourMax : 59
    const lo = segment === "hour" ? hourMin : 0

    let digits = typed.current + d
    if (digits.length > 1 && (Number(digits) > max || Number(digits) < lo)) digits = d
    const n = Number(digits)
    const complete = digits.length === 2 || n * 10 > max
    typed.current = complete ? "" : digits

    if (n >= lo) {
      if (segment === "hour") type({ hour: is12h ? (n % 12) + (shown.hour >= 12 ? 12 : 0) : n })
      else type({ [segment]: n })
    }
    if (complete) focusNext(ref)
  }

  function handleMeridiemInput(e) {
    const letters = e.nativeEvent.data?.toUpperCase() ?? ""
    if (letters.includes("A") && shown.hour >= 12) type({ hour: shown.hour - 12 })
    else if (letters.includes("P") && shown.hour < 12) type({ hour: shown.hour + 12 })
  }

  const pad = (n) => String(n).padStart(2, "0")

  return (
    <div
      className={cn("time-picker", className)}
      role="group"
      aria-label="Time"
      data-disabled={disabled ? "" : undefined}
      {...rest}
      onBlur={handleBlur}
    >
      <Segment
        ref={hourRef}
        label="Hour"
        value={pad(displayHour)}
        onKeyDown={(e) => handleSegmentKeyDown(e, "hour", hourRef)}
        onInput={(e) => handleSegmentInput(e, "hour", hourRef)}
        onFocus={resetTyped}
        disabled={disabled}
        data-segment="hour"
      />
      <span className="time-picker-separator" aria-hidden="true">:</span>
      <Segment
        ref={minuteRef}
        label="Minute"
        value={pad(shown.minute)}
        onKeyDown={(e) => handleSegmentKeyDown(e, "minute", minuteRef)}
        onInput={(e) => handleSegmentInput(e, "minute", minuteRef)}
        onFocus={resetTyped}
        disabled={disabled}
        data-segment="minute"
      />
      {showSeconds && (
        <>
          <span className="time-picker-separator" aria-hidden="true">:</span>
          <Segment
            ref={secondRef}
            label="Second"
            value={pad(shown.second)}
            onKeyDown={(e) => handleSegmentKeyDown(e, "second", secondRef)}
            onInput={(e) => handleSegmentInput(e, "second", secondRef)}
            onFocus={resetTyped}
            disabled={disabled}
            data-segment="second"
          />
        </>
      )}
      {is12h && (
        <Segment
          ref={meridiemRef}
          label="AM/PM"
          value={meridiem}
          onKeyDown={(e) => handleSegmentKeyDown(e, "meridiem", meridiemRef)}
          onInput={handleMeridiemInput}
          disabled={disabled}
          data-segment="meridiem"
          inputMode="text"
          className="time-picker-meridiem"
        />
      )}
    </div>
  )
}

/** A single time segment — thin wrapper around an input. */
import { forwardRef } from "react"

const Segment = forwardRef(function Segment(
  { label, value, onKeyDown, onInput, disabled, className, ...rest },
  ref
) {
  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      className={cn("time-picker-segment", className)}
      value={value}
      onChange={() => {}} // controlled — actual logic is in onInput
      onKeyDown={onKeyDown}
      onInput={onInput}
      disabled={disabled}
      aria-label={label}
      autoComplete="off"
      {...rest}
    />
  )
})

/** Cache for locale hour12 detection */
const hour12Cache = new Map()
function getLocaleHour12(locale) {
  if (hour12Cache.has(locale)) return hour12Cache.get(locale)
  const opts = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions()
  const is12 = opts.hour12 ?? false
  hour12Cache.set(locale, is12)
  return is12
}

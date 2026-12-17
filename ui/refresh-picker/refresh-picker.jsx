import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { cn } from "../../lib/cn.js"
import { useLocale } from "../../lib/direction.jsx"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../select/select.jsx"

const REFRESH_INTERVALS = [
  { value: "manual", label: "Manual" },
  { value: "15", label: "15 seconds" },
  { value: "30", label: "30 seconds" },
  { value: "60", label: "1 minute" },
]

const subscribeNever = () => () => {}

const SLOWEST_READ_MS = 30_000
const BEFORE_TICK_MS = 1_000

function readHeld(key) {
  try {
    const held = window.localStorage.getItem(key)
    return REFRESH_INTERVALS.some((choice) => choice.value === held) ? held : "manual"
  } catch {
    return "manual"
  }
}

function useHeldInterval(key) {
  const [held, setHeld] = useState(() => ({ key, value: readHeld(key) }))
  if (held.key !== key) setHeld({ key, value: readHeld(key) })
  const pick = useCallback(
    (value) => {
      setHeld({ key, value })
      try {
        window.localStorage.setItem(key, value)
      } catch {}
    },
    [key],
  )
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)
  return [hydrated ? held.value : "manual", pick]
}

export function useRefreshInterval(key, reload, reading = false) {
  const [interval, pick] = useHeldInterval(key)
  const latest = useRef({ reload, reading })
  latest.current = { reload, reading }
  const startedAt = useRef(0)

  useEffect(() => {
    if (reading) startedAt.current = Date.now()
  }, [reading])

  useEffect(() => {
    if (interval === "manual") return
    const every = Number(interval) * 1000
    const deadline = Math.max(every, SLOWEST_READ_MS) - BEFORE_TICK_MS
    let missed = false
    const read = () => {
      if (latest.current.reading && Date.now() - startedAt.current < deadline) return
      startedAt.current = Date.now()
      latest.current.reload()
    }
    const tick = () => {
      if (document.visibilityState === "hidden") missed = true
      else read()
    }
    const shown = () => {
      if (document.visibilityState === "hidden" || !missed) return
      missed = false
      read()
    }
    const timer = setInterval(tick, every)
    document.addEventListener("visibilitychange", shown)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", shown)
    }
  }, [interval])

  return [interval, pick]
}

function failedText(at, retrying, locale) {
  const time = new Date(at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
  return `Last read failed at ${time}${retrying ? "; retrying" : ""}`
}

export function RefreshPicker({
  value,
  defaultValue = "manual",
  onValueChange,
  failedAt = null,
  className,
  ...props
}) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange })
  const locale = useLocale()
  const failed = failedAt == null ? "" : failedText(failedAt, current !== "manual", locale)

  return (
    <div
      className={cn("refresh-picker", className)}
      data-state={failed ? "failed" : "idle"}
      {...props}
    >
      <span className="refresh-picker-status" role="status" aria-live="polite" aria-atomic="true">
        {failed}
      </span>
      <Select value={current} onValueChange={setCurrent} items={REFRESH_INTERVALS}>
        <SelectTrigger size="sm" aria-label="Refresh" className="refresh-picker-trigger">
          <svg
            className="refresh-picker-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          <SelectValue dir="auto" />
        </SelectTrigger>
        <SelectContent>
          {REFRESH_INTERVALS.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              <bdi>{choice.label}</bdi>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

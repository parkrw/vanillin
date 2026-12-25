import { useMemo, useSyncExternalStore } from "react"
import { cn } from "../../lib/cn.js"
import { useLocale } from "../../lib/direction.jsx"
import { Spinner } from "../spinner/spinner.jsx"
import { StatusDot } from "../status-dot/status-dot.jsx"

const MARKS = {
  done: { tone: "success", label: "Done" },
  running: { label: "Running" },
  error: { tone: "error", label: "Error" },
  waiting: { tone: "neutral", label: "Waiting" },
}

const subscribeNever = () => () => {}

export function Timeline({ items, orientation = "vertical", formatAt, className, ...props }) {
  const locale = useLocale()
  const formatDateTime = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
    return (at) => {
      const date = new Date(at)
      return Number.isNaN(date.getTime()) ? null : format.format(date)
    }
  }, [locale])
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)
  const readAt = formatAt ?? (hydrated ? formatDateTime : () => null)
  const steps = items?.filter(Boolean) ?? []
  if (steps.length === 0) return null

  return (
    <ol
      className={cn("timeline", className)}
      data-orientation={orientation}
      tabIndex={orientation === "horizontal" ? 0 : undefined}
      {...props}
    >
      {steps.map((step, i) => {
        const state = Object.hasOwn(MARKS, step.state) ? step.state : "waiting"
        const { tone, label } = MARKS[state]
        const at = step.at == null ? null : readAt(step.at)
        return (
          <li key={step.key ?? i} className="timeline-item" data-state={state}>
            <span className="timeline-track">
              <span className="timeline-mark">
                {tone ? <StatusDot status={tone} label={label} /> : <Spinner aria-label={label} />}
              </span>
              <span className="timeline-connector" />
            </span>
            <div className="timeline-content">
              <div className="timeline-head">
                <span className="timeline-title">{step.title}</span>
                {at != null && <bdi className="timeline-time">{at}</bdi>}
              </div>
              {step.detail != null && <div className="timeline-detail">{step.detail}</div>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

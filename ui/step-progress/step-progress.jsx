import { cn } from "../../lib/cn.js"
import { Progress } from "../progress/progress.jsx"
import { Spinner } from "../spinner/spinner.jsx"

const clamp = (n, lo, hi) => Math.min(Math.max(Number.isFinite(n) ? n : lo, lo), hi)

export function StepProgress({ step, steps, pct, label = "Progress", live = false, tone, className, ...props }) {
  const total = Math.max(Number.isFinite(steps) ? steps : 0, 0)
  const done = clamp(step, 0, total)
  const fill = Number.isFinite(pct) ? clamp(pct, 0, 100) : total > 0 ? (done / total) * 100 : 0
  return (
    <div className={cn("step-progress", className)} data-state={live ? "live" : "settled"} {...props}>
      <Progress
        value={Math.round(fill)}
        tone={tone}
        aria-label={label}
        aria-valuetext={total > 0 ? `Step ${done} of ${total}` : "No steps"}
        aria-busy={live || undefined}
      />
      {live && <Spinner aria-hidden="true" />}
    </div>
  )
}

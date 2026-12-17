import { useId } from "react"
import { cn } from "../../lib/cn.js"

const STATUSES = new Set(["done", "current", "upcoming", "error"])

export function Stepper({ steps, onStep, className, ...props }) {
  const id = useId()
  if (!steps?.length) return null
  const statuses = steps.map((step) => (STATUSES.has(step.status) ? step.status : "upcoming"))
  const current = statuses.indexOf("current")
  const reached = current >= 0 ? current : statuses.lastIndexOf("done")

  return (
    <ol className={cn("stepper", className)} {...props}>
      {steps.map((step, index) => {
        const status = statuses[index]
        const note = step.reason || (status === "error" ? "Needs attention" : null)
        const noteId = `${id}-${index}`
        const doneId = `${noteId}-done`
        return (
          <li key={index} className="stepper-item">
            {index > 0 && (
              <span aria-hidden="true" className="stepper-rule" data-state={index <= reached ? "complete" : "incomplete"} />
            )}
            <button
              type="button"
              className="stepper-step"
              data-state={status}
              aria-current={status === "current" ? "step" : undefined}
              aria-disabled={step.held ? "true" : undefined}
              aria-describedby={[status === "done" && doneId, note && noteId].filter(Boolean).join(" ") || undefined}
              onClick={() => onStep?.(index)}
            >
              <span aria-hidden="true" className="stepper-index">{index + 1}</span>
              <span className="stepper-label">{step.label}</span>
            </button>
            {status === "done" && <span id={doneId} hidden>Done</span>}
            {note && <span id={noteId} hidden>{note}</span>}
          </li>
        )
      })}
    </ol>
  )
}

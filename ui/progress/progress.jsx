import { cn } from "../../lib/cn.js"

/**
 * Determinate when `value` is a number, indeterminate when null/undefined.
 *
 * `glow` breathes a halo in the bar's own colour on a fixed 2s loop, for the
 * one bar on a page that means "live". Reduced motion leaves it static.
 *
 * `tone` (success | warning | error) paints the bar with the matching status
 * token. The caller resolves it: where a reading crosses from fine to worrying
 * is domain policy, so no threshold lives here. `error` follows StatusDot's
 * name for the --destructive family. Unset, the bar stays primary.
 *
 * The indeterminate sweep lives in the stylesheet, so no inline transform is
 * written in that state — an inline one outranks the keyframes and parks the
 * indicator off the track.
 */
export function Progress({ value, max = 100, glow = false, tone, className, ...props }) {
  const isDeterminate = typeof value === "number"
  const percent = isDeterminate ? Math.min(100, Math.max(0, (value / max) * 100 || 0)) : 0
  const state = !isDeterminate ? "indeterminate" : value >= max ? "complete" : "loading"
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={isDeterminate ? Math.min(max, Math.max(0, value)) : undefined}
      aria-valuetext={isDeterminate ? `${Math.round(percent)}%` : undefined}
      data-state={state}
      data-value={isDeterminate ? value : undefined}
      data-max={max}
      className={cn("progress", tone && `progress--${tone}`, glow && "progress--glow", className)}
      {...props}
    >
      <div
        className="progress-indicator"
        data-state={state}
        style={isDeterminate ? { transform: `translateX(-${100 - percent}%)` } : undefined}
      />
    </div>
  )
}

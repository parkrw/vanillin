import { Children, useEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { Button } from "../button/button.jsx"
import { Card } from "../card/card.jsx"
import { writeClipboard } from "../copy-field/copy-field.jsx"
import { Skeleton } from "../skeleton/skeleton.jsx"
import { StatusDot } from "../status-dot/status-dot.jsx"
import { Truncate } from "../truncate/truncate.jsx"

const COPIED_MS = 2000

const isText = (node) => typeof node === "string" || typeof node === "number"
const draws = (node) => Children.toArray(node).some((child) => child !== "")

function Line({ children }) {
  return isText(children) ? <Truncate text={children} /> : <span className="stat-tile-node">{children}</span>
}

function Name({ href, onOpen, children }) {
  if (href) {
    const open = (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      onOpen(event)
    }
    return (
      <a className="stat-tile-name" href={href} onClick={onOpen && open}>
        {children}
      </a>
    )
  }
  if (!onOpen) return children
  return (
    <button type="button" className="stat-tile-name" onClick={onOpen}>
      {children}
    </button>
  )
}

function Copy({ text }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = () =>
    writeClipboard(text).then(
      () => {
        setCopied(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), COPIED_MS)
      },
      () => {},
    )

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="stat-tile-copy"
        data-state={copied ? "copied" : "idle"}
        aria-label={`Copy ${text}`}
        onClick={copy}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {copied ? (
            <path d="M20 6 9 17l-5-5" />
          ) : (
            <>
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </>
          )}
        </svg>
      </Button>
      <span className="stat-tile-live" role="status">
        {copied ? "Copied" : ""}
      </span>
    </>
  )
}

export function StatTile({
  icon,
  label,
  value,
  hint,
  tone,
  href,
  onOpen,
  aside,
  legend,
  side,
  copy = false,
  mono = false,
  loading = false,
  className,
  children,
  ...props
}) {
  const bar = <Skeleton className="stat-tile-bar" />
  const copyText = copy === true ? (isText(value) ? String(value) : "") : copy

  return (
    <Card className={cn("stat-tile", mono && "stat-tile--mono", className)} aria-busy={loading || undefined} {...props}>
      {draws(side) && (
        <div className="stat-tile-side">
          <div className="stat-tile-side-content">{loading ? bar : side}</div>
        </div>
      )}
      <div className="stat-tile-lines">
        {(draws(icon) || draws(aside)) && (
          <div className="stat-tile-top">
            {draws(icon) && (
              <span className="stat-tile-icon" aria-hidden="true">
                {icon}
              </span>
            )}
            {draws(aside) && <div className="stat-tile-aside">{aside}</div>}
          </div>
        )}
        {draws(label) ? (
          <div className="stat-tile-label">
            <Name href={href} onOpen={onOpen}>
              <Line>{label}</Line>
            </Name>
          </div>
        ) : (
          loading && <div className="stat-tile-label">{bar}</div>
        )}
        <div className="stat-tile-figure">
          <div className="stat-tile-value">{loading ? bar : <Line>{value}</Line>}</div>
          {!loading && copyText && <Copy text={copyText} />}
          {draws(legend) && <div className="stat-tile-legend">{legend}</div>}
        </div>
        {loading ? (
          <div className="stat-tile-hint">{bar}</div>
        ) : (
          draws(hint) && (
            <div className="stat-tile-hint">
              {tone && <StatusDot status={tone} size="sm" />}
              <Line>{hint}</Line>
            </div>
          )
        )}
        {draws(children) && <div className="stat-tile-body">{children}</div>}
      </div>
    </Card>
  )
}

import { Children, createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { cn } from "../../lib/cn.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { Card } from "../card/card.jsx"
import { Truncate } from "../truncate/truncate.jsx"

export const PanelSlot = createContext(null)
const NESTED = "dialog, details, td, th, [popover], [hidden], [data-state]"

function hoists(anchor, body) {
  for (let el = anchor.parentElement; el !== body; el = el.parentElement) {
    if (!el || el.matches(NESTED)) return false
  }
  return true
}

export function Panel({ title, note, subtitle, action, level = 2, flush = false, className, children, ...props }) {
  const [tools, setTools] = useState(null)
  const [body, setBody] = useState(null)
  const [claims, setClaims] = useState(0)
  const claim = useCallback(() => {
    setClaims((n) => n + 1)
    return () => setClaims((n) => n - 1)
  }, [])
  const slot = useMemo(() => ({ tools, body, claim }), [tools, body, claim])
  const claimed = claims > 0
  const Heading = `h${level}`

  return (
    <Card className={cn("panel", flush && "panel--flush", className)} {...props}>
      {(title || subtitle || action || claimed) && (
        <div className="panel-head">
          {(title || subtitle) && (
            <div className="panel-titles">
              {title && (
                <div className="panel-title-row">
                  <Heading className="panel-title">{title}</Heading>
                  {note && (
                    <span className="panel-note">
                      <span className="panel-note-dot" aria-hidden="true">·</span>
                      {note}
                    </span>
                  )}
                </div>
              )}
              {typeof subtitle === "string" ? (
                <Truncate className="panel-subtitle" text={subtitle} />
              ) : (
                subtitle && <div className="panel-subtitle">{subtitle}</div>
              )}
            </div>
          )}
          {(action || claimed) && (
            <div className="panel-actions">
              {action}
              {claimed && <div ref={setTools} className="panel-tools" />}
            </div>
          )}
        </div>
      )}
      {Children.toArray(children).length > 0 && (
        <PanelSlot.Provider value={slot}>
          <div ref={setBody} className="panel-body">
            {children}
          </div>
        </PanelSlot.Provider>
      )}
    </Card>
  )
}

export function PanelTools({ className, children, ...props }) {
  const slot = useContext(PanelSlot)
  const [anchor, setAnchor] = useState(null)
  const refs = useComposedRefs(setAnchor, props.ref)
  const [hoisted, setHoisted] = useState(null)
  const body = slot?.body
  const claim = slot?.claim

  useLayoutEffect(() => {
    if (!anchor || hoisted !== null || (slot && !body)) return
    setHoisted(Boolean(body && hoists(anchor, body)))
  }, [anchor, hoisted, slot, body])

  useLayoutEffect(() => {
    if (hoisted) return claim()
  }, [hoisted, claim])

  const target = hoisted ? slot?.tools : hoisted === false ? anchor : null
  return (
    <div className={cn("panel-tools-anchor", className)} {...props} ref={refs}>
      {target && createPortal(children, target)}
    </div>
  )
}

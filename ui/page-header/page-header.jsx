import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { cn } from "../../lib/cn.js"
import { composeRefs } from "../../lib/compose-refs.js"
import { Truncate } from "../truncate/truncate.jsx"

const PageHeaderContext = createContext({ ready: true, slot: null, setSlot: null, claimed: false, claim: null })

export function PageHeaderProvider({ children }) {
  const [slot, setSlot] = useState(null)
  const [ready, setReady] = useState(false)
  const [claims, setClaims] = useState(0)
  useLayoutEffect(() => setReady(true), [])
  const claim = useCallback(() => {
    setClaims((n) => n + 1)
    return () => setClaims((n) => n - 1)
  }, [])
  const claimed = claims > 0
  const value = useMemo(() => ({ ready, slot, setSlot, claimed, claim }), [ready, slot, claimed, claim])
  return <PageHeaderContext.Provider value={value}>{children}</PageHeaderContext.Provider>
}

export function PageHeader({ title, subtitle, titleAction, actions, actionsOn = "header", className, ...props }) {
  const { setSlot, claimed } = useContext(PageHeaderContext)
  const slotRef = useCallback(
    (el) => {
      setSlot(el)
      return () => setSlot((current) => (current === el ? null : current))
    },
    [setSlot],
  )
  const lowered = actionsOn === "subtitle" && Boolean(subtitle)
  const heading = <h1 className="page-header-title">{title}</h1>
  const end = (actions || setSlot) && (
    <div className="page-header-end" hidden={!actions && !claimed}>
      {actions}
      {setSlot && <div className="page-header-slot" ref={slotRef} />}
    </div>
  )
  const sub = !subtitle ? null : lowered && typeof subtitle === "string" ? (
    <Truncate text={subtitle} className="page-header-subtitle" />
  ) : (
    <p className="page-header-subtitle">{subtitle}</p>
  )

  return (
    <header className={cn("page-header", className)} {...props}>
      <div className="page-header-titles">
        {titleAction ? (
          <div className="page-header-title-row">
            {heading}
            {titleAction}
          </div>
        ) : (
          heading
        )}
        {lowered ? (
          <div className="page-header-subtitle-row">
            {sub}
            {end}
          </div>
        ) : (
          sub
        )}
      </div>
      {!lowered && end}
    </header>
  )
}

export function PageHeaderActions({ className, ref, ...props }) {
  const { ready, slot, claim } = useContext(PageHeaderContext)
  const [group, setGroup] = useState(null)
  const [filled, setFilled] = useState(false)
  const refs = useMemo(() => composeRefs(setGroup, ref), [ref])
  useLayoutEffect(() => {
    if (!group) return setFilled(false)
    const check = () => setFilled(group.hasChildNodes())
    check()
    const observer = new MutationObserver(check)
    observer.observe(group, { childList: true })
    return () => observer.disconnect()
  }, [group])
  useLayoutEffect(() => (filled && claim ? claim() : undefined), [filled, claim])
  if (!ready) return null
  const actions = <div ref={refs} className={cn("page-header-actions", className)} {...props} />
  return slot ? createPortal(actions, slot) : actions
}

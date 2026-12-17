import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { Button } from "../button/button.jsx"
import { DialogFooter } from "../dialog/dialog.jsx"
import { Stepper } from "../stepper/stepper.jsx"

const WizardContext = createContext(null)
const passes = () => true
const unexplained = () => null

const singleClick = (act) => (event) => {
  if (event.detail > 1) event.preventDefault()
  else act?.()
}

export function Wizard({
  steps,
  step,
  defaultStep,
  onStepChange,
  canPass = passes,
  reasonOf = unexplained,
  onBlocked,
  onSubmit,
  submitLabel = "Submit",
  onCancel,
  cancelLabel = "Cancel",
  busy = false,
  error,
  footer,
  railActions,
  className,
  onKeyDown,
  children,
  ...props
}) {
  const [value, setValue] = useControllableState({ value: step, defaultValue: defaultStep, onChange: onStepChange })
  const reasonId = useId()
  const bodyRef = useRef(null)
  const list = (steps ?? []).filter(Boolean)
  const ids = list.map((s) => s.id)
  const emptied = useRef(false)
  const shownOnce = useRef(false)
  const restart = emptied.current && ids.length > 0 && step === undefined
  const current = restart ? (ids.includes(defaultStep) ? defaultStep : ids[0]) : ids.includes(value) ? value : ids[0]
  const seen = useRef(current)
  const sending = useRef(false)
  const moved = useRef()

  useEffect(() => {
    if (current === undefined) {
      emptied.current = shownOnce.current
      return
    }
    shownOnce.current = true
    emptied.current = false
    if (current !== value) setValue(current)
  }, [current, value, setValue])

  useLayoutEffect(() => {
    const first = seen.current === undefined
    if (seen.current === current) return
    seen.current = current
    const body = bodyRef.current
    const ours = moved.current === current
    moved.current = undefined
    if (first || !ours || !body) return
    body.scrollTop = 0
    const form = body.parentElement
    if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: "start" })
    body.querySelector(".wizard-panel:not([hidden])")?.focus({ preventScroll: true })
  }, [current])

  if (!ids.length) return null

  const at = ids.indexOf(current)
  const last = at === ids.length - 1
  const held = !canPass(current)
  const blocker = (target) => ids.slice(0, ids.indexOf(target)).find((id) => !canPass(id)) ?? target
  const move = (id) => {
    if (busy || id === current) return
    moved.current = id
    setValue(id)
    setTimeout(() => {
      if (moved.current === id) moved.current = undefined
    })
  }
  const go = (asked) => {
    if (busy) return
    const to = blocker(asked)
    if (to !== asked) onBlocked?.({ held: to, asked })
    move(to)
  }
  const submit = (event) => {
    event.preventDefault()
    if (busy || sending.current) return
    const asked = last ? current : ids[at + 1]
    const stop = ids.slice(0, at + 1).find((id) => !canPass(id))
    if (stop !== undefined) {
      onBlocked?.({ held: stop, asked })
      return move(stop)
    }
    if (!last) return move(asked)
    sending.current = true
    queueMicrotask(() => {
      sending.current = false
    })
    onSubmit?.()
  }
  const reason = held ? reasonOf(current) : null
  const rail = list.map((s, index) => {
    const status = index === at ? "current" : index > at ? "upcoming" : canPass(s.id) ? "done" : "error"
    const to = blocker(s.id)
    return {
      label: s.label,
      status,
      held: busy || to !== s.id,
      reason: status === "error" ? reasonOf(s.id) : to !== s.id ? reasonOf(to) : undefined,
    }
  })

  return (
    <WizardContext.Provider value={{ current, labelOf: (id) => list.find((s) => s.id === id)?.label }}>
      <form
        className={cn("wizard", className)}
        data-state={busy ? "busy" : "idle"}
        noValidate
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault()
          onKeyDown?.(event)
        }}
        {...props}
      >
        <div className="wizard-head">
          <Stepper className="wizard-rail" steps={rail} onStep={(index) => go(ids[index])} />
          {railActions}
        </div>
        <div ref={bodyRef} className="wizard-body">
          {children}
        </div>
        {reason && (
          <p id={reasonId} className="wizard-reason">
            {reason}
          </p>
        )}
        {error && (
          <p role="alert" className="wizard-error">
            {error}
          </p>
        )}
        {footer !== undefined ? (
          footer
        ) : (
          <DialogFooter className="wizard-footer">
            {at > 0 ? (
              <Button type="button" variant="outline" disabled={busy} onClick={singleClick(() => move(ids[at - 1]))}>
                Back
              </Button>
            ) : (
              onCancel && (
                <Button type="button" variant="outline" disabled={busy} onClick={singleClick(onCancel)}>
                  {cancelLabel}
                </Button>
              )
            )}
            <Button
              type="submit"
              disabled={busy}
              aria-disabled={held ? "true" : undefined}
              aria-describedby={reason ? reasonId : undefined}
              onClick={singleClick()}
            >
              {last ? submitLabel : "Continue"}
            </Button>
          </DialogFooter>
        )}
      </form>
    </WizardContext.Provider>
  )
}

export function WizardPanel({ step, keepMounted = false, className, ...props }) {
  const wizard = useContext(WizardContext)
  const shown = wizard !== null && step === wizard.current
  if (!shown && !keepMounted) return null
  return (
    <section
      className={cn("wizard-panel", className)}
      aria-label={wizard?.labelOf(step)}
      tabIndex={-1}
      hidden={!shown}
      data-state={shown ? "active" : "inactive"}
      {...props}
    />
  )
}

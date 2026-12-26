import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { Portal } from "../../lib/portal.jsx"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../tooltip/tooltip.jsx"

const CONTROL = [
  "a[href]",
  "button",
  "summary",
  "[role=button]",
  "[role=link]",
  "[role=menuitem]",
  "[role=menuitemcheckbox]",
  "[role=menuitemradio]",
  "[role=option]",
  "[role=tab]",
  "[role=checkbox]",
  "[role=radio]",
  "[role=switch]",
  "[role=treeitem]",
].join(", ")

export function Truncate({ text, delay, onClipChange, className, ...props }) {
  const [run, setRun] = useState(null)
  const timer = useRef(0)
  const touched = useRef(false)
  const forgetTouch = useCallback(() => {
    touched.current = false
  }, [])
  const report = useRef(onClipChange)
  report.current = onClipChange
  const [clipped, setClipped] = useState(null)
  const [control, setControl] = useState(null)
  const [dir, setDir] = useState(undefined)
  const [open, setOpen] = useState(false)
  const whole = Boolean(clipped && text && !onClipChange)
  const reveal = useCallback((next) => {
    if (next) setDir(getComputedStyle(run).direction)
    setOpen(next)
  }, [run])

  useLayoutEffect(() => {
    if (!run) return
    const el = run
    const range = document.createRange()
    const measure = () => {
      range.selectNodeContents(el)
      setClipped(el.scrollWidth > el.clientWidth || range.getBoundingClientRect().width > el.getBoundingClientRect().width)
      setOpen(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [run, text])

  useLayoutEffect(() => {
    setControl(run?.parentElement.parentElement?.closest(CONTROL) ?? null)
  }, [run])

  useEffect(() => {
    if (clipped !== null) report.current?.(clipped)
  }, [clipped])

  useEffect(() => {
    if (!control || !whole) return
    const show = (event) => {
      if (event.pointerType === "touch") return
      clearTimeout(timer.current)
      if (delay > 0) timer.current = setTimeout(() => reveal(true), delay)
      else reveal(true)
    }
    const press = (event) => {
      touched.current = event.pointerType === "touch"
      if (touched.current) document.addEventListener("keydown", forgetTouch, { capture: true, once: true })
    }
    const focus = () => {
      const tapped = touched.current
      forgetTouch()
      if (tapped) return
      clearTimeout(timer.current)
      reveal(true)
    }
    const hide = () => {
      clearTimeout(timer.current)
      setOpen(false)
    }
    const listeners = { pointerenter: show, pointerleave: hide, pointerdown: press, focus, blur: hide }
    for (const [type, listener] of Object.entries(listeners)) control.addEventListener(type, listener)
    return () => {
      clearTimeout(timer.current)
      for (const [type, listener] of Object.entries(listeners)) control.removeEventListener(type, listener)
    }
  }, [control, whole, delay, reveal, forgetTouch])

  useEffect(() => () => document.removeEventListener("keydown", forgetTouch, true), [forgetTouch])

  const tip = (
    <Tooltip open={open && whole} onOpenChange={reveal}>
      <TooltipTrigger
        as="span"
        className={cn("truncate", control && "truncate--control", className)}
        tabIndex={whole && !control ? 0 : undefined}
        aria-describedby={undefined}
        {...props}
      >
        <span ref={setRun} className="truncate-text">
          {text}
        </span>
      </TooltipTrigger>
      {whole && (
        <Portal>
          <TooltipContent className="truncate-tooltip" dir={dir} aria-hidden="true">
            {text}
          </TooltipContent>
        </Portal>
      )}
    </Tooltip>
  )
  return delay === undefined ? tip : <TooltipProvider delayDuration={delay}>{tip}</TooltipProvider>
}

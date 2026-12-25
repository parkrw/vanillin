import { Children, Fragment, cloneElement, createContext, isValidElement, useContext, useEffect, useLayoutEffect, useRef, useState } from "react"

/*
 * What chart.jsx and every family beside it (funnel.jsx, sankey.jsx, …) share:
 * the shell's contexts, the child walk and the pointer and keyboard layer.
 * chart.jsx re-exports the families, so a family imports from here, never from
 * chart.jsx: that would be an import cycle.
 */

export const ChartContext = createContext(null)
export const LayoutContext = createContext(null)
export const ActiveIndexContext = createContext(null)
export const PointerContext = createContext(null)

const EMPTY_DATA = []

export const rowsOf = (data) => (Array.isArray(data) ? data : EMPTY_DATA)

export function useChart() {
  const context = useContext(ChartContext)
  if (!context) throw new Error("useChart must be used within a <ChartContainer />")
  return context
}

export function collect(children, parts, out = { series: [], references: [], passthrough: [], unknown: [], stray: [], duplicates: [] }, path = "") {
  for (const el of Children.toArray(children)) {
    if (!isValidElement(el)) continue
    const key = path + el.key
    if (el.type === Fragment) {
      collect(el.props.children, parts, out, `${key}:`)
      continue
    }
    const child = path ? cloneElement(el, { key }) : el
    const role = child.type?.chartRole
    if (parts.series.has(role)) out.series.push(child)
    else if (parts.references?.has(role)) out.references.push(child)
    else if (parts.unique.includes(role)) {
      if (out[role]) out.duplicates.push(child)
      else out[role] = child
    } else if (parts.first.includes(role)) {
      if (!out[role]) out[role] = child
    } else if (role === "label") out.stray.push(child)
    else if (typeof child.type === "string") out.passthrough.push(child)
    else out.unknown.push(child)
  }
  return out
}

export function useElementSize(ref, initial) {
  const [size, setSize] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (!width || !height) return
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [ref])
  return size
}

/* syncId → the charts sharing it, each a function taking the active index or null. */
const syncChannels = new Map()

function broadcast(syncId, from, index) {
  for (const listener of syncChannels.get(syncId) ?? []) {
    if (listener !== from) listener(index)
  }
}

/*
 * The active category: set by the pointer (the surface's own coordinates
 * travel with it so the tooltip can follow), by the keyboard, or by a
 * tooltip's defaultIndex. A touch tooltip has no leave event: it stays
 * until a press lands outside the chart. trigger="click" treats every
 * pointer the same way: a press toggles, movement is ignored.
 *
 * Charts sharing a syncId share the index, by position as Recharts'
 * syncMethod="index" does. A synced chart takes the index with no point:
 * the point is in the other chart's coordinates, so its tooltip anchors on
 * its own layout. It clears only an index it was handed, never its own.
 */
export function useActiveIndex({ count, defaultIndex, indexAt, trigger = "hover", syncId, nav, upDownSteps = false }) {
  const [activeIndex, setActiveIndex] = useState(() => (Number.isInteger(defaultIndex) && defaultIndex >= 0 ? defaultIndex : null))
  const [activeSeries, setActiveSeries] = useState(null)
  const [pointer, setPointer] = useState({ source: "default", point: null })
  const layoutRef = useRef(null)
  // Read by document and sync listeners, which outlive the render they closed over.
  const sourceRef = useRef(pointer.source)
  const listenerRef = useRef(null)

  const set = (index, source, point) => {
    sourceRef.current = source
    // Only the keyboard picks a series: a pointer or a synced chart moves the category alone.
    if (source !== "keyboard") setActiveSeries(null)
    setActiveIndex(index)
    setPointer((prev) => (prev.source === source && prev.point === point ? prev : { source, point }))
  }
  const activate = (index, source, point = null) => {
    set(index, source, point)
    if (syncId != null) broadcast(syncId, listenerRef.current, index)
  }
  const clear = () => {
    set(null, "default", null)
    if (syncId != null) broadcast(syncId, listenerRef.current, null)
  }

  useEffect(() => {
    if (syncId == null) return
    const listener = (index) => {
      if (index != null) set(index, "sync", null)
      else if (sourceRef.current === "sync") set(null, "default", null)
    }
    listenerRef.current = listener
    if (!syncChannels.has(syncId)) syncChannels.set(syncId, new Set())
    const channel = syncChannels.get(syncId)
    channel.add(listener)
    return () => {
      channel.delete(listener)
      if (!channel.size) syncChannels.delete(syncId)
    }
  }, [syncId])

  const hit = (event) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    return { point, index: indexAt(point) }
  }
  const locate = (event) => {
    const { point, index } = hit(event)
    if (index < 0) clear()
    else activate(index, "pointer", point)
  }
  const toggle = (event) => {
    const { point, index } = hit(event)
    if (index < 0 || (index === activeIndex && pointer.source === "pointer")) clear()
    else activate(index, "pointer", point)
  }
  const onPointerLeave = (event) => {
    if (event.pointerType === "touch") return
    clear()
  }

  useEffect(() => {
    if (activeIndex == null || pointer.source !== "pointer") return
    const onDown = (event) => {
      if (sourceRef.current === "pointer" && !layoutRef.current?.contains(event.target)) clear()
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [activeIndex, pointer.source])

  const onKeyDown = (event) => {
    const current = activeSeries ?? nav?.implicit
    const total = nav && current != null ? nav.countOf(current) : count
    const key = (upDownSteps && { ArrowUp: "ArrowLeft", ArrowDown: "ArrowRight" }[event.key]) || event.key
    // Up and Down pick a series, and a pie or scatter whose leading series is empty can still have another.
    if (!total && key !== "ArrowUp" && key !== "ArrowDown") return
    const from = activeIndex != null && activeIndex < total ? activeIndex : null
    let next
    switch (key) {
      case "ArrowRight":
        next = Math.min(total - 1, (from ?? -1) + 1)
        break
      case "ArrowLeft":
        next = Math.max(0, (from ?? total) - 1)
        break
      case "Home":
        next = 0
        break
      case "End":
        next = total - 1
        break
      case "ArrowUp":
      case "ArrowDown": {
        const order = nav ? nav.order(Math.min(activeIndex ?? 0, total - 1)) : []
        if (!order.length) return
        const down = key === "ArrowDown"
        const at = order.indexOf(current)
        const target = at < 0 ? order[down ? 0 : order.length - 1] : order[Math.max(0, Math.min(order.length - 1, at + (down ? 1 : -1)))]
        event.preventDefault()
        setActiveSeries(target)
        // A scatter's index is a point of its series, so it follows to the new series' length.
        activate(Math.min(activeIndex ?? 0, nav.countOf(target) - 1), "keyboard")
        return
      }
      case "Escape":
        if (activeIndex == null && activeSeries == null) return
        event.preventDefault()
        clear()
        return
      default:
        return
    }
    event.preventDefault()
    activate(next, "keyboard")
  }
  const onFocus = () => {
    if (activeIndex == null && count) activate(0, "keyboard")
  }
  const onBlur = () => {
    if (pointer.source === "keyboard") clear()
  }

  return {
    activeIndex,
    activeSeries,
    pointer,
    layoutRef,
    activate,
    surface: trigger === "click" ? { onPointerDown: toggle } : { onPointerMove: locate, onPointerDown: locate, onPointerLeave },
    keyboard: { onKeyDown, onFocus, onBlur },
  }
}

export function surfaceA11y(accessibilityLayer, labelled, keyboard) {
  if (accessibilityLayer) return { tabIndex: 0, role: "application", "aria-roledescription": "chart", ...keyboard }
  return labelled ? { role: "img" } : {}
}

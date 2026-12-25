import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { cn } from "../../lib/cn.js"
import { useDirection } from "../../lib/direction.jsx"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

/** Keyboard resize step in percentage points. */
const STEP = 5

/** Debounce interval for storage writes (ms). */
const SAVE_DEBOUNCE = 100

/** Storage format version — bump on schema change to invalidate old payloads. */
const STORAGE_VERSION = 1

const GroupContext = createContext(null)

// ——— Layout helpers ———

/**
 * Clamp a panel size to its constraints. If collapsible, the valid range is
 * {collapsedSize} ∪ [minSize, maxSize]; a size in the dead zone snaps toward
 * the direction of the move (shrinking → collapsed, growing → min).
 */
function clampSize(size, c, prev) {
  const min = c.minSize ?? 0
  const max = c.maxSize ?? 100
  const col = c.collapsedSize ?? 0
  if (size > max) return max
  if (c.collapsible) {
    if (size <= col) return col
    if (size < min) return size < prev ? col : min
  } else if (size < min) {
    return min
  }
  return size
}

const isShut = (size, c) =>
  Boolean(c.collapsible) && size <= (c.collapsedSize ?? 0) + 0.01

const fits = (size, c) => {
  const held = isShut(size, c) ? c.collapsedSize ?? 0 : clampSize(size, c, size)
  return Math.abs(held - size) <= 0.01
}

/**
 * Compute the effective delta for a resize at `handleIndex`. Two-pass clamp:
 * clamp A, then B, then re-clamp A. A collapse the other panel has no room for
 * stops at the shrinking panel's minimum instead, or moves nothing.
 */
function resolveDelta(idx, raw, sizes, cs) {
  const a = sizes[idx]
  const b = sizes[idx + 1]
  if (cs[idx] == null || cs[idx + 1] == null) return 0
  const [cA, cB] = reachableLimits([a, b], [cs[idx], cs[idx + 1]])
  const open = (c) => ({ ...c, collapsible: false })
  for (const [limA, limB] of [
    [cA, cB],
    raw < 0 ? [open(cA), cB] : [cA, open(cB)],
  ]) {
    const nB = clampSize(b - (clampSize(a + raw, limA, a) - a), limB, b)
    const d = clampSize(a + (b - nB), limA, a) - a
    if (fits(a + d, cA) && fits(b - d, cB)) return d
  }
  return 0
}

const total = (values) => values.reduce((sum, value) => sum + value, 0)

function reachableLimits(sizes, cs) {
  const sum = total(sizes)
  const least = total(
    cs.map((c) => (c.collapsible ? c.collapsedSize : c.minSize) ?? 0)
  )
  const most = total(cs.map((c) => c.maxSize ?? 100))
  return cs.map((c, i) => {
    const size = sizes[i]
    const min = c.minSize ?? 0
    const collapsed = isShut(size, c)
    return {
      ...c,
      minSize: least > sum + 1e-6 ? 0 : collapsed ? min : Math.min(min, size),
      maxSize: most < sum - 1e-6 ? 100 : Math.max(c.maxSize ?? 100, size),
    }
  })
}

function defaultLayout(cs) {
  const unset = cs.filter((c) => c.defaultSize == null).length
  const left = 100 - total(cs.map((c) => c.defaultSize ?? 0))
  const share = unset > 0 ? Math.max(0, left) / unset : 0
  return cs.map((c) => c.defaultSize ?? share)
}

function fillTo100(sizes, weights, caps) {
  const rest = 100 - total(sizes)
  if (Math.abs(rest) < 1e-6) return sizes
  const sum = total(weights)
  if (sum <= 0 || sum + rest < -1e-6) return null
  const ratio = Math.max(rest / sum, -1)
  const next = sizes.map((size, i) => size + ratio * weights[i])
  const over = next.map(
    (size, i) => rest > 0 && weights[i] > 0 && size > caps[i]
  )
  if (!over.includes(true)) return next
  return fillTo100(
    sizes.map((size, i) => (over[i] ? Math.max(size, caps[i]) : size)),
    weights.map((weight, i) => (over[i] ? 0 : weight)),
    caps
  )
}

function fitLayout(known, cs) {
  if (known.every((size) => size == null)) return defaultLayout(cs)
  const equal = 100 / cs.length
  const wanted = cs.map((c, i) => known[i] ?? c.defaultSize ?? equal)
  const collapsed = cs.map((c, i) => isShut(wanted[i], c))
  const shut = collapsed.every(Boolean) ? cs.map(() => false) : collapsed
  const sizes = cs.map((c, i) => {
    if (shut[i]) return c.collapsedSize ?? 0
    if (collapsed[i]) return c.minSize ?? c.collapsedSize ?? 0
    return clampSize(wanted[i], c, wanted[i])
  })
  const room = sizes.map((size, i) =>
    Math.max(0, size - (cs[i].minSize ?? cs[i].collapsedSize ?? 0))
  )
  const growing = total(sizes) < 100
  const open = sizes.map((size, i) => {
    if (shut[i]) return 0
    return growing ? Math.max(size, 1) : size
  })
  const spare = growing ? open : room
  const ofKnown = (weights) =>
    weights.map((weight, i) => (known[i] == null ? 0 : weight))
  const caps = cs.map((c) => c.maxSize ?? 100)
  const uncapped = cs.map(() => Infinity)
  return (
    fillTo100(sizes, ofKnown(room), caps) ??
    fillTo100(sizes, ofKnown(spare), caps) ??
    fillTo100(sizes, spare, caps) ??
    fillTo100(sizes, open, uncapped) ??
    cs.map(() => equal)
  )
}

// ——— Storage helpers ———

/**
 * Build a storage key from autoSaveId and panel metadata so that a saved layout
 * for a 3-panel group is never applied to a 2-panel group.
 */
function storageKey(autoSaveId, panelIds) {
  return `vanillin:resizable:${autoSaveId}:${panelIds.join(",")}`
}

function readStorage(storage, key) {
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.v !== STORAGE_VERSION) return null
    if (!Array.isArray(parsed.sizes)) return null
    // Validate every entry is a finite number
    if (!parsed.sizes.every((s) => typeof s === "number" && isFinite(s)))
      return null
    return parsed.sizes
  } catch {
    return null
  }
}

function writeStorage(storage, key, sizes) {
  try {
    storage.setItem(key, JSON.stringify({ v: STORAGE_VERSION, sizes }))
  } catch {
    // Storage full or unavailable — silently degrade.
  }
}

// ——— ResizablePanelGroup ———

/**
 * Flex container that distributes space among child `ResizablePanel` elements
 * via proportional flex-grow. Handles between panels drive the resize.
 *
 * Panels register in their layout effects (children-first); the group's own
 * layout effect sorts by DOM position and lays out each new set of panels
 * before the browser paints.
 */
export function ResizablePanelGroup({
  direction = "horizontal",
  autoSaveId,
  storage: storageProp,
  onLayout,
  className,
  children,
  ref,
  ...props
}) {
  /** el → { id, defaultSize, minSize, maxSize, collapsible, collapsedSize } */
  const panelsRef = useRef(new Map())
  const groupRef = useRef(null)
  /** Percentage per panel in DOM order. */
  const sizesRef = useRef(null)
  const reportedRef = useRef(new Map())
  /** Panel elements in DOM order. */
  const orderRef = useRef([])
  const onLayoutRef = useRef(onLayout)
  onLayoutRef.current = onLayout
  /** panelId → last non-collapsed size (for Enter toggle). */
  const expandedRef = useRef({})
  const dir = useDirection()
  /** Bumped on every committed layout change; forces children to re-read. */
  const [version, setVersion] = useState(0)
  /** Storage key → { timer, sizes } of its debounced write. */
  const pendingSavesRef = useRef({})

  // Resolve storage lazily — never touch localStorage at module scope.
  const getStorage = useCallback(() => {
    try {
      return storageProp || window.localStorage
    } catch {
      return null
    }
  }, [storageProp])

  // Constraints array in DOM order.
  const getConstraints = useCallback(
    () => orderRef.current.map((el) => panelsRef.current.get(el) || {}),
    []
  )

  // Which panels does this handle separate? Returns the index of the primary
  // (preceding) panel.
  const getHandleIndex = useCallback((handleEl) => {
    if (!handleEl) return 0
    const order = orderRef.current
    let idx = 0
    for (let i = 0; i < order.length; i++) {
      // DOCUMENT_POSITION_PRECEDING (2): order[i] is before handleEl
      if (handleEl.compareDocumentPosition(order[i]) & 2) idx = i
    }
    return idx
  }, [])

  // Write flex-grow values directly to panel DOM elements (no React commit).
  const writeSizes = useCallback((sizes) => {
    const order = orderRef.current
    for (let i = 0; i < order.length; i++) {
      if (order[i] && sizes[i] != null) order[i].style.flexGrow = sizes[i]
    }
  }, [])

  // Persist layout to storage (debounced).
  const persistLayout = useCallback(
    (sizes) => {
      if (!autoSaveId) return
      const s = getStorage()
      if (!s) return
      const ids = orderRef.current.map(
        (el) => panelsRef.current.get(el)?.id
      )
      if (ids.some((id) => id == null)) return
      const key = storageKey(autoSaveId, ids)
      const pending = pendingSavesRef.current
      clearTimeout(pending[key]?.timer)
      const timer = setTimeout(() => {
        delete pending[key]
        writeStorage(s, key, sizes)
      }, SAVE_DEBOUNCE)
      pending[key] = { timer, sizes }
    },
    [autoSaveId, getStorage]
  )

  // Commit sizes to React state and fire callbacks.
  const commitSizes = useCallback(
    (sizes, { save = true } = {}) => {
      const reported = reportedRef.current
      const order = orderRef.current
      const cs = getConstraints()
      reportedRef.current = new Map(order.map((el, i) => [el, sizes[i]]))
      sizesRef.current = sizes
      writeSizes(sizes)
      setVersion((v) => v + 1)
      onLayoutRef.current?.(sizes)

      // Fire per-panel callbacks (onResize, onCollapse, onExpand) but not on mount.
      for (let i = 0; i < order.length; i++) {
        const info = cs[i]
        const prev = reported.get(order[i])
        const cur = sizes[i]
        if (prev == null || cur == null) continue

        // onResize: fire when size actually changed
        if (Math.abs(cur - prev) > 0.001) {
          info._onResize?.(cur)
        }

        // onCollapse / onExpand: fire on transition across the collapsed boundary
        const wasShut = isShut(prev, info)
        if (wasShut !== isShut(cur, info)) {
          if (wasShut) info._onExpand?.()
          else info._onCollapse?.()
        }
      }

      if (save) persistLayout(sizes)
    },
    [getConstraints, persistLayout, writeSizes]
  )

  // Keyboard / committed resize.
  const adjustLayout = useCallback(
    (handleIndex, rawDelta) => {
      const sizes = sizesRef.current
      if (!sizes) return
      const d = resolveDelta(handleIndex, rawDelta, sizes, getConstraints())
      if (Math.abs(d) < 0.01) return
      const next = [...sizes]
      next[handleIndex] += d
      next[handleIndex + 1] -= d
      commitSizes(next)
    },
    [getConstraints, commitSizes]
  )

  const resizePanel = useCallback(
    (el, target) => {
      const sizes = sizesRef.current
      const idx = orderRef.current.indexOf(el)
      if (!sizes || idx < 0) return
      const cs = getConstraints()
      const change = target - sizes[idx]
      let best
      for (const [handleIndex, neighbor, sign] of [
        [idx - 1, idx - 1, -1],
        [idx, idx + 1, 1],
      ]) {
        if (!cs[neighbor]) continue
        const delta = sign * change
        const miss = Math.abs(
          delta - resolveDelta(handleIndex, delta, sizes, cs)
        )
        const opens = isShut(sizes[neighbor], cs[neighbor])
        if (
          !best ||
          miss < best.miss - 0.01 ||
          (miss < best.miss + 0.01 && best.opens && !opens)
        )
          best = { handleIndex, delta, miss, opens }
      }
      if (best) adjustLayout(best.handleIndex, best.delta)
    },
    [getConstraints, adjustLayout]
  )

  // Imperative resize for pointer drag — writes to DOM, skips React commit.
  const adjustImperative = useCallback(
    (startSizes, handleIndex, rawDelta) => {
      const d = resolveDelta(handleIndex, rawDelta, startSizes, getConstraints())
      const next = [...startSizes]
      next[handleIndex] += d
      next[handleIndex + 1] -= d
      if (Math.abs(next[handleIndex] - sizesRef.current[handleIndex]) < 0.01)
        return
      writeSizes(next)
      sizesRef.current = next
      persistLayout(next)
    },
    [getConstraints, writeSizes, persistLayout]
  )

  // Programmatic setLayout: set all panel sizes at once.
  const setLayout = useCallback(
    (newSizes) => {
      if (!Array.isArray(newSizes)) return
      const order = orderRef.current
      if (newSizes.length !== order.length) return
      const cs = getConstraints()
      // Clamp each size individually
      const clamped = newSizes.map((s, i) => {
        const prev = sizesRef.current?.[i] ?? s
        return clampSize(s, cs[i], prev)
      })
      commitSizes(clamped)
    },
    [getConstraints, commitSizes]
  )

  const getLayout = useCallback(() => {
    return sizesRef.current ? [...sizesRef.current] : []
  }, [])

  // Expose imperative handle on group ref.
  useImperativeHandle(
    ref,
    () => ({
      setLayout,
      getLayout,
    }),
    [setLayout, getLayout]
  )

  const registerPanel = useCallback((el, info) => {
    const existing = panelsRef.current.get(el)
    if (existing) Object.assign(existing, info)
    else panelsRef.current.set(el, { ...info })
    return () => panelsRef.current.delete(el)
  }, [])

  const syncPanels = useCallback(() => setVersion((v) => v + 1), [])

  // Runs after children's layout effects (React fires children-first).
  useLayoutEffect(() => {
    if (panelsRef.current.size === 0) return
    const prevOrder = orderRef.current
    const prevSizes = sizesRef.current
    const order = [...panelsRef.current.keys()].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    )
    if (
      order.length === prevOrder.length &&
      order.every((el, i) => el === prevOrder[i])
    )
      return
    orderRef.current = order
    const cs = getConstraints()
    const known = order.map((el) => prevSizes?.[prevOrder.indexOf(el)])

    const storage = autoSaveId ? getStorage() : null
    const key = storageKey(autoSaveId, cs.map((c) => c.id))
    const saved =
      pendingSavesRef.current[key]?.sizes ??
      (storage && readStorage(storage, key))
    const sizes = fitLayout(saved?.length === order.length ? saved : known, cs)

    commitSizes(sizes, { save: false })
  })

  // Clean up debounce timers on unmount.
  useEffect(
    () => () =>
      Object.values(pendingSavesRef.current).forEach(({ timer }) =>
        clearTimeout(timer)
      ),
    []
  )

  const ctx = useMemo(
    () => ({
      direction,
      dir,
      groupRef,
      sizesRef,
      orderRef,
      panelsRef,
      expandedRef,
      registerPanel,
      syncPanels,
      getHandleIndex,
      getConstraints,
      adjustLayout,
      adjustImperative,
      resizePanel,
      commitSizes,
      version,
    }),
    [
      direction,
      dir,
      registerPanel,
      syncPanels,
      getHandleIndex,
      getConstraints,
      adjustLayout,
      adjustImperative,
      resizePanel,
      commitSizes,
      version,
    ]
  )

  return (
    <GroupContext.Provider value={ctx}>
      <div
        ref={groupRef}
        data-panel-group=""
        data-direction={direction}
        className={cn("resizable-group", className)}
        {...props}
      >
        {children}
      </div>
    </GroupContext.Provider>
  )
}

// ——— ResizablePanel ———

export function ResizablePanel({
  as: Comp = "div",
  defaultSize,
  minSize,
  maxSize,
  collapsible,
  collapsedSize = 0,
  id: idProp,
  onResize,
  onCollapse,
  onExpand,
  className,
  children,
  style,
  ref,
  ...props
}) {
  const autoId = useId()
  const id = idProp || autoId
  const elRef = useRef(null)
  const ctx = useContext(GroupContext)
  // Keep callback refs stable across renders so the registered info stays current.
  const onResizeRef = useRef(onResize)
  const onCollapseRef = useRef(onCollapse)
  const onExpandRef = useRef(onExpand)
  onResizeRef.current = onResize
  onCollapseRef.current = onCollapse
  onExpandRef.current = onExpand

  useLayoutEffect(() => {
    if (!elRef.current || !ctx) return
    return ctx.registerPanel(elRef.current, {
      id,
      defaultSize,
      minSize,
      maxSize,
      collapsible,
      collapsedSize,
      // Wrap callbacks so the group can fire them without stale closures.
      _onResize: (size) => onResizeRef.current?.(size),
      _onCollapse: () => onCollapseRef.current?.(),
      _onExpand: () => onExpandRef.current?.(),
    })
  }, [ctx, id, defaultSize, minSize, maxSize, collapsible, collapsedSize])

  const syncPanels = ctx?.syncPanels
  useLayoutEffect(() => {
    syncPanels?.()
    return syncPanels
  }, [syncPanels])

  // Read current size — recalculated on every committed layout change.
  let size
  let panelIndex = -1
  if (ctx?.sizesRef.current && elRef.current) {
    panelIndex = ctx.orderRef.current.indexOf(elRef.current)
    if (panelIndex >= 0) size = ctx.sizesRef.current[panelIndex]
  }
  void ctx?.version // subscribe to layout commits

  const isCollapsed =
    size != null && isShut(size, { collapsible, collapsedSize })

  // Imperative handle for panel.
  useImperativeHandle(
    ref,
    () => ({
      collapse: () => {
        if (!ctx || !collapsible) return
        const idx = ctx.orderRef.current.indexOf(elRef.current)
        if (idx < 0) return
        const sizes = ctx.sizesRef.current
        if (!sizes) return
        const cur = sizes[idx]
        const col = collapsedSize ?? 0
        if (Math.abs(cur - col) < 0.01) return // already collapsed
        // Save expanded size for restore.
        const info = ctx.panelsRef.current.get(elRef.current)
        if (info) ctx.expandedRef.current[info.id] = cur
        ctx.resizePanel(elRef.current, col)
      },
      expand: () => {
        if (!ctx || !collapsible) return
        const idx = ctx.orderRef.current.indexOf(elRef.current)
        if (idx < 0) return
        const sizes = ctx.sizesRef.current
        if (!sizes) return
        if (!isShut(sizes[idx], { collapsible, collapsedSize })) return // already expanded
        const info = ctx.panelsRef.current.get(elRef.current)
        const target =
          (info && ctx.expandedRef.current[info.id]) ?? minSize ?? STEP
        ctx.resizePanel(elRef.current, target)
      },
      resize: (pct) => ctx?.resizePanel(elRef.current, pct),
      getSize: () => {
        if (!ctx) return 0
        const idx = ctx.orderRef.current.indexOf(elRef.current)
        if (idx < 0 || !ctx.sizesRef.current) return 0
        return ctx.sizesRef.current[idx]
      },
      isCollapsed: () => {
        if (!ctx || !collapsible) return false
        const idx = ctx.orderRef.current.indexOf(elRef.current)
        if (idx < 0 || !ctx.sizesRef.current) return false
        return isShut(ctx.sizesRef.current[idx], { collapsible, collapsedSize })
      },
    }),
    [ctx, collapsible, collapsedSize, minSize]
  )

  return (
    <Comp
      ref={elRef}
      id={id}
      data-panel=""
      data-panel-id={id}
      data-state={
        collapsible ? (isCollapsed ? "collapsed" : "expanded") : undefined
      }
      className={cn("resizable-panel", className)}
      style={{
        flexGrow: size ?? defaultSize ?? 1,
        flexShrink: 1,
        flexBasis: 0,
        overflow: "hidden",
        ...style,
      }}
      {...props}
    >
      {children}
    </Comp>
  )
}

// ——— ResizableHandle ———

const DEFAULT_HIT_MARGINS = { coarse: 15, fine: 5 }

export function ResizableHandle({
  withHandle,
  disabled,
  hitAreaMargins: hitAreaMarginsProp,
  className,
  children,
  ...props
}) {
  const elRef = useRef(null)
  const refs = useComposedRefs(elRef, props.ref)
  const ctx = useContext(GroupContext)
  const [dragState, setDragState] = useState("inactive")
  const [focused, setFocused] = useState(false)
  const dragRef = useRef(null)

  // Resolve hit area margins with defaults.
  const margins = useMemo(
    () => ({ ...DEFAULT_HIT_MARGINS, ...hitAreaMarginsProp }),
    [hitAreaMarginsProp]
  )

  // Track pointer type for hit area margin selection.
  const [isCoarse, setIsCoarse] = useState(false)

  useEffect(() => {
    const mql = window.matchMedia?.("(pointer: coarse)")
    if (!mql) return
    setIsCoarse(mql.matches)
    const handler = (e) => setIsCoarse(e.matches)
    mql.addEventListener("change", handler)
    return () => mql.removeEventListener("change", handler)
  }, [])

  const hitMargin = isCoarse ? margins.coarse : margins.fine

  void ctx?.version // re-derive ARIA on layout commits

  // ARIA values: compute from current sizes + constraints.
  let handleIdx = 0
  let ariaValueNow, ariaValueMin, ariaValueMax, primaryPanelId
  if (ctx && elRef.current && ctx.sizesRef.current) {
    handleIdx = ctx.getHandleIndex(elRef.current)
    const sizes = ctx.sizesRef.current
    const cs = ctx.getConstraints()
    if (sizes[handleIdx] != null && cs[handleIdx + 1]) {
      ariaValueNow = Math.round(sizes[handleIdx])
      const dMin = resolveDelta(handleIdx, -100, sizes, cs)
      ariaValueMin = Math.round(sizes[handleIdx] + dMin)
      const dMax = resolveDelta(handleIdx, 100, sizes, cs)
      ariaValueMax = Math.round(sizes[handleIdx] + dMax)
      primaryPanelId = cs[handleIdx]?.id
    }
  }

  // Separator orientation is the *opposite* of the group direction.
  const ariaOrientation =
    ctx?.direction === "horizontal" ? "vertical" : "horizontal"

  let separatorState = "inactive"
  if (disabled) separatorState = "disabled"
  else if (dragState === "active") separatorState = "active"
  else if (focused) separatorState = "focus"
  else if (dragState === "hover") separatorState = "hover"

  // ——— Pointer drag ———

  const startDrag = useCallback(
    (event) => {
      const vert = ctx.direction === "vertical"
      const groupEl = ctx.groupRef.current
      const groupDim = vert ? groupEl.offsetHeight : groupEl.offsetWidth

      // Subtract handle sizes so the percentage maps to the distributable space.
      let handleTotal = 0
      for (const h of groupEl.querySelectorAll(":scope > .resizable-handle")) {
        handleTotal += vert ? h.offsetHeight : h.offsetWidth
      }

      dragRef.current = {
        startPos: vert ? event.clientY : event.clientX,
        distributable: groupDim - handleTotal,
        handleIndex: ctx.getHandleIndex(elRef.current),
        startSizes: [...ctx.sizesRef.current],
        order: ctx.orderRef.current,
      }
    },
    [ctx]
  )

  const onPointerDown = useCallback(
    (event) => {
      if (event.button !== 0 || disabled || !ctx) return
      const el = elRef.current
      if (!el) return
      el.setPointerCapture(event.pointerId)
      startDrag(event)

      setDragState("active")
      document.body.style.cursor =
        ctx.direction === "vertical" ? "row-resize" : "col-resize"
      document.body.style.userSelect = "none"
    },
    [ctx, disabled, startDrag]
  )

  const onPointerMove = useCallback(
    (event) => {
      const drag = dragRef.current
      if (!drag || !ctx) return
      event.preventDefault()
      if (drag.order !== ctx.orderRef.current) {
        startDrag(event)
        return
      }

      const vert = ctx.direction === "vertical"
      const px = (vert ? event.clientY : event.clientX) - drag.startPos
      const rtl = !vert && ctx.dir === "rtl" ? -1 : 1
      const pct = (px / drag.distributable) * 100 * rtl

      ctx.adjustImperative(drag.startSizes, drag.handleIndex, pct)
    },
    [ctx, startDrag]
  )

  const endDrag = useCallback(
    (event) => {
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null

      const el = elRef.current
      if (event && el?.hasPointerCapture(event.pointerId))
        el.releasePointerCapture(event.pointerId)

      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      setDragState("inactive")

      if (
        drag.order === ctx.orderRef.current &&
        drag.order.every((el) => ctx.panelsRef.current.has(el))
      )
        ctx.commitSizes([...ctx.sizesRef.current], { save: false })
    },
    [ctx]
  )

  const endDragRef = useRef(endDrag)
  endDragRef.current = endDrag
  useEffect(() => () => endDragRef.current(), [])

  // ——— Keyboard ———

  const onKeyDown = useCallback(
    (event) => {
      if (disabled || !ctx) return
      const idx = ctx.getHandleIndex(elRef.current)
      const step = ctx.dir === "rtl" ? -STEP : STEP

      switch (event.key) {
        case "ArrowLeft":
          if (ctx.direction === "horizontal") {
            event.preventDefault()
            ctx.adjustLayout(idx, -step)
          }
          break
        case "ArrowRight":
          if (ctx.direction === "horizontal") {
            event.preventDefault()
            ctx.adjustLayout(idx, step)
          }
          break
        case "ArrowUp":
          if (ctx.direction === "vertical") {
            event.preventDefault()
            ctx.adjustLayout(idx, -STEP)
          }
          break
        case "ArrowDown":
          if (ctx.direction === "vertical") {
            event.preventDefault()
            ctx.adjustLayout(idx, STEP)
          }
          break
        case "Home":
          event.preventDefault()
          ctx.adjustLayout(idx, -100)
          break
        case "End":
          event.preventDefault()
          ctx.adjustLayout(idx, 100)
          break
        case "Enter": {
          event.preventDefault()
          const sizes = ctx.sizesRef.current
          if (!sizes) break
          const cs = ctx.getConstraints()
          const c = cs[idx]
          if (!c?.collapsible) break
          const cur = sizes[idx]
          const col = c.collapsedSize ?? 0
          let target
          if (Math.abs(cur - col) < 0.01) {
            target = ctx.expandedRef.current[c.id] ?? c.minSize ?? STEP
          } else {
            ctx.expandedRef.current[c.id] = cur
            target = col
          }
          ctx.adjustLayout(idx, target - cur)
          break
        }
        case "F6": {
          // F6 / Shift+F6: cycle focus between separators within this group.
          const groupEl = ctx.groupRef.current
          if (!groupEl) break
          event.preventDefault()
          const separators = [
            ...groupEl.querySelectorAll(":scope > .resizable-handle"),
          ].filter((h) => h.getAttribute("aria-disabled") == null)
          if (separators.length === 0) break
          const currentIdx = separators.indexOf(elRef.current)
          let nextIdx
          if (event.shiftKey) {
            nextIdx =
              currentIdx <= 0 ? separators.length - 1 : currentIdx - 1
          } else {
            nextIdx =
              currentIdx >= separators.length - 1 ? 0 : currentIdx + 1
          }
          separators[nextIdx]?.focus()
          break
        }
        default:
          return // don't stop propagation for unhandled keys
      }
    },
    [ctx, disabled]
  )

  // Build CSS custom properties for the hit area overlay.
  const hitStyle = useMemo(() => {
    if (hitMargin <= 0) return undefined
    return { "--hit-margin": `${hitMargin}px` }
  }, [hitMargin])

  return (
    <div
      role="separator"
      aria-orientation={ariaOrientation}
      aria-valuenow={ariaValueNow}
      aria-valuemin={ariaValueMin}
      aria-valuemax={ariaValueMax}
      aria-controls={primaryPanelId}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? undefined : 0}
      data-separator={separatorState}
      data-hit-area={hitMargin > 0 ? "" : undefined}
      className={cn("resizable-handle", className)}
      style={hitStyle}
      {...props}
      ref={refs}
      onPointerDown={composeHandlers(props.onPointerDown, onPointerDown)}
      onPointerMove={composeHandlers(props.onPointerMove, onPointerMove)}
      onPointerUp={composeHandlers(props.onPointerUp, endDrag, { always: true })}
      onPointerCancel={composeHandlers(props.onPointerCancel, endDrag, { always: true })}
      onPointerEnter={composeHandlers(props.onPointerEnter, () => {
        if (!dragRef.current) setDragState("hover")
      })}
      onPointerLeave={composeHandlers(props.onPointerLeave, () => {
        if (!dragRef.current) setDragState("inactive")
      })}
      onFocus={composeHandlers(props.onFocus, () => setFocused(true))}
      onBlur={composeHandlers(props.onBlur, () => setFocused(false))}
      onKeyDown={composeHandlers(props.onKeyDown, onKeyDown)}
    >
      {withHandle && (
        <div className="resizable-handle-icon" aria-hidden="true">
          <GripIcon />
        </div>
      )}
      {children}
    </div>
  )
}

function GripIcon() {
  return (
    <svg
      width="8"
      height="14"
      viewBox="0 0 8 14"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="2" cy="2" r="1" />
      <circle cx="6" cy="2" r="1" />
      <circle cx="2" cy="7" r="1" />
      <circle cx="6" cy="7" r="1" />
      <circle cx="2" cy="12" r="1" />
      <circle cx="6" cy="12" r="1" />
    </svg>
  )
}

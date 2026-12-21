import { Children, cloneElement, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { useDirection } from "../../lib/direction.jsx"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const CarouselContext = createContext(null)
function useCarousel() { return useContext(CarouselContext) }

/** Minimum pointer-drag distance (px) to count as a swipe. */
const DRAG_THRESHOLD = 50
const STEP_GOAL_IDLE_MS = 1000

/* -------------------------------------------------------------------------- */
/*  Carousel (root)                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Scroll-snap carousel with pointer swipe and keyboard nav.
 *
 * API surface mirrors embla: `opts`, `setApi`, `plugins`.
 * `opts.align`: "start" | "center" | "end" — sets scroll-snap-align on slides.
 * `opts.loop`: wrap around at both ends via clone-and-recentre.
 * `plugins`: array of `{ name, init(api, opts), destroy() }` objects.
 * The api object exposes: scrollPrev, scrollNext, canScrollPrev,
 * canScrollNext, selectedScrollSnap, scrollSnapList, on, off.
 * Smooth-scroll timing is native (not routed through --motion-* tokens).
 */
export function Carousel({
  orientation = "horizontal",
  opts = {},
  setApi,
  plugins,
  className,
  children,
  ...props
}) {
  const direction = useDirection()
  const rootRef = useRef(null)
  const refs = useComposedRefs(rootRef, props.ref)
  const contentRef = useRef(null)
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const listenersRef = useRef(new Map())
  const stepGoalRef = useRef(null)
  const vertical = orientation === "vertical"
  const align = opts.align || "start"
  const loop = !!opts.loop

  const emit = useCallback((event) => {
    const cbs = listenersRef.current.get(event)
    if (cbs) for (const fn of cbs) fn()
  }, [])

  /** Direct children with the `.carousel-item` class. */
  const getItems = useCallback(() => {
    const el = contentRef.current
    return el ? Array.from(el.querySelectorAll(":scope > .carousel-item")) : []
  }, [])

  /** Measure distance between an item rect and the container rect at the given alignment. */
  const alignDist = useCallback(
    (cr, ir) => {
      if (vertical) {
        if (align === "center") return Math.abs((ir.top + ir.height / 2) - (cr.top + cr.height / 2))
        if (align === "end") return Math.abs(ir.bottom - cr.bottom)
        return Math.abs(ir.top - cr.top)
      }
      if (direction === "rtl") {
        if (align === "center") return Math.abs((ir.left + ir.width / 2) - (cr.left + cr.width / 2))
        if (align === "end") return Math.abs(ir.left - cr.left)
        return Math.abs(ir.right - cr.right) // start in RTL = right edge
      }
      if (align === "center") return Math.abs((ir.left + ir.width / 2) - (cr.left + cr.width / 2))
      if (align === "end") return Math.abs(ir.right - cr.right)
      return Math.abs(ir.left - cr.left)
    },
    [align, direction, vertical]
  )

  /** Item, clones included, whose snap edge is closest to the container's snap edge. */
  const nearestItem = useCallback(() => {
    const cr = contentRef.current?.getBoundingClientRect()
    let best = null
    let bestDist = Infinity
    for (const item of getItems()) {
      const dist = alignDist(cr, item.getBoundingClientRect())
      if (dist < bestDist) { bestDist = dist; best = item }
    }
    return best
  }, [alignDist, getItems])

  /** Index of the item closest to the snap edge; a clone gives the index of its source. */
  const snapIndex = useCallback(() => {
    const item = nearestItem()
    if (!item) return 0
    return item.hasAttribute("data-carousel-clone")
      ? Number(item.dataset.cloneIndex)
      : getItems().indexOf(item)
  }, [getItems, nearestItem])

  /** Update boundary flags + selected index from the current scroll position. */
  const syncState = useCallback(() => {
    const el = contentRef.current
    if (!el) return

    let prev, next
    if (loop) {
      prev = next = getItems().length > 0
    } else {
      const max = vertical
        ? el.scrollHeight - el.clientHeight
        : el.scrollWidth - el.clientWidth
      if (vertical) {
        prev = el.scrollTop > 1
        next = el.scrollTop < max - 1
      } else if (direction === "rtl") {
        prev = el.scrollLeft < -1
        next = el.scrollLeft > -(max - 1)
      } else {
        prev = el.scrollLeft > 1
        next = el.scrollLeft < max - 1
      }
    }

    setCanScrollPrev((p) => (p === prev ? p : prev))
    setCanScrollNext((p) => (p === next ? p : next))

    setSelectedIndex(snapIndex())
  }, [direction, getItems, loop, snapIndex, vertical])

  const announcedRef = useRef(selectedIndex)
  useEffect(() => {
    if (announcedRef.current === selectedIndex) return
    announcedRef.current = selectedIndex
    emit("select")
  }, [emit, selectedIndex])

  /** Compute the scroll offset delta to align a given element to the current snap alignment. */
  const alignOffset = useCallback(
    (el, item) => {
      const cr = el.getBoundingClientRect()
      const ir = item.getBoundingClientRect()
      if (vertical) {
        if (align === "center") return (ir.top + ir.height / 2) - (cr.top + cr.height / 2)
        if (align === "end") return ir.bottom - cr.bottom
        return ir.top - cr.top
      }
      if (direction === "rtl") {
        if (align === "center") return (ir.left + ir.width / 2) - (cr.left + cr.width / 2)
        if (align === "end") return ir.left - cr.left
        return ir.right - cr.right
      }
      if (align === "center") return (ir.left + ir.width / 2) - (cr.left + cr.width / 2)
      if (align === "end") return ir.right - cr.right
      return ir.left - cr.left
    },
    [align, direction, vertical]
  )

  const liveStepGoal = useCallback(() => {
    const goal = stepGoalRef.current
    if (!goal || performance.now() - goal.seen > STEP_GOAL_IDLE_MS) return null
    return getItems().includes(goal.item) ? goal : null
  }, [getItems])

  /** Programmatic scroll to align `index` with the container's snap edge. */
  const scrollToItem = useCallback(
    (index) => {
      const el = contentRef.current
      const items = getItems()
      if (!el || !items.length) return
      const from = vertical ? el.scrollTop : el.scrollLeft
      const max = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth
      const [lo, hi] = !vertical && direction === "rtl" ? [-max, 0] : [0, max]
      let item = items[Math.min(items.length - 1, Math.max(0, index))]
      const wanted = from + alignOffset(el, item)
      const to = Math.min(hi, Math.max(lo, wanted))
      if (to !== wanted) {
        let nearest = Infinity
        for (const other of items) {
          const dist = Math.abs(from + alignOffset(el, other) - to)
          if (dist < nearest) { nearest = dist; item = other }
        }
      }
      const past = item.hasAttribute("data-carousel-clone") ? index - items.indexOf(item) : 0
      const goal = liveStepGoal()
      const underway = goal && Math.abs(goal.to - to) < 1
      stepGoalRef.current = past || Math.abs(to - from) >= 1
        ? { item, past, to, seen: performance.now() }
        : null
      if (!underway) el.scrollTo({ [vertical ? "top" : "left"]: to, behavior: "smooth" })
    },
    [alignOffset, direction, getItems, liveStepGoal, vertical]
  )

  /** Step `by` slides from where an unfinished step is heading, else from the nearest slide. */
  const step = useCallback(
    (by) => {
      const items = getItems()
      const goal = liveStepGoal()
      const index = goal ? items.indexOf(goal.item) + goal.past : items.indexOf(nearestItem())
      scrollToItem(index + by)
    },
    [getItems, liveStepGoal, nearestItem, scrollToItem]
  )

  const scrollPrev = useCallback(() => step(-1), [step])
  const scrollNext = useCallback(() => step(1), [step])

  /* ---- stable embla-compatible API ---- */

  const stateRef = useRef({})
  stateRef.current = { canScrollPrev, canScrollNext, selectedIndex }
  const fnRef = useRef({})
  fnRef.current = { scrollPrev, scrollNext, getItems }

  const apiRef = useRef(null)
  if (!apiRef.current) {
    apiRef.current = Object.freeze({
      scrollPrev() { fnRef.current.scrollPrev() },
      scrollNext() { fnRef.current.scrollNext() },
      canScrollPrev() { return stateRef.current.canScrollPrev },
      canScrollNext() { return stateRef.current.canScrollNext },
      selectedScrollSnap() { return stateRef.current.selectedIndex },
      scrollSnapList() { return fnRef.current.getItems().map((_, i) => i) },
      rootNode() { return rootRef.current },
      on(event, cb) {
        if (!listenersRef.current.has(event)) listenersRef.current.set(event, new Set())
        listenersRef.current.get(event).add(cb)
      },
      off(event, cb) { listenersRef.current.get(event)?.delete(cb) },
    })
  }

  useEffect(() => { setApi?.(apiRef.current) }, [setApi])

  /* ---- plugins ---- */

  useEffect(() => {
    if (!plugins?.length) return
    const api = apiRef.current
    // Init once on mount; destroy on unmount or when `plugins` identity changes.
    // `opts` is intentionally excluded — it is a new object literal on each
    // render, and re-initing would reset plugin state (e.g. pause flags).
    const active = plugins.map((p) => { p.init(api); return p })
    return () => { for (const p of active) p.destroy() }
  }, [plugins])

  /* ---- keyboard ---- */

  const onKeyDown = useCallback(
    (e) => {
      let action
      if (vertical) {
        if (e.key === "ArrowUp") action = "prev"
        else if (e.key === "ArrowDown") action = "next"
      } else {
        if (e.key === "ArrowLeft") action = direction === "rtl" ? "next" : "prev"
        else if (e.key === "ArrowRight") action = direction === "rtl" ? "prev" : "next"
      }
      const pressesNav = e.key === "Enter" && e.target.closest(".carousel-nav")
      if (e.repeat && liveStepGoal()?.past && (action || pressesNav)) {
        e.preventDefault()
        return
      }
      if (action) {
        e.preventDefault()
        action === "prev" ? scrollPrev() : scrollNext()
      }
    },
    [direction, liveStepGoal, scrollPrev, scrollNext, vertical]
  )

  /* ---- context ---- */

  const ctx = useMemo(
    () => ({
      orientation, vertical, direction, contentRef,
      canScrollPrev, canScrollNext, scrollPrev, scrollNext,
      syncState, getItems, nearestItem, snapIndex, scrollToItem, step,
      stepGoalRef, liveStepGoal, loop,
    }),
    [orientation, vertical, direction, canScrollPrev, canScrollNext,
     scrollPrev, scrollNext, syncState, getItems, nearestItem, snapIndex,
     scrollToItem, step, liveStepGoal, loop]
  )

  return (
    <CarouselContext.Provider value={ctx}>
      <div
        role="region"
        aria-roledescription="carousel"
        tabIndex={0}
        data-orientation={orientation}
        data-align={align !== "start" ? align : undefined}
        data-loop={loop || undefined}
        className={cn("carousel", className)}
        {...props}
        ref={refs}
        onKeyDown={composeHandlers(props.onKeyDown, onKeyDown)}
      >
        {children}
      </div>
    </CarouselContext.Provider>
  )
}

/* -------------------------------------------------------------------------- */
/*  Clone-count measurement for loop                                          */
/* -------------------------------------------------------------------------- */

/**
 * Compute how many leading and trailing clones are needed to fill one
 * viewport on each side, using measured cumulative widths (not a ratio)
 * so heterogeneous item sizes are handled correctly.
 *
 * Leading clones = copies of the last K real items (shown when scrolling
 * backward past the start). Trailing = copies of the first M real items
 * (shown when scrolling forward past the end).
 *
 * Returns { lead, trail } in [0, N].  Falls back to N (clone-all)
 * when the viewport cannot be measured (e.g. display:none container).
 */
function computeCloneCounts(el, vertical) {
  const reals = el.querySelectorAll(
    ":scope > .carousel-item:not([data-carousel-clone])"
  )
  const N = reals.length
  if (!N) return { lead: 0, trail: 0 }

  const viewport = vertical ? el.clientHeight : el.clientWidth
  if (viewport <= 0) return { lead: N, trail: N } // unmeasurable → clone all

  const style = getComputedStyle(el)
  const gap =
    parseFloat(vertical ? style.rowGap : style.columnGap) || 0

  // Trailing: walk forward from item 0
  let trail = 0
  let acc = 0
  for (let i = 0; i < N; i++) {
    if (trail > 0) acc += gap
    acc += vertical ? reals[i].offsetHeight : reals[i].offsetWidth
    trail++
    if (acc > viewport) break
  }
  trail = Math.min(trail + 1, N) // +1 safety margin, cap at N

  // Leading: walk backward from item N-1
  let lead = 0
  acc = 0
  for (let i = N - 1; i >= 0; i--) {
    if (lead > 0) acc += gap
    acc += vertical ? reals[i].offsetHeight : reals[i].offsetWidth
    lead++
    if (acc > viewport) break
  }
  lead = Math.min(lead + 1, N)

  return { lead: Math.max(lead, 1), trail: Math.max(trail, 1) }
}

/* -------------------------------------------------------------------------- */
/*  CarouselContent (scroll container)                                        */
/* -------------------------------------------------------------------------- */

export function CarouselContent({ className, children, ...props }) {
  const {
    vertical, direction, contentRef, syncState, nearestItem, snapIndex,
    scrollToItem, step, stepGoalRef, liveStepGoal, getItems, loop,
  } = useCarousel()
  const refs = useComposedRefs(contentRef, props.ref)
  const dragRef = useRef(null)
  const recentringRef = useRef(false)
  const ownJumpRef = useRef(false)

  /*
   * Clone counts for loop mode.  Initialised to 1 (floor); a layout
   * effect measures real item widths and raises this to exactly enough
   * to cover one viewport + 1 per side.
   */
  const [cloneCounts, setCloneCounts] = useState({ lead: 1, trail: 1 })
  const initializedRef = useRef(false)
  const lastSnapRef = useRef(0)
  const childCount = Children.count(children)

  /** Runs `move`; when it scrolled the track, the next scrollend is its own and ends no step goal. */
  const jump = useCallback((move) => {
    const el = contentRef.current
    if (!el) return
    const at = () => (vertical ? el.scrollTop : el.scrollLeft)
    const from = at()
    move()
    if (at() !== from) ownJumpRef.current = true
  }, [contentRef, vertical])

  /* scroll + resize sync */
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    el.addEventListener("scroll", syncState, { passive: true })
    const ro = new ResizeObserver(syncState)
    ro.observe(el)
    syncState()
    return () => { el.removeEventListener("scroll", syncState); ro.disconnect() }
  }, [contentRef, syncState, childCount])

  /* a step goal ends where its scroll lands, or when another scroll takes over */
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const isAt = (goal) => Math.abs((vertical ? el.scrollTop : el.scrollLeft) - goal.to) < 1
    const onScroll = () => {
      const goal = stepGoalRef.current
      if (!goal) return
      goal.seen = performance.now()
      if (!goal.past && isAt(goal)) stepGoalRef.current = null
    }
    const onScrollEnd = () => {
      const goal = stepGoalRef.current
      const landedOwing = goal?.past && nearestItem() === goal.item
      if (!ownJumpRef.current && !landedOwing) stepGoalRef.current = null
      ownJumpRef.current = false
    }
    const drop = () => { stepGoalRef.current = null }
    el.addEventListener("scroll", onScroll, { passive: true })
    el.addEventListener("scrollend", onScrollEnd)
    el.addEventListener("wheel", drop, { passive: true })
    el.addEventListener("touchstart", drop, { passive: true })
    return () => {
      el.removeEventListener("scroll", onScroll)
      el.removeEventListener("scrollend", onScrollEnd)
      el.removeEventListener("wheel", drop)
      el.removeEventListener("touchstart", drop)
    }
  }, [contentRef, nearestItem, stepGoalRef, vertical])

  /* ---- loop: measure clone counts, recompute on resize / item change ---- */
  useLayoutEffect(() => {
    if (!loop) {
      initializedRef.current = false
      return
    }
    const el = contentRef.current
    if (!el) return

    const measure = () => {
      if (initializedRef.current) lastSnapRef.current = snapIndex()
      const computed = computeCloneCounts(el, vertical)
      setCloneCounts((prev) => {
        if (prev.lead === computed.lead && prev.trail === computed.trail) return prev
        return computed
      })
    }

    measure()

    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [contentRef, loop, vertical, childCount, snapIndex])

  /* ---- loop: position scroll after clone counts settle ---- */
  useLayoutEffect(() => {
    if (!loop) return
    const el = contentRef.current
    if (!el) return
    const reals = el.querySelectorAll(
      ":scope > .carousel-item:not([data-carousel-clone])"
    )
    if (!reals.length) return

    const idx = initializedRef.current ? lastSnapRef.current : 0
    const target = reals[idx] || reals[0]

    stepGoalRef.current = null
    el.style.scrollSnapType = "none"
    jump(() => {
      if (vertical) el.scrollTop = target.offsetTop
      else el.scrollLeft = target.offsetLeft
    })
    requestAnimationFrame(() => {
      el.style.scrollSnapType = ""
      initializedRef.current = true
      syncState()
    })
  }, [contentRef, jump, loop, stepGoalRef, vertical, cloneCounts, syncState])

  /* ---- loop: recentre when scroll settles on a clone ---- */
  useLayoutEffect(() => {
    if (!loop) return
    const el = contentRef.current
    if (!el) return

    const recentre = () => {
      if (recentringRef.current) return
      const closest = nearestItem()
      if (!closest || !closest.hasAttribute("data-carousel-clone")) return

      const idx = Number(closest.dataset.cloneIndex)
      const realItems = el.querySelectorAll(
        ":scope > .carousel-item:not([data-carousel-clone])"
      )
      const realItem = realItems[idx]
      if (!realItem) return

      recentringRef.current = true
      const goal = liveStepGoal()
      if (goal) {
        const items = getItems()
        const owed = items.indexOf(goal.item) + goal.past - items.indexOf(closest)
        stepGoalRef.current = { ...goal, item: realItem, past: owed, to: NaN }
      }
      const cir = closest.getBoundingClientRect()
      const rir = realItem.getBoundingClientRect()
      el.style.scrollSnapType = "none"
      jump(() => {
        if (vertical) el.scrollTop += rir.top - cir.top
        else el.scrollLeft += rir.left - cir.left
      })
      requestAnimationFrame(() => {
        el.style.scrollSnapType = ""
        recentringRef.current = false
        syncState()
        const owing = liveStepGoal()
        if (owing) {
          owing.to = NaN
          step(0)
        }
      })
    }

    let settleTimer
    const onScrollSettle = () => { recentre() }
    const onScrollFallback = () => {
      clearTimeout(settleTimer)
      settleTimer = setTimeout(recentre, 120)
    }

    const supportsScrollEnd = "onscrollend" in el
    if (supportsScrollEnd) {
      el.addEventListener("scrollend", onScrollSettle)
    }
    el.addEventListener("scroll", onScrollFallback, { passive: true })

    return () => {
      clearTimeout(settleTimer)
      if (supportsScrollEnd) el.removeEventListener("scrollend", onScrollSettle)
      el.removeEventListener("scroll", onScrollFallback)
    }
  }, [contentRef, getItems, jump, liveStepGoal, loop, nearestItem, step, stepGoalRef, syncState, vertical])

  /* ---- pointer swipe (mouse only; touch uses native scroll) ---- */
  /* Capture is deferred to pointermove so clicks on interactive children
   * (buttons, links) fire normally — only a real drag activates capture. */

  const onPointerDown = useCallback(
    (e) => {
      if (e.pointerType === "touch" || e.button !== 0) return
      const el = contentRef.current
      if (!el) return
      cancelAnimationFrame(dragRef.current?.frame)
      dragRef.current = {
        x: e.clientX, y: e.clientY,
        scroll: vertical ? el.scrollTop : el.scrollLeft,
        startIndex: getItems().indexOf(nearestItem()),
        pointerId: e.pointerId,
        active: false,
      }
    },
    [contentRef, getItems, nearestItem, vertical]
  )

  const onPointerMove = useCallback(
    (e) => {
      const d = dragRef.current
      if (!d) return
      const el = contentRef.current
      if (e.buttons === 0) {
        // The pointerup went missing: end the drag here, or the track rests
        // wherever it was dragged to, with snapping still off.
        cancelAnimationFrame(d.frame)
        dragRef.current = null
        if (d.active && el) {
          delete el.dataset.dragging
          stepGoalRef.current = null
          jump(() => { el.style.scrollSnapType = "" })
          if (el.hasPointerCapture(d.pointerId)) el.releasePointerCapture(d.pointerId)
          scrollToItem(d.startIndex)
        }
        return
      }
      if (!el) return

      const delta = vertical ? e.clientY - d.y : e.clientX - d.x

      if (!d.active) {
        if (Math.abs(delta) < 5) return
        d.active = true
        stepGoalRef.current = null
        el.setPointerCapture(d.pointerId)
        el.style.scrollSnapType = "none"
        el.dataset.dragging = ""
      }

      // One scroll write per frame, never inside the pointermove: Linux WebKit
      // stops delivering pointer events, pointerup included, from the second
      // drag on when the handler itself scrolls an unsnapped track.
      d.to = d.scroll - delta
      if (!d.frame) {
        d.frame = requestAnimationFrame(() => {
          d.frame = 0
          stepGoalRef.current = null
          jump(() => {
            if (vertical) el.scrollTop = d.to
            else el.scrollLeft = d.to
          })
        })
      }
    },
    [contentRef, jump, scrollToItem, stepGoalRef, vertical]
  )

  const onPointerUp = useCallback(
    (e) => {
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      cancelAnimationFrame(drag.frame)
      const el = contentRef.current
      if (!el) return

      if (!drag.active) return // plain click — let it through

      delete el.dataset.dragging
      stepGoalRef.current = null
      jump(() => { el.style.scrollSnapType = "" })
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)

      const delta = vertical ? e.clientY - drag.y : e.clientX - drag.x

      if (Math.abs(delta) > DRAG_THRESHOLD) {
        const goNext = vertical ? delta < 0 : direction === "rtl" ? delta > 0 : delta < 0
        scrollToItem(goNext ? drag.startIndex + 1 : drag.startIndex - 1)
      } else {
        scrollToItem(drag.startIndex)
      }
    },
    [contentRef, direction, jump, scrollToItem, stepGoalRef, vertical]
  )

  /* ---- render clones for loop ---- */
  let content = children
  if (loop) {
    const childArray = Children.toArray(children)
    const N = childArray.length
    const lead = Math.min(cloneCounts.lead, N)
    const trail = Math.min(cloneCounts.trail, N)

    // Leading clones: copies of the last `lead` real items
    const leadingClones = []
    for (let i = 0; i < lead; i++) {
      const srcIdx = N - lead + i
      leadingClones.push(
        cloneElement(childArray[srcIdx], {
          key: `clone-lead-${srcIdx}`,
          "data-carousel-clone": "",
          "data-clone-index": srcIdx,
          "aria-hidden": "true",
          inert: true,
        })
      )
    }

    // Trailing clones: copies of the first `trail` real items
    const trailingClones = []
    for (let i = 0; i < trail; i++) {
      trailingClones.push(
        cloneElement(childArray[i], {
          key: `clone-trail-${i}`,
          "data-carousel-clone": "",
          "data-clone-index": i,
          "aria-hidden": "true",
          inert: true,
        })
      )
    }

    content = [...leadingClones, ...childArray, ...trailingClones]
  }

  return (
    <div
      className={cn("carousel-content", className)}
      {...props}
      ref={refs}
      onPointerDown={composeHandlers(props.onPointerDown, onPointerDown)}
      onPointerMove={composeHandlers(props.onPointerMove, onPointerMove)}
      onPointerUp={composeHandlers(props.onPointerUp, onPointerUp, { always: true })}
      onPointerCancel={composeHandlers(props.onPointerCancel, onPointerUp, { always: true })}
    >
      {content}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  CarouselItem                                                              */
/* -------------------------------------------------------------------------- */

export function CarouselItem({ className, ...props }) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      className={cn("carousel-item", className)}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------- */
/*  CarouselPrevious / CarouselNext                                           */
/* -------------------------------------------------------------------------- */

export function CarouselPrevious({ className, as: Comp = "button", ...props }) {
  const { scrollPrev, canScrollPrev, orientation } = useCarousel()
  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      className={cn("btn btn--outline btn--icon carousel-nav carousel-previous", className)}
      disabled={!canScrollPrev}
      aria-label="Previous slide"
      {...props}
      onClick={composeHandlers(props.onClick, scrollPrev)}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round">
        {orientation === "vertical"
          ? <path d="m18 15-6-6-6 6" />
          : <path d="m15 18-6-6 6-6" />}
      </svg>
    </Comp>
  )
}

export function CarouselNext({ className, as: Comp = "button", ...props }) {
  const { scrollNext, canScrollNext, orientation } = useCarousel()
  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      className={cn("btn btn--outline btn--icon carousel-nav carousel-next", className)}
      disabled={!canScrollNext}
      aria-label="Next slide"
      {...props}
      onClick={composeHandlers(props.onClick, scrollNext)}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round">
        {orientation === "vertical"
          ? <path d="m6 9 6 6 6-6" />
          : <path d="m9 18 6-6-6-6" />}
      </svg>
    </Comp>
  )
}

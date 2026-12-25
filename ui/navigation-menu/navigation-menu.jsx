import {
  createContext, useCallback, useContext, useEffect, useId,
  useLayoutEffect, useMemo, useRef, useState,
} from "react"
import { createPortal } from "react-dom"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useAnchorPosition } from "../../lib/use-anchor-position.js"
import { useDirection } from "../../lib/direction.jsx"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const NavigationMenuContext = createContext(null)
const NavigationMenuItemContext = createContext(null)

/**
 * Horizontal nav of hover/click triggers with content panels.
 *
 * Two rendering modes:
 * - **Viewport mode (default):** one shared panel morphs
 *   between menu contents. Place `<NavigationMenuViewport />` after the list.
 * - **Per-item mode (`viewport={false}`):** each item gets its own anchored
 *   popover panel (the original task-15 behaviour).
 *
 * Root state is the open item's value ("" = all closed); open/close timers
 * live here so trigger and content share them.
 */
export function NavigationMenu({
  value,
  defaultValue = "",
  onValueChange,
  delayDuration = 200,
  skipDelayDuration = 300,
  closeDelay = 150,
  viewport,
  className,
  children,
  ...props
}) {
  const useViewport = viewport !== false

  const [current, setValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })
  const timerRef = useRef(null)
  const closedAtRef = useRef(0)
  const navRef = useRef(null)
  const refs = useComposedRefs(navRef, props.ref)

  const valueRef = useRef(current)
  valueRef.current = current
  const setValueRef = useRef(setValue)
  setValueRef.current = setValue

  // --- Viewport element registration (state so Content re-renders) ---
  const [viewportEl, setViewportState] = useState(null)
  const viewportRef = useRef(null)
  const setViewportEl = useCallback((el) => {
    viewportRef.current = el
    setViewportState(el)
  }, [])
  const warnedRef = useRef(false)
  const warnWithoutViewport = useCallback(() => {
    if (process.env.NODE_ENV !== "production") {
      if (viewportRef.current || warnedRef.current) return
      warnedRef.current = true
      console.warn(
        "<NavigationMenu> has no <NavigationMenuViewport>, so its panels never show. Add " +
          "<NavigationMenuViewport /> after the list, or pass viewport={false} for a panel per item."
      )
    }
  }, [])

  // --- Trigger registration for direction detection ---
  const triggerMapRef = useRef(new Map())
  const registerTrigger = useCallback((itemValue, el) => {
    if (el) triggerMapRef.current.set(itemValue, el)
    else triggerMapRef.current.delete(itemValue)
  }, [])

  // --- Direction tracking for data-motion ---
  // prevValueRef holds the PREVIOUS render's value (updated in effect).
  // Reading it during render gives the stale (= previous) value, which
  // is exactly what we need for direction computation.
  const prevValueRef = useRef(current)
  const motionDirectionRef = useRef(null)
  // Compute direction synchronously during render so content panels
  // can read it for their data-motion attribute in the same pass.
  const prevForDirection = prevValueRef.current
  if (useViewport && prevForDirection !== "" && current !== "" && prevForDirection !== current) {
    const prevEl = triggerMapRef.current.get(prevForDirection)
    const nextEl = triggerMapRef.current.get(current)
    if (prevEl && nextEl) {
      const isAfterInDom = !!(
        prevEl.compareDocumentPosition(nextEl) & Node.DOCUMENT_POSITION_FOLLOWING
      )
      // Read actual DOM direction — handles dir="rtl" on <html> without
      // requiring a DirectionProvider wrapper. In RTL the visual order is
      // reversed, so we invert.
      const resolvedDir = getComputedStyle(prevEl).direction
      const forward = resolvedDir === "rtl" ? !isAfterInDom : isAfterInDom
      motionDirectionRef.current = forward ? 1 : -1
    }
  } else if (current === "" || prevForDirection === "" || prevForDirection === current) {
    motionDirectionRef.current = null
  }
  const motionDirection = motionDirectionRef.current

  // Keep the previous-value ref stable for direction + closedAt tracking.
  useEffect(() => {
    if (prevValueRef.current !== "" && current === "") closedAtRef.current = Date.now()
    prevValueRef.current = current
  }, [current])

  // --- Light-dismiss for viewport mode (no popover = no native dismiss) ---
  useEffect(() => {
    if (!useViewport || current === "") return
    const handler = (e) => {
      if (!navRef.current?.contains(e.target)) {
        clearTimeout(timerRef.current)
        setValueRef.current("")
      }
    }
    document.addEventListener("pointerdown", handler)
    return () => document.removeEventListener("pointerdown", handler)
  }, [useViewport, current])

  const cancelSchedule = useCallback(() => {
    clearTimeout(timerRef.current)
  }, [])

  const scheduleOpen = useCallback(
    (itemValue) => {
      clearTimeout(timerRef.current)
      const skip =
        valueRef.current !== "" ||
        Date.now() - closedAtRef.current < skipDelayDuration
      if (skip) setValueRef.current(itemValue)
      else timerRef.current = setTimeout(() => setValueRef.current(itemValue), delayDuration)
    },
    [delayDuration, skipDelayDuration]
  )

  const scheduleClose = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setValueRef.current(""), closeDelay)
  }, [closeDelay])

  const closeNow = useCallback(() => {
    clearTimeout(timerRef.current)
    setValueRef.current("")
  }, [])

  // Escape normally reaches the trigger or content handler below. A click does
  // not focus the trigger in Safari, so it can arrive at <body>, where neither
  // hears it. A popover or dialog open inside the menu is innermost and takes
  // that Escape itself.
  useEffect(() => {
    if (!useViewport || current === "") return
    const handler = (e) => {
      if (e.key !== "Escape" || e.target !== document.body) return
      if (navRef.current?.querySelector(":popover-open, dialog[open]")) return
      closeNow()
    }
    document.addEventListener("keydown", handler, true)
    return () => document.removeEventListener("keydown", handler, true)
  }, [useViewport, current, closeNow])

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const ctx = useMemo(
    () => ({
      value: current,
      setValue,
      scheduleOpen,
      scheduleClose,
      cancelSchedule,
      closeNow,
      useViewport,
      viewportEl,
      setViewportEl,
      warnWithoutViewport,
      registerTrigger,
      motionDirection,
    }),
    [
      current, setValue, scheduleOpen, scheduleClose, cancelSchedule,
      closeNow, useViewport, viewportEl, setViewportEl, warnWithoutViewport,
      registerTrigger, motionDirection,
    ]
  )

  return (
    <NavigationMenuContext.Provider value={ctx}>
      <nav
        className={cn("navigation-menu", className)}
        data-viewport={useViewport ? "" : undefined}
        {...props}
        ref={refs}
        onBlur={composeHandlers(props.onBlur, (event) => {
          if (current === "" || !event.relatedTarget) return
          if (!navRef.current?.contains(event.relatedTarget)) closeNow()
        })}
      >
        {children}
      </nav>
    </NavigationMenuContext.Provider>
  )
}

export function NavigationMenuList({ onKeyDown, className, ...props }) {
  const listRef = useRef(null)
  const refs = useComposedRefs(listRef, props.ref)
  const dir = useDirection()
  const nextKey = dir === "rtl" ? "ArrowLeft" : "ArrowRight"
  const prevKey = dir === "rtl" ? "ArrowRight" : "ArrowLeft"

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key !== nextKey && event.key !== prevKey) return
    if (event.target.closest(".navigation-menu-content")) return
    const focusables = [...listRef.current.querySelectorAll(
      ".navigation-menu-trigger, .navigation-menu-link"
    )].filter((el) => !el.closest(".navigation-menu-content") && !el.disabled)
    const index = focusables.indexOf(event.target)
    if (index === -1) return
    event.preventDefault()
    const delta = event.key === nextKey ? 1 : -1
    focusables[(index + delta + focusables.length) % focusables.length]?.focus()
  }

  return (
    <ul
      className={cn("navigation-menu-list", className)}
      onKeyDown={handleKeyDown}
      {...props}
      ref={refs}
    />
  )
}

/** One nav entry — value defaults to a generated id (menubar precedent). */
export function NavigationMenuItem({ value: valueProp, className, children, ...props }) {
  const autoValue = useId()
  const itemValue = valueProp ?? autoValue
  const triggerRef = useRef(null)
  const contentRef = useRef(null)
  const contentId = useId()
  const focusFirstRef = useRef(false)

  return (
    <NavigationMenuItemContext.Provider
      value={{ itemValue, triggerRef, contentRef, contentId, focusFirstRef }}
    >
      <li className={cn("navigation-menu-item", className)} {...props}>
        {children}
      </li>
    </NavigationMenuItemContext.Provider>
  )
}

export function NavigationMenuTrigger({
  as: Comp = "button",
  onClick,
  onKeyDown,
  onPointerDown,
  onPointerEnter,
  onPointerLeave,
  className,
  children,
  ...props
}) {
  const { value, setValue, scheduleOpen, scheduleClose, cancelSchedule, closeNow, registerTrigger } =
    useContext(NavigationMenuContext)
  const { itemValue, triggerRef, contentRef, contentId, focusFirstRef } =
    useContext(NavigationMenuItemContext)
  const open = value === itemValue

  // Register trigger element for direction detection.
  const callbackRef = useCallback(
    (el) => {
      triggerRef.current = el
      registerTrigger(itemValue, el)
    },
    [triggerRef, registerTrigger, itemValue]
  )
  const refs = useComposedRefs(callbackRef, props.ref)

  const wasOpenRef = useRef(false)

  const handlePointerDown = (event) => {
    onPointerDown?.(event)
    if (event.defaultPrevented) return
    wasOpenRef.current = open
  }

  const handleClick = (event) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    cancelSchedule()
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = false
    if (wasOpen) setValue((prev) => (prev === itemValue ? "" : prev))
    else setValue((prev) => (prev === itemValue ? "" : itemValue))
  }

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      cancelSchedule()
      if (open) {
        contentRef.current?.querySelector(".navigation-menu-link")?.focus()
        return
      }
      focusFirstRef.current = true
      setValue(itemValue)
    } else if (event.key === "Escape" && open) {
      closeNow()
    }
  }

  const handlePointerEnter = (event) => {
    onPointerEnter?.(event)
    if (event.defaultPrevented || event.pointerType === "touch") return
    scheduleOpen(itemValue)
  }

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event)
    if (event.defaultPrevented || event.pointerType === "touch") return
    if (open) scheduleClose()
    else cancelSchedule()
  }

  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      aria-expanded={open ? "true" : "false"}
      aria-controls={contentId}
      data-state={open ? "open" : "closed"}
      className={cn("navigation-menu-trigger", className)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      {...props}
      ref={refs}
    >
      {children}
      <svg
        className="navigation-menu-trigger-chevron"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </Comp>
  )
}

export function NavigationMenuContent(props) {
  const { useViewport } = useContext(NavigationMenuContext)
  return useViewport ? <NavigationMenuContentViewport {...props} /> : <NavigationMenuContentPopover {...props} />
}

function NavigationMenuContentViewport({
  side,
  align,
  sideOffset,
  onKeyDown,
  className,
  children,
  ...props
}) {
  const { value, scheduleClose, cancelSchedule, closeNow, viewportEl, warnWithoutViewport, motionDirection } =
    useContext(NavigationMenuContext)
  const { itemValue, triggerRef, contentRef, contentId, focusFirstRef } =
    useContext(NavigationMenuItemContext)
  const refs = useComposedRefs(contentRef, props.ref)
  const open = value === itemValue

  // Compute data-motion for directional slide.
  const motionAttr = (() => {
    if (motionDirection === null) return undefined
    if (open) return motionDirection === 1 ? "from-end" : "from-start"
    // Exiting panel (was open last render, now closing).
    return motionDirection === 1 ? "to-start" : "to-end"
  })()

  useEffect(() => {
    if (open) warnWithoutViewport()
  }, [open, warnWithoutViewport])

  // Focus first link when ArrowDown opened the panel.
  useEffect(() => {
    if (!open || !focusFirstRef.current) return
    focusFirstRef.current = false
    // Content is portaled — wait a frame for DOM insertion.
    requestAnimationFrame(() => {
      contentRef.current?.querySelector(".navigation-menu-link")?.focus()
    })
  }, [open, contentRef, focusFirstRef])

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "Escape") {
      closeNow()
      triggerRef.current?.focus()
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      const links = [...event.currentTarget.querySelectorAll(".navigation-menu-link")]
      if (links.length === 0) return
      const index = links.indexOf(document.activeElement)
      const delta = event.key === "ArrowDown" ? 1 : -1
      links[(index + delta + links.length) % links.length]?.focus()
    }
  }

  const panel = (
    <div
      id={contentId}
      data-state={open ? "open" : "closed"}
      data-motion={motionAttr}
      className={cn("navigation-menu-content", className)}
      onKeyDown={handleKeyDown}
      {...props}
      ref={refs}
      onPointerEnter={composeHandlers(props.onPointerEnter, cancelSchedule)}
      onPointerLeave={composeHandlers(props.onPointerLeave, scheduleClose)}
    >
      {children}
    </div>
  )

  // Portal into the viewport element. If the viewport hasn't mounted yet
  // (viewportEl is null), hold off — the Portal component's deferred
  // mount ensures the viewport ref is set by the time createPortal fires.
  if (!viewportEl) return null
  return createPortal(panel, viewportEl)
}

/** The original per-item popover content panel (viewport={false}). */
function NavigationMenuContentPopover({
  side = "bottom",
  align = "start",
  sideOffset = 6,
  onKeyDown,
  className,
  children,
  ...props
}) {
  const { value, setValue, scheduleClose, cancelSchedule, closeNow } = useContext(NavigationMenuContext)
  const { itemValue, triggerRef, contentRef, contentId, focusFirstRef } =
    useContext(NavigationMenuItemContext)
  const open = value === itemValue
  const refs = useComposedRefs(contentRef, props.ref)
  const setValueRef = useRef(setValue)
  setValueRef.current = setValue

  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const handler = (event) => {
      if (event.newState === "closed") {
        setValueRef.current((prev) => (prev === itemValue ? "" : prev))
      }
    }
    el.addEventListener("toggle", handler)
    return () => el.removeEventListener("toggle", handler)
  }, [contentRef, itemValue])

  // A layout effect declared before useAnchorPosition: shown first, or the
  // first position measures a display:none 0×0 box and paints a frame
  // misplaced.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const showing = el.matches(":popover-open")
    if (open && !showing) {
      try { el.showPopover() } catch { /* already showing */ }
      if (focusFirstRef.current) el.querySelector(".navigation-menu-link")?.focus()
    } else if (!open && showing) {
      try { el.hidePopover() } catch { /* already hidden */ }
    }
    focusFirstRef.current = false
  }, [open, contentRef, focusFirstRef])

  useAnchorPosition(open, triggerRef, contentRef, { side, align, sideOffset })

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "Escape") {
      closeNow()
      triggerRef.current?.focus()
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      const links = [...event.currentTarget.querySelectorAll(".navigation-menu-link")]
      if (links.length === 0) return
      const index = links.indexOf(document.activeElement)
      const delta = event.key === "ArrowDown" ? 1 : -1
      links[(index + delta + links.length) % links.length]?.focus()
    }
  }

  return (
    <div
      id={contentId}
      popover="auto"
      data-state={open ? "open" : "closed"}
      className={cn("navigation-menu-content", className)}
      onKeyDown={handleKeyDown}
      {...props}
      ref={refs}
      onPointerEnter={composeHandlers(props.onPointerEnter, cancelSchedule)}
      onPointerLeave={composeHandlers(props.onPointerLeave, scheduleClose)}
    >
      {children}
    </div>
  )
}

export function NavigationMenuLink({ as: Comp = "a", active, onClick, className, ...props }) {
  const { closeNow } = useContext(NavigationMenuContext)

  return (
    <Comp
      data-active={active ? "" : undefined}
      aria-current={active ? "page" : undefined}
      className={cn("navigation-menu-link", className)}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) closeNow()
      }}
      {...props}
    />
  )
}

/** Class string for styling a bare Link like a trigger (upstream export). */
export function navigationMenuTriggerStyle() {
  return "navigation-menu-trigger"
}

/**
 * Shared morphing viewport — one element that all content panels portal into.
 * Place after NavigationMenuList inside NavigationMenu.
 *
 * Measures the active content's dimensions and drives CSS custom properties
 * `--viewport-width` / `--viewport-height` on the viewport element; the CSS
 * transitions those for the morph. First open fades/scales in; subsequent
 * switches morph size with directional content slides.
 */
export function NavigationMenuViewport({ className, ...props }) {
  const { value, setViewportEl } = useContext(NavigationMenuContext)
  const innerRef = useRef(null)
  const open = value !== ""

  // Register the viewport element in context so Content can portal into it.
  const callbackRef = useCallback(
    (el) => {
      innerRef.current = el
      setViewportEl(el)
    },
    [setViewportEl]
  )
  const refs = useComposedRefs(callbackRef, props.ref)

  // --- Size measurement: drive --viewport-width/--viewport-height ---
  const prevSizeRef = useRef(null) // tracks whether we've ever measured
  useLayoutEffect(() => {
    const vp = innerRef.current
    if (!vp) return

    const measure = () => {
      // The active content panel has data-state="open".
      const active = vp.querySelector('.navigation-menu-content[data-state="open"]')
      if (!active) return
      const w = active.offsetWidth
      const h = active.offsetHeight
      if (w === 0 && h === 0) return

      // First measurement: set dimensions without transition so the
      // viewport appears at the correct size (no morph from 0).
      if (prevSizeRef.current === null) {
        vp.style.transition = "none"
        vp.style.setProperty("--viewport-width", w + "px")
        vp.style.setProperty("--viewport-height", h + "px")
        // Force a style flush, then re-enable transitions.
        vp.offsetHeight // eslint-disable-line no-unused-expressions
        vp.style.transition = ""
      } else {
        vp.style.setProperty("--viewport-width", w + "px")
        vp.style.setProperty("--viewport-height", h + "px")
      }
      prevSizeRef.current = { w, h }
    }

    measure()

    const ro = new ResizeObserver(measure)
    // Observe all content panels (active and inactive) — when the active
    // panel changes, its new size triggers the observer.
    vp.querySelectorAll(".navigation-menu-content").forEach((el) => ro.observe(el))

    // Also observe newly-added panels via MutationObserver (portaled in
    // after this effect runs).
    const mo = new MutationObserver(() => {
      ro.disconnect()
      vp.querySelectorAll(".navigation-menu-content").forEach((el) => ro.observe(el))
      measure()
    })
    mo.observe(vp, { childList: true })

    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [value])

  // Reset prevSize when the viewport closes so the next open starts fresh.
  useEffect(() => {
    if (!open) prevSizeRef.current = null
  }, [open])

  return (
    <div className="navigation-menu-viewport-wrapper" data-state={open ? "open" : "closed"}>
      <div
        data-state={open ? "open" : "closed"}
        className={cn("navigation-menu-viewport", className)}
        {...props}
        ref={refs}
      />
    </div>
  )
}

/**
 * Sliding indicator that follows the active trigger. Renders as a
 * decorative `<li>` inside NavigationMenuList.
 *
 * The default child is a small downward-pointing arrow. Pass children
 * to customise.
 */
export function NavigationMenuIndicator({ className, children, ...props }) {
  const { value } = useContext(NavigationMenuContext)
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const open = value !== ""

  const positionIndicator = useCallback(() => {
    const el = ref.current
    if (!el) return
    const list = el.closest(".navigation-menu-list")
    if (!list) return
    const trigger = list.querySelector('.navigation-menu-trigger[data-state="open"]')
    if (!trigger) return
    const isRtl = getComputedStyle(list).direction === "rtl"
    const inlineOffset = isRtl
      ? list.clientWidth - trigger.offsetLeft - trigger.offsetWidth
      : trigger.offsetLeft
    el.style.setProperty("--indicator-offset", inlineOffset + "px")
    el.style.setProperty("--indicator-width", trigger.offsetWidth + "px")
  }, [])

  useLayoutEffect(() => {
    if (open) positionIndicator()
  }, [value, open, positionIndicator])

  // Reposition on window resize (trigger may have moved).
  useEffect(() => {
    if (!open) return
    window.addEventListener("resize", positionIndicator)
    return () => window.removeEventListener("resize", positionIndicator)
  }, [open, positionIndicator])

  return (
    <li
      aria-hidden="true"
      data-state={open ? "open" : "closed"}
      className={cn("navigation-menu-indicator", className)}
      {...props}
      ref={refs}
    >
      {children ?? <div className="navigation-menu-indicator-arrow" />}
    </li>
  )
}

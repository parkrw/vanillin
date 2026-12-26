import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useCallback } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useAnchorPosition } from "../../lib/use-anchor-position.js"
import { useDirection } from "../../lib/direction.jsx"
import { useSafeTriangle } from "../../lib/use-safe-triangle.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const DropdownMenuContext = createContext(null)

/** Root context accessor for recipe reuses (context-menu, menubar). */
export function useDropdownMenu() {
  return useContext(DropdownMenuContext)
}

/**
 * Root provider — controlled via `open`/`onOpenChange`, uncontrolled via `defaultOpen`.
 * Carries open state, refs, and a flag for "focus last item on open" (ArrowUp trigger).
 */
export function DropdownMenu({ open, defaultOpen = false, onOpenChange, children }) {
  const [isOpen, setOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const triggerRef = useRef(null)
  const contentRef = useRef(null)
  const contentId = useId()
  // One-shot open modifiers, consumed (and reset) by the content's open
  // effect: focus the last item instead of first (ArrowUp open), or skip
  // item focus entirely and focus the menu itself (menubar hover-switch —
  // the pointer, not the keyboard, owns highlight there).
  const focusLastRef = useRef(false)
  const skipItemFocusRef = useRef(false)
  const heldFocusRef = useRef(null)

  return (
    <DropdownMenuContext.Provider
      value={{ open: isOpen, setOpen, triggerRef, contentRef, contentId, focusLastRef, skipItemFocusRef, heldFocusRef }}
    >
      {children}
    </DropdownMenuContext.Provider>
  )
}

export function DropdownMenuTrigger({ as: Comp = "button", onClick, onKeyDown, onPointerDown, className, ...props }) {
  const { open, setOpen, triggerRef, contentId, focusLastRef } = useContext(DropdownMenuContext)
  const refs = useComposedRefs(triggerRef, props.ref)

  // Pointerdown light-dismisses the open popover; the queued toggle may sync
  // state to closed before the click arrives. Snapshot "was open" so the
  // click always means close then, instead of racing the toggle task and
  // sometimes reopening (task-14 gotcha; keyboard clicks have no pointerdown,
  // so the live state decides).
  const wasOpenRef = useRef(false)

  const handlePointerDown = (event) => {
    onPointerDown?.(event)
    if (event.defaultPrevented) return
    wasOpenRef.current = open
  }

  const handleClick = (event) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    focusLastRef.current = false
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = false
    if (wasOpen) setOpen(false)
    else setOpen((prev) => !prev)
  }

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      focusLastRef.current = false
      setOpen(true)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      focusLastRef.current = true
      setOpen(true)
    }
  }

  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      aria-haspopup="menu"
      aria-expanded={open ? "true" : "false"}
      aria-controls={contentId}
      data-state={open ? "open" : "closed"}
      className={className}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      {...props}
      ref={refs}
    />
  )
}

/**
 * Collect non-disabled menuitems scoped to this specific menu (not nested submenus).
 */
function getMenuItems(menuEl) {
  if (!menuEl) return []
  return [...menuEl.querySelectorAll('[role^="menuitem"]')].filter(
    (el) => el.closest('[role="menu"]') === menuEl && !el.hasAttribute("aria-disabled")
  )
}

function handleEscape(event, menu, { heldFocusRef, triggerRef }, close) {
  if (event.nativeEvent.isComposing || event.keyCode === 229) return
  const inner = [...menu.querySelectorAll(':popover-open:not([popover="manual"], [role="menu"]), dialog[open]')].at(-1)
  if (inner?.matches("dialog")) return
  event.preventDefault()
  if (inner) {
    inner.hidePopover()
    if (inner.contains(document.activeElement)) {
      const triggers = menu.querySelectorAll('[aria-haspopup="dialog"][aria-expanded="true"]')
      ;([...triggers].at(-1) ?? menu).focus({ preventScroll: true })
    }
    return
  }
  ;(heldFocusRef.current ?? triggerRef.current)?.focus({ preventScroll: true })
  close()
}

export function DropdownMenuContent({
  anchorRef,
  side = "bottom",
  align = "start",
  sideOffset = 4,
  alignOffset = 0,
  className,
  onKeyDown,
  children,
  ...props
}) {
  const rootCtx = useContext(DropdownMenuContext)
  const { open, setOpen, triggerRef, contentRef, contentId, focusLastRef, skipItemFocusRef, heldFocusRef } = rootCtx
  const refs = useComposedRefs(contentRef, props.ref)
  const anchored = Boolean(anchorRef)

  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen

  // Attach toggle listener once on mount — sync native close -> React state.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const handler = (event) => {
      if (event.newState === "closed") setOpenRef.current(false)
    }
    const holdFocus = (event) => {
      if (event.newState === "open" && anchored && !el.contains(document.activeElement))
        heldFocusRef.current = document.activeElement
    }
    el.addEventListener("toggle", handler)
    el.addEventListener("beforetoggle", holdFocus)
    return () => {
      el.removeEventListener("toggle", handler)
      el.removeEventListener("beforetoggle", holdFocus)
    }
  }, [contentRef, heldFocusRef, anchored])

  // Sync React state -> native popover show/hide, then focus. Gate on the
  // live :popover-open state, not a shadow flag — light dismiss and the
  // context-menu re-show path change it outside this effect, and a stale
  // flag skips the show/hide and strands the menu. A layout effect declared
  // before useAnchorPosition: shown first, or the first position measures a
  // display:none 0×0 box and paints a frame misplaced.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const showing = el.matches(":popover-open")
    if (open) {
      // The popover may already be shown (context-menu's re-show path shows
      // it before this effect runs) — still focus on every open transition.
      if (!showing) {
        try {
          el.showPopover()
        } catch {
          /* mid-transition; toggle sync settles it */
        }
      }
      if (skipItemFocusRef.current) {
        // Keep keyboard nav anchored without highlighting an item.
        el.focus()
      } else {
        const items = getMenuItems(el)
        if (items.length > 0) {
          const target = focusLastRef.current ? items[items.length - 1] : items[0]
          target.focus()
        }
      }
      // One-shot: menubar opens menus from outside the trigger (hover switch,
      // cross-menu arrows), where nobody re-arms these — a stale flag from an
      // earlier open would leak into that next open.
      focusLastRef.current = false
      skipItemFocusRef.current = false
    } else if (showing) {
      try {
        el.hidePopover()
      } catch {
        /* already hidden */
      }
    }
  }, [open, contentRef, focusLastRef, skipItemFocusRef])

  // anchorRef overrides the trigger as the positioning anchor (context-menu
  // passes a virtual pointer-coord anchor); focus still returns to the trigger,
  // except on Escape, which hands it back to what held it at open.
  useAnchorPosition(open, anchorRef ?? triggerRef, contentRef, { side, align, sideOffset, alignOffset })

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    const menu = contentRef.current
    if (!menu) return

    // Defense (b): if the event originated inside a nested submenu,
    // bail — that submenu's own handler will take care of it.
    if (event.target.closest('[role="menu"]') !== menu) return

    if (event.key === "Escape") {
      handleEscape(event, menu, rootCtx, () => menu.hidePopover())
      return
    }

    const items = getMenuItems(menu)
    if (items.length === 0) return
    const currentIndex = items.indexOf(document.activeElement)

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault()
        const next = currentIndex < items.length - 1 ? currentIndex + 1 : 0
        items[next].focus()
        break
      }
      case "ArrowUp": {
        event.preventDefault()
        const prev = currentIndex > 0 ? currentIndex - 1 : items.length - 1
        items[prev].focus()
        break
      }
      case "Home": {
        event.preventDefault()
        items[0].focus()
        break
      }
      case "End": {
        event.preventDefault()
        items[items.length - 1].focus()
        break
      }
      case "Tab": {
        // Tab closes the menu and returns focus to trigger.
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
        break
      }
      default:
        break
    }
  }

  return (
    <div
      id={contentId}
      popover="auto"
      role="menu"
      tabIndex={-1}
      data-state={open ? "open" : "closed"}
      className={cn("dropdown-menu", className)}
      onKeyDown={handleKeyDown}
      {...props}
      ref={refs}
    >
      {children}
    </div>
  )
}

export function DropdownMenuItem({
  as: Comp = "div",
  variant = "default",
  disabled = false,
  onSelect,
  onClick,
  onKeyDown,
  onPointerMove,
  onPointerLeave,
  className,
  children,
  ...props
}) {
  const { setOpen, triggerRef } = useContext(DropdownMenuContext)

  const handleSelect = useCallback(() => {
    if (disabled) return
    const selectEvent = new Event("select", { cancelable: true })
    onSelect?.(selectEvent)
    if (!selectEvent.defaultPrevented) {
      setOpen(false)
      // Return focus to trigger after close.
      triggerRef.current?.focus()
    }
  }, [disabled, onSelect, setOpen, triggerRef])

  const handleClick = (event) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    handleSelect()
  }

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      if (event.currentTarget.matches("a[href]") && !disabled) event.currentTarget.click()
      else handleSelect()
    }
  }

  // Focus follows the pointer (Radix behavior): items highlight via :focus,
  // so hovering focuses the item and leaving parks focus back on the menu,
  // clearing the highlight while keeping keyboard nav anchored.
  const handlePointerMove = (event) => {
    onPointerMove?.(event)
    if (event.defaultPrevented || event.pointerType !== "mouse" || disabled) return
    if (document.activeElement !== event.currentTarget) event.currentTarget.focus()
  }

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event)
    if (event.defaultPrevented || event.pointerType !== "mouse") return
    if (document.activeElement === event.currentTarget)
      event.currentTarget.closest('[role="menu"]')?.focus()
  }

  return (
    <Comp
      role="menuitem"
      tabIndex={-1}
      className={cn("dropdown-menu-item", variant === "destructive" && "dropdown-menu-item--destructive", className)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...(variant === "destructive" ? { "data-variant": "destructive" } : {})}
      {...(disabled ? { "aria-disabled": "true", "data-disabled": "" } : {})}
      {...props}
    >
      {children}
    </Comp>
  )
}

// ── Checkbox Item ─────────────────────────────────────────────────────

export function DropdownMenuCheckboxItem({
  checked,
  defaultChecked = false,
  onCheckedChange,
  onSelect,
  className,
  children,
  ...props
}) {
  const [isChecked, setChecked] = useControllableState({
    value: checked,
    defaultValue: defaultChecked,
    onChange: onCheckedChange,
  })

  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={isChecked ? "true" : "false"}
      data-state={isChecked ? "checked" : "unchecked"}
      className={cn("dropdown-menu-checkbox-item", className)}
      onSelect={(event) => {
        onSelect?.(event)
        setChecked((prev) => !prev)
      }}
      {...props}
    >
      <span className="dropdown-menu-item-indicator">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
      {children}
    </DropdownMenuItem>
  )
}

// ── Radio Group + Radio Item ──────────────────────────────────────────

const DropdownMenuRadioGroupContext = createContext(null)

export function DropdownMenuRadioGroup({ value, defaultValue, onValueChange, className, children, ...props }) {
  const [current, setValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })

  return (
    <DropdownMenuRadioGroupContext.Provider value={{ current, setValue }}>
      <div role="group" className={cn("dropdown-menu-group", className)} {...props}>
        {children}
      </div>
    </DropdownMenuRadioGroupContext.Provider>
  )
}

export function DropdownMenuRadioItem({ value, onSelect, className, children, ...props }) {
  const { current, setValue } = useContext(DropdownMenuRadioGroupContext)
  const isChecked = current === value

  return (
    <DropdownMenuItem
      role="menuitemradio"
      aria-checked={isChecked ? "true" : "false"}
      data-state={isChecked ? "checked" : "unchecked"}
      className={cn("dropdown-menu-radio-item", className)}
      onSelect={(event) => {
        onSelect?.(event)
        setValue(value)
      }}
      {...props}
    >
      <span className="dropdown-menu-item-indicator">
        <span className="dropdown-menu-radio-dot" />
      </span>
      {children}
    </DropdownMenuItem>
  )
}

// ── Submenu ───────────────────────────────────────────────────────────

const DropdownMenuSubContext = createContext(null)

export function DropdownMenuSub({ open, defaultOpen = false, onOpenChange, children }) {
  const [isOpen, setOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const subTriggerRef = useRef(null)
  const subContentRef = useRef(null)
  const subContentId = useId()
  const timerRef = useRef(null)

  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen

  const scheduleOpen = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setOpenRef.current(true), 100)
  }, [])

  const scheduleClose = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setOpenRef.current(false), 100)
  }, [])

  const cancelSchedule = useCallback(() => {
    clearTimeout(timerRef.current)
  }, [])

  // Keyboard open focuses the first item; hover open leaves focus on the
  // trigger (Radix behavior — the pointer, not the submenu, owns highlight).
  const focusOnOpenRef = useRef(false)

  const openNow = useCallback(() => {
    clearTimeout(timerRef.current)
    const content = subContentRef.current
    if (content?.matches(":popover-open")) {
      getMenuItems(content)[0]?.focus()
      return
    }
    focusOnOpenRef.current = true
    setOpenRef.current(true)
  }, [])

  const closeNow = useCallback(() => {
    clearTimeout(timerRef.current)
    setOpenRef.current(false)
  }, [])

  useEffect(() => () => clearTimeout(timerRef.current), [])

  return (
    <DropdownMenuSubContext.Provider
      value={{
        open: isOpen,
        setOpen,
        subTriggerRef,
        subContentRef,
        subContentId,
        scheduleOpen,
        scheduleClose,
        cancelSchedule,
        openNow,
        closeNow,
        focusOnOpenRef,
      }}
    >
      {children}
    </DropdownMenuSubContext.Provider>
  )
}

export function DropdownMenuSubTrigger({ disabled = false, className, onClick, onKeyDown, onPointerEnter, onPointerMove, onPointerLeave, children, ...props }) {
  const { open, subTriggerRef, subContentId, scheduleOpen, scheduleClose, openNow } =
    useContext(DropdownMenuSubContext)
  const refs = useComposedRefs(subTriggerRef, props.ref)
  const dir = useDirection()
  const openKey = dir === "rtl" ? "ArrowLeft" : "ArrowRight"

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === " ") event.preventDefault()
    if (disabled) return
    if (event.key === openKey || event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      event.stopPropagation()
      openNow()
    }
  }

  const handleClick = (event) => {
    onClick?.(event)
    if (!event.defaultPrevented && !disabled && !open) openNow()
  }

  const handlePointerEnter = (event) => {
    onPointerEnter?.(event)
    if (!event.defaultPrevented && !disabled && event.pointerType !== "touch") scheduleOpen()
  }

  const handlePointerMove = (event) => {
    onPointerMove?.(event)
    if (event.defaultPrevented || event.pointerType !== "mouse" || disabled) return
    if (document.activeElement !== event.currentTarget) event.currentTarget.focus()
  }

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event)
    // The safe-triangle hook on SubContent handles the grace area —
    // we just schedule a close which the triangle or content hover may cancel.
    if (event.defaultPrevented) return
    scheduleClose()
    // Clear the hover highlight; [data-state="open"] keeps the trigger
    // styled while its submenu stays up.
    if (event.pointerType === "mouse" && document.activeElement === event.currentTarget)
      event.currentTarget.closest('[role="menu"]')?.focus()
  }

  return (
    <div
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={open ? "true" : "false"}
      aria-controls={open ? subContentId : undefined}
      tabIndex={-1}
      data-state={open ? "open" : "closed"}
      className={cn("dropdown-menu-item dropdown-menu-sub-trigger", className)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...(disabled ? { "aria-disabled": "true", "data-disabled": "" } : {})}
      {...props}
      ref={refs}
    >
      {children}
      <svg className="dropdown-menu-sub-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </div>
  )
}

export function DropdownMenuSubContent({
  sideOffset = 0,
  className,
  onKeyDown,
  onPointerEnter,
  children,
  ...props
}) {
  const rootCtx = useContext(DropdownMenuContext)
  const {
    open,
    setOpen,
    subTriggerRef,
    subContentRef,
    subContentId,
    scheduleClose,
    cancelSchedule,
    closeNow,
    focusOnOpenRef,
  } = useContext(DropdownMenuSubContext)
  const refs = useComposedRefs(subContentRef, props.ref)

  const dir = useDirection()
  const side = dir === "rtl" ? "left" : "right"
  const closeKey = dir === "rtl" ? "ArrowRight" : "ArrowLeft"

  // Safe triangle — each move inside the triangle re-arms the pending close
  // (deferring it), leaving the triangle closes immediately, and reaching
  // the content cancels the close (pointerenter alone isn't enough — see
  // the hook's doc for the hit-test/rect race).
  useSafeTriangle({
    enabled: open,
    triggerRef: subTriggerRef,
    contentRef: subContentRef,
    onClose: closeNow,
    onInsideMove: scheduleClose,
    onResolve: cancelSchedule,
    side,
  })

  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen

  useLayoutEffect(() => {
    const el = subContentRef.current
    if (!el) return
    const handler = (event) => {
      if (event.newState === "closed") setOpenRef.current(false)
    }
    el.addEventListener("toggle", handler)
    return () => el.removeEventListener("toggle", handler)
  }, [subContentRef])

  // Same live-state gating and layout-phase ordering as DropdownMenuContent
  // (see comment there).
  useLayoutEffect(() => {
    const el = subContentRef.current
    if (!el) return
    const showing = el.matches(":popover-open")
    if (open) {
      if (!showing) {
        try {
          el.showPopover()
        } catch {
          /* mid-transition; toggle sync settles it */
        }
      }
      // Only keyboard opens move focus in — hover opens leave the pointer
      // (and its highlight) on the trigger.
      if (focusOnOpenRef.current) {
        const items = getMenuItems(el)
        if (items.length > 0) items[0].focus()
      }
    } else if (showing) {
      try {
        el.hidePopover()
      } catch {
        /* already hidden */
      }
    }
    focusOnOpenRef.current = false
  }, [open, subContentRef, focusOnOpenRef])

  useAnchorPosition(open, subTriggerRef, subContentRef, {
    side,
    align: "start",
    sideOffset,
  })

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return

    const menu = subContentRef.current
    if (!menu) return

    // Defense (b) for nested: ignore events from deeper nested submenus.
    if (event.target.closest('[role="menu"]') !== menu) return

    const items = getMenuItems(menu)
    const currentIndex = items.indexOf(document.activeElement)

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault()
        event.stopPropagation()
        if (items.length === 0) break
        const next = currentIndex < items.length - 1 ? currentIndex + 1 : 0
        items[next].focus()
        break
      }
      case "ArrowUp": {
        event.preventDefault()
        event.stopPropagation()
        if (items.length === 0) break
        const prev = currentIndex > 0 ? currentIndex - 1 : items.length - 1
        items[prev].focus()
        break
      }
      case "Home": {
        event.preventDefault()
        event.stopPropagation()
        if (items.length > 0) items[0].focus()
        break
      }
      case "End": {
        event.preventDefault()
        event.stopPropagation()
        if (items.length > 0) items[items.length - 1].focus()
        break
      }
      case closeKey: {
        // Close submenu, refocus SubTrigger.
        event.preventDefault()
        event.stopPropagation()
        closeNow()
        subTriggerRef.current?.focus()
        break
      }
      case "Escape": {
        handleEscape(event, menu, rootCtx, () => rootCtx.setOpen(false))
        if (event.defaultPrevented) event.stopPropagation()
        break
      }
      case "Tab": {
        event.preventDefault()
        event.stopPropagation()
        rootCtx.setOpen(false)
        rootCtx.triggerRef.current?.focus()
        break
      }
      default:
        break
    }
  }

  const handlePointerEnter = (event) => {
    onPointerEnter?.(event)
    if (!event.defaultPrevented) cancelSchedule()
  }

  return (
    <div
      id={subContentId}
      popover="auto"
      role="menu"
      tabIndex={-1}
      data-state={open ? "open" : "closed"}
      className={cn("dropdown-menu dropdown-menu-sub-content", className)}
      onKeyDown={handleKeyDown}
      onPointerEnter={handlePointerEnter}
      {...props}
      ref={refs}
    >
      {children}
    </div>
  )
}

// ── Structural parts ──────────────────────────────────────────────────

export function DropdownMenuGroup({ className, children, ...props }) {
  return (
    <div role="group" className={cn("dropdown-menu-group", className)} {...props}>
      {children}
    </div>
  )
}

export function DropdownMenuLabel({ className, children, ...props }) {
  return (
    <div className={cn("dropdown-menu-label", className)} {...props}>
      {children}
    </div>
  )
}

export function DropdownMenuSeparator({ className, ...props }) {
  return <div role="separator" className={cn("dropdown-menu-separator", className)} {...props} />
}

export function DropdownMenuShortcut({ className, children, ...props }) {
  return (
    <span aria-hidden="true" className={cn("dropdown-menu-shortcut", className)} {...props}>
      {children}
    </span>
  )
}

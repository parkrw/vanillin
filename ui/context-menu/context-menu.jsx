import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { cn } from "../../lib/cn.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  useDropdownMenu,
} from "../dropdown-menu/dropdown-menu.jsx"

const ContextMenuContext = createContext(null)

/**
 * Root — the task-12 menu opened at pointer coordinates. Renders DropdownMenu
 * internally so every menu part works unchanged; adds a virtual anchor
 * (a zero-size rect at the last right-click point) that ContextMenuContent
 * positions against.
 */
export function ContextMenu({ open, defaultOpen = false, onOpenChange, children }) {
  const [point, setXY] = useState({ x: 0, y: 0 })

  // A fresh ref object per click (even at the same coords) — the position
  // effect keys on anchor-ref identity, so a right-click while already open
  // still repositions the menu.
  const anchorRef = useMemo(
    () => ({ current: { getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0) } }),
    [point]
  )
  const setPoint = (x, y) => setXY({ x, y })

  return (
    <ContextMenuContext.Provider value={{ anchorRef, setPoint }}>
      <DropdownMenu open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
        {children}
      </DropdownMenu>
    </ContextMenuContext.Provider>
  )
}

/**
 * Right-click surface — a plain span, not a button (no aria-haspopup/expanded;
 * Radix stance). `disabled` lets the native context menu through untouched.
 */
export function ContextMenuTrigger({
  as: Comp = "span",
  disabled = false,
  onContextMenu,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  className,
  ...props
}) {
  const { open, setOpen, triggerRef, contentRef } = useDropdownMenu()
  const refs = useComposedRefs(triggerRef, props.ref)
  const { setPoint } = useContext(ContextMenuContext)
  const longPressTimer = useRef(null)
  const cancelPendingOpen = useRef(null)

  useEffect(
    () => () => {
      clearTimeout(longPressTimer.current)
      cancelPendingOpen.current?.()
    },
    []
  )

  const openAt = (x, y) => {
    setPoint(x, y)
    // An Escape or a press before the deferred open runs is the user closing
    // the menu (native light dismiss), not Chrome's contextmenu hide; the
    // re-show below must not undo it, or the menu sticks open.
    let dismissed = false
    const onKeyDown = (event) => {
      if (event.key === "Escape") dismissed = true
    }
    const onPress = () => {
      dismissed = true
    }
    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("pointerdown", onPress, true)
    // Chrome hides all auto popovers while processing the contextmenu event
    // (even when it's prevented) — opening synchronously there gets undone
    // immediately. Open in a later task, after the gesture completes.
    setTimeout(() => {
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("pointerdown", onPress, true)
      if (dismissed) return
      flushSync(() => setOpen(true))
      // Right-click while already open: state never left "open" (the native
      // hide's toggle event is queued, not yet synced), so the setOpen above
      // is a no-op — re-show the natively hidden popover directly. The
      // hide+show toggle events coalesce to open→open, which the state sync
      // ignores.
      const el = contentRef.current
      if (el && !el.matches(":popover-open")) {
        try {
          el.showPopover()
        } catch {
          /* mid-transition edge; state sync will settle it */
        }
      }
    }, 0)
  }

  // The opening pointer is usually still down when we decide to open (macOS
  // fires contextmenu on press; the long-press timer fires mid-press).
  // Opening then loses to light dismiss: the entry transition scales the menu
  // from 0.96, so the release's hit test lands outside the not-yet-full-size
  // menu and the pointerup closes it. Open once the gesture ends instead,
  // anchored at the original press point.
  const openOnGestureEnd = (x, y) => {
    cancelPendingOpen.current?.()
    const finish = () => {
      cancelPendingOpen.current?.()
      openAt(x, y)
    }
    window.addEventListener("pointerup", finish, { capture: true, once: true })
    window.addEventListener("pointercancel", finish, { capture: true, once: true })
    cancelPendingOpen.current = () => {
      cancelPendingOpen.current = null
      window.removeEventListener("pointerup", finish, { capture: true })
      window.removeEventListener("pointercancel", finish, { capture: true })
    }
  }

  const handleContextMenu = (event) => {
    onContextMenu?.(event)
    if (disabled || event.defaultPrevented) return
    event.preventDefault()
    clearTimeout(longPressTimer.current)
    // buttons !== 0 → the press is still in progress (macOS/Linux order);
    // Windows fires contextmenu after the release, where opening now is safe.
    if (event.buttons) openOnGestureEnd(event.clientX, event.clientY)
    else openAt(event.clientX, event.clientY)
  }

  // Touch/pen long-press (700ms) — iOS fires no contextmenu event. Where the
  // platform fires one anyway (Android), it lands in openAt's reopen path.
  const handlePointerDown = (event) => {
    onPointerDown?.(event)
    if (disabled || event.defaultPrevented || event.pointerType === "mouse") return
    const { clientX: x, clientY: y } = event
    clearTimeout(longPressTimer.current)
    longPressTimer.current = setTimeout(() => openOnGestureEnd(x, y), 700)
  }

  const clearLongPress = (handler) => (event) => {
    handler?.(event)
    if (event.pointerType !== "mouse") clearTimeout(longPressTimer.current)
  }

  return (
    <Comp
      data-state={open ? "open" : "closed"}
      className={className}
      onContextMenu={handleContextMenu}
      onPointerDown={handlePointerDown}
      onPointerMove={clearLongPress(onPointerMove)}
      onPointerUp={clearLongPress(onPointerUp)}
      onPointerCancel={clearLongPress(onPointerCancel)}
      {...(disabled ? { "data-disabled": "" } : {})}
      {...props}
      ref={refs}
    />
  )
}

export function ContextMenuContent({ className, ...props }) {
  const { anchorRef } = useContext(ContextMenuContext)

  // Bottom-right of the pointer, with the cursor 2px INSIDE the menu corner
  // (Windows-style), so the resting cursor is already over the menu.
  // positionAnchored flips near viewport edges since the anchor rect is a
  // point (the cursor stays inside the flipped corner too — negative offsets
  // mirror with the side).
  return (
    <DropdownMenuContent
      anchorRef={anchorRef}
      side="right"
      align="start"
      sideOffset={-2}
      alignOffset={-2}
      className={cn("context-menu", className)}
      {...props}
    />
  )
}

export {
  DropdownMenuItem as ContextMenuItem,
  DropdownMenuCheckboxItem as ContextMenuCheckboxItem,
  DropdownMenuRadioGroup as ContextMenuRadioGroup,
  DropdownMenuRadioItem as ContextMenuRadioItem,
  DropdownMenuSub as ContextMenuSub,
  DropdownMenuSubTrigger as ContextMenuSubTrigger,
  DropdownMenuSubContent as ContextMenuSubContent,
  DropdownMenuGroup as ContextMenuGroup,
  DropdownMenuLabel as ContextMenuLabel,
  DropdownMenuSeparator as ContextMenuSeparator,
  DropdownMenuShortcut as ContextMenuShortcut,
}

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useReducer,
  useRef,
} from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { usePresence } from "../../lib/use-presence.js"
import { useReturnFocus } from "../../lib/use-return-focus.js"
import { useScrollLock } from "../../lib/scroll-lock.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { usePartIds } from "../../lib/use-part-ids.js"

const DialogContext = createContext(null)
const DialogContentContext = createContext(null)
const stack = []
const positions = new WeakMap()

function showStack() {
  const dialogs = stack.filter((dialog) => dialog.isConnected && dialog.dataset.state === "open")
  const lowest = dialogs.findIndex((dialog) => !dialog.matches(":modal"))
  if (lowest < 0) return
  const raised = dialogs.slice(lowest).map((dialog) => ({ dialog, ...positions.get(dialog) }))
  for (const { dialog, focused, scrolled } of raised) {
    if (dialog.matches(":modal")) {
      const swallow = (event) => {
        if (event.target !== dialog) return
        event.stopImmediatePropagation()
        dialog.removeEventListener("close", swallow, true)
      }
      dialog.addEventListener("close", swallow, true)
      dialog.close()
    }
    dialog.removeAttribute("open")
    dialog.showModal()
    for (const layer of dialog.querySelectorAll('[popover="manual"]:popover-open')) {
      layer.hidePopover()
      layer.showPopover()
    }
    focused?.focus({ preventScroll: true })
    for (const [element, [left, top]] of scrolled) element.scrollTo({ left, top, behavior: "instant" })
  }
}

/** Internal hook for dialog-recipe reuses that must close through state so
 * the exit animation plays (e.g. drawer swipe-dismiss). */
export function useDialog() {
  return useContext(DialogContext)
}

/**
 * Controlled via `open` + `onOpenChange`, uncontrolled via `defaultOpen`.
 * Content is a native <dialog> shown with showModal(): top layer, native
 * focus containment, inert background. Esc routes through state (cancel is
 * prevented) so the exit animation plays before unmount.
 */
export function Dialog({ open, defaultOpen = false, onOpenChange, children }) {
  const [isOpen, setOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  // The trigger that opened the dialog, so focus can return to it when it
  // never took focus. Cleared on close: a later open from page state has no
  // trigger and must not return to this one.
  const openerRef = useRef(null)
  useEffect(() => {
    if (!isOpen) openerRef.current = null
  }, [isOpen])
  return (
    <DialogContext.Provider value={{ open: isOpen, setOpen, openerRef }}>
      {children}
    </DialogContext.Provider>
  )
}

export function DialogTrigger({ as: Comp = "button", onClick, ...props }) {
  const { open, setOpen, openerRef } = useContext(DialogContext)
  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      aria-haspopup="dialog"
      data-state={open ? "open" : "closed"}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented) return
        openerRef.current = event.currentTarget
        setOpen(true)
      }}
      {...props}
    />
  )
}

/** No-op compat exports: showModal() already renders in the top layer, and
 * the overlay is the <dialog>'s ::backdrop (see dialog.css). */
export function DialogPortal({ children }) {
  return children
}

export function DialogOverlay() {
  return null
}

export function DialogContent({
  showCloseButton = true,
  dismissible = true,
  className,
  children,
  ...props
}) {
  const { open, setOpen, openerRef } = useContext(DialogContext)
  const outer = useContext(DialogContentContext)
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const present = usePresence(open, ref)
  useScrollLock(present)
  useReturnFocus(present, openerRef)

  const partIds = usePartIds(titleId, descriptionId, props, "Dialog", present)

  const [nativeCloses, countNativeClose] = useReducer((count) => count + 1, 0)

  // Plain useEffect, declared after useReturnFocus: its effect must run
  // first, while the trigger still has focus, before showModal() moves it.
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const nested = stack.findIndex((dialog) => node.contains(dialog))
    stack.splice(nested < 0 ? stack.length : nested, 0, node)
    const position = { focused: null, scrolled: new Map() }
    positions.set(node, position)
    const onFocusIn = ({ target }) => {
      if (target.closest("dialog") === node) position.focused = target
    }
    const onScroll = ({ target }) => {
      if (node.open) position.scrolled.set(target, [target.scrollLeft, target.scrollTop])
    }
    node.addEventListener("focusin", onFocusIn)
    node.addEventListener("scroll", onScroll, { capture: true, passive: true })
    return () => {
      node.removeEventListener("focusin", onFocusIn)
      node.removeEventListener("scroll", onScroll, true)
      stack.splice(stack.indexOf(node), 1)
    }
  }, [present])
  useEffect(() => {
    if (open && (!outer || stack.includes(outer.ref.current))) showStack()
  }, [open, present, nativeCloses])

  if (!present) return null
  return (
    <dialog
      open
      {...partIds}
      data-state={open ? "open" : "closed"}
      className={cn("dialog", className)}
      {...props}
      ref={refs}
      onCancel={composeHandlers(props.onCancel, (event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        setOpen(false)
      })}
      onClose={composeHandlers(props.onClose, (event) => {
        if (event.target !== event.currentTarget) return
        if (!event.defaultPrevented) setOpen(false)
        countNativeClose()
      }, { always: true })}
      onPointerDown={composeHandlers(props.onPointerDown, (event) => {
        if (dismissible && isBackdropPress(event)) setOpen(false)
      })}
    >
      <DialogContentContext.Provider value={{ ref, titleId, descriptionId }}>
        {children}
        {showCloseButton && (
          <button
            type="button"
            aria-label="Close"
            className="dialog-close"
            onClick={() => setOpen(false)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        )}
      </DialogContentContext.Provider>
    </dialog>
  )
}

export function isBackdropPress(event) {
  if (event.target !== event.currentTarget) return false
  const rect = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
}

export function DialogHeader({ className, ...props }) {
  return <div className={cn("dialog-header", className)} {...props} />
}

export function DialogFooter({ className, ...props }) {
  return <div className={cn("dialog-footer", className)} {...props} />
}

export function DialogTitle({ className, ...props }) {
  const { titleId } = useContext(DialogContentContext)
  return <h2 id={titleId} className={cn("dialog-title", className)} {...props} />
}

export function DialogDescription({ className, ...props }) {
  const { descriptionId } = useContext(DialogContentContext)
  return <p id={descriptionId} className={cn("dialog-description", className)} {...props} />
}

export function DialogClose({ as: Comp = "button", onClick, ...props }) {
  const { setOpen } = useContext(DialogContext)
  return (
    <Comp
      type={typeof Comp === "string" && Comp !== "button" ? undefined : "button"}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) setOpen(false)
      }}
      {...props}
    />
  )
}

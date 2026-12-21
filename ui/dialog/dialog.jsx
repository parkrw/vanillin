import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { usePresence } from "../../lib/use-presence.js"
import { useReturnFocus } from "../../lib/use-return-focus.js"
import { useScrollLock } from "../../lib/scroll-lock.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const DialogContext = createContext(null)
const DialogContentContext = createContext(null)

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
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const present = usePresence(open, ref)
  useScrollLock(present)
  useReturnFocus(present, openerRef)

  // A dangling aria-labelledby is worse than none: it suppresses the fallback
  // naming chain, so an untitled dialog announces as unnamed instead of
  // falling back to its content. DialogTitle/DialogDescription mint those ids
  // from children, so only a committed subtree can be checked — hence a
  // layout effect (before paint) rather than render-time state.
  const [wired, setWired] = useState({ title: true, description: true })
  const warnedRef = useRef(false)
  // Each attribute is judged on its own: `??` would let an empty
  // aria-labelledby mask a real aria-label, and an empty value of either
  // names nothing, so it must not silence the warning.
  const nonEmpty = (value) => typeof value === "string" && value.trim() !== ""
  const namedByConsumer = nonEmpty(props["aria-labelledby"]) || nonEmpty(props["aria-label"])

  // No dep array: the parts can appear or disappear on any re-render, and two
  // getElementById reads are DOM reads only, so they force no layout.
  useLayoutEffect(() => {
    // Closed means the parts are not rendered, so there is nothing to read and
    // nothing to warn about — a titleless dialog reports the first time it opens.
    if (!present) return
    // Existence is not enough: a reference to an empty element names nothing,
    // so <DialogTitle>{undefined}</DialogTitle> must count as absent. Element
    // content counts alongside text, because an image-only title still carries a
    // name (alt, aria-label) that textContent cannot see — unless it is aria-hidden.
    const named = (id) => {
      const el = document.getElementById(id)
      if (el === null) return false
      if (el.textContent.trim() !== "") return true
      // No text, so any name has to come from element content — and content
      // that is entirely aria-hidden is invisible to AT and names nothing.
      return Array.from(el.children).some((child) => child.getAttribute("aria-hidden") !== "true")
    }
    const title = named(titleId)
    const description = named(descriptionId)
    setWired((prev) =>
      prev.title === title && prev.description === description ? prev : { title, description }
    )
    if (process.env.NODE_ENV !== "production") {
      if (!title && !namedByConsumer && !warnedRef.current) {
        warnedRef.current = true
        console.warn(
          "<DialogContent> has no <DialogTitle>. Screen readers will announce an unnamed " +
            "dialog — add a DialogTitle, or aria-label on DialogContent."
        )
      }
    }
  })

  // Plain useEffect, declared after useReturnFocus: its effect must run
  // first, while the trigger still has focus, before showModal() moves it.
  useEffect(() => {
    const node = ref.current
    if (present && node && !node.open) node.showModal()
  }, [present])

  if (!present) return null
  return (
    <dialog
      aria-labelledby={wired.title ? titleId : undefined}
      aria-describedby={wired.description ? descriptionId : undefined}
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
        if (event.target === event.currentTarget) setOpen(false)
      })}
      onPointerDown={composeHandlers(props.onPointerDown, (event) => {
        if (dismissible && isBackdropPress(event)) setOpen(false)
      })}
    >
      <DialogContentContext.Provider value={{ titleId, descriptionId }}>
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

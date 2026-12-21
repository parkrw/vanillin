import { createContext, useContext, useId, useLayoutEffect, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { usePresence } from "../../lib/use-presence.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const AccordionContext = createContext(null)
const AccordionItemContext = createContext(null)

/**
 * type: single | multiple. `value` is a string for single, an array for
 * multiple. `collapsible` (single only) allows closing the open item.
 * Controlled via `value` + `onValueChange`, uncontrolled via `defaultValue`.
 * Arrow keys move focus between triggers; all triggers stay tabbable.
 */
export function Accordion({
  type = "single",
  collapsible = false,
  value,
  defaultValue,
  onValueChange,
  className,
  onKeyDown,
  ...props
}) {
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const [current, setValue] = useControllableState({
    value,
    defaultValue: defaultValue ?? (type === "multiple" ? [] : ""),
    onChange: onValueChange,
  })

  const isOpen = (itemValue) =>
    type === "multiple" ? (current ?? []).includes(itemValue) : current === itemValue

  const toggleValue = (itemValue) => {
    setValue((prev) => {
      if (type === "multiple") {
        const list = prev ?? []
        return list.includes(itemValue) ? list.filter((v) => v !== itemValue) : [...list, itemValue]
      }
      if (prev === itemValue) return collapsible ? "" : prev
      return itemValue
    })
  }

  return (
    <AccordionContext.Provider value={{ isOpen, toggleValue }}>
      <div
        className={cn("accordion", className)}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented) return
          if (!event.target.classList?.contains("accordion-trigger")) return
          const triggers = Array.from(
            ref.current.querySelectorAll(".accordion-trigger:not(:disabled)")
          )
          const index = triggers.indexOf(event.target)
          let next
          if (event.key === "ArrowDown") next = triggers[(index + 1) % triggers.length]
          else if (event.key === "ArrowUp")
            next = triggers[(index - 1 + triggers.length) % triggers.length]
          else if (event.key === "Home") next = triggers[0]
          else if (event.key === "End") next = triggers[triggers.length - 1]
          else return
          event.preventDefault()
          next?.focus()
        }}
        {...props}
        ref={refs}
      />
    </AccordionContext.Provider>
  )
}

export function AccordionItem({ value, disabled = false, className, ...props }) {
  const baseId = useId()
  const { isOpen } = useContext(AccordionContext)
  const open = isOpen(value)
  return (
    <AccordionItemContext.Provider
      value={{
        value,
        open,
        disabled,
        triggerId: `${baseId}-trigger`,
        contentId: `${baseId}-content`,
      }}
    >
      <div
        data-state={open ? "open" : "closed"}
        className={cn("accordion-item", className)}
        {...props}
      />
    </AccordionItemContext.Provider>
  )
}

export function AccordionTrigger({ className, children, onClick, ...props }) {
  const { toggleValue } = useContext(AccordionContext)
  const { value, open, disabled, triggerId, contentId } = useContext(AccordionItemContext)
  return (
    <h3 className="accordion-header">
      <button
        type="button"
        id={triggerId}
        aria-expanded={open}
        aria-controls={contentId}
        data-state={open ? "open" : "closed"}
        disabled={disabled}
        className={cn("accordion-trigger", className)}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) toggleValue(value)
        }}
        {...props}
      >
        {children}
        <svg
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
      </button>
    </h3>
  )
}

export function AccordionContent({ className, children, ...props }) {
  const { open, triggerId, contentId } = useContext(AccordionItemContext)
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const present = usePresence(open, ref)
  // Content open on its first render is open at first paint: only a toggle
  // animates it. Cleared on the first unmount rather than after one effect run,
  // so a StrictMode re-run of the effect still skips the opening.
  const openOnMount = useRef(open)

  // The open/close keyframes animate to/from the measured content height.
  // scrollHeight is integer-rounded, so fractional content lands the animation
  // on a sub-pixel step; measure the real box with the animation suppressed
  // for the frame instead (layout effects run before paint, so nothing shows).
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) {
      openOnMount.current = false
      return
    }
    const prev = node.style.animation
    node.style.animation = "none"
    const height = node.getBoundingClientRect().height
    node.style.animation = prev
    node.style.setProperty("--accordion-content-height", `${height}px`)
    // Only the kit's own keyframes: finish() throws on an infinite animation a
    // consumer adds through className or style.
    if (openOnMount.current)
      for (const animation of node.getAnimations())
        if (animation.animationName === "accordion-down") animation.finish()
  }, [present])

  if (!present) return null
  return (
    <div
      role="region"
      id={contentId}
      aria-labelledby={triggerId}
      data-state={open ? "open" : "closed"}
      className="accordion-content"
      {...props}
      ref={refs}
    >
      <div className={cn("accordion-content-inner", className)}>{children}</div>
    </div>
  )
}

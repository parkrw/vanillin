import { createContext, useContext, useId, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useRovingFocus } from "../../lib/use-roving-focus.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const TabsContext = createContext(null)

/**
 * Controlled via `value` + `onValueChange`, uncontrolled via `defaultValue`.
 * Automatic activation: arrow keys move focus and activate the tab.
 */
export function Tabs({ value, defaultValue, onValueChange, className, ...props }) {
  const baseId = useId()
  const [current, setValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })
  const select = (next) => {
    if (next !== current) setValue(next)
  }
  return (
    <TabsContext.Provider value={{ current, select, baseId }}>
      <div className={cn("tabs", className)} {...props} />
    </TabsContext.Provider>
  )
}

/**
 * variant: default | underline
 */
export function TabsList({ variant = "default", className, ...props }) {
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  useRovingFocus(ref, { orientation: "horizontal", selector: '[role="tab"]' })
  return (
    <div
      role="tablist"
      className={cn("tabs-list", variant !== "default" && `tabs-list--${variant}`, className)}
      {...props}
      ref={refs}
    />
  )
}

export function TabsTrigger({ value, className, onClick, onFocus, onPointerDown, onBlur, ...props }) {
  const { current, select, baseId } = useContext(TabsContext)
  const pressRef = useRef(null)
  const active = current === value
  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-trigger-${value}`}
      aria-selected={active}
      aria-controls={`${baseId}-content-${value}`}
      data-state={active ? "active" : "inactive"}
      className={cn("tabs-trigger", className)}
      onClick={(event) => {
        const asked = pressRef.current === "asked"
        pressRef.current = null
        onClick?.(event)
        if (!event.defaultPrevented && !(asked && event.detail)) select(value)
      }}
      onPointerDown={(event) => {
        pressRef.current = "pressed"
        onPointerDown?.(event)
      }}
      onBlur={(event) => {
        pressRef.current = null
        onBlur?.(event)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        if (event.defaultPrevented) return
        if (pressRef.current === "pressed") pressRef.current = "asked"
        select(value)
      }}
      {...props}
    />
  )
}

export function TabsContent({ value, className, ...props }) {
  const { current, baseId } = useContext(TabsContext)
  if (current !== value) return null
  return (
    <div
      role="tabpanel"
      id={`${baseId}-content-${value}`}
      aria-labelledby={`${baseId}-trigger-${value}`}
      tabIndex={0}
      className={cn("tabs-content", className)}
      {...props}
    />
  )
}

import { createContext, useContext, useImperativeHandle, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useRovingFocus } from "../../lib/use-roving-focus.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useFormReset } from "../../lib/use-form-reset.js"

const RadioGroupContext = createContext(null)

/**
 * variant: default (a dot per item, labelled beside it)
 *        | segmented (items render their children as one row of fused buttons)
 * Controlled via `value` + `onValueChange`, uncontrolled via `defaultValue`.
 * Arrow keys move focus and select (roving tabindex); Tab or programmatic focus alone leaves the selection as it is.
 */
export function RadioGroup({
  value,
  defaultValue,
  onValueChange,
  variant = "default",
  name,
  form,
  className,
  onKeyDownCapture,
  ...props
}) {
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const keydown = useRef(null)
  const [current, setValue] = useControllableState({
    value,
    defaultValue,
    onChange: (next) => onValueChange?.(next ?? ""),
  })
  useRovingFocus(ref, { orientation: "both", selector: '[role="radio"]' })
  const formOwnerRef = useRef(null)
  useImperativeHandle(formOwnerRef, () => ({
    get form() {
      return form == null ? ref.current?.closest("form") : document.getElementById(form)
    },
  }), [form])
  useFormReset(formOwnerRef, () => {
    if (name && value === undefined) setValue(defaultValue)
  })
  return (
    <RadioGroupContext.Provider value={{ current, setValue, variant, keydown, name, form }}>
      <div
        role="radiogroup"
        className={cn("radio-group", variant === "segmented" && "radio-group--segmented", className)}
        onKeyDownCapture={(event) => {
          onKeyDownCapture?.(event)
          keydown.current = event.nativeEvent
        }}
        {...props}
        ref={refs}
      />
    </RadioGroupContext.Provider>
  )
}

export function RadioGroupItem({ value, disabled, className, onClick, onFocus, children, ...props }) {
  const { current, setValue, variant, keydown, name, form } = useContext(RadioGroupContext)
  const checked = current === value
  return (
    <button
      type="button"
      role="radio"
      disabled={disabled}
      aria-checked={checked}
      data-state={checked ? "checked" : "unchecked"}
      className={cn("radio-group-item", className)}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) setValue(value)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        if (keydown.current?.eventPhase) setValue(value)
      }}
      {...props}
    >
      {variant === "segmented" ? children : <span className="radio-group-indicator" />}
      {name && checked && !disabled && <input type="hidden" name={name} value={value} form={form} />}
    </button>
  )
}

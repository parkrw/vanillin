import { useRef } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useFormReset } from "../../lib/use-form-reset.js"

/**
 * Controlled via `checked` + `onCheckedChange`, uncontrolled via `defaultChecked`.
 */
export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  name,
  value,
  form,
  disabled,
  className,
  onClick,
  ...props
}) {
  const [isChecked, setChecked] = useControllableState({
    value: checked,
    defaultValue: defaultChecked,
    onChange: onCheckedChange,
  })
  const buttonRef = useRef(null)
  const refs = useComposedRefs(buttonRef, props.ref)
  useFormReset(buttonRef, () => {
    if (name && checked === undefined) setChecked(defaultChecked)
  })
  return (
    <button
      type="button"
      value={value}
      form={form}
      disabled={disabled}
      role="switch"
      aria-checked={isChecked}
      data-state={isChecked ? "checked" : "unchecked"}
      className={cn("switch", className)}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) setChecked((prev) => !prev)
      }}
      {...props}
      ref={refs}
    >
      <span className="switch-thumb" />
      {name && isChecked === true && !disabled && (
        <input type="hidden" name={name} value={value ?? "on"} form={form} />
      )}
    </button>
  )
}

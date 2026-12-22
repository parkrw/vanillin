import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"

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
    >
      <span className="switch-thumb" />
      {name && isChecked === true && !disabled && (
        <input type="hidden" name={name} value={value ?? "on"} form={form} />
      )}
    </button>
  )
}

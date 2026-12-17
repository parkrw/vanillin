import { useId } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { Checkbox } from "../checkbox/checkbox.jsx"
import { FieldDescription, FieldLegend, FieldSet } from "../field/field.jsx"
import { Label } from "../label/label.jsx"

export function CheckboxGroup({
  label,
  hint,
  options = [],
  value,
  defaultValue = [],
  onValueChange,
  all,
  disabled = false,
  className,
  ...props
}) {
  const id = useId()
  const [current, setValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })
  const held = current ?? []
  const isChecked = (option) => option.checked ?? held.includes(option.value)
  const free = disabled ? [] : options.filter((option) => !option.disabled && !option.reason)
  const enabled = free.map((option) => option.value)
  const counted = free.length ? free : options
  const allChecked =
    counted.length && counted.every((option) => isChecked(option) === true)
      ? true
      : counted.some((option) => isChecked(option))
        ? "indeterminate"
        : false

  const toggle = (v, next) =>
    setValue((prev) => {
      const list = prev ?? []
      if (!next) return list.filter((item) => item !== v)
      return list.includes(v) ? list : [...list, v]
    })

  const toggleAll = (next) =>
    setValue((prev) => {
      const list = prev ?? []
      if (!next) return list.filter((item) => !enabled.includes(item))
      return [...list, ...enabled.filter((item) => !list.includes(item))]
    })

  const row = (key, boxId, text, notes, box) => {
    const shown = notes.filter(Boolean)
    const noteId = (i) => `${boxId}-note-${i}`
    return (
      <div key={key} className="checkbox-group-item" data-disabled={box.disabled ? "" : undefined}>
        <Checkbox
          id={boxId}
          aria-describedby={shown.length ? shown.map((_, i) => noteId(i)).join(" ") : undefined}
          {...box}
        />
        <div className="checkbox-group-text">
          <Label htmlFor={boxId} className="checkbox-group-label">
            {text}
          </Label>
          {shown.map((note, i) => (
            <FieldDescription key={i} id={noteId(i)}>
              {note}
            </FieldDescription>
          ))}
        </div>
      </div>
    )
  }

  return (
    <FieldSet
      className={cn("checkbox-group", className)}
      disabled={disabled}
      aria-describedby={hint ? `${id}hint` : undefined}
      {...props}
    >
      <FieldLegend variant="label">{label}</FieldLegend>
      {hint && <FieldDescription id={`${id}hint`}>{hint}</FieldDescription>}
      {all &&
        row("all", `${id}all`, all, [], {
          checked: allChecked,
          disabled: enabled.length === 0,
          onCheckedChange: toggleAll,
        })}
      {options.map((option, index) =>
        row(`option-${option.value}`, `${id}${index}`, option.label, [option.hint, option.reason], {
          checked: isChecked(option),
          disabled: Boolean(option.disabled || option.reason),
          onCheckedChange: (next) => toggle(option.value, next),
        }),
      )}
    </FieldSet>
  )
}

import { cn } from "../../lib/cn.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { composeRefs } from "../../lib/compose-refs.js"
import { Controller, useFormContextSafe } from "../../lib/use-form.js"
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useFormField,
} from "../form/form.jsx"
import { Checkbox } from "../checkbox/checkbox.jsx"
import { Input } from "../input/input.jsx"
import { Label } from "../label/label.jsx"
import { RadioGroup, RadioGroupItem } from "../radio-group/radio-group.jsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../select/select.jsx"
import { Switch } from "../switch/switch.jsx"
import { Textarea } from "../textarea/textarea.jsx"

const both = (ours, theirs) => (arg) => {
  ours(arg)
  theirs?.(arg)
}

const registered = (field, props) => ({
  ...props,
  ...field,
  ref: composeRefs(field.ref, props.ref),
  onChange: composeHandlers(props.onChange, field.onChange),
  onBlur: composeHandlers(props.onBlur, field.onBlur),
})

/* ── control resolution ───────────────────────────────────────────── */

/**
 * Explicit `control` prop wins; otherwise fall back to the nearest
 * `<FormProvider>`.
 */
function useBoundControl(control, name) {
  const context = useFormContextSafe()
  const resolved = control || context?.control
  if (!resolved) {
    throw new Error(
      `Field "${name}" needs a \`control\` prop or a <FormProvider> ancestor`
    )
  }
  return resolved
}

/* ── FormFieldBinding ─────────────────────────────────────────────── */

/**
 * The plumbing every bound field shares: FormField → FormItem → label,
 * control, description, message — with the engine wired in.
 *
 * `controlled` picks the value channel. Native inputs (`input`, `textarea`)
 * leave it off and get `register(...)` props; anything with its own value
 * channel (Select, Checkbox, Switch, RadioGroup) sets it and gets a
 * `Controller`-managed `field`. The `<XField>` components below make that
 * choice so callers never have to.
 *
 * `render` receives `{ field, fieldState, formItemId, labelId }`. Wrap the
 * control in `<FormControl>` yourself — that is what stamps `id`,
 * `aria-describedby` and `aria-invalid` onto it. `id` is the control's id,
 * which the label follows.
 */
export function FormFieldBinding({ name, id, className, grouped, ...props }) {
  return (
    <FormField name={name}>
      <FormItem className={cn("form-field", className)} grouped={grouped} controlId={id}>
        <BoundField name={name} {...props} />
      </FormItem>
    </FormField>
  )
}

function BoundField({
  name,
  control,
  label,
  description,
  rules,
  defaultValue,
  controlled = false,
  layout = "stacked",
  render,
}) {
  const boundControl = useBoundControl(control, name)
  const { formItemId, labelId, error } = useFormField()

  const labelNode = label == null ? null : <FormLabel>{label}</FormLabel>

  const controlNode = controlled ? (
    <Controller
      name={name}
      control={boundControl}
      rules={rules}
      defaultValue={defaultValue}
      render={({ field, fieldState }) =>
        render({ field, fieldState, formItemId, labelId })
      }
    />
  ) : (
    render({
      field: boundControl.register(name, rules),
      fieldState: { error, invalid: !!error },
      formItemId,
      labelId,
    })
  )

  return (
    <>
      {layout === "inline" ? (
        <div className="form-field-row">
          {controlNode}
          {labelNode}
        </div>
      ) : (
        <>
          {labelNode}
          {controlNode}
        </>
      )}
      {description == null ? null : (
        <FormDescription>{description}</FormDescription>
      )}
      <FormMessage />
    </>
  )
}

/* ── register-path fields ─────────────────────────────────────────── */

export function TextField({
  name,
  control,
  label,
  description,
  rules,
  ...props
}) {
  return (
    <FormFieldBinding
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      render={({ field }) => <FormControl as={Input} {...registered(field, props)} />}
    />
  )
}

export function TextareaField({
  name,
  control,
  label,
  description,
  rules,
  ...props
}) {
  return (
    <FormFieldBinding
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      render={({ field }) => <FormControl as={Textarea} {...registered(field, props)} />}
    />
  )
}

/* ── Controller-path fields ───────────────────────────────────────── */

/*
 * These four have a value channel the DOM does not carry, so `register`'s
 * ref/onChange pair cannot see them: Select, Checkbox and Switch render
 * buttons, RadioGroup a div. `Controller` owns their value instead.
 * `field.ref` is deliberately not forwarded — it would hand the engine a
 * <button> to read a `value` off, and Controller-managed fields are skipped
 * by the DOM read anyway.
 */

/**
 * `items` is `[{ value, label, disabled? }]`. Pass `children` instead to
 * build the list yourself (groups, separators, custom items).
 */
export function SelectField({
  name,
  control,
  label,
  description,
  rules,
  defaultValue = "",
  placeholder,
  items,
  children,
  onValueChange,
  ...props
}) {
  return (
    <FormFieldBinding
      controlled
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      defaultValue={defaultValue}
      render={({ field, formItemId }) => (
        <Select
          value={field.value ?? ""}
          onValueChange={both(field.onChange, onValueChange)}
          onOpenChange={(open) => {
            // The trigger's blur, as the listbox takes focus, is what touches
            // the field, so that onTouched revalidates the pick. A click does
            // not focus the trigger in Safari, so no blur comes.
            if (open && document.activeElement?.id !== formItemId) field.onBlur()
          }}
        >
          <FormControl as={SelectTrigger} {...props} onBlur={composeHandlers(props.onBlur, field.onBlur)}>
            <SelectValue placeholder={placeholder} />
          </FormControl>
          <SelectContent>
            {children ??
              items?.map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  disabled={item.disabled}
                >
                  {item.label ?? item.value}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      )}
    />
  )
}

export function CheckboxField({
  name,
  control,
  label,
  description,
  rules,
  defaultValue = false,
  ...props
}) {
  return (
    <FormFieldBinding
      controlled
      layout="inline"
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      defaultValue={defaultValue}
      render={({ field }) => (
        <FormControl
          as={Checkbox}
          checked={field.value ?? false}
          {...props}
          onCheckedChange={both(field.onChange, props.onCheckedChange)}
          onBlur={composeHandlers(props.onBlur, field.onBlur)}
        />
      )}
    />
  )
}

export function SwitchField({
  name,
  control,
  label,
  description,
  rules,
  defaultValue = false,
  ...props
}) {
  return (
    <FormFieldBinding
      controlled
      layout="inline"
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      defaultValue={defaultValue}
      render={({ field }) => (
        <FormControl
          as={Switch}
          checked={field.value ?? false}
          {...props}
          onCheckedChange={both(field.onChange, props.onCheckedChange)}
          onBlur={composeHandlers(props.onBlur, field.onBlur)}
        />
      )}
    />
  )
}

/**
 * `items` is `[{ value, label, disabled? }]`. The group is a div, so
 * `<label for>` cannot reach it — `grouped` switches `ui/form` to
 * `aria-labelledby`. The explicit `aria-labelledby` below is the same id and
 * is now redundant; it stays as belt-and-braces for anyone lifting this
 * `render` out on its own.
 */
export function RadioGroupField({
  name,
  control,
  label,
  description,
  rules,
  defaultValue = "",
  items = [],
  ...props
}) {
  return (
    <FormFieldBinding
      controlled
      grouped
      name={name}
      id={props.id}
      control={control}
      label={label}
      description={description}
      rules={rules}
      defaultValue={defaultValue}
      render={({ field, formItemId, labelId }) => (
        <FormControl
          as={RadioGroup}
          value={field.value ?? ""}
          aria-labelledby={labelId}
          {...props}
          onValueChange={both(field.onChange, props.onValueChange)}
          onBlur={composeHandlers(props.onBlur, field.onBlur)}
        >
          {items.map((item) => {
            const itemId = `${formItemId}-${item.value}`
            return (
              <div className="form-field-option" key={item.value}>
                <RadioGroupItem
                  id={itemId}
                  value={item.value}
                  disabled={item.disabled}
                />
                <Label htmlFor={itemId}>{item.label ?? item.value}</Label>
              </div>
            )
          })}
        </FormControl>
      )}
    />
  )
}

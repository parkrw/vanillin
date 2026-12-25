import {
  Children,
  cloneElement,
  createContext,
  createElement,
  useActionState,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
} from "react"
import { useFormStatus } from "react-dom"
import { cn } from "../../lib/cn.js"
import { FieldDescription, FieldError } from "../field/field.jsx"
import { Label } from "../label/label.jsx"

/* ── path helper (inlined — ui/form must never import lib/use-form) ── */

function getByPath(obj, path) {
  if (obj == null || !path) return undefined
  return path.split(".").reduce((cur, key) => cur?.[key], obj)
}

/* ── contexts ─────────────────────────────────────────────────────── */

const FormContext = createContext(null)
const FormFieldContext = createContext(null)
const FormItemContext = createContext(null)

/* ── useFormField ─────────────────────────────────────────────────── */

export function useFormField() {
  const form = useContext(FormContext)
  const field = useContext(FormFieldContext)
  const item = useContext(FormItemContext)

  if (!field) {
    throw new Error("useFormField must be used within a FormField")
  }

  const { name } = field
  const { id, formItemId, grouped = false } = item || {}
  const raw = getByPath(form?.formState?.errors, name)
  const error =
    raw && typeof raw === "object" && "message" in raw ? raw : undefined

  return {
    name,
    id,
    formItemId,
    formDescriptionId: id ? `${id}-form-item-description` : undefined,
    formMessageId: id ? `${id}-form-item-message` : undefined,
    labelId: id ? `${id}-form-item-label` : undefined,
    grouped,
    error,
  }
}

/* ── Form ─────────────────────────────────────────────────────────── */

export function Form({ form, action, className, children, ...props }) {
  if (action) {
    return (
      <ActionForm action={action} className={className} {...props}>
        {children}
      </ActionForm>
    )
  }

  const formState = form?.formState || { errors: {} }
  return (
    <FormContext.Provider value={{ formState }}>
      <form className={cn("form", className)} {...props}>
        {children}
      </form>
    </FormContext.Provider>
  )
}

/** Internal component — uses useActionState (hook rules require a stable component). */
function ActionForm({ action, className, children, ...props }) {
  const [state, formAction] = useActionState(action, null)
  const formState = {
    errors: state?.errors || {},
    isSubmitting: false,
  }
  return (
    <FormContext.Provider value={{ formState }}>
      <form action={formAction} className={cn("form", className)} {...props}>
        {children}
      </form>
    </FormContext.Provider>
  )
}

/* ── FormField ────────────────────────────────────────────────────── */

export function FormField({ name, children }) {
  return (
    <FormFieldContext.Provider value={{ name }}>
      {children}
    </FormFieldContext.Provider>
  )
}

/* ── FormItem ─────────────────────────────────────────────────────── */

/**
 * `grouped` marks a field whose control is a group element rather than a
 * labelable one — `<div role="radiogroup">`, a fieldset-alike. `<label for>`
 * cannot bind to those, so the wiring switches to `aria-labelledby`. It has to
 * be declared here: only an ancestor can tell `FormLabel` what the control
 * will turn out to be.
 *
 * `controlId` is the control's id, known here so that the label's `for` is
 * right in server HTML. An `id` on the control itself arrives in an effect.
 */
export function FormItem({ className, grouped = false, controlId, ...props }) {
  const id = useId()
  const formItemId = controlId || `${id}-form-item`
  const [controlIds] = useState(() => new Map())
  const [labelFor, setLabelFor] = useState()
  const trackControl = useCallback((key, id) => {
    if (id) controlIds.set(key, id)
    else controlIds.delete(key)
    const ids = [...controlIds.values()]
    // querySelector answers in document order, so the label takes the first.
    // It finds nothing in a shadow root, where the first to mount stands in.
    const selector = ids.map((id) => `#${CSS.escape(id)}`).join()
    const first = (ids.length > 1 && document.querySelector(selector)?.id) || ids[0]
    setLabelFor(first === formItemId ? undefined : first)
  }, [controlIds, formItemId])
  return (
    <FormItemContext.Provider value={{ id, grouped, formItemId, labelFor, trackControl }}>
      <div className={cn("form-item", className)} {...props} />
    </FormItemContext.Provider>
  )
}

/* ── FormLabel ────────────────────────────────────────────────────── */

export function FormLabel({ className, ...props }) {
  const { formItemId, labelId, grouped, error } = useFormField()
  const { labelFor } = useContext(FormItemContext) || {}
  return (
    <Label
      htmlFor={grouped ? undefined : labelFor || formItemId}
      id={grouped ? labelId : undefined}
      className={cn("form-label", error && "form-label--error", className)}
      data-error={error ? "" : undefined}
      {...props}
    />
  )
}

/* ── FormControl ──────────────────────────────────────────────────── */

export function FormControl({ as: Component, children, ...props }) {
  const { formItemId, formDescriptionId, formMessageId, labelId, grouped, error } =
    useFormField()
  const { trackControl } = useContext(FormItemContext) || {}
  const key = useId()

  const child = Component ? null : Children.only(children)
  const id = child?.props.id || props.id || formItemId

  // No deps: a control moved among its siblings changes no value of its own.
  useLayoutEffect(() => trackControl?.(key, id))
  useLayoutEffect(() => () => trackControl?.(key), [trackControl, key])

  const describedBy =
    [
      props["aria-describedby"],
      child?.props["aria-describedby"],
      formDescriptionId,
      error ? formMessageId : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined

  const ids = { id, "aria-describedby": describedBy }
  const ariaProps = {
    "aria-invalid": error ? true : undefined,
    // A grouped control gets no `<label for>`, so name it from the label.
    "aria-labelledby": grouped ? labelId : undefined,
  }

  if (child) return cloneElement(child, { ...ariaProps, ...ids })
  return createElement(Component, { ...ariaProps, ...props, ...ids }, children)
}

/* ── FormDescription ──────────────────────────────────────────────── */

export function FormDescription({ className, ...props }) {
  const { formDescriptionId } = useFormField()
  return (
    <FieldDescription
      id={formDescriptionId}
      className={cn("form-description", className)}
      {...props}
    />
  )
}

/* ── FormMessage ──────────────────────────────────────────────────── */

export function FormMessage({ className, children, ...props }) {
  const { error, formMessageId } = useFormField()
  // The engine's error wins over children — the opposite of FieldError's own
  // precedence, so resolve here and hand it a single body. FieldError renders
  // nothing when the body is empty.
  const body = error?.message || children

  return (
    <FieldError
      as="p"
      id={formMessageId}
      className={cn("form-message", className)}
      {...props}
    >
      {body}
    </FieldError>
  )
}

/* ── FormSubmit ────────────────────────────────────────────────────── */

export function FormSubmit({
  className,
  pending: pendingContent,
  children,
  ...props
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      className={cn("form-submit", className)}
      disabled={pending}
      aria-disabled={pending || undefined}
      data-pending={pending ? "" : undefined}
      {...props}
    >
      {pending && pendingContent ? pendingContent : children}
    </button>
  )
}

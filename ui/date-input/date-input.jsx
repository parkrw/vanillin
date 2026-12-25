import { useRef, useState, useId } from "react"
import { cn } from "../../lib/cn.js"
import { useLocale } from "../../lib/direction.jsx"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { parseDate, formatDateLocale } from "../../lib/parse-date.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useFormReset } from "../../lib/use-form-reset.js"

const dateOrNull = (date) => (date && !isNaN(date) ? date : null)

/**
 * DateInput — a typeable date field that parses natural language and
 * numeric dates on blur or Enter, reformats to the locale's canonical form,
 * and announces its interpretation via a live region.
 *
 * Props:
 *   value / defaultValue  — controlled / uncontrolled Date
 *   onValueChange         — (date: Date | null) => void
 *   locale                — BCP 47 tag
 *   placeholder           — input placeholder
 *   className             — extra class on the wrapper
 *   disabled              — disables the input
 *   ...rest               — forwarded to the <input>
 */
export function DateInput({
  value,
  defaultValue,
  onValueChange,
  locale: localeProp,
  placeholder = "Type a date…",
  className,
  disabled,
  id: idProp,
  onBlur,
  ...rest
}) {
  const providerLocale = useLocale()
  const locale = localeProp ?? providerLocale ?? "en-US"
  const autoId = useId()
  const liveId = idProp ? `${idProp}-live` : `${autoId}-live`

  const initial = dateOrNull(defaultValue)
  const [held, setDate] = useControllableState({
    value,
    defaultValue: initial,
    onChange: onValueChange,
  })
  const date = dateOrNull(held)

  const shown = date ? formatDateLocale(date, locale) : ""
  // The raw text the user sees — kept separate from the Date value
  // so unparseable text is never silently discarded.
  const [text, setText] = useState(shown)
  const [error, setError] = useState(null)
  const [announcement, setAnnouncement] = useState("")
  const [syncedShown, setSyncedShown] = useState(shown)
  const [awaitedShown, setAwaitedShown] = useState(null)
  const [edited, setEdited] = useState(false)
  const inputRef = useRef(null)
  const refs = useComposedRefs(inputRef, rest.ref)

  if (shown !== syncedShown) {
    setSyncedShown(shown)
    setAwaitedShown(null)
    if (shown !== awaitedShown && (text !== shown || error)) {
      setText(shown)
      setError(null)
      setAnnouncement("")
    }
  }

  useFormReset(inputRef, () => {
    if (value === undefined)
      setDate((prev) => (prev?.getTime() === initial?.getTime() ? prev : initial))
    setError(null)
    setAnnouncement("")
    setAwaitedShown(null)
    setSyncedShown(null)
  })

  function handleChange(e) {
    setText(e.target.value)
    setEdited(true)
    // Clear error while typing
    if (error) setError(null)
  }

  function commit() {
    const trimmed = text.trim()
    setEdited(false)
    setAwaitedShown(null)
    if (trimmed === shown) {
      setText(shown)
      setAnnouncement(shown && `Date set to ${shown}`)
      return true
    }
    if (!trimmed) {
      // Clearing the field
      setDate(null)
      setAwaitedShown("")
      setError(null)
      setAnnouncement("")
      return true
    }

    const result = parseDate(trimmed, { locale })

    if (result) {
      setDate(result.date)
      const formatted = formatDateLocale(result.date, locale)
      setText(formatted)
      setAwaitedShown(formatted)
      setError(null)
      // Announce interpretation for screen readers
      setAnnouncement(`Date set to ${formatted}`)
    } else {
      // Keep the text as-is, mark invalid
      if (date) setDate(null)
      setAwaitedShown("")
      setError("Unrecognised date format")
      setAnnouncement("Unrecognised date format")
    }
    return !!result
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229 && !commit())
      e.preventDefault()
  }

  return (
    <div className={cn("date-input", className)}>
      <input
        type="text"
        inputMode="text"
        className="date-input-field"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? liveId : undefined}
        id={idProp}
        {...rest}
        ref={refs}
        onChange={composeHandlers(rest.onChange, handleChange)}
        onBlur={(event) => {
          if (edited || awaitedShown === null) commit()
          onBlur?.(event)
        }}
        onKeyDown={composeHandlers(rest.onKeyDown, handleKeyDown)}
      />
      {/* Live region: announces parsed result or error */}
      <div
        id={liveId}
        className="date-input-live"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>
    </div>
  )
}

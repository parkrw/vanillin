import { useId, useImperativeHandle, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useDirection, useLocale } from "../../lib/direction.jsx"
import { formatCompact } from "../../lib/format.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useFormReset } from "../../lib/use-form-reset.js"
import { Input } from "../input/input.jsx"

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function decimalPlaces(value) {
  const [mantissa, exponent] = String(value).split("e")
  return Math.max(0, (mantissa.split(".")[1] ?? "").length - Number(exponent ?? 0))
}

function snapToStep(value, min, max, step) {
  const snapped = min + Math.round((value - min) / step) * step
  const places = Math.min(100, Math.max(decimalPlaces(min), decimalPlaces(step)))
  return clamp(Number(snapped.toFixed(places)), min, max)
}

function tickValues(min, max, tickStep, tickCount) {
  const spacing = tickStep ?? (max - min) / (Math.floor(tickCount) - 1)
  if (!(max > min && spacing > 0 && Number.isFinite(spacing))) return []
  const origin = tickStep == null ? min : 0
  const first = Math.ceil((min - origin) / spacing)
  const last = Math.floor((max - origin) / spacing)
  const between = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) =>
    Number((origin + (first + i) * spacing).toFixed(10)) || 0,
  ).filter((mark) => Math.min(mark - min, max - mark) / spacing > 0.5 - 1e-6)
  return [min, ...between, max]
}

function tickTexts(marks, locale) {
  const write = (decimals) =>
    marks.map((mark) => {
      const places = (String(mark).split(".")[1] || "").length
      return formatCompact(mark, { locale, decimals: places > 6 ? decimals : Math.max(decimals, places) })
    })
  const exact = write(10)
  const short = write(2)
  for (let decimals = 1; decimals < 10; decimals++) {
    const texts = write(decimals).map((text, i) => (short[i] === exact[i] ? short[i] : text))
    if (new Set(texts).size === marks.length) return texts
  }
  return exact
}

function thumbName(props, id, index, count) {
  const suffix = count === 1 ? "" : count === 2 ? ["minimum", "maximum"][index] : `${index + 1} of ${count}`
  if (!props["aria-labelledby"]) {
    return { "aria-label": [props["aria-label"], suffix].filter(Boolean).join(" ") || undefined }
  }
  return suffix
    ? { "aria-labelledby": `${props["aria-labelledby"]} ${id}`, "aria-label": suffix }
    : { "aria-labelledby": props["aria-labelledby"] }
}

/**
 * Controlled via `value` + `onValueChange`, uncontrolled via `defaultValue`;
 * both accept a number or an array (one thumb per entry). Thumbs move by
 * pointer drag and Arrow/PageUp/PageDown/Home/End keys (Shift = 10× step);
 * `onValueCommit` fires at the end of a drag and after a key, with the value
 * asked for, when that is no longer the one the drag or key started with. It
 * can be a value the owner refused in `onValueChange`.
 */
export function Slider({
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  tickStep,
  tickCount,
  tickLabels = false,
  disabled = false,
  orientation = "horizontal",
  name,
  form,
  className,
  ...props
}) {
  const dir = useDirection()
  const locale = useLocale()
  const thumbIdBase = useId()
  const [values = [min], setValues] = useControllableState({
    value: value === undefined ? undefined : [].concat(value),
    defaultValue: defaultValue === undefined ? undefined : [].concat(defaultValue),
    onChange: onValueChange,
  })
  const rootRef = useRef(null)
  const refs = useComposedRefs(rootRef, props.ref)
  const thumbRefs = useRef([])
  const dragIndexRef = useRef(-1)
  const grabRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const valuesRef = useRef(values)
  valuesRef.current = values
  const startRef = useRef(null)
  const formOwnerRef = useRef(null)
  useImperativeHandle(formOwnerRef, () => ({
    get form() {
      return form == null ? rootRef.current?.closest("form") : document.getElementById(form)
    },
  }), [form])
  useFormReset(formOwnerRef, () => {
    if (!name || value !== undefined) return
    const initial = [].concat(defaultValue ?? min)
    if (initial.join() !== values.join()) setValues(initial)
  })

  const horizontal = orientation === "horizontal"
  const disabledAttrs = disabled ? { "data-disabled": "" } : {}

  /** Clamp between neighbour thumbs, update state, return the new array
   * synchronously so commit handlers don't read a stale render. */
  function setThumbValue(index, next) {
    const prev = valuesRef.current
    const lower = prev[index - 1] ?? min
    const upper = prev[index + 1] ?? max
    const resolved = clamp(next, lower, upper)
    if (resolved === prev[index]) return prev
    const updated = [...prev]
    updated[index] = resolved
    startRef.current ??= prev
    valuesRef.current = updated
    setValues(updated)
    return updated
  }

  /** The unsnapped value whose thumb would be centered on the pointer. */
  function pointerValue(event) {
    const rect = rootRef.current.getBoundingClientRect()
    const thumb = thumbRefs.current[0]?.getBoundingClientRect()
    const [along, length, size = 0] = horizontal
      ? [event.clientX - rect.left, rect.width, thumb?.width]
      : [rect.bottom - event.clientY, rect.height, thumb?.height]
    let ratio = (along - size / 2) / Math.max(1, length - size)
    if (horizontal && dir === "rtl") ratio = 1 - ratio
    return min + ratio * (max - min)
  }

  function unstack(index, next) {
    const prev = valuesRef.current
    while (next > prev[index] && prev[index + 1] === prev[index]) index++
    while (next < prev[index] && prev[index - 1] === prev[index]) index--
    return index
  }

  function thumbNear(next) {
    const nearest = valuesRef.current.reduce(
      (closest, current, i) =>
        Math.abs(current - next) < Math.abs(valuesRef.current[closest] - next) ? i : closest,
      0,
    )
    return unstack(nearest, next)
  }

  function handlePointerDown(event) {
    if (disabled || event.button !== 0) return
    event.preventDefault()
    if (dragIndexRef.current < 0) valuesRef.current = values
    const at = pointerValue(event)
    const next = snapToStep(at, min, max, step)
    const pressed = thumbRefs.current.indexOf(event.target)
    const pick = () => (pressed < 0 ? thumbNear(next) : pressed)
    flushSync(() => thumbRefs.current[pick()]?.focus())
    const index = pick()
    dragIndexRef.current = index
    const held = valuesRef.current[index]
    grabRef.current = pressed < 0 ? null : { held, offset: held - at }
    setDragging(true)
    rootRef.current.setPointerCapture(event.pointerId)
    thumbRefs.current[index]?.focus()
    if (pressed < 0) setThumbValue(index, next)
  }

  function handlePointerMove(event) {
    if (dragIndexRef.current < 0) return
    const { held, offset = 0 } = grabRef.current ?? {}
    const at = pointerValue(event) + offset
    let next = snapToStep(at, min, max, step)
    if (Math.abs(at - held) < Math.abs(at - next)) next = held
    let index = dragIndexRef.current
    setThumbValue(index, next)
    for (let to = unstack(index, next); to !== index; to = unstack(index, next)) {
      index = to
      setThumbValue(index, next)
    }
    if (index === dragIndexRef.current) return
    dragIndexRef.current = index
    thumbRefs.current[index]?.focus()
  }

  function handlePointerUp(event) {
    if (dragIndexRef.current < 0) return
    dragIndexRef.current = -1
    setDragging(false)
    if (rootRef.current.hasPointerCapture(event.pointerId)) {
      rootRef.current.releasePointerCapture(event.pointerId)
    }
    const start = startRef.current
    startRef.current = null
    if (start && start.join() !== valuesRef.current.join()) onValueCommit?.(valuesRef.current)
  }

  function handleThumbKeyDown(event, index) {
    if (disabled) return
    const increment = horizontal && dir === "rtl" ? -1 : 1
    const stepsByKey = {
      ArrowRight: increment,
      ArrowUp: 1,
      ArrowLeft: -increment,
      ArrowDown: -1,
      PageUp: 10,
      PageDown: -10,
    }
    let next
    if (event.key === "Home") next = min
    else if (event.key === "End") next = max
    else if (event.key in stepsByKey) {
      const multiplier = event.shiftKey && !event.key.startsWith("Page") ? 10 : 1
      next = snapToStep(values[index] + stepsByKey[event.key] * multiplier * step, min, max, step)
    } else return
    event.preventDefault()
    if (dragIndexRef.current < 0) valuesRef.current = values
    const before = valuesRef.current
    const updated = setThumbValue(index, next)
    if (updated === before) return
    startRef.current = null
    onValueCommit?.(updated)
  }

  const percentOf = (current) => ((current - min) / (max - min)) * 100
  const percents = values.map(percentOf)
  const rangeStart = values.length > 1 ? Math.min(...percents) : 0
  const rangeEnd = 100 - Math.max(...percents)
  const rangeStyle = horizontal
    ? dir === "rtl"
      ? { right: `${rangeStart}%`, left: `${rangeEnd}%` }
      : { left: `${rangeStart}%`, right: `${rangeEnd}%` }
    : { bottom: `${rangeStart}%`, top: `${rangeEnd}%` }
  // Keep the thumb inside the track: shift by half its size at 0%, −half at
  // 100% (Radix's in-bounds offset), on top of the -50% centering. A tick
  // shifts with it, so a press on the track at a mark sets the mark's value.
  const placeAt = (current) => {
    const percent = horizontal && dir === "rtl" ? 100 - percentOf(current) : percentOf(current)
    return {
      [horizontal ? "left" : "bottom"]: `calc(${percent}% + ${0.5 - percent / 100} * var(--slider-thumb-size, 1rem))`,
    }
  }
  const ticks = tickValues(min, max, tickStep, tickCount)
  const tickText = tickLabels ? tickTexts(ticks, locale) : []

  return (
    <span
      data-orientation={orientation}
      {...(dragging ? { "data-dragging": "" } : {})}
      {...disabledAttrs}
      className={cn("slider", className)}
      {...props}
      ref={refs}
      onPointerDown={composeHandlers(props.onPointerDown, handlePointerDown)}
      onPointerMove={composeHandlers(props.onPointerMove, handlePointerMove)}
      onPointerUp={composeHandlers(props.onPointerUp, handlePointerUp, { always: true })}
      onPointerCancel={composeHandlers(props.onPointerCancel, handlePointerUp, { always: true })}
      style={tickText.length ? { ...props.style, "--slider-tick-chars": Math.max(...tickText.map((text) => text.length)) } : props.style}
    >
      <span className="slider-track" data-orientation={orientation} {...disabledAttrs}>
        <span className="slider-range" data-orientation={orientation} {...disabledAttrs} style={rangeStyle} />
      </span>
      {ticks.length > 0 && (
        <span className="slider-ticks" data-orientation={orientation} aria-hidden="true">
          {ticks.map((mark, index) => (
            <span key={mark} className="slider-tick" data-orientation={orientation} style={placeAt(mark)}>
              {tickLabels && <span className="slider-tick-label">{tickText[index]}</span>}
            </span>
          ))}
        </span>
      )}
      {values.map((current, index) => {
        const thumbId = `${thumbIdBase}-${index}`
        return (
          <span
            key={index}
            ref={(node) => {
              thumbRefs.current[index] = node
            }}
            id={thumbId}
            role="slider"
            {...thumbName(props, thumbId, index, values.length)}
            aria-describedby={props["aria-describedby"]}
            aria-invalid={props["aria-invalid"]}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={current}
            aria-orientation={orientation}
            aria-disabled={disabled || undefined}
            tabIndex={disabled ? undefined : 0}
            data-orientation={orientation}
            {...disabledAttrs}
            className="slider-thumb"
            style={placeAt(current)}
            onKeyDown={(event) => handleThumbKeyDown(event, index)}
          />
        )
      })}
      {name && !disabled && values.map((current, index) => (
        <input key={index} type="hidden" name={name} value={current} form={form} />
      ))}
    </span>
  )
}

export function SliderInput({
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  index = 0,
  id,
  className,
  onChange,
  onBlur,
  onKeyDown,
  onMouseDown,
  ...props
}) {
  const fallbackId = useId()
  const inputId = id ?? fallbackId
  const [draft, setDraft] = useState(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [stepping, setStepping] = useState(false)
  const values = [].concat(value ?? min)
  const current = values[index]
  const steps = (current - min) / step
  const onGrid = Math.abs(steps - Math.round(steps)) < 1e-6
  const named = props["aria-label"] || props["aria-labelledby"]

  function commit() {
    setStepping(false)
    const text = draftRef.current
    if (text === null) return
    draftRef.current = null
    setDraft(null)
    const typed = Number(text)
    if (text === "" || !Number.isFinite(typed)) return
    const next = clamp(snapToStep(typed, min, max, step), values[index - 1] ?? min, values[index + 1] ?? max)
    if (next === current) return
    onValueChange?.(Array.isArray(value) ? values.map((entry, i) => (i === index ? next : entry)) : next)
  }

  return (
    <Input
      inputMode={min < 0 ? undefined : Number.isInteger(step) && Number.isInteger(min) ? "numeric" : "decimal"}
      {...props}
      {...(named ? thumbName(props, inputId, index, values.length) : {})}
      id={inputId}
      type="number"
      className={cn("slider-input", className)}
      min={min}
      max={max}
      step={onGrid || stepping ? step : "any"}
      value={draft ?? String(current)}
      onChange={(event) => {
        onChange?.(event)
        setDraft(event.target.value)
      }}
      onMouseDown={(event) => {
        onMouseDown?.(event)
        if (!event.defaultPrevented) setStepping(true)
      }}
      onBlur={(event) => {
        onBlur?.(event)
        commit()
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented) return
        setStepping(true)
        if (event.key === "Enter") commit()
        else if (event.key === "Escape" && draft !== null) {
          event.preventDefault()
          setDraft(null)
        }
      }}
    />
  )
}

import { useId, useLayoutEffect, useMemo, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { composeRefs } from "../../lib/compose-refs.js"
import { Button } from "../button/button.jsx"

const TABBABLE = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[contenteditable]:not([contenteditable="false"])',
  "[tabindex]",
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(", ")

const across = (cols) => (Number.isInteger(cols) && cols >= 1 ? cols : 1)

const removeIn = (row) => row?.querySelector(":scope > .field-list-remove") ?? null

const firstIn = (row) => row?.querySelector(":scope > .field-list-fields")?.querySelector(TABBABLE) ?? null

const unclaimed = (...targets) =>
  !document.activeElement || targets.some((target) => target && document.activeElement.contains(target))

export function FieldList({
  label,
  items = [],
  renderItem,
  onAdd,
  onRemove,
  addLabel,
  addVariant = "outline",
  addReason,
  min = 0,
  pinned,
  max = Infinity,
  cols = 1,
  disabled = false,
  className,
  style,
  ref,
  ...props
}) {
  const reasonId = useId()
  const rootRef = useRef(null)
  const rootRefs = useMemo(() => composeRefs(rootRef, ref), [ref])
  const rowsRef = useRef(null)
  const addRef = useRef(null)
  const pending = useRef(null)
  const drawn = useRef(items.map((item) => item.key))
  const reason = disabled ? null : addReason || (items.length >= max ? `At most ${max}.` : null)

  useLayoutEffect(() => {
    const keys = items.map((item) => item.key)
    const before = drawn.current
    if (keys.length === before.length && keys.every((key, at) => key === before[at])) return
    drawn.current = keys
    const last = pending.current
    pending.current = null
    const rows = rowsRef.current ? [...rowsRef.current.children] : []
    if (last?.added && unclaimed(addRef.current, rootRef.current)) {
      const row = rows[keys.findIndex((key) => !before.includes(key))]
      firstIn(row)?.focus()
    } else if (last && !keys.includes(last.removed) && unclaimed(rootRef.current)) {
      const [prev, next] = [rows[last.at - 1], rows[last.at]]
      ;(removeIn(prev) ?? removeIn(next) ?? addRef.current ?? firstIn(prev) ?? firstIn(next))?.focus()
    }
  })

  if (items.length === 0 && !onAdd) return null

  return (
    <div
      ref={rootRefs}
      className={cn("field-list", onRemove && "field-list--removable", className)}
      data-disabled={disabled ? "" : undefined}
      style={{ ...style, "--field-list-cols": across(cols) }}
      {...props}
    >
      {items.length > 0 && (
        <div ref={rowsRef} className="field-list-rows">
          {items.map((item, index) => (
            <div key={item.key} className="field-list-row">
              <div className="field-list-fields">{renderItem(item, index)}</div>
              {onRemove && index >= min && !pinned?.(item, index) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="field-list-remove"
                  aria-label={`Remove ${label} ${index + 1}`}
                  disabled={disabled}
                  onClick={() => {
                    pending.current = { removed: item.key, at: index }
                    onRemove(item, index)
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {onAdd && (
        <Button
          ref={addRef}
          type="button"
          variant={addVariant}
          size="sm"
          className="field-list-add"
          disabled={disabled}
          aria-disabled={reason ? "true" : undefined}
          aria-describedby={reason ? reasonId : undefined}
          onClick={() => {
            if (reason) return
            pending.current = { added: true }
            onAdd()
          }}
        >
          {addLabel ?? `Add ${label}`}
        </Button>
      )}
      {onAdd && reason && (
        <p id={reasonId} className="field-list-reason">
          {reason}
        </p>
      )}
    </div>
  )
}

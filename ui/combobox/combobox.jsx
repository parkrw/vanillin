import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { cn } from "../../lib/cn.js"
import { Chip } from "../badge/badge.jsx"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useAnchorPosition } from "../../lib/use-anchor-position.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useFormReset } from "../../lib/use-form-reset.js"

const ComboboxContext = createContext(null)

function getOptions(popupEl) {
  if (!popupEl) return []
  return [...popupEl.querySelectorAll('[role="option"]')].filter(
    (el) => !el.hasAttribute("aria-disabled") && !el.hidden
  )
}

function normalizeItem(item) {
  return typeof item === "string" ? { value: item, label: item } : item
}

/**
 * Root — value, open, and inputValue are all controllable. The popup is
 * always mounted (popover recipe). Focus never leaves the input: options
 * carry a highlight (root state, option DOM id) surfaced through
 * aria-activedescendant, not real focus. `query` is the active filter and
 * is separate from `inputValue` — it resets on close so a selected label
 * never filters the reopened list.
 */
export function Combobox({
  value,
  defaultValue,
  onValueChange,
  open,
  defaultOpen = false,
  onOpenChange,
  inputValue,
  defaultInputValue = "",
  onInputValueChange,
  items,
  autoHighlight = false,
  multiple = false,
  showClear = false,
  name,
  required,
  form,
  disabled = false,
  ref,
  children,
  // Leftover props (id, aria-*, …) forward to the input — the root renders
  // no DOM node of its own, and dropping them silently breaks FormControl.
  ...rootProps
}) {
  const effectiveDefault = defaultValue !== undefined ? defaultValue : (multiple ? [] : "")
  const [currentValue, setValue] = useControllableState({
    value,
    defaultValue: effectiveDefault,
    onChange: onValueChange,
  })
  const [isOpen, setOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const [currentInput, setInputValue] = useControllableState({
    value: inputValue,
    defaultValue: defaultInputValue,
    onChange: onInputValueChange,
  })
  const [query, setQuery] = useState("")
  const [highlightedId, setHighlightedId] = useState(null)
  const [empty, setEmpty] = useState(false)
  const anchorRef = useRef(null)
  const inputRef = useRef(null)
  const contentRef = useRef(null)
  const listId = useId()
  const [labels, setLabels] = useState({})

  const registerLabel = useCallback((itemValue, label) => {
    setLabels((prev) => (prev[itemValue] === label ? prev : { ...prev, [itemValue]: label }))
  }, [])

  const getLabel = useCallback(
    (itemValue) =>
      items?.map(normalizeItem).find((item) => item.value === itemValue)?.label ??
      (Object.hasOwn(labels, itemValue) ? labels[itemValue] : undefined),
    [items, labels]
  )

  const matches = useCallback(
    (label) => query === "" || label.toLowerCase().includes(query.toLowerCase()),
    [query]
  )

  const resetHighlight = useCallback(() => {
    const first = autoHighlight && query !== "" ? getOptions(contentRef.current)[0] : null
    setHighlightedId(first?.id ?? null)
  }, [autoHighlight, query])

  const selectValue = useCallback(
    (itemValue) => {
      if (multiple) {
        setValue((prev) => {
          const list = prev ?? []
          return list.includes(itemValue)
            ? list.filter((v) => v !== itemValue)
            : [...list, itemValue]
        })
        setInputValue("")
        setQuery("")
        inputRef.current?.focus()
      } else {
        setValue(itemValue)
        setInputValue(getLabel(itemValue) ?? itemValue)
        setOpen(false)
        inputRef.current?.focus()
      }
    },
    [multiple, setValue, setInputValue, getLabel, setOpen, setQuery]
  )

  const removeValue = useCallback(
    (itemValue) => {
      setValue((prev) => (prev ?? []).filter((v) => v !== itemValue))
    },
    [setValue]
  )

  const clearValue = useCallback(() => {
    setValue(multiple ? [] : "")
    setInputValue("")
    setQuery("")
    inputRef.current?.focus()
  }, [multiple, setValue, setInputValue, setQuery])

  // Close resets the filter and highlight, and reverts the input to the
  // selected label — typed text that selected nothing doesn't stick.
  // In multiple mode there is no display label; just clear the query.
  const valueRef = useRef(currentValue)
  valueRef.current = currentValue
  const getLabelRef = useRef(getLabel)
  getLabelRef.current = getLabel
  const multipleRef = useRef(multiple)
  multipleRef.current = multiple
  const revertInput = useCallback(() => {
    setQuery("")
    setHighlightedId(null)
    if (multipleRef.current) {
      setInputValue("")
    } else {
      const v = valueRef.current
      setInputValue(v === "" ? "" : getLabelRef.current(v) ?? v)
    }
  }, [setInputValue])
  const shownLabel = multiple || currentValue === "" ? "" : getLabel(currentValue) ?? currentValue
  const inputTextRef = useRef(currentInput)
  inputTextRef.current = currentInput
  const givenTextFor = useRef(currentInput === "" ? null : { value: currentValue })
  useEffect(() => {
    if (isOpen) {
      givenTextFor.current = null
      return
    }
    setQuery("")
    setHighlightedId(null)
    if (givenTextFor.current?.value === valueRef.current) return
    givenTextFor.current = null
    if (inputTextRef.current !== shownLabel) setInputValue(shownLabel)
  }, [isOpen, shownLabel, setInputValue])

  // Visually-hidden native <select> for constraint validation + form
  // submission. Not display:none — that excludes it from validation.
  const nativeSelectRef = useRef(null)
  useImperativeHandle(ref, () => ({
    setCustomValidity: (msg) => nativeSelectRef.current?.setCustomValidity(msg),
  }), [])

  const hasFormBinding = name != null || required
  const firstDefault = useRef(effectiveDefault)
  useFormReset(nativeSelectRef, () => {
    if (value === undefined) setValue(firstDefault.current)
  })

  return (
    <ComboboxContext.Provider
      value={{
        value: currentValue,
        open: isOpen,
        setOpen,
        inputValue: currentInput,
        setInputValue,
        query,
        setQuery,
        highlightedId,
        setHighlightedId,
        resetHighlight,
        empty,
        setEmpty,
        anchorRef,
        inputRef,
        contentRef,
        listId,
        items,
        autoHighlight,
        multiple,
        showClear,
        disabled,
        registerLabel,
        getLabel,
        matches,
        selectValue,
        removeValue,
        clearValue,
        revertInput,
        rootProps,
      }}
    >
      {children}
      {hasFormBinding && (
        <select
          ref={nativeSelectRef}
          aria-hidden="true"
          tabIndex={-1}
          className="combobox-native-hidden"
          name={name}
          required={required || undefined}
          form={form}
          disabled={disabled || undefined}
          multiple={multiple || undefined}
          value={currentValue}
          onChange={() => {}}
        >
          <option value="" />
          {Object.entries(labels).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
          {/* Emit options for values with no matching registered item */}
          {(multiple ? currentValue : [currentValue])
            .filter((v) => v !== "" && !Object.hasOwn(labels, v))
            .map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
        </select>
      )}
    </ComboboxContext.Provider>
  )
}

export function ComboboxInput({
  placeholder,
  onChange,
  onKeyDown,
  onClick,
  onPointerDown,
  className,
  ...props
}) {
  const {
    value,
    open,
    setOpen,
    inputValue,
    setInputValue,
    setQuery,
    highlightedId,
    setHighlightedId,
    anchorRef,
    inputRef,
    contentRef,
    listId,
    multiple,
    showClear,
    disabled,
    getLabel,
    selectValue,
    removeValue,
    clearValue,
    revertInput,
    rootProps,
  } = useContext(ComboboxContext)
  const refs = useComposedRefs(inputRef, props.ref)

  // Pointerdown on the input light-dismisses the open popup natively; the
  // queued toggle syncs state to closed before the click lands. Snapshot
  // "was open" (task-14 pattern) — a click on the input keeps it open.
  const wasOpenRef = useRef(false)

  const handlePointerDown = (event) => {
    onPointerDown?.(event)
    if (event.defaultPrevented) return
    wasOpenRef.current = open
  }

  const handleClick = (event) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = false
    if (wasOpen) {
      // Re-show the natively hidden popup directly — if the queued
      // light-dismiss toggle hasn't synced yet, hide+show coalesce to
      // open→open and the sync ignores it (task-13 pattern).
      const el = contentRef.current
      if (el && !el.matches(":popover-open")) {
        try { el.showPopover() } catch { /* mid-transition */ }
      }
    }
    setOpen(true)
  }

  const handleChange = (event) => {
    onChange?.(event)
    if (event.defaultPrevented) return
    setInputValue(event.target.value)
    setQuery(event.target.value)
    setOpen(true)
  }

  const moveHighlight = (dir) => {
    const options = getOptions(contentRef.current)
    if (options.length === 0) return
    const currentIndex = options.findIndex((el) => el.id === highlightedId)
    let next
    if (currentIndex === -1) next = dir > 0 ? options[0] : options[options.length - 1]
    else {
      const i = currentIndex + dir
      next = options[i < 0 ? options.length - 1 : i % options.length]
    }
    setHighlightedId(next.id)
    next.scrollIntoView({ block: "nearest" })
  }

  const handleKeyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        if (!open) setOpen(true)
        moveHighlight(event.key === "ArrowDown" ? 1 : -1)
        break
      }
      case "Home":
      case "End": {
        // Only hijacked while an option is highlighted — otherwise the
        // caret moves in the text, native input behavior.
        if (!open || highlightedId == null) break
        event.preventDefault()
        const options = getOptions(contentRef.current)
        const target = event.key === "Home" ? options[0] : options[options.length - 1]
        if (target) {
          setHighlightedId(target.id)
          target.scrollIntoView({ block: "nearest" })
        }
        break
      }
      case "Enter": {
        if (!open || highlightedId == null) break
        event.preventDefault()
        const el = document.getElementById(highlightedId)
        if (el) selectValue(el.dataset.value)
        break
      }
      case "Escape": {
        // A queued native toggle can sync `open` to false while the popup is
        // still showing — don't gate on state alone, and revert directly
        // instead of relying on an open→closed transition (which the stale
        // sync already consumed). Fully closed: let Escape bubble.
        const popupEl = contentRef.current
        const visuallyOpen = popupEl?.matches(":popover-open")
        if (!open && !visuallyOpen) break
        event.preventDefault()
        if (open) setOpen(false)
        if (visuallyOpen && !open) {
          try { popupEl.hidePopover() } catch { /* mid-transition */ }
        }
        revertInput()
        break
      }
      case "Backspace": {
        if (inputValue !== "") break
        if (multiple) {
          if (Array.isArray(value) && value.length > 0) removeValue(value[value.length - 1])
        } else if (showClear && value !== "") clearValue()
        break
      }
      case "Tab": {
        // Close and let focus move on (no blur handler — see task file).
        if (open) setOpen(false)
        break
      }
    }
  }

  const chips = multiple && Array.isArray(value) ? value : []

  return (
    <div
      ref={anchorRef}
      data-state={open ? "open" : "closed"}
      data-disabled={disabled ? "" : undefined}
      className={cn("combobox-input-group", className)}
    >
      {chips.map((v) => (
        <Chip
          key={v}
          className="combobox-chip"
          disabled={disabled}
          onRemove={(e) => {
            e.stopPropagation()
            removeValue(v)
            inputRef.current?.focus()
          }}
        >
          {getLabel(v) ?? v}
        </Chip>
      ))}
      <input
        {...rootProps}
        type="text"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open ? "true" : "false"}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? highlightedId ?? undefined : undefined}
        autoComplete="off"
        spellCheck="false"
        placeholder={chips.length === 0 ? placeholder : undefined}
        value={inputValue}
        disabled={disabled || undefined}
        className="combobox-input"
        onChange={composeHandlers(rootProps.onChange, handleChange)}
        onKeyDown={composeHandlers(rootProps.onKeyDown, handleKeyDown)}
        onClick={composeHandlers(rootProps.onClick, handleClick)}
        onPointerDown={composeHandlers(rootProps.onPointerDown, handlePointerDown)}
        {...props}
        ref={refs}
      />
      {showClear && (multiple ? chips.length > 0 : value !== "") && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear selection"
          className="combobox-clear"
          disabled={disabled || undefined}
          onClick={(e) => {
            e.stopPropagation()
            clearValue()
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
        </button>
      )}
      <ComboboxChevron />
    </div>
  )
}

function ComboboxChevron() {
  const { open, setOpen, inputRef, disabled } = useContext(ComboboxContext)
  const wasOpenRef = useRef(false)

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label="Open popup"
      disabled={disabled || undefined}
      className="combobox-trigger"
      onPointerDown={() => {
        wasOpenRef.current = open
      }}
      onClick={() => {
        const wasOpen = wasOpenRef.current
        wasOpenRef.current = false
        setOpen(!wasOpen)
        inputRef.current?.focus()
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
        <path d="m7 15 5 5 5-5" />
        <path d="m7 9 5-5 5 5" />
      </svg>
    </button>
  )
}

export function ComboboxContent({
  side = "bottom",
  align = "start",
  sideOffset = 4,
  className,
  children,
  ...props
}) {
  const {
    open,
    setOpen,
    query,
    setHighlightedId,
    resetHighlight,
    setEmpty,
    anchorRef,
    contentRef,
    autoHighlight,
  } = useContext(ComboboxContext)
  const refs = useComposedRefs(contentRef, props.ref)

  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen

  // Sync native dismissal (outside click, Esc) back into state.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const handler = (event) => {
      if (event.newState === "closed") setOpenRef.current(false)
    }
    el.addEventListener("toggle", handler)
    return () => el.removeEventListener("toggle", handler)
  }, [contentRef])

  // State -> native popover, gated on live :popover-open (task-13 gotcha).
  // Width matches the input group; focus stays in the input — nothing to
  // focus here (combobox delta vs select). A layout effect declared before
  // useAnchorPosition: sized and shown first, or the first position measures
  // a display:none 0×0 box and paints a frame misplaced.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const showing = el.matches(":popover-open")
    if (open) {
      const anchor = anchorRef.current
      if (anchor) el.style.minInlineSize = `${anchor.getBoundingClientRect().width}px`
      if (!showing) {
        try { el.showPopover() } catch { /* mid-transition; toggle sync settles it */ }
      }
    } else if (showing) {
      try { el.hidePopover() } catch { /* already hidden */ }
    }
  }, [open, contentRef, anchorRef])

  useAnchorPosition(open, anchorRef, contentRef, { side, align, sideOffset })

  // Post-render, after items toggled `hidden` for the new query: empty
  // state, stale-highlight cleanup, and autoHighlight of the first match.
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const highlightsFirst = autoHighlight && query !== ""
    let matched
    const sync = () => {
      setEmpty(query !== "" && !el.querySelector('[role="option"]:not([hidden], .combobox-empty *)'))
      const options = getOptions(el)
      const next = JSON.stringify(options.map((opt) => [opt.id, opt.dataset.value]))
      if (next === matched) return
      matched = next
      if (highlightsFirst) resetHighlight()
      else setHighlightedId((id) => (options.some((opt) => opt.id === id) ? id : null))
    }
    sync()
    if (highlightsFirst) el.scrollTop = 0
    const observer = new MutationObserver(() => flushSync(sync))
    observer.observe(el, {
      subtree: true,
      childList: true,
      attributeFilter: ["hidden", "aria-disabled", "data-value"],
    })
    return () => observer.disconnect()
  }, [query, autoHighlight, resetHighlight, contentRef, setEmpty, setHighlightedId])

  return (
    <div
      popover="auto"
      data-state={open ? "open" : "closed"}
      className={cn("combobox-content", className)}
      {...props}
      ref={refs}
    >
      {children}
    </div>
  )
}

/**
 * The listbox. Function children render the root `items` pre-filtered by
 * the current query (Base UI collection parity); element children filter
 * themselves via `hidden`.
 */
export function ComboboxList({ className, children, ...props }) {
  const { listId, items, multiple, matches } = useContext(ComboboxContext)

  let rendered = children
  if (typeof children === "function") {
    rendered = (items ?? [])
      .map(normalizeItem)
      .filter((item) => matches(item.label))
      .map((item) => children(item))
  }

  return (
    <div
      id={listId}
      role="listbox"
      aria-multiselectable={multiple ? "true" : undefined}
      className={cn("combobox-list", className)}
      {...props}
    >
      {rendered}
    </div>
  )
}

export function ComboboxItem({
  value: itemValue,
  textValue,
  disabled = false,
  onClick,
  onPointerMove,
  onPointerLeave,
  className,
  children,
  ...props
}) {
  const {
    value,
    highlightedId,
    setHighlightedId,
    resetHighlight,
    multiple,
    registerLabel,
    matches,
    selectValue,
  } = useContext(ComboboxContext)
  const ownId = useId()
  const id = props.id ?? ownId
  const itemRef = useRef(null)
  const refs = useComposedRefs(itemRef, props.ref)
  const selected = multiple
    ? Array.isArray(value) && value.includes(itemValue)
    : value === itemValue
  const highlighted = highlightedId === id
  const [label, setLabel] = useState(textValue ?? "")

  // Register this option's label (input reverts to it on close) and keep a
  // copy for self-filtering.
  useLayoutEffect(() => {
    const text = textValue ?? itemRef.current?.textContent?.trim() ?? ""
    setLabel(text)
    registerLabel(itemValue, text)
  }, [itemValue, textValue, registerLabel, children])

  const visible = matches(label)

  const handleClick = (event) => {
    onClick?.(event)
    if (event.defaultPrevented || disabled) return
    selectValue(itemValue)
  }

  // Highlight follows the pointer; leaving resets it (no real focus moves —
  // combobox delta vs select).
  const handlePointerMove = (event) => {
    onPointerMove?.(event)
    if (event.defaultPrevented || event.pointerType !== "mouse" || disabled) return
    if (!highlighted) setHighlightedId(id)
  }

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event)
    if (event.defaultPrevented || event.pointerType !== "mouse") return
    if (highlighted) resetHighlight()
  }

  return (
    <div
      id={id}
      role="option"
      hidden={visible ? undefined : true}
      aria-selected={selected ? "true" : "false"}
      data-state={selected ? "checked" : "unchecked"}
      data-highlighted={highlighted ? "" : undefined}
      data-value={itemValue}
      className={cn("combobox-item", className)}
      onClick={handleClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...(disabled ? { "aria-disabled": "true", "data-disabled": "" } : {})}
      {...props}
      ref={refs}
    >
      <span className="combobox-item-text">{children}</span>
      <span className="combobox-item-indicator">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    </div>
  )
}

export function ComboboxEmpty({ className, ...props }) {
  const { empty } = useContext(ComboboxContext)
  if (!empty) return null
  return <div className={cn("combobox-empty", className)} {...props} />
}

export function ComboboxGroup({ className, ...props }) {
  return <div role="group" className={cn("combobox-group", className)} {...props} />
}

export function ComboboxLabel({ className, ...props }) {
  return <div className={cn("combobox-label", className)} {...props} />
}

export function ComboboxSeparator({ className, ...props }) {
  return <div role="separator" className={cn("combobox-separator", className)} {...props} />
}

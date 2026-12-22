import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react"
import { flushSync } from "react-dom"
import { cn } from "../../lib/cn.js"
import { TableRow, TableCell } from "../table/table.jsx"
import { Popover, PopoverTrigger, PopoverContent } from "../popover/popover.jsx"
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandSeparator,
} from "../command/command.jsx"
import { Badge } from "../badge/badge.jsx"
import { Separator } from "../separator/separator.jsx"
import { Button } from "../button/button.jsx"
import { Input } from "../input/input.jsx"
import { ScrollArea, ScrollBar } from "../scroll-area/scroll-area.jsx"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "../dropdown-menu/dropdown-menu.jsx"
import { Tooltip, TooltipTrigger, TooltipContent } from "../tooltip/tooltip.jsx"
import { composeRefs } from "../../lib/compose-refs.js"
import { useHighlight } from "../../lib/use-highlight.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { usePresence } from "../../lib/use-presence.js"
import { useDirection } from "../../lib/direction.jsx"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { useShortcuts } from "../shortcuts/shortcuts.jsx"

export { useDataTable, flexRender } from "../../lib/use-data-table.js"

// ── Inline SVG sort icons ───────────────────────────────────────────

function ArrowUpDown() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m7 15 5 5 5-5" />
      <path d="m7 9 5-5 5 5" />
    </svg>
  )
}

function ArrowUp() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m7 9 5-5 5 5" />
    </svg>
  )
}

function ArrowDown() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m7 15 5 5 5-5" />
    </svg>
  )
}

function SortIcon({ sorted }) {
  if (sorted === "asc") return <ArrowUp />
  if (sorted === "desc") return <ArrowDown />
  return <ArrowUpDown />
}

/**
 * Sort header button with shift-click multi-sort and accessible names.
 *
 * Plain click sets the column as the only sort key; shift-click appends it
 * (or toggles direction if already in the chain). The primary sort column
 * gets `aria-sort` on its `<th>` (handled by the caller); secondary columns
 * get an `aria-label` describing their position ("Email, sorted ascending,
 * sort 2").
 */
export function DataTableColumnHeader({ column, title, className, ...props }) {
  if (!column.getCanSort()) return <span className={className} {...props}>{title}</span>

  const sorted = column.getIsSorted()
  const sortIndex = column.getSortIndex()

  let ariaLabel
  if (sorted && sortIndex >= 1) {
    const dir = sorted === "asc" ? "ascending" : "descending"
    ariaLabel = `${title}, sorted ${dir}, sort ${sortIndex + 1}`
  }

  return (
    <button
      type="button"
      className={cn("data-table-sort-btn", className)}
      aria-label={ariaLabel}
      {...(sorted ? { "data-sorted": sorted } : {})}
      {...props}
      onClick={composeHandlers(props.onClick, (e) => column.toggleSorting(sorted === "asc", e.shiftKey))}
    >
      {title}
      <SortIcon sorted={sorted} />
    </button>
  )
}

// ── Icon toolbar ────────────────────────────────────────────────────

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4-4" />
    </svg>
  )
}

function FunnelIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h16l-6 7.5V18l-4 2v-7.5Z" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

// ui/popover and ui/dropdown-menu align physically; map the logical edge under RTL.
const physicalAlign = (dir, align) =>
  dir === "rtl" && align !== "center" ? (align === "end" ? "start" : "end") : align

// A blank string names nothing, so it must not count as a label.
const nonEmpty = (value) => typeof value === "string" && value.trim() !== ""

function useNameWarning(label, props, message) {
  const warnedRef = useRef(false)
  const named = nonEmpty(label) || nonEmpty(props["aria-label"]) || nonEmpty(props["aria-labelledby"])
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      if (!named && !warnedRef.current) {
        warnedRef.current = true
        console.warn(message)
      }
    }
  })
}

/**
 * Square ghost icon button for a `.data-table-toolbar--icons` row. `label` is
 * its accessible name and its tooltip. A menu or popover trigger takes the look
 * through `as`: `<DropdownMenuTrigger as={DataTableToolButton} label="Columns">`.
 * The tooltip anchors to a wrapping span, which leaves the button's ref to that
 * trigger. Rest lands on the button.
 */
export function DataTableToolButton({ label, className, children, ...props }) {
  // A click puts the tooltip away until the pointer comes back or the keyboard
  // focuses the button, one still waiting out a TooltipProvider's delay included.
  const [dismissed, setDismissed] = useState(false)
  const name = nonEmpty(props["aria-label"]) ? props["aria-label"] : label
  useNameWarning(
    label,
    props,
    '<DataTableToolButton> has no label. An icon alone announces as an unnamed button: pass a label, such as "Columns".'
  )
  return (
    <Tooltip>
      <TooltipTrigger
        as="span"
        className="data-table-tool-anchor"
        aria-describedby={undefined}
        onPointerEnter={() => setDismissed(false)}
        onFocus={(event) => {
          // A tap, or a menu closed with the pointer, focuses the button too,
          // and would leave its tooltip up until the next blur.
          if (event.target.matches(":focus-visible")) setDismissed(false)
          else event.preventDefault()
        }}
        onClick={() => setDismissed(true)}
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn("data-table-tool", className)}
          {...props}
          aria-label={name}
        >
          {children}
        </Button>
      </TooltipTrigger>
      {/* Hidden, not closed: closing from outside would start the provider's skip-delay window. */}
      <TooltipContent style={dismissed || !nonEmpty(name) ? { display: "none" } : undefined}>{name}</TooltipContent>
    </Tooltip>
  )
}

const SEARCH_ROOM_REM = 9

/**
 * Search that opens from an icon, controlled (`value`) or not (`defaultValue`),
 * with `onValueChange` for both. Text set from outside opens it too. It closes on blur when
 * empty. Escape clears the text, then closes and returns focus to the icon.
 * `label` names the icon and the field, and is the default placeholder.
 * `className` lands on the root, rest on the input.
 */
export function DataTableSearch({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  label = "Search",
  placeholder = label,
  className,
  disabled,
  ref,
  onChange,
  ...props
}) {
  const [value, setValue] = useControllableState({ value: valueProp, defaultValue, onChange: onValueChange })
  const [opened, setOpened] = useState(false)
  const [cramped, setCramped] = useState(false)
  const rootRef = useRef(null)
  const openerRef = useRef(null)
  const fieldRef = useRef(null)
  const inputRef = useRef(null)
  const inputRefs = useMemo(() => composeRefs(inputRef, ref), [ref])
  const open = (opened && !disabled) || value !== ""
  const present = usePresence(open, fieldRef) || open

  useLayoutEffect(() => {
    const root = rootRef.current
    const observer = new ResizeObserver(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      setCramped(root.clientWidth < SEARCH_ROOM_REM * rem)
    })
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  // Committed before the focus call, so the field exists and the next key lands in it.
  const show = (next, target) => {
    flushSync(() => setOpened(next))
    target.current?.focus({ preventScroll: true })
  }

  const clear = () => {
    setValue("")
    inputRef.current?.focus()
  }

  const onBlur = () => {
    // Leaving the window blurs the input but keeps it the active element.
    const leave = () => setOpened(document.activeElement === inputRef.current)
    if (!cramped || !document.querySelector(":active")) return leave()
    // Closing gives the row under the icons back, and would move the target of
    // the press that took focus before its click: wait for the release. A tap
    // moves focus after its pointerup, on the mouse events that follow it, and
    // lib/use-drag-resize.js suppresses those, so either one counts.
    for (const type of ["pointerup", "pointercancel", "mouseup"]) {
      window.addEventListener(type, () => setTimeout(leave), { once: true, capture: true })
    }
  }

  const onKeyDown = (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    if (value !== "") clear()
    else show(false, openerRef)
  }

  return (
    <div
      ref={rootRef}
      className={cn("data-table-search", className)}
      data-state={open ? "open" : "closed"}
      data-cramped={present && cramped ? "" : undefined}
    >
      <DataTableToolButton
        ref={openerRef}
        label={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => show(true, inputRef)}
      >
        <SearchIcon />
      </DataTableToolButton>
      {present && (
        <div
          ref={fieldRef}
          className="data-table-search-field"
          data-state={open ? "open" : "closed"}
          inert={!open}
          onKeyDown={onKeyDown}
          onFocus={(event) => setOpened(event.target === inputRef.current)}
          onBlur={onBlur}
        >
          <SearchIcon />
          <Input
            type="search"
            aria-label={label}
            placeholder={placeholder}
            {...props}
            disabled={disabled}
            ref={inputRefs}
            value={value}
            onChange={(event) => {
              onChange?.(event)
              setValue(event.target.value)
            }}
          />
          {value !== "" && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="data-table-search-clear"
              aria-label="Clear search"
              disabled={disabled}
              onClick={clear}
            >
              <CloseIcon />
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Inline SVG for the faceted trigger icon ─────────────────────────

function PlusCircle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h8" />
      <path d="M12 8v8" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function byValue(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b
  const [left, right] = [String(a), String(b)]
  return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Faceted multi-select filter popover built from popover + command + checkbox.
 *
 * Shows unique values for `column` with counts derived from rows passing
 * every other active filter (not this column's own selection). Selecting
 * values sets an array column filter; "Clear filters" removes it.
 *
 * Props:
 *   column   – column proxy from the table engine
 *   title    – display name for the filter
 *   options  – optional `{ label, value, icon }[]`; when omitted the faceted
 *              values are used directly
 *   iconOnly – a funnel icon button for a `.data-table-toolbar--icons` row;
 *              its name says what is picked, and a dot marks it
 */
export function DataTableFacetedFilter({ column, title, options: optionsProp, iconOnly = false, ...props }) {
  const dir = useDirection()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const commandRef = useRef(null)

  // ui/popover is non-modal and moves no focus, but a filter is opened to be
  // typed into. PopoverContent's effect has already called showPopover() by
  // the time this parent effect runs, so the input is focusable here.
  useEffect(() => {
    if (open) commandRef.current?.querySelector("input")?.focus()
  }, [open])

  // The content stays mounted between opens, so the previous search would
  // greet the next open with a pre-filtered list and a hidden "Clear filters".
  const onOpenChange = (next) => {
    setOpen(next)
    if (next) setQuery("")
  }

  const raw = column.getFacetedUniqueValues()
  const facets = new Map()
  for (const [value, count] of raw) facets.set(String(value), (facets.get(String(value)) ?? 0) + count)
  const filterValue = column.getFilterValue()
  const selected = new Set(Array.isArray(filterValue) ? filterValue : [])

  // Derive options from the faceted values if none provided
  const options = optionsProp ??
    [...new Set([...raw.keys()].sort(byValue).map(String))].map((v) => ({ label: v, value: v }))

  const toggle = (value) => {
    const next = new Set(selected)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    column.setFilterValue(next.size ? [...next] : undefined)
  }

  const labelOf = (value) => options.find((o) => o.value === value)?.label ?? value
  // A label can be an element, which has no text to put in a name, or blank.
  const nameOf = (value) => {
    const text = String(typeof labelOf(value) === "object" ? value : labelOf(value))
    return nonEmpty(text) ? text : "(blank)"
  }
  const picked = selected.size <= 2 ? [...selected].map(nameOf).join(", ") : `${selected.size} selected`

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {/* Rest lands on the trigger — the root Popover renders no DOM node. */}
      {iconOnly ? (
        <PopoverTrigger
          as={DataTableToolButton}
          label={selected.size > 0 ? `Filter by ${title}: ${picked}` : `Filter by ${title}`}
          className="data-table-facet-trigger"
          {...props}
        >
          <FunnelIcon />
          {selected.size > 0 && <span className="data-table-facet-dot" aria-hidden="true" />}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger as={Button} type="button" variant="outline" size="sm" className="data-table-facet-trigger" {...props}>
          <PlusCircle />
          {title}
          {selected.size > 0 && (
            <>
              <Separator orientation="vertical" decorative className="data-table-facet-sep" />
              {selected.size <= 2 ? (
                [...selected].map((v) => (
                  <Badge key={v} variant="secondary" className="data-table-facet-badge">
                    {labelOf(v)}
                  </Badge>
                ))
              ) : (
                <Badge variant="secondary" className="data-table-facet-badge">
                  {selected.size} selected
                </Badge>
              )}
            </>
          )}
        </PopoverTrigger>
      )}
      <PopoverContent
        className="data-table-facet-content"
        align={iconOnly ? physicalAlign(dir, "end") : "start"}
        aria-label={`Filter by ${title}`}
      >
        <Command ref={commandRef}>
          <CommandInput placeholder={title} value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {options.map((opt) => {
                const isSelected = selected.has(opt.value)
                const count = facets.get(String(opt.value)) ?? 0
                return (
                  <CommandItem
                    key={opt.value}
                    value={opt.value}
                    onSelect={() => toggle(opt.value)}
                  >
                    <span className="data-table-facet-check" data-selected={isSelected ? "" : undefined}>
                      {isSelected && <CheckIcon />}
                    </span>
                    {opt.icon}
                    <span>{opt.label ?? opt.value}</span>
                    <span className="data-table-facet-count">{count}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {selected.size > 0 && (
              <>
                <CommandSeparator alwaysRender />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => column.setFilterValue(undefined)}
                    className="data-table-facet-clear"
                  >
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

// ── Group row ──────────────────────────────────────────────────────

function ChevronRightIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

/**
 * Full-width group header row for a grouped table. Renders one cell
 * spanning every visible column with an expand/collapse chevron, the group
 * value, and the leaf-row count. Nested groups indent by `row.depth`.
 *
 * Props:
 *   row      – group row from the engine (`row.isGrouped === true`)
 *   colSpan  – number of visible columns (span the full table width)
 *   label    – optional display label; defaults to the group value
 */
export function DataTableGroupRow({ row, colSpan, label, className, ...props }) {
  const isExpanded = row.getIsExpanded()
  return (
    <TableRow className={cn("data-table-group-row", className)} data-depth={row.depth} {...props}>
      <TableCell colSpan={colSpan} className="data-table-group-cell">
        <button
          type="button"
          className="data-table-group-toggle"
          style={{ "--dt-group-depth": row.depth }}
          aria-expanded={isExpanded}
          onClick={() => row.toggleExpanded()}
        >
          <ChevronRightIcon />
          <span className="data-table-group-label">
            {label ?? String(row.groupValue)}
          </span>
          <span className="data-table-group-count">{row.leafCount}</span>
        </button>
      </TableCell>
    </TableRow>
  )
}

// ── Search-match highlighting ──────────────────────────────────────

/**
 * `CSS.highlights` registry key for table search matches.
 *
 * Deliberately *not* `ui/command`'s default (`vanillin-search`): the faceted
 * filter renders a Command inside a popover, and two live instances under one
 * name overwrite each other — typing in the filter would blank the table's
 * highlights. Styled in data-table.css under `.table-body`.
 */
export const DATA_TABLE_HIGHLIGHT = "vanillin-table-search"

/**
 * Paint the rows that matched a search. Pass the ref to `TableBody` (not the
 * table) so header text does not light up when the query happens to match a
 * column name, and pass the global filter value as the query.
 *
 * Progressive enhancement: no-op where `CSS.highlights` is missing — the
 * returned `{ supported }` says which happened. Matching is per-text-node
 * substring, so it paints nothing for the rows a fuzzy filter surfaced
 * without a contiguous match (see lib/use-highlight.js).
 */
export function useDataTableHighlight(bodyRef, query) {
  return useHighlight(bodyRef, query, { name: DATA_TABLE_HIGHLIGHT })
}

// ── Row keys ───────────────────────────────────────────────────────

const ROW_OPEN = { "data-row-key": "open", "aria-keyshortcuts": "J K O" }
const ROW_SELECT = { "data-row-key": "select", "aria-keyshortcuts": "X" }
const ROW_SHORTCUTS = [
  { key: "j", description: "Next row", repeat: true },
  { key: "k", description: "Previous row", repeat: true },
  { key: "o", description: "Open row" },
  { key: "x", description: "Select row" },
]

const ownControls = (tr, selector) => [...tr.querySelectorAll(selector)].filter((el) => el.closest("tr") === tr)
const isDataRow = (tr) => ownControls(tr, "[data-row-key]").length > 0
const rowControl = (tr, kind) => ownControls(tr, `[data-row-key="${kind}"]`).find((el) => !el.matches(":disabled"))
const rowTarget = (tr) => rowControl(tr, "open") ?? rowControl(tr, "select")

function bodyRow(body, el) {
  let tr = el instanceof Element ? el.closest("tr") : null
  while (tr && tr.parentElement !== body) tr = tr.parentElement.closest("tr")
  return tr
}

const keyedRefs = new Set()

function keyedBody() {
  const bodies = [...keyedRefs].map((ref) => ref.current).filter(Boolean)
  const active = document.activeElement
  const table = active?.closest("table")
  const holding = bodies.filter((body) => body.parentElement === table || body.contains(active))
  const innermost = holding.find((body) => !holding.some((other) => other !== body && body.contains(other)))
  if (innermost) return innermost
  return bodies
    .filter((body) => body.getClientRects().length > 0)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0]
}

export function useDataTableRowKeys(bodyRef) {
  useEffect(() => {
    keyedRefs.add(bodyRef)
    return () => keyedRefs.delete(bodyRef)
  }, [bodyRef])

  const walk = (step) => () => {
    const body = bodyRef.current
    if (!body || keyedBody() !== body) return false
    const rows = [...body.rows]
    if (!rows.some(rowTarget)) return false
    const at = rows.indexOf(bodyRow(body, document.activeElement))
    const ahead = at < 0 ? rows : step > 0 ? rows.slice(at + 1) : rows.slice(0, at).reverse()
    ahead.map(rowTarget).find(Boolean)?.focus()
    return true
  }

  const press = (kind) => () => {
    const body = bodyRef.current
    if (!body || keyedBody() !== body) return false
    let tr = bodyRow(body, document.activeElement)
    while (tr && !isDataRow(tr) && !tr.classList.contains("data-table-group-row")) tr = tr.previousElementSibling
    const control = tr && rowControl(tr, kind)
    if (!control) return false
    control.click()
    return true
  }

  const runs = { j: walk(1), k: walk(-1), o: press("open"), x: press("select") }
  useShortcuts(ROW_SHORTCUTS.map((shortcut) => ({ ...shortcut, run: runs[shortcut.key] })))

  return { open: ROW_OPEN, select: ROW_SELECT, shortcuts: ROW_SHORTCUTS }
}

// ── Scroll container ───────────────────────────────────────────────

/**
 * Horizontal scroll container for a wide table: `ScrollArea` with the one
 * override a `<table>` needs.
 *
 * `Table` wraps its `<table>` in `.table-container { overflow: auto }`, which
 * would be a second scroller nested inside the scroll area's viewport — the
 * viewport would never overflow, so no overlay scrollbar and no reason for it
 * to scroll. `.data-table-scroller .table-container { overflow: visible }`
 * (in data-table.css) hands the scrolling to the viewport instead.
 *
 * That single change is also what keeps column pinning working: sticky cells
 * position against their nearest scrollport, and both the pinned cells and
 * the overlay scrollbar now measure the same element. Pinning needs nothing
 * else from here — `position: sticky` and the `--dt-size-*` offsets are
 * unchanged.
 *
 * The same stylesheet moves ui/table's container role from `.table-container`
 * to the viewport: size containment there hid the table from the scroll
 * area's ResizeObserver, so the bar went stale whenever columns changed.
 *
 * Constrain the width on this element (or its parent) — a scroll area with
 * nothing to scroll renders no bars.
 */
export function DataTableScroller({ className, children, ...props }) {
  return (
    <ScrollArea className={cn("data-table-scroller", className)} {...props}>
      {children}
      {/* ScrollArea mounts only the vertical bar itself; a wide table is
          exactly the horizontal case, so it is not the consumer's job. The
          bar is absolutely positioned against the scroll-area root, so
          sitting inside the scrolled content costs nothing. */}
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}

// ── Column resizer ─────────────────────────────────────────────────

/**
 * Drag handle for column resizing. Place inside a `<th>`.
 *
 * Pointer drag updates a CSS custom property (`--dt-size-<colId>`) on the
 * nearest `<table>` element for zero-rerender feedback, then commits to
 * React state on pointerup. Double-click resets to the column def's
 * default `size`. Keyboard: arrows ±8 px, Home/End to min/max.
 */
export function DataTableColumnResizer({ column, ...props }) {
  const handleRef = useRef(null)
  const refs = useComposedRefs(handleRef, props.ref)
  const dragRef = useRef(null)
  useEffect(() => () => dragRef.current?.abort(), [])

  const min = column.columnDef?.minSize ?? 40
  const max = column.columnDef?.maxSize ?? 800

  const onPointerDown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    const el = handleRef.current
    const tableEl = el.closest("table")
    const isRtl = getComputedStyle(el).direction === "rtl"
    const startX = e.clientX
    let size = column.getSize()
    const startSize = size
    const { pointerId } = e

    dragRef.current?.abort()
    const drag = new AbortController()
    dragRef.current = drag
    el.setAttribute("data-resizing", "")

    const onMove = (ev) => {
      if (ev.pointerId !== pointerId) return
      const delta = (ev.clientX - startX) * (isRtl ? -1 : 1)
      size = Math.min(max, Math.max(min, startSize + delta))
      tableEl.style.setProperty(`--dt-size-${column.id}`, `${size}px`)
    }

    const onEnd = (ev) => {
      if (ev.pointerId !== pointerId) return
      if (ev.type === "pointerup") onMove(ev)
      drag.abort()
      el.removeAttribute("data-resizing")
      column.setSize(size)
    }

    document.addEventListener("pointermove", onMove, { signal: drag.signal })
    document.addEventListener("pointerup", onEnd, { signal: drag.signal })
    document.addEventListener("pointercancel", onEnd, { signal: drag.signal })
  }

  const onKeyDown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault()
      const isRtl = getComputedStyle(e.target).direction === "rtl"
      let delta = e.key === "ArrowRight" ? 8 : -8
      if (isRtl) delta = -delta
      column.setSize(Math.min(max, Math.max(min, column.getSize() + delta)))
    } else if (e.key === "Home") {
      e.preventDefault()
      column.setSize(min)
    } else if (e.key === "End") {
      e.preventDefault()
      column.setSize(max)
    }
  }

  return (
    <div
      className="data-table-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={column.getSize()}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      {...props}
      ref={refs}
      onPointerDown={composeHandlers(props.onPointerDown, onPointerDown)}
      onDoubleClick={composeHandlers(props.onDoubleClick, () => column.resetSize())}
      onKeyDown={composeHandlers(props.onKeyDown, onKeyDown)}
    />
  )
}

// ── Pagination footer ───────────────────────────────────────────────

function ChevronsLeft() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m11 17-5-5 5-5" />
      <path d="m18 17-5-5 5-5" />
    </svg>
  )
}

function ChevronLeft() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}

function ChevronsRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 17 5-5-5-5" />
      <path d="m13 17 5-5-5-5" />
    </svg>
  )
}

// Slots a value into an ascending list without reordering what the caller gave.
function insertBeforeLarger(list, value) {
  const at = list.findIndex((n) => n > value)
  return at === -1 ? [...list, value] : [...list.slice(0, at), value, ...list.slice(at)]
}

/**
 * One-line pager bound to a `useDataTable` instance: previous and next buttons
 * gated on the table's own getters, around `1 / 3 · 5 rows`, which opens the
 * rows-per-page menu. Works unchanged under `manualPagination`, where the page
 * count comes from `pageCount` or `rowCount`. `children` fills the leading slot
 * (selection count, loading status) and gives way first when the line is short.
 * An empty `pageSizeOptions` leaves the middle as plain text. `showFirstLast`
 * adds jump-to-first and jump-to-last buttons.
 */
export function DataTablePagination({
  table,
  pageSizeOptions = [10, 20, 30, 40, 50],
  showFirstLast = false,
  className,
  children,
  ...props
}) {
  const dir = useDirection()
  const { pageIndex, pageSize } = table.getState().pagination
  // A caller's own pageCount can be 0, and the index outlives its page for the
  // render before the engine clamps it.
  const pageCount = Math.max(1, table.getPageCount())
  const page = Math.min(pageIndex + 1, pageCount)
  const place = `${page} / ${pageCount} · ${pageSize} ${pageSize === 1 ? "row" : "rows"}`
  // The current size is always listed, or the menu would check no size the
  // table is using. A starting size the consumer wants to stay reachable
  // belongs in pageSizeOptions.
  const sizes = pageSizeOptions.includes(pageSize)
    ? pageSizeOptions
    : insertBeforeLarger(pageSizeOptions, pageSize)
  const canPrevious = table.getCanPreviousPage()
  const canNext = table.getCanNextPage()

  return (
    <div className={cn("data-table-pagination", "data-table-pagination--compact", className)} {...props}>
      {children != null && (
        <div className="data-table-selection-count">{children}</div>
      )}
      <div className="data-table-page-controls">
        <div className="data-table-page-info" aria-live="polite">
          Page {page} of {pageCount}
        </div>
        <div className="data-table-page-nav">
          {showFirstLast && (
            <DataTableToolButton label="First page" onClick={() => table.setPageIndex(0)} disabled={!canPrevious}>
              <ChevronsLeft />
            </DataTableToolButton>
          )}
          <DataTableToolButton label="Previous page" onClick={() => table.previousPage()} disabled={!canPrevious}>
            <ChevronLeft />
          </DataTableToolButton>
          {pageSizeOptions.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                as={Button}
                variant="ghost"
                size="sm"
                className="data-table-page-size"
                aria-label={`Page ${place} per page`}
              >
                <bdi>{place}</bdi>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={physicalAlign(dir, "end")} aria-label="Rows per page">
                <DropdownMenuLabel>Rows per page</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={pageSize} onValueChange={(size) => size !== pageSize && table.setPageSize(size)}>
                  {sizes.map((size) => (
                    <DropdownMenuRadioItem key={size} value={size}>
                      {size}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <span className="data-table-page-size" aria-hidden="true"><bdi>{place}</bdi></span>
          )}
          <DataTableToolButton label="Next page" onClick={() => table.nextPage()} disabled={!canNext}>
            <ChevronRightIcon />
          </DataTableToolButton>
          {showFirstLast && (
            <DataTableToolButton label="Last page" onClick={() => table.setPageIndex(pageCount - 1)} disabled={!canNext}>
              <ChevronsRight />
            </DataTableToolButton>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Row actions ────────────────────────────────────────────────────

function Ellipsis() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  )
}

/**
 * Per-row "…" trigger opening a menu of the caller's `DropdownMenuItem`s.
 * `label` is the trigger's accessible name, such as `Actions for Alice`: a
 * column of identical unlabelled icons is one indistinguishable control per row
 * to a screen reader. `align` is logical; "end" lines the menu up with the
 * row's inline end, so it flips under an RTL `DirectionProvider`. Rest lands on
 * the trigger. A click on the trigger or in the menu stops there, because the
 * menu renders inside the row and a row click handler would otherwise also run.
 */
export function DataTableRowActions({ label, align = "end", className, onClick, children, ...props }) {
  const dir = useDirection()
  useNameWarning(
    label,
    props,
    "<DataTableRowActions> has no label. Every row's trigger announces as the same " +
      'unnamed button: pass a per-row label, such as "Actions for Alice".'
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("data-table-row-actions", "data-table-actions-trigger", className)}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation()
          onClick?.(event)
        }}
        {...props}
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={physicalAlign(dir, align)}
        className="data-table-row-actions-content"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

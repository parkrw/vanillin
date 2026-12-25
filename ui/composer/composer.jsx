import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { cn } from "../../lib/cn.js"
import { plainText, RICH_TEXT_FORMAT, richTextHref } from "../../lib/rich-text.js"
import { useDragResize } from "../../lib/use-drag-resize.js"
import { StagedAttachments, useAttachmentTarget } from "../attachment-input/attachment-input.jsx"
import { usePrompt } from "../confirm/confirm.jsx"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "../input-group/input-group.jsx"
import { Kbd, KbdGroup } from "../kbd/kbd.jsx"
import { isSendShortcut, sendKeys } from "../shortcuts/shortcuts.jsx"
import { ToggleGroup, ToggleGroupItem } from "../toggle-group/toggle-group.jsx"
import {
  applyFormat,
  applyLink,
  buildLines,
  caretToEnd,
  checkItemAt,
  checkItemAtCaret,
  copyWithoutHolds,
  dropTrailingGaps,
  formatsAt,
  hasWords,
  insertLines,
  insertText,
  isBare,
  leaveEmptyQuote,
  linkAt,
  literalText,
  rangeAtPoint,
  rangeIn,
  readHtml,
  readLines,
  selectRange,
  tidy,
  toggleItem,
  writeLines,
} from "./composer-dom.js"

const TOOLS = [
  ["bold", "M6 4h7a4 4 0 0 1 0 8H6zM6 12h8a4 4 0 0 1 0 8H6z"],
  ["italic", "M19 4h-9M14 20H5M15 4 9 20"],
  ["underline", "M6 4v6a6 6 0 0 0 12 0V4M4 20h16"],
  ["strike", "M16 5H10a3.5 3.5 0 0 0-2.5 6M4 12h16M14 12a4 4 0 0 1 0 8H6"],
  ["bullet", "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"],
  ["numbered", "M10 6h11M10 12h11M10 18h11M4 4h1v5M4 9h2M6.5 20h-3c0-3 3-2.5 3-4.5 0-1.5-2.5-1.5-3-.3"],
  ["check", "m3 7 2 2 4-4M3 17l2 2 4-4M13 6h8M13 12h8M13 18h8"],
  ["link", "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"],
  ["code", "m16 18 6-6-6-6M8 6l-6 6 6 6"],
  ["quote", "M17 6H3M21 12H8M21 18H8M3 12v6"],
]
const SECTION_STARTS = new Set(["bullet", "link"])
const MARK_KEYS = { b: "bold", i: "italic", u: "underline" }

const LABELS = {
  toolbar: "Formatting",
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  strike: "Strikethrough",
  bullet: "Bulleted list",
  numbered: "Numbered list",
  check: "Checklist",
  link: "Link",
  code: "Code",
  quote: "Quote",
  attach: "Attach files",
  send: "Send",
  sending: "Sending",
  height: "Message box height",
  lines: (count) => `${count} ${count === 1 ? "line" : "lines"}`,
  over: (count) => `${count} ${count === 1 ? "character" : "characters"} over the limit`,
  checked: "Checked",
  unchecked: "Not checked",
  linkAddress: "Address",
  linkSave: "Save",
  linkCancel: "Cancel",
  linkRefused: (address) => `${address} cannot be linked. Start with https://, http:// or mailto:`,
}

const EMPTY = { text: "", format: undefined, words: false, bare: true }
const KEY_NAMES = { Meta: "⌘", Control: "Ctrl" }

const carriesFiles = (transfer) => Array.from(transfer?.types ?? []).includes("Files")
const neverChanges = () => () => {}
const openBoxes = new Set()
const records = new Map()
let turn = 0
const draftId = (key, owner) => JSON.stringify([key, owner])
const flights = new Set()
const flightWatchers = new Set()

function watchFlights(watcher) {
  flightWatchers.add(watcher)
  return () => flightWatchers.delete(watcher)
}

function setFlight(flight, isOut) {
  if (isOut) flights.add(flight)
  else flights.delete(flight)
  for (const watcher of flightWatchers) watcher()
}

function recordOf(key, owner) {
  const id = draftId(key, owner)
  if (!records.has(id)) records.set(id, { heldAt: 0, sentAt: new Map() })
  return records.get(id)
}

function storedText(key) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function readDraft(key, owner) {
  if (key == null) return null
  const { unstored, over } = recordOf(key, owner)
  const stored = storedText(key)
  if (unstored && stored !== null && stored === over) return unstored.words ? unstored : null
  try {
    const held = JSON.parse(stored)
    return typeof held?.text === "string" && held.owner === (owner) ? held : null
  } catch {
    return null
  }
}

function holdDraft(key, owner, draft) {
  if (key == null || (!draft.words && !readDraft(key, owner))) return
  const record = recordOf(key, owner)
  record.heldAt = turn
  record.unstored = null
  try {
    if (draft.words) sessionStorage.setItem(key, JSON.stringify({ owner: owner, text: draft.text, format: draft.format }))
    else sessionStorage.removeItem(key)
  } catch {
    record.unstored = draft
    record.over = storedText(key)
  }
}

const wordsOf = ({ text, format }) => plainText(text, format).replace(/\s+/g, " ").trim()

function plainMessage(text) {
  const words = text.trim() !== ""
  return { text, format: undefined, words, bare: text === "" }
}

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21 11-9 9a6 6 0 0 1-8.500-8.500l9-9a4 4 0 0 1 5.700 5.700l-9 9a2 2 0 0 1-2.900-2.900l8.300-8.200" />
    </svg>
  )
}

function Toolbar({ formats, labels, onFormat }) {
  return (
    <InputGroupAddon align="block-start" className="composer-toolbar">
      <ToggleGroup type="multiple" size="sm" role="toolbar" aria-label={labels.toolbar} value={formats} className="composer-tools">
        {TOOLS.map(([name, path]) => (
          <ToggleGroupItem
            key={name}
            value={name}
            aria-label={labels[name]}
            title={labels[name]}
            className={cn("composer-tool", SECTION_STARTS.has(name) && "composer-tool--apart")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.preventDefault()
              onFormat(name)
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={path} />
            </svg>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </InputGroupAddon>
  )
}

export function Composer({
  ref,
  label,
  placeholder,
  onSend,
  formatting = true,
  draftKey: draftKeyProp,
  draftOwner: draftOwnerProp,
  maxLength = Infinity,
  minLines = 6,
  files,
  accept,
  labels: labelsProp,
  className,
  children,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onPaste,
  ...props
}) {
  const labels = { ...LABELS, ...labelsProp }
  const draftKey = draftKeyProp ?? null
  const draftOwner = draftOwnerProp ?? null
  const id = useId()
  const boxRef = useRef(null)
  const [message, setMessage] = useState(EMPTY)
  const latest = useRef(message)
  const opened = useRef(null)
  const writtenAt = useRef(0)
  const wasHidden = useRef(false)
  const emptyOnce = useRef(null)
  const loads = useRef(0)
  const savedRange = useRef(null)
  const unvisited = useRef(true)
  const dragged = useRef(false)
  const pressedItem = useRef(null)
  const placing = useRef(false)
  const filesRef = useRef(files)
  filesRef.current = files
  const [ownFlight] = useState(() => ({}))
  const flight = draftKey == null ? ownFlight : draftId(draftKey, draftOwner)
  const sending = useSyncExternalStore(watchFlights, () => flights.has(flight), () => false)
  const [formats, setFormats] = useState([])
  const [notice, setNotice] = useState({ count: 0, text: "" })
  const [prompt, promptDialog] = usePrompt()
  const keys = useSyncExternalStore(neverChanges, sendKeys, () => "Control+Enter")

  const [lines, setLines] = useState(minLines)
  const [lineHeight, setLineHeight] = useState(21)
  const measureLine = () => setLineHeight(parseFloat(getComputedStyle(boxRef.current).lineHeight) || 21)
  const shownLines = Math.max(lines, minLines)
  const grip = useDragResize({
    axis: "y",
    reverse: true,
    size: shownLines * lineHeight,
    onSizeChange: (size) => setLines(size / lineHeight),
    min: minLines * lineHeight,
    step: lineHeight,
  })

  const show = (next) => {
    latest.current = next
    setMessage(next)
  }

  const write = (next) => {
    show(next)
    writtenAt.current = ++turn
    holdDraft(draftKey, draftOwner, next)
  }

  const describeItems = () => {
    for (const item of boxRef.current.querySelectorAll("li")) {
      const checked = item.getAttribute("data-checked")
      if (checked === null) item.removeAttribute("aria-description")
      else item.setAttribute("aria-description", checked === "true" ? labels.checked : labels.unchecked)
    }
  }

  const readBox = () => {
    const read = readLines(boxRef.current)
    return { text: writeLines(read), format: RICH_TEXT_FORMAT, words: hasWords(read), bare: isBare(read) }
  }

  const changed = () => {
    if (formatting) describeItems()
    write(formatting ? readBox() : plainMessage(boxRef.current.value))
  }

  const load = ({ text, format }) => {
    const box = boxRef.current
    loads.current += 1
    savedRange.current = null
    setFormats([])
    unvisited.current = document.activeElement !== box
    if (!formatting) {
      box.value = plainText(text, format)
      return show(plainMessage(box.value))
    }
    box.replaceChildren(buildLines(format === RICH_TEXT_FORMAT ? text : literalText(text)))
    describeItems()
    show(readBox())
    if (document.activeElement === box) caretToEnd(box)
  }

  emptyOnce.current = (key, owner, words) => {
    const now = opened.current
    if (!now || now.key !== key || now.owner !== owner || wordsOf(latest.current) !== words) return
    if (boxRef.current) return load(EMPTY)
    latest.current = EMPTY
    opened.current = { key, owner }
  }

  useEffect(() => {
    const box = (...sent) => emptyOnce.current(...sent)
    openBoxes.add(box)
    return () => {
      openBoxes.delete(box)
      wasHidden.current = true
    }
  }, [])

  useLayoutEffect(() => {
    const was = opened.current
    const sameDraft = was && was.key === draftKey && was.owner === draftOwner
    const draft = readDraft(draftKey, draftOwner)
    const { heldAt, sentAt } = recordOf(draftKey, draftOwner)
    const missed = (draft && writtenAt.current < heldAt) || writtenAt.current < sentAt.get(wordsOf(latest.current))
    const isBehind = wasHidden.current && missed
    wasHidden.current = false
    const keepsWords = sameDraft && !isBehind
    if (keepsWords && was.formatting === formatting) return
    opened.current = { key: draftKey, owner: draftOwner, formatting }
    if (was && !sameDraft) filesRef.current?.clear()
    load(keepsWords ? latest.current : (draft ?? EMPTY))
    if (!keepsWords) writtenAt.current = ++turn
    measureLine()
  }, [draftKey, draftOwner, formatting])

  const refreshFormats = () => {
    const range = rangeIn(boxRef.current)
    if (!range) return
    savedRange.current = range.cloneRange()
    const next = formatsAt(boxRef.current, range)
    setFormats((current) => (current.join() === next.join() ? current : next))
  }

  useEffect(() => {
    if (!formatting) return
    document.addEventListener("selectionchange", refreshFormats)
    return () => document.removeEventListener("selectionchange", refreshFormats)
  }, [formatting])

  const focusBox = () => {
    const box = boxRef.current
    const toEnd = unvisited.current
    const range = toEnd ? null : (rangeIn(box)?.cloneRange() ?? savedRange.current)
    box.focus()
    if (!formatting) {
      if (toEnd) box.setSelectionRange(box.value.length, box.value.length)
    } else if (range && box.contains(range.commonAncestorContainer)) selectRange(range)
    else caretToEnd(box)
  }

  useImperativeHandle(ref, () => ({
    focus: focusBox,
    append(text) {
      const box = boxRef.current
      if (formatting) {
        dropTrailingGaps(box)
        const before = box.childNodes.length > 0
        box.append(buildLines(`${before ? "\n" : ""}${literalText(text)}`))
        changed()
        if (before) return
        if (document.activeElement === box) caretToEnd(box)
        else unvisited.current = true
        return
      }
      const held = latest.current.text.trimEnd()
      const next = held ? `${held}\n\n${text}` : text
      if (box) box.value = next
      write(plainMessage(next))
    },
  }))

  const askLink = async () => {
    const box = boxRef.current
    const at = loads.current
    const range = rangeIn(box)?.cloneRange()
    if (!range) return
    const link = linkAt(box, range)
    const beneath = new Set(document.querySelectorAll(":modal"))
    const answer = await prompt({
      title: labels.link,
      label: labels.linkAddress,
      confirmLabel: labels.linkSave,
      cancelLabel: labels.linkCancel,
      initial: link?.getAttribute("href") ?? "",
      required: !link,
      validate: (address) => (address === "" || richTextHref(address) ? null : labels.linkRefused(address)),
    })
    const covered = () => [...document.querySelectorAll(":modal")].some((dialog) => !beneath.has(dialog))
    while (box.isConnected && covered()) await new Promise(requestAnimationFrame)
    if (boxRef.current !== box || loads.current !== at || !box.contains(range.commonAncestorContainer)) return
    box.focus()
    selectRange(range)
    if (answer === null) return
    applyLink(box, link?.isConnected ? link : null, richTextHref(answer))
    changed()
    refreshFormats()
  }

  const format = (name) => {
    focusBox()
    if (name === "link") return askLink()
    applyFormat(boxRef.current, name)
    changed()
    refreshFormats()
  }

  const body = formatting ? message.text : message.text.trim()
  const over = body.length - maxLength
  const ready = message.words && over <= 0 && (files?.settled ?? true)

  const send = async () => {
    if (!ready || flights.has(flight)) return
    const words = wordsOf(message)
    const attachmentIds = [...(files?.ids ?? [])]
    setFlight(flight, true)
    let accepted = false
    try {
      accepted = await onSend({ body, format: message.format, attachmentIds })
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.error(error)
    }
    setFlight(flight, false)
    if (!accepted) return
    for (const item of filesRef.current?.staged ?? []) if (attachmentIds.includes(item.id)) filesRef.current.remove(item.key)
    const draft = readDraft(draftKey, draftOwner)
    if (draft && wordsOf(draft) === words) holdDraft(draftKey, draftOwner, EMPTY)
    emptyOnce.current(draftKey, draftOwner, words)
    if (draftKey == null) return
    recordOf(draftKey, draftOwner).sentAt.set(words, ++turn)
    for (const box of openBoxes) box(draftKey, draftOwner, words)
  }

  const checkItem = (item) => {
    const text = toggleItem(item) ? labels.checked : labels.unchecked
    setNotice(({ count }) => ({ count: count + 1, text }))
    changed()
  }

  const onBoxKeyDown = (event) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (isSendShortcut(event)) {
      event.preventDefault()
      send()
      return
    }
    if (!formatting || event.altKey) return
    const chord = keys.startsWith("Meta") ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
    const mark = chord && !event.shiftKey ? MARK_KEYS[event.key.toLowerCase()] : undefined
    const item = chord && event.shiftKey && event.key === "Enter" ? checkItemAtCaret(boxRef.current) : null
    if (mark) format(mark)
    else if (item) checkItem(item)
    else if (event.key !== "Enter" || chord || event.shiftKey || !leaveEmptyQuote(boxRef.current)) return
    event.preventDefault()
  }

  const place = (transfer) => {
    const html = transfer.getData("text/html")
    const text = transfer.getData("text/plain")
    placing.current = true
    if (!(html && insertLines(boxRef.current, readHtml(html)))) insertText(boxRef.current, text)
    placing.current = false
    tidy(boxRef.current)
    changed()
  }

  const onBoxCopy = (event) => {
    if (!copyWithoutHolds(boxRef.current, event.clipboardData)) return
    event.preventDefault()
    if (event.type === "cut") document.execCommand("delete")
  }

  const onBoxPaste = (event) => {
    const { clipboardData } = event
    const hasText = clipboardData.getData("text/plain") !== "" || hasWords(readHtml(clipboardData.getData("text/html")))
    if (!hasText && clipboardData.files.length && files?.room) return
    event.preventDefault()
    place(clipboardData)
  }

  const onBoxDrop = (event) => {
    const { dataTransfer } = event
    const moving = dragged.current && !event.ctrlKey && !event.altKey
    dragged.current = false
    if (carriesFiles(dataTransfer)) return
    event.preventDefault()
    const box = boxRef.current
    const point = rangeAtPoint(box, event.clientX, event.clientY)
    const source = moving ? rangeIn(box) : null
    if (point && source?.isPointInRange(point.startContainer, point.startOffset)) return
    if (source) document.execCommand("delete")
    box.focus()
    if (point) selectRange(point)
    else caretToEnd(box)
    place(dataTransfer)
  }

  const refuseFiles = (event) => {
    if (carriesFiles(event.dataTransfer) && !files?.room) event.preventDefault()
  }

  const { targetProps, triggerProps, inputProps } = useAttachmentTarget(files?.add, {
    accept,
    max: files?.room,
    disabled: !files,
    onDragEnter,
    onDragOver: (event) => {
      onDragOver?.(event)
      refuseFiles(event)
    },
    onDragLeave,
    onDrop: (event) => {
      onDrop?.(event)
      refuseFiles(event)
    },
    onPaste,
  })

  const statusId = over > 0 ? `${id}-status` : undefined
  const boxProps = {
    ref: boxRef,
    className: "composer-box",
    "aria-label": label,
    "aria-invalid": over > 0 || undefined,
    "aria-describedby": statusId,
    dir: message.words ? "auto" : undefined,
    style: { "--composer-lines": shownLines },
    onFocus: () => {
      unvisited.current = false
    },
    onKeyDown: onBoxKeyDown,
  }

  return (
    <>
      <InputGroup
        {...props}
        {...targetProps}
        data-disabled={undefined}
        data-invalid={over > 0 ? "" : undefined}
        className={cn("composer", className)}
      >
        <div
          {...grip.handleProps}
          className="composer-grip"
          aria-label={labels.height}
          aria-valuetext={labels.lines(Math.round(shownLines))}
          onFocus={measureLine}
        />
        {formatting && <Toolbar formats={formats} labels={labels} onFormat={format} />}
        {formatting ? (
          <div
            {...boxProps}
            key="formatted"
            role="textbox"
            aria-multiline="true"
            aria-placeholder={placeholder}
            contentEditable
            data-empty={message.bare ? "" : undefined}
            onBlur={refreshFormats}
            onInput={(event) => {
              if (placing.current) return
              if (!event.nativeEvent.isComposing) tidy(boxRef.current, event.nativeEvent.inputType)
              changed()
              refreshFormats()
            }}
            onCopy={onBoxCopy}
            onCut={onBoxCopy}
            onPaste={onBoxPaste}
            onDragStart={(event) => {
              const range = rangeIn(boxRef.current)
              dragged.current = Boolean(range && !range.collapsed && range.intersectsNode(event.target))
              if (dragged.current) copyWithoutHolds(boxRef.current, event.dataTransfer)
            }}
            onDragEnd={() => {
              dragged.current = false
            }}
            onDrop={onBoxDrop}
            onMouseDown={(event) => {
              pressedItem.current = checkItemAt(boxRef.current, event)
              if (pressedItem.current) event.preventDefault()
            }}
            onClick={(event) => {
              const item = checkItemAt(boxRef.current, event)
              if (item && item === pressedItem.current) checkItem(item)
            }}
          />
        ) : (
          <InputGroupTextarea {...boxProps} key="plain" placeholder={placeholder} value={message.text} onChange={changed} />
        )}
        {files && <StagedAttachments staged={files.staged} onRemove={files.remove} className="composer-files" />}
        <InputGroupAddon align="block-end" className="composer-footer">
          {files && (
            <>
              <InputGroupButton {...triggerProps} size="icon-sm" className="composer-attach" aria-label={labels.attach}>
                <PaperclipIcon />
              </InputGroupButton>
              <input {...inputProps} />
            </>
          )}
          {children}
          <span role="status" id={`${id}-status`} className="composer-status">
            {over > 0 ? labels.over(over) : ""}
          </span>
          <KbdGroup aria-hidden="true" dir="ltr" className="composer-keys">
            {keys.split("+").map((key) => (
              <Kbd key={key}>{KEY_NAMES[key] ?? key}</Kbd>
            ))}
          </KbdGroup>
          <InputGroupButton
            size="sm"
            variant="default"
            className="composer-send"
            aria-disabled={!ready || sending || undefined}
            aria-keyshortcuts={keys}
            onClick={send}
          >
            {sending ? labels.sending : labels.send}
          </InputGroupButton>
          <span role="status" className="composer-notice">
            <span key={notice.count}>{notice.text}</span>
          </span>
        </InputGroupAddon>
      </InputGroup>
      {promptDialog}
    </>
  )
}

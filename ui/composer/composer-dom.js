import { parseRichText, richTextHref, writeRichText } from "../../lib/rich-text.js"

const MARK_TAGS = { bold: "strong", italic: "em", underline: "u", strike: "s" }
const MARK_COMMANDS = { bold: "bold", italic: "italic", underline: "underline", strike: "strikeThrough" }
const MARKS_OF_TAG = {
  B: "bold",
  STRONG: "bold",
  TH: "bold",
  H1: "bold",
  H2: "bold",
  H3: "bold",
  H4: "bold",
  H5: "bold",
  H6: "bold",
  I: "italic",
  EM: "italic",
  ADDRESS: "italic",
  CITE: "italic",
  DFN: "italic",
  VAR: "italic",
  U: "underline",
  INS: "underline",
  S: "strike",
  STRIKE: "strike",
  DEL: "strike",
  CODE: "code",
  KBD: "code",
  SAMP: "code",
  TT: "code",
  PRE: "code",
}
const tags = (names) => new Set(names.split(" "))
const BLOCKS = tags(
  "ADDRESS ARTICLE ASIDE CAPTION CENTER DD DETAILS DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR MAIN NAV P PRE SECTION SUMMARY TABLE TBODY TFOOT THEAD TR",
)
const SKIPPED = tags(
  "AUDIO BUTTON CANVAS EMBED HEAD IFRAME INPUT LINK MATH META NOSCRIPT OBJECT SCRIPT SELECT STYLE SVG TEMPLATE TEXTAREA TITLE VIDEO",
)
const TEXT = { block: "text" }
const QUOTE = { block: "quote" }
const HOLD = "\u{feff}"
const NEWLINE = /\r\n?|\n/
const INHERITS = /^(inherit|unset)$/
const UNSET = /^(revert|var\(|$)/
const INLINE = /^(inline|contents|ruby|table-cell)/
const KEEPS_SPACES = /^(pre|pre-wrap|break-spaces|preserve|preserve-spaces)$/
const KEEPS_LINES = /^(pre-line|preserve-breaks)$/
const INTEGER = /^\s*[+-]?\d+/

const withoutHolds = (text) => text.replaceAll(HOLD, "")
const isBlank = (line) => line.runs.every((run) => !run.text.trim())
export const hasWords = (lines) => !lines.every(isBlank)
export const isBare = (lines) => lines.length < 2 && lines.every((line) => line.block === "text" && !line.runs.length)

function marksOf(element, marks) {
  const next = { ...marks }
  const mark = MARKS_OF_TAG[element.tagName]
  const { fontWeight, fontStyle, textDecorationLine } = element.style
  const isLine = mark === "underline" || mark === "strike"
  if (mark && (!isLine || UNSET.test(textDecorationLine))) next[mark] = true
  if (element.tagName === "A") next.href = richTextHref(element.getAttribute("href"))
  if (INHERITS.test(fontWeight)) next.bold = marks.bold
  else if (!UNSET.test(fontWeight)) next.bold = /^bold/.test(fontWeight) || Number(fontWeight) >= 600
  if (INHERITS.test(fontStyle)) next.italic = marks.italic
  else if (!UNSET.test(fontStyle)) next.italic = /^(italic|oblique)/.test(fontStyle)
  if (textDecorationLine.includes("underline") && !next.href) next.underline = true
  if (textDecorationLine.includes("line-through")) next.strike = true
  return next
}

const isSet = (value) => !INHERITS.test(value) && !UNSET.test(value)

function integerOf(element, name) {
  const match = INTEGER.exec(element.getAttribute(name) ?? "")
  return match && Number(match[0])
}

function isBlock(tag, { display }) {
  return isSet(display) ? !INLINE.test(display) : BLOCKS.has(tag)
}

function checkedState(item) {
  if (item.hasAttribute("data-checked")) return item.getAttribute("data-checked") === "true"
  const boxes = 'input[type="checkbox"], [role="checkbox"]'
  const box = item.matches(boxes) ? item : item.querySelector(boxes)
  if (box?.closest("li") !== item) return null
  return box.hasAttribute("checked") || box.getAttribute("aria-checked") === "true"
}

function itemBlock(item, number) {
  if (number !== null) return { block: "numbered", number }
  const checked = checkedState(item)
  return checked === null ? { block: "bullet" } : { block: "check", checked }
}

export function readLines(root, pasted = false) {
  const lines = []
  let line = null
  let item = null

  const start = (context) => {
    if (!line) {
      line = { ...(item ?? context.block), runs: [] }
      item = null
      lines.push(line)
    }
    return line
  }
  const trimEnd = () => {
    const last = pasted && line?.runs.at(-1)
    if (last) last.text = last.text.replace(/ +$/, "")
  }
  const end = () => {
    trimEnd()
    line = null
  }
  const breakLine = (context) => {
    if (!line) start(context)
    end()
  }
  const addText = (raw, context) => {
    if (context.unseen) return
    const text = withoutHolds(raw)
    const collapse = (part) => {
      const ended = !line || /(^|[ \t])$/.test(line.runs.at(-1)?.text ?? "")
      return part.replace(/[ \t\r\n\f]+/g, " ").replace(ended ? /^ / : /(?!)/, "")
    }
    const parts = pasted && !context.keeps ? [text] : text.split(NEWLINE)
    parts.forEach((part, index) => {
      if (index) breakLine(context)
      const shown = !pasted ? part : context.keeps === "spaces" ? part.replaceAll(" ", "\u{a0}") : collapse(part)
      if (shown) start(context).runs.push({ ...context.marks, text: shown })
    })
  }
  const readItem = (element, context, number) => {
    end()
    item = itemBlock(element, number)
    readChildren(element, { ...context, block: TEXT })
    if (item) start(context)
    end()
  }
  const isHidden = ({ hidden, style }) => pasted && (hidden || style.display === "none")
  const readList = (list, context) => {
    const items = [...list.children].filter((child) => child.nodeName === "LI" && !isHidden(child))
    const step = list.reversed ? -1 : 1
    let number = list.tagName !== "OL" ? null : (integerOf(list, "start") ?? (list.reversed ? items.length : 1))
    end()
    for (const child of list.childNodes) {
      if (child.nodeName !== "LI" || isHidden(child)) read(child, context)
      else {
        if (number !== null) number = integerOf(child, "value") ?? number
        read(child, context, number)
        if (number !== null) number += step
      }
    }
    end()
  }
  const readChildren = (element, context) => {
    for (const child of element.childNodes) read(child, context)
  }
  const read = (node, outer, number = null) => {
    if (node.nodeType === Node.TEXT_NODE) return addText(node.data, outer)
    const tag = node.nodeName.toUpperCase()
    if (node.nodeType !== Node.ELEMENT_NODE || SKIPPED.has(tag)) return
    if (isHidden(node)) return
    const { visibility, whiteSpace, whiteSpaceCollapse } = node.style
    const space = whiteSpaceCollapse || whiteSpace
    const context = { ...outer, marks: marksOf(node, outer.marks) }
    if (pasted && isSet(visibility)) context.unseen = visibility !== "visible"
    if (isSet(space)) context.keeps = KEEPS_SPACES.test(space) ? "spaces" : KEEPS_LINES.test(space) && "lines"
    else if (tag === "PRE") context.keeps = "spaces"
    if (outer.cell && (tag === "BR" || isBlock(tag, node.style))) {
      addText(" ", outer)
      readChildren(node, context)
      addText(" ", outer)
    } else if (tag === "BR") breakLine(context)
    else if (tag === "UL" || tag === "OL") readList(node, context)
    else if (tag === "LI") readItem(node, context, number)
    else if (tag === "TD" || tag === "TH") {
      trimEnd()
      if (node.previousElementSibling) start(context).runs.push({ text: "\t" })
      readChildren(node, { ...context, cell: true })
    } else if (tag === "BLOCKQUOTE" || isBlock(tag, node.style)) {
      end()
      readChildren(node, tag === "BLOCKQUOTE" ? { ...context, block: QUOTE } : context)
      end()
    } else readChildren(node, context)
  }

  readChildren(root, { block: TEXT, marks: {}, cell: false })
  end()
  for (const { runs } of lines) for (const run of runs) run.text = run.text.replaceAll("\u{a0}", " ")
  return lines
}

export function writeLines(lines) {
  const isGap = (line) => line.block === "text" && isBlank(line)
  const first = lines.findIndex((line) => !isGap(line))
  const last = lines.findLastIndex((line) => !isGap(line))
  return writeRichText(
    lines.slice(Math.max(first, 0), last + 1).map((line) => (isGap(line) ? { ...line, runs: [] } : line)),
  )
}

export const readHtml = (html) => readLines(new DOMParser().parseFromString(html, "text/html").body, true)

export const literalText = (text) => writeRichText(text.split(NEWLINE).map((words) => ({ runs: [{ text: words }] })))

function element(tag, children = [], attributes = {}) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
  node.append(...children)
  return node
}

function dressLink(link, href) {
  link.setAttribute("href", href)
  const web = /^http/i.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : { target: null, rel: null }
  for (const [name, value] of Object.entries(web)) {
    if (value) link.setAttribute(name, value)
    else link.removeAttribute(name)
  }
  return link
}

function buildInline(node) {
  if (node.type === "text") return node.text
  if (node.type === "code") return element("code", [node.text])
  const children = node.children.map(buildInline)
  return node.type === "link" ? dressLink(element("a", children), node.href) : element(MARK_TAGS[node.type], children)
}

export function buildLines(text) {
  const fragment = document.createDocumentFragment()
  let list = null
  let number = 0
  for (const line of parseRichText(text)) {
    const children = line.children.length ? line.children.map(buildInline) : [element("br")]
    const tag = { numbered: "ol", bullet: "ul", check: "ul" }[line.block]
    if (!tag) {
      list = null
      fragment.append(element(line.block === "quote" ? "blockquote" : "div", children))
      continue
    }
    if (list?.localName !== tag) {
      list = element(tag)
      fragment.append(list)
      number = line.number
      if (tag === "ol" && number !== 1) list.setAttribute("start", number)
    }
    const item = element("li", children)
    if (line.block === "check") item.setAttribute("data-checked", line.checked)
    if (tag === "ol" && line.number !== number) item.setAttribute("value", line.number)
    number = line.number + 1
    list.append(item)
  }
  return fragment
}

const exec = (command, value) => document.execCommand(command, false, value)

export function rangeIn(root) {
  const selection = root?.ownerDocument.getSelection()
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null
  return range && root.contains(range.commonAncestorContainer) ? range : null
}

export function selectRange(range) {
  const selection = document.getSelection()
  const held = selection.rangeCount ? selection.getRangeAt(0) : null
  const isSame =
    held?.startContainer === range.startContainer &&
    held.startOffset === range.startOffset &&
    held.endContainer === range.endContainer &&
    held.endOffset === range.endOffset
  if (isSame) return
  selection.removeAllRanges()
  selection.addRange(range)
}

export function caretToEnd(root) {
  let node = root
  while (node.lastChild && node.lastChild.nodeName !== "BR") node = node.lastChild
  document.getSelection().collapse(node, node.length ?? 0)
}

function startNode({ startContainer, startOffset }) {
  const child = startContainer.childNodes[startOffset]
  let node = child ?? startContainer
  while (child ? node.firstChild : node.lastChild) node = child ? node.firstChild : node.lastChild
  return node
}

function closestIn(root, node, selector) {
  const found = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest(selector)
  return found && found !== root && root.contains(found) ? found : null
}

export const linkAt = (root, range) => closestIn(root, startNode(range), "a")

export function blockAt(root, range) {
  const item = closestIn(root, startNode(range), "li")
  if (item) return item.closest("ul, ol").localName === "ol" ? "numbered" : item.hasAttribute("data-checked") ? "check" : "bullet"
  return closestIn(root, startNode(range), "blockquote") ? "quote" : "text"
}

export function formatsAt(root, range) {
  const formats = Object.keys(MARK_COMMANDS).filter((mark) => document.queryCommandState(MARK_COMMANDS[mark]))
  const block = blockAt(root, range)
  if (block !== "text") formats.push(block)
  if (linkAt(root, range)) formats.push("link")
  if (closestIn(root, startNode(range), "code")) formats.push("code")
  return formats
}

const itemsIn = (root, range) => [...root.querySelectorAll("ul > li")].filter((item) => range.intersectsNode(item))

function withNeighbors(items) {
  const found = new Set()
  const isCheck = (item) => item.hasAttribute("data-checked")
  for (const item of items) {
    found.add(item)
    for (const step of ["previousElementSibling", "nextElementSibling"])
      for (let next = item[step]; next && isCheck(next) === isCheck(item); next = next[step]) found.add(next)
  }
  return found
}

function lineRanges(root, range) {
  const ranges = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let home = null
  let open = null
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches("br, div, li, blockquote, p")) open = null
      continue
    }
    const from = node === range.startContainer ? range.startOffset : 0
    const to = node === range.endContainer ? range.endOffset : node.length
    if (!range.intersectsNode(node) || !withoutHolds(node.data.slice(from, to))) continue
    const block = closestIn(root, node, "div, li, blockquote, p")
    if (!open || block !== home) {
      open = document.createRange()
      open.setStart(node, from)
      ranges.push(open)
    }
    home = block
    open.setEnd(node, to)
  }
  return ranges
}

const insertMarkup = (html) =>
  exec("insertHTML", html.replaceAll("<code>", `${HOLD}<code>`).replaceAll("</code>", `</code>${HOLD}`))

function unwrapCode(codes) {
  const selection = document.getSelection()
  const { startContainer, startOffset, endContainer, endOffset } = selection.getRangeAt(0).cloneRange()
  for (const code of codes) code.replaceWith(...code.childNodes)
  if (startContainer.isConnected && endContainer.isConnected)
    selection.setBaseAndExtent(startContainer, startOffset, endContainer, endOffset)
}

function toggleCodeAtCaret(root, range) {
  const selection = document.getSelection()
  const code = closestIn(root, startNode(range), "code")
  if (!code) {
    const started = element("code", [HOLD])
    range.insertNode(started)
    selection.collapse(started.firstChild, 1)
    return
  }
  const rest = range.cloneRange()
  rest.setEnd(code, code.childNodes.length)
  if (withoutHolds(rest.toString())) return unwrapCode([code])
  const hold = document.createTextNode(HOLD)
  code.after(hold)
  selection.collapse(hold, 1)
}

function toggleCode(root, range) {
  if (range.collapsed) return toggleCodeAtCaret(root, range)
  const lines = lineRanges(root, range).filter((line) => withoutHolds(line.toString()).trim())
  const codes = lines.map((line) => {
    const code = closestIn(root, startNode(line), "code")
    return code?.contains(line.endContainer) ? code : null
  })
  if (codes.every(Boolean)) return unwrapCode(new Set(codes))
  const before = new Set(root.querySelectorAll("code"))
  for (const line of lines.reverse()) {
    const words = withoutHolds(line.toString())
    if (words.includes("`")) continue
    selectRange(line)
    insertMarkup(element("code", [words]).outerHTML)
  }
  const made = [...root.querySelectorAll("code")].filter((code) => !before.has(code))
  if (made.length) document.getSelection().setBaseAndExtent(made[0], 0, made.at(-1), made.at(-1).childNodes.length)
}

export function applyFormat(root, name) {
  const range = rangeIn(root)
  if (!range) return
  if (MARK_COMMANDS[name]) return exec(MARK_COMMANDS[name])
  if (name === "code") return toggleCode(root, range)
  const block = blockAt(root, range)
  if (name === "quote") {
    if (block !== "text" && block !== "quote") exec(block === "numbered" ? "insertOrderedList" : "insertUnorderedList")
    return exec("formatBlock", block === "quote" ? "div" : "blockquote")
  }
  if (block === "quote") exec("formatBlock", "div")
  if (name !== block && (block === "bullet" || block === "check") && name !== "numbered") {
    for (const item of withNeighbors(itemsIn(root, range))) {
      if (name === "bullet") item.removeAttribute("data-checked")
      else if (!item.hasAttribute("data-checked")) item.setAttribute("data-checked", "false")
    }
    return
  }
  exec(name === "numbered" ? "insertOrderedList" : "insertUnorderedList")
  if (name !== "check" || block === "check") return
  for (const item of itemsIn(root, rangeIn(root) ?? range))
    if (!item.hasAttribute("data-checked")) item.setAttribute("data-checked", "false")
}

export function applyLink(root, link, href) {
  const range = rangeIn(root)
  if (link && href) dressLink(link, href)
  else if (link) {
    document.getSelection().selectAllChildren(link)
    exec("unlink")
  } else if (!href) return
  else if (range?.collapsed) exec("insertHTML", dressLink(element("a", [href]), href).outerHTML)
  else if (range) {
    exec("createLink", href)
    for (const made of root.querySelectorAll("a")) if (made.getAttribute("href") === href) dressLink(made, href)
  }
}

export function leaveEmptyQuote(root) {
  const range = rangeIn(root)
  const line = range?.collapsed ? closestIn(root, startNode(range), "li, blockquote") : null
  if (!line || withoutHolds(line.textContent)) return false
  if (line.textContent) {
    line.replaceChildren(element("br"))
    document.getSelection().collapse(line, 0)
  }
  if (line.localName === "li") return false
  exec("formatBlock", "div")
  return true
}

export function insertText(root, text) {
  if (!text) return
  const range = rangeIn(root)
  const isProse = range && blockAt(root, range) === "text" && !closestIn(root, startNode(range), "code")
  if (isProse && text.trim() && NEWLINE.test(text)) {
    const [before, after] = [/^(\r\n?|\n)?/, /[\r\n]*$/].map((edge) => edge.exec(text)[0])
    if (before) exec("insertParagraph")
    insertBuilt(literalText(text.slice(before.length, text.length - after.length)))
    for (const _ of after.split(NEWLINE).slice(1)) exec("insertParagraph")
    return
  }
  const before = new Set(root.querySelectorAll("li"))
  exec("insertText", text)
  for (const item of root.querySelectorAll("li")) {
    if (before.has(item)) continue
    item.removeAttribute("value")
    if (item.hasAttribute("data-checked")) item.setAttribute("data-checked", "false")
  }
}

function insertBuilt(text) {
  const holder = element("div", [buildLines(text)])
  const inline = holder.children.length === 1 && holder.firstElementChild.localName === "div"
  insertMarkup((inline ? holder.firstElementChild : holder).innerHTML)
}

export function insertLines(root, lines) {
  const text = writeLines(lines)
  if (!text) return false
  if (lines.find((line) => !isBlank(line))?.block === "quote") leaveEmptyQuote(root)
  insertBuilt(text)
  return true
}

export function copyWithoutHolds(root, transfer) {
  const range = rangeIn(root)
  const words = range?.toString() ?? ""
  if (withoutHolds(words) === words) return false
  const { commonAncestorContainer: common } = range
  let copied = range.cloneContents()
  for (let at = common.nodeType === Node.TEXT_NODE ? common.parentElement : common; at !== root && !at.matches("li, div, blockquote, p"); at = at.parentElement) {
    const shell = at.cloneNode()
    shell.append(copied)
    copied = shell
  }
  transfer.setData("text/html", withoutHolds(element("div", [copied], { style: "white-space: pre-wrap" }).outerHTML))
  transfer.setData("text/plain", withoutHolds(document.getSelection().toString()).replaceAll("\u{a0}", " "))
  return true
}

export function rangeAtPoint(root, x, y) {
  const range = document.createRange()
  const spot = document.caretPositionFromPoint?.(x, y)
  const found = spot ? { node: spot.offsetNode, offset: spot.offset } : null
  const legacy = found ? null : document.caretRangeFromPoint?.(x, y)
  const node = found?.node ?? legacy?.startContainer
  if (!node || !root.contains(node)) return null
  range.setStart(node, found?.offset ?? legacy.startOffset)
  return range
}

export function checkItemAt(root, event) {
  const item = event.target.closest?.("li[data-checked]")
  if (!item || !root.contains(item)) return null
  const box = item.getBoundingClientRect()
  const inGutter = getComputedStyle(item).direction === "rtl" ? event.clientX > box.right : event.clientX < box.left
  return inGutter ? item : null
}

export function checkItemAtCaret(root) {
  const range = rangeIn(root)
  return range && closestIn(root, startNode(range), "li[data-checked]")
}

export const toggleItem = (item) => {
  const checked = item.getAttribute("data-checked") !== "true"
  item.setAttribute("data-checked", checked)
  return checked
}

export function tidy(root, inputType) {
  const range = rangeIn(root)
  for (const item of root.querySelectorAll("ol > li[data-checked]")) item.removeAttribute("data-checked")
  for (const code of root.querySelectorAll("code"))
    if (!withoutHolds(code.textContent) && !(range && code.contains(range.startContainer))) code.remove()
  if (inputType !== "insertParagraph" || !range) return
  const code = closestIn(root, startNode(range), "code")
  if (code && !withoutHolds(code.textContent)) unwrapCode([code])
  const item = closestIn(root, startNode(range), "li")
  const previous = item?.previousElementSibling
  if (item?.hasAttribute("value") && item.value === previous?.value) item.removeAttribute("value")
  const fresh = [item, previous].find((entry) => entry && !withoutHolds(entry.textContent))
  if (fresh?.hasAttribute("data-checked")) fresh.setAttribute("data-checked", "false")
}

export function dropTrailingGaps(root) {
  while (root.lastChild && !withoutHolds(root.lastChild.textContent).trim() && !root.lastChild.querySelector?.("li")) root.lastChild.remove()
}

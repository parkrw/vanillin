export const RICH_TEXT_FORMAT = "md"

const TOKENS = { bold: "**", italic: "*", underline: "++", strike: "~~" }
const MARKS = Object.keys(TOKENS)
const SPANS = [...MARKS, "href"]

const NEWLINE = /\r\n?|\n/g
const PLAIN = /[^\\`*+~[\]]+/y
const ADDRESS = /\]\(([^\s()]*)\)/y
const ESCAPABLE = "\\`*+~[]()->."
const ORIGIN = /^(?:https?:\/\/[^\s\\/?#()<>"]+(?=[/?#]|$)|mailto:(?=\S))/i
const HIDDEN = /[\p{Cc}\p{Cf}]/u
const UNSAFE = /[\s\\()[\]<>"\p{Cc}\p{Cf}]/gu
const PARENS = { "(": "%28", ")": "%29" }

export function richTextHref(href) {
  const address = String(href ?? "").trim()
  const origin = ORIGIN.exec(address)?.[0]
  if (!origin || HIDDEN.test(origin)) return null
  const safe = origin + address.slice(origin.length).replace(UNSAFE, (char) => PARENS[char] ?? encodeURIComponent(char))
  return URL.canParse(safe) ? safe : null
}

function splitBlock(line) {
  let match
  if ((match = /^- \[([ xX])\](?: |$)/.exec(line)))
    return { block: { block: "check", checked: match[1] !== " " }, rest: line.slice(match[0].length) }
  if ((match = /^(\d{1,9})\. /.exec(line)))
    return { block: { block: "numbered", number: Number(match[1]) }, rest: line.slice(match[0].length) }
  if (line.startsWith("- ")) return { block: { block: "bullet" }, rest: line.slice(2) }
  if ((match = /^>(?: |$)/.exec(line))) return { block: { block: "quote" }, rest: line.slice(match[0].length) }
  return { block: { block: "text" }, rest: line }
}

function mergeText(nodes) {
  const merged = []
  for (const node of nodes) {
    const last = merged.at(-1)
    if (node.type === "text" && last?.type === "text") last.text += node.text
    else merged.push(node)
  }
  return merged
}

const isSpace = (char) => char === undefined || /\s/.test(char)

function parseInline(source) {
  const nodes = []
  const opened = { bold: -1, italic: -1, underline: -1, strike: -1, link: -1 }
  let at = 0

  const addText = (text) => nodes.push({ type: "text", text })
  const open = (type, token) => {
    opened[type] = nodes.length
    addText(token)
  }
  const closable = (type) => opened[type] >= 0 && nodes.length > opened[type] + 1
  const close = (type, props) => {
    const start = opened[type]
    const children = mergeText(nodes.splice(start).slice(1))
    nodes.push({ type, ...props, children })
    for (const key in opened) if (opened[key] >= start) opened[key] = -1
  }

  const starToClose = (left, canOpen) => {
    const { bold, italic } = opened
    if (bold > italic) {
      if (left >= 2 && closable("bold")) return "bold"
      return left === 1 && closable("italic") ? "italic" : null
    }
    if (left === 2 && closable("bold")) return "bold"
    return (left !== 2 || !canOpen) && closable("italic") ? "italic" : null
  }

  const readMarks = (char) => {
    let left = 1
    while (source[at + left] === char) left++
    const canClose = !isSpace(source[at - 1])
    const canOpen = !isSpace(source[at + left])
    at += left
    while (left > 0) {
      const star = char === "*"
      const opens = star ? (left >= 2 ? "bold" : "italic") : char === "+" ? "underline" : "strike"
      const closes = star ? starToClose(left, canOpen) : left >= 2 && closable(opens) ? opens : null
      const type = canClose && closes ? closes : opens
      const token = TOKENS[type]
      if (canClose && closes) close(type)
      else if (canOpen && left >= token.length) open(type, token)
      else addText(char.repeat(Math.min(left, token.length)))
      left -= token.length
    }
  }

  while (at < source.length) {
    const char = source[at]
    if (char === "\\") {
      const next = source[at + 1]
      const escapes = next !== undefined && ESCAPABLE.includes(next)
      addText(escapes ? next : char)
      at += escapes ? 2 : 1
    } else if (char === "`") {
      const end = source.indexOf("`", at + 1)
      if (end > at + 1) {
        nodes.push({ type: "code", text: source.slice(at + 1, end) })
        at = end + 1
      } else {
        addText(char)
        at++
      }
    } else if (char === "[") {
      open("link", char)
      at++
    } else if (char === "]") {
      ADDRESS.lastIndex = at
      const match = closable("link") ? ADDRESS.exec(source) : null
      const href = match && richTextHref(match[1])
      if (href) {
        close("link", { href })
        at += match[0].length
      } else {
        opened.link = -1
        addText(char)
        at++
      }
    } else if (char === "*" || char === "+" || char === "~") {
      readMarks(char)
    } else {
      PLAIN.lastIndex = at
      const [text] = PLAIN.exec(source)
      addText(text)
      at += text.length
    }
  }
  return mergeText(nodes)
}

export function parseRichText(text) {
  return String(text ?? "")
    .split(NEWLINE)
    .map((line) => {
      const { block, rest } = splitBlock(line)
      return { ...block, children: parseInline(rest) }
    })
}

function wordsOf(nodes) {
  return nodes
    .map((node) => {
      if (!node.children) return node.text
      const words = wordsOf(node.children)
      if (node.type !== "link" || richTextHref(words) === node.href || richTextHref(`mailto:${words}`) === node.href)
        return words
      return `${words} (${node.href})`
    })
    .join("")
}

function prefixOf({ block, number, checked }) {
  if (block === "bullet") return "- "
  if (block === "numbered") return `${Number.isInteger(number) && number >= 0 && number < 1e9 ? number : 1}. `
  if (block === "check") return checked ? "- [x] " : "- [ ] "
  if (block === "quote") return "> "
  return ""
}

export function plainText(text, format) {
  if (format !== RICH_TEXT_FORMAT) return String(text ?? "")
  return parseRichText(text)
    .map((line) => {
      const prefix = prefixOf(line).replace("- [", "[")
      const words = wordsOf(line.children)
      return words ? prefix + words : prefix.trimEnd()
    })
    .join("\n")
}

function segmentsOf(runs) {
  const segments = []
  for (const run of runs ?? []) {
    const text = String(run.text ?? "").replace(NEWLINE, " ")
    const code = Boolean(run.code) && text !== "" && !text.includes("`")
    const spans = { href: run.href ? richTextHref(run.href) : null }
    for (const mark of MARKS) spans[mark] = Boolean(run[mark])
    for (const part of code ? [text] : (text.match(/\s+|\S+/g) ?? [])) {
      const last = segments.at(-1)
      if (code && last?.code && SPANS.every((key) => last[key] === spans[key])) last.text += part
      else segments.push({ ...spans, text: part, code, blank: !code && isSpace(part[0]) })
    }
  }
  return segments
}

function measureSpans(segments) {
  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i]
    const next = segments[i + 1]
    segment.ends = {}
    for (const key of SPANS) segment.ends[key] = next && next[key] === segment[key] ? next.ends[key] : i + 1
  }
}

function spansToOpen(segment, stack) {
  const keys = SPANS.filter((key) => segment[key] && !stack.some((span) => span.key === key))
  if (segment.blank) return keys.filter((key) => key === "href")
  keys.sort((a, b) => segment.ends[b] - segment.ends[a])
  const italic = keys.indexOf("italic")
  if (italic >= 0 && keys[italic + 1] === "bold") keys.splice(italic, 2, "bold", "italic")
  return keys
}

function writeInline(runs) {
  const segments = segmentsOf(runs)
  measureSpans(segments)
  const stack = []
  let written = ""
  let space = ""
  const flush = () => {
    written += space
    space = ""
  }
  const closeFrom = (index) => {
    while (stack.length > index) {
      const { key, value } = stack.pop()
      if (key === "href") flush()
      written += key === "href" ? `](${value})` : TOKENS[key]
    }
  }
  for (const segment of segments) {
    const startsLink = segment.href && !stack.some((span) => span.value === segment.href)
    const ended = stack.findIndex(
      ({ key, value }) => segment[key] !== value || (startsLink && segment.ends[key] < segment.ends.href),
    )
    if (ended >= 0) closeFrom(ended)
    for (const key of spansToOpen(segment, stack)) {
      flush()
      stack.push({ key, value: segment[key] })
      written += key === "href" ? "[" : TOKENS[key]
    }
    if (segment.blank) space += segment.text
    else {
      flush()
      written += segment.code ? `\`${segment.text}\`` : segment.text.replace(/[\\`*+~[\]]/g, "\\$&")
    }
  }
  closeFrom(0)
  flush()
  return written
}

export function writeRichText(lines) {
  return (lines ?? [])
    .map((line) => {
      const prefix = prefixOf(line)
      const inline = writeInline(line.runs)
      if (prefix || splitBlock(inline).block.block === "text") return prefix + inline
      return inline.replace(/[->.]/, "\\$&")
    })
    .join("\n")
}

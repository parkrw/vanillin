import { useId } from "react"
import { cn } from "../../lib/cn.js"
import { parseRichText, RICH_TEXT_FORMAT } from "../../lib/rich-text.js"
import { Checkbox } from "../checkbox/checkbox.jsx"

const MARK_TAGS = { bold: "strong", italic: "em", underline: "u", strike: "s" }

function renderNode(node, index) {
  if (node.type === "text") return node.text
  if (node.type === "code")
    return (
      <code key={index} className="rich-text-code">
        {node.text}
      </code>
    )
  const children = node.children.map(renderNode)
  if (node.type === "link") {
    const web = /^http/i.test(node.href) ? { target: "_blank", rel: "noopener noreferrer" } : null
    return (
      <a key={index} className="rich-text-link" href={node.href} {...web}>
        {children}
      </a>
    )
  }
  const Mark = MARK_TAGS[node.type]
  return <Mark key={index}>{children}</Mark>
}

const renderLine = ({ children }) => (children.length ? children.map(renderNode) : <br />)

function CheckItem({ line }) {
  const id = useId()
  return (
    <li className="rich-text-check">
      <span className="rich-text-check-box">
        <Checkbox checked={line.checked} disabled aria-labelledby={id} />
      </span>
      <span id={id} className="rich-text-check-text">
        {renderLine(line)}
      </span>
    </li>
  )
}

function renderGroup(lines, index) {
  const { block } = lines[0]
  if (block === "bullet")
    return (
      <ul key={index} className="rich-text-list">
        {lines.map((line, i) => (
          <li key={i}>{renderLine(line)}</li>
        ))}
      </ul>
    )
  if (block === "numbered") {
    const digits = Math.max(...lines.map((line) => String(line.number).length))
    return (
      <ol key={index} className="rich-text-list" style={{ "--rich-text-digits": digits }}>
        {lines.map((line, i) => (
          <li key={i} value={line.number}>
            {renderLine(line)}
          </li>
        ))}
      </ol>
    )
  }
  if (block === "check")
    return (
      <ul key={index} role="list" className="rich-text-checklist">
        {lines.map((line, i) => (
          <CheckItem key={i} line={line} />
        ))}
      </ul>
    )
  if (block === "quote")
    return (
      <blockquote key={index} className="rich-text-quote">
        {lines.map((line, i) => (
          <p key={i} className="rich-text-line">
            {renderLine(line)}
          </p>
        ))}
      </blockquote>
    )
  return (
    <p key={index} className="rich-text-line">
      {renderLine(lines[0])}
    </p>
  )
}

function renderBlocks(lines) {
  const groups = []
  for (const line of lines) {
    const last = groups.at(-1)
    if (line.block !== "text" && last?.[0].block === line.block) last.push(line)
    else groups.push([line])
  }
  return groups.map(renderGroup)
}

export function RichText({ text, format, className, ...props }) {
  return (
    <div dir="auto" className={cn("rich-text", className)} {...props}>
      {format === RICH_TEXT_FORMAT ? renderBlocks(parseRichText(text)) : String(text ?? "")}
    </div>
  )
}

import { Children, Fragment, isValidElement } from "react"
import { cn } from "../../lib/cn.js"

const WIDE = [2, 3, 4, 5]

function whole(value, fallback) {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback
}

function flatten(children, prefix = "") {
  return Children.toArray(children).flatMap((node, index) => {
    const key = prefix + (isValidElement(node) ? node.key : `text-${index}`)
    if (isValidElement(node) && node.type === Fragment) return flatten(node.props.children, `${key}:`)
    return [{ key, node }]
  })
}

function wrap(spans, columns) {
  const rows = []
  let room = 0
  for (const span of spans) {
    if (span > room) {
      rows.push([])
      room = columns
    }
    rows.at(-1).push(span)
    room -= span
  }
  return rows
}

function balance(spans, columns, count) {
  const rows = []
  let next = 0
  let left = spans.reduce((sum, span) => sum + span, 0)
  for (let remaining = count; remaining > 0 && next < spans.length; remaining -= 1) {
    const target = Math.ceil(left / remaining)
    const row = []
    let width = 0
    while (next < spans.length && width < target && width + spans[next] <= columns) {
      row.push(spans[next])
      width += spans[next]
      next += 1
    }
    rows.push(row)
    left -= width
  }
  return next === spans.length ? rows : wrap(spans, columns)
}

function place(spans, across) {
  const fitted = spans.map((span) => Math.min(span, across))
  const fewest = wrap(fitted, across).length
  let columns = Math.max(1, ...fitted)
  while (wrap(fitted, columns).length > fewest) columns += 1
  const lines = []
  for (const row of balance(fitted, columns, fewest)) {
    let line = columns - row.reduce((sum, span) => sum + span, 0) + 1
    for (const span of row) {
      lines.push(`${line} / span ${span * 2}`)
      line += span * 2
    }
  }
  return { columns, lines }
}

export function CardRowItem(props) {
  return props.children
}

export function CardRow({ max, className, children, ...props }) {
  const cap = whole(max, 5)
  const cells = flatten(children).map(({ key, node }) => {
    const own = isValidElement(node) && node.type === CardRowItem
    const { span, children: content, className: cellClass, style, ...rest } = own ? node.props : { children: node }
    return { key, span: whole(span, 1), content, cellClass, style, rest }
  })
  const plans = WIDE.map((across) => place(cells.map((cell) => cell.span), Math.min(across, cap)))
  const columns = Object.fromEntries(plans.map((plan, i) => [`--card-row-columns-${WIDE[i]}`, plan.columns]))

  return (
    <div className={cn("card-row", className)} {...props}>
      <div className="card-row-grid" style={columns}>
        {cells.map(({ key, content, cellClass, style, rest }, index) => (
          <div
            key={key}
            className={cn("card-row-item", cellClass)}
            style={{
              ...Object.fromEntries(plans.map((plan, i) => [`--card-row-at-${WIDE[i]}`, plan.lines[index]])),
              ...style,
            }}
            {...rest}
          >
            {content}
          </div>
        ))}
      </div>
    </div>
  )
}

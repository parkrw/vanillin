import { cn } from "../../lib/cn.js"

export function Facts({ items, verbatim = false, ruled = true, className, ...props }) {
  const list = items || []
  if (!list.some(Boolean)) return null
  return (
    <dl
      className={cn("facts", !ruled && "facts--unruled", verbatim && "facts--verbatim", className)}
      {...props}
    >
      {list.map((item, index) =>
        item ? (
          <div key={index} className={cn("facts-item", item.wide && "facts-item--wide", item.className)}>
            <dt className="facts-label">{item.label}</dt>
            <dd className="facts-value">{item.value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

import { cn } from "../../lib/cn.js"

export function Facts({ items, verbatim = false, ruled = true, className, ...props }) {
  const facts = (items || []).filter((item) => item != null && item !== false)
  if (!facts.length) return null
  return (
    <dl
      className={cn("facts", !ruled && "facts--unruled", verbatim && "facts--verbatim", className)}
      {...props}
    >
      {facts.map(({ label, value, wide, className: itemClassName }, index) => (
        <div key={index} className={cn("facts-item", wide && "facts-item--wide", itemClassName)}>
          <dt className="facts-label">{label}</dt>
          <dd className="facts-value">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

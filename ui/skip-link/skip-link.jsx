import { cn } from "../../lib/cn.js"

export function SkipLink({
  target = "#main",
  className,
  onClick,
  children = "Skip to main content",
  ...props
}) {
  function handleClick(event) {
    onClick?.(event)
    if (event.defaultPrevented) return
    event.preventDefault()
    const el = event.currentTarget.ownerDocument.getElementById(target.slice(1))
    if (!el) return
    el.focus()
    if (el.ownerDocument.activeElement === el || el.hasAttribute("tabindex")) return
    el.setAttribute("tabindex", "-1")
    el.focus()
    if (el.ownerDocument.activeElement !== el) el.removeAttribute("tabindex")
  }

  return (
    <a href={target} className={cn("skip-link", className)} onClick={handleClick} {...props}>
      {children}
    </a>
  )
}

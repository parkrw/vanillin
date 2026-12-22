import { useLayoutEffect, useRef, useState } from "react"

const nonEmpty = (value) => typeof value === "string" && value.trim() !== ""

const names = (id) => {
  const el = document.getElementById(id)
  if (el === null) return false
  if (el.textContent.trim() !== "") return true
  return Array.from(el.children).some((child) => child.getAttribute("aria-hidden") !== "true")
}

export function usePartIds(titleId, descriptionId, props, component, rendered) {
  const [wired, setWired] = useState({ title: true, description: true })
  const warnedRef = useRef(false)
  const namedByConsumer = nonEmpty(props["aria-labelledby"]) || nonEmpty(props["aria-label"])

  useLayoutEffect(() => {
    if (!rendered) return
    const title = names(titleId)
    const description = names(descriptionId)
    setWired((prev) =>
      prev.title === title && prev.description === description ? prev : { title, description }
    )
    if (process.env.NODE_ENV !== "production") {
      if (!title && !namedByConsumer && !warnedRef.current) {
        warnedRef.current = true
        console.warn(
          `<${component}Content> has no <${component}Title>. Screen readers will announce an unnamed ` +
            `dialog — add a ${component}Title, or aria-label on ${component}Content.`
        )
      }
    }
  })

  return {
    "aria-labelledby": wired.title ? titleId : undefined,
    "aria-describedby": wired.description ? descriptionId : undefined,
  }
}

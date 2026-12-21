import { useEffect, useReducer, useRef } from "react"

export function useFormReset(controlRef, onReset) {
  const [, render] = useReducer((count) => count + 1, 0)
  const latest = useRef(onReset)
  useEffect(() => {
    latest.current = onReset
  })
  useEffect(() => {
    const listener = (event) => {
      if (!controlRef.current || event.target !== controlRef.current.form) return
      setTimeout(() => {
        if (event.defaultPrevented) return
        latest.current()
        render()
      })
    }
    document.addEventListener("reset", listener)
    return () => document.removeEventListener("reset", listener)
  }, [controlRef])
}

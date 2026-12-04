import { useEffect } from "react"

const returnable = (el) => el instanceof HTMLElement && el !== document.body && el.isConnected

/**
 * While `enabled`, remember the element that had focus and restore it
 * when `enabled` turns false (or on unmount). Used by every overlay so
 * closing returns focus to its trigger.
 *
 * A click does not focus a button in Safari, so <body> can hold focus at
 * open. Then, or when that element has left the document, focus goes to
 * `fallbackRef`'s element instead, read at open.
 */
export function useReturnFocus(enabled, fallbackRef) {
  useEffect(() => {
    if (!enabled) return
    const previous = document.activeElement
    const fallback = fallbackRef?.current
    return () => {
      const target = returnable(previous) ? previous : fallback
      if (returnable(target)) target.focus({ preventScroll: true })
    }
  }, [enabled, fallbackRef])
}

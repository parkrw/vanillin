import { useEffect, useRef } from "react"

const stack = []
// Events a layer has already been top for. Dismissing it can leave the next
// layer on top before that layer's own listener hears the same press.
const answered = new WeakSet()

/**
 * Dismiss a floating layer on outside pointerdown or Escape.
 * Layers stack: only the topmost layer responds, so nested overlays
 * dismiss innermost-first. The latest to open is on top, unless it contains
 * another open layer in the DOM: two that mount open register child first.
 *
 * @param {React.RefObject} ref - the layer element
 * @param {object} options
 * @param {boolean} [options.enabled]
 * @param {(event: Event) => void} options.onDismiss
 * @param {React.RefObject[]} [options.exclude] - elements (e.g. the trigger)
 *   whose clicks should not dismiss
 */
export function useDismissableLayer(ref, { enabled = true, onDismiss, exclude = [] } = {}) {
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  const excludeRef = useRef(exclude)
  excludeRef.current = exclude

  useEffect(() => {
    if (!enabled) return
    const entry = { ref }
    stack.push(entry)
    const holdsAnother = (layer) =>
      stack.some(
        ({ ref: { current } }) => current !== layer.ref.current && layer.ref.current?.contains(current)
      )
    const answers = (event) => {
      if (answered.has(event) || stack.findLast((layer) => !holdsAnother(layer)) !== entry) return false
      answered.add(event)
      return true
    }

    function onPointerDown(event) {
      if (!answers(event)) return
      const target = event.target
      if (ref.current?.contains(target)) return
      for (const ex of excludeRef.current) {
        if (ex?.current?.contains(target)) return
      }
      onDismissRef.current?.(event)
    }

    function onKeyDown(event) {
      if (event.key !== "Escape" || !answers(event)) return
      onDismissRef.current?.(event)
    }

    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      stack.splice(stack.indexOf(entry), 1)
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [enabled, ref])
}

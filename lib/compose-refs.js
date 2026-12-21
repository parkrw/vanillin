import { useMemo } from "react"

/** Merge multiple refs (callback or object) into a single callback ref. */
export function composeRefs(...refs) {
  return (node) => {
    const cleanups = refs.map((ref) => {
      if (typeof ref === "function") {
        const cleanup = ref(node)
        return typeof cleanup === "function" ? cleanup : () => ref(null)
      }
      if (ref != null) {
        ref.current = node
        return () => {
          ref.current = null
        }
      }
    })
    return () => {
      for (const cleanup of cleanups) cleanup?.()
    }
  }
}

export function useComposedRefs(...refs) {
  return useMemo(() => composeRefs(...refs), refs)
}

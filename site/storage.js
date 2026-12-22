import { useState } from "react"
import { useDragResize } from "../lib/use-drag-resize.js"

export function readStored(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStored(key, value) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    return
  }
}

export function useStoredWidth(key, { min, max, initial, reverse }) {
  const [defaultSize] = useState(() => {
    const stored = Number(readStored(key))
    return stored >= min && stored <= max ? stored : initial
  })
  return useDragResize({ defaultSize, min, max, reverse, onSizeChange: (size) => writeStored(key, size) })
}

import { useEffect, useRef } from "react"
import { cn } from "../../lib/cn.js"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../dialog/dialog.jsx"
import { Kbd, KbdGroup } from "../kbd/kbd.jsx"

const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"])
const READS_LETTERS = '[role="menu"], [role="menubar"], [role="listbox"], [role="tree"], [role="grid"], [role="textbox"], [role="combobox"], [role="searchbox"]'

function readsLetters(target) {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  if (target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true
  if (target.tagName === "INPUT") return !NOT_TEXT.has(target.type)
  return target.closest(READS_LETTERS) !== null
}

function keyOf(event) {
  const { key, code } = event
  if (/^[a-z]$/i.test(key)) return key.toLowerCase()
  if (/^\p{L}$/u.test(key) && !/\p{Script=Latin}/u.test(key) && /^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase()
  return key
}

const isLetter = (key) => /^[a-z]$/.test(key)
const keysOf = (shortcut) => [].concat(shortcut.key)

export function useShortcuts(shortcuts) {
  const latest = useRef(shortcuts)
  useEffect(() => {
    latest.current = shortcuts
  })
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (readsLetters(event.target) || document.querySelector(":modal")) return
      const key = keyOf(event)
      if (isLetter(key) && event.shiftKey) return
      if ((key === "Enter" || key === " ") && event.target !== document.body) return
      for (const shortcut of latest.current) {
        if (!keysOf(shortcut).includes(key)) continue
        if (event.repeat && !shortcut.repeat) continue
        if (shortcut.run(event) === false) continue
        event.preventDefault()
        return
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])
}

const isApple = (nav) => /mac|iphone|ipad|ipod/i.test(nav?.userAgentData?.platform || nav?.platform || "")

export function sendKeys(nav = globalThis.navigator) {
  return isApple(nav) ? "Meta+Enter" : "Control+Enter"
}

export function isSendShortcut(event, nav = globalThis.navigator) {
  if (event.key !== "Enter" || event.shiftKey || event.altKey || event.isComposing) return false
  return isApple(nav) ? Boolean(event.metaKey) && !event.ctrlKey : Boolean(event.ctrlKey) && !event.metaKey
}

export function ShortcutsDialog({ shortcuts, open, defaultOpen, onOpenChange, className, ...props }) {
  return (
    <Dialog open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <DialogContent className={cn("shortcuts", className)} {...props}>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <dl className="shortcuts-list">
          {shortcuts.map((shortcut, index) => (
            <div key={index} className="shortcuts-row">
              <dt className="shortcuts-description">{shortcut.description}</dt>
              <dd className="shortcuts-keys">
                <KbdGroup>
                  {keysOf(shortcut).map((key) => (
                    <Kbd key={key}>{key === " " ? "Space" : key}</Kbd>
                  ))}
                </KbdGroup>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}

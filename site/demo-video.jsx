import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, useDialog } from "../ui/dialog/dialog.jsx"

import "../ui/dialog/dialog.css"
import "./demo-video.css"

// demo.mp4 is not in the repo: the deploy fetches it from the release into
// site/public, so a fresh checkout has none and the player shows its fallback.
const VIDEO_URL = `${import.meta.env.BASE_URL}demo.mp4`
const POSTER_URL = `${import.meta.env.BASE_URL}demo-poster.jpg`
const RELEASE_URL = "https://github.com/parkrw/vanillin/releases/download/demo-v12/vanillin-demo-v12.mp4"

// One dialog for the whole site, opened from the navbar and from the home
// hero, which sit in different chunks and share no parent state.
let isOpen = false
let opener = null
const listeners = new Set()

function setDemoVideoOpen(next) {
  if (next === isOpen) return
  isOpen = next
  for (const listener of listeners) listener()
}

/** `returnTo` takes focus when the dialog closes. */
export function openDemoVideo(returnTo = null) {
  opener = returnTo
  setDemoVideoOpen(true)
}

// No DialogTrigger opens this dialog, so it is told which button did. A click
// does not focus a button in Safari, and without this closing would leave
// focus on <body>. A layout effect, so the ref is set before the dialog reads
// it as it mounts.
function ReturnFocusToOpener() {
  const { open, openerRef } = useDialog()
  useLayoutEffect(() => {
    if (open) openerRef.current = opener
  }, [open, openerRef])
  return null
}

function useDemoVideoOpen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => isOpen,
    () => isOpen,
  )
}

function DemoPlayer() {
  const ref = useRef(null)
  const [failed, setFailed] = useState(false)

  // The dialog opens from a click, so playing with sound is allowed. A browser
  // that refuses anyway leaves the poster and the controls.
  useEffect(() => {
    ref.current?.play().catch(() => {})
  }, [])

  if (failed) {
    return (
      <p className="pg-demo-missing">
        The video did not load. <a href={RELEASE_URL}>Download it from the release</a>.
      </p>
    )
  }
  return (
    <video
      ref={ref}
      className="pg-demo-video"
      src={VIDEO_URL}
      poster={POSTER_URL}
      controls
      playsInline
      preload="metadata"
      onError={() => setFailed(true)}
    />
  )
}

export function DemoVideoDialog() {
  const open = useDemoVideoOpen()
  return (
    <Dialog open={open} onOpenChange={setDemoVideoOpen}>
      <ReturnFocusToOpener />
      <DialogContent className="pg-demo-dialog" data-pg="demo-dialog">
        <DialogHeader>
          <DialogTitle>vanillin demo</DialogTitle>
        </DialogHeader>
        <div className="pg-demo-frame">
          <DemoPlayer />
        </div>
      </DialogContent>
    </Dialog>
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { composeHandlers } from "../../lib/compose-handlers.js"
import { formatBytes } from "../../lib/format.js"
import { Button } from "../button/button.jsx"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "../dialog/dialog.jsx"
import { ToggleGroup, ToggleGroupItem } from "../toggle-group/toggle-group.jsx"

const TEXT_LIMIT = 256 * 1024

const isImage = (attachment) => /^image\//.test(attachment.type ?? "")
const isText = (attachment) => /^text\//.test(attachment.type ?? "")
export const previewable = (attachment) => isImage(attachment) || isText(attachment)

let lastPress = null
if (typeof document !== "undefined")
  document.addEventListener(
    "click",
    (event) => {
      lastPress = { target: event.target, at: event.timeStamp }
    },
    true
  )

const pressedOpener = () => {
  if (!lastPress || performance.now() - lastPress.at > 1000) return null
  return lastPress.target.closest?.("button, a[href], [tabindex]") ?? null
}

const PAN = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }

const reason = (error) => error?.message || "This file could not be loaded."

function useLoaded(attachment, load) {
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })
  const [file, setFile] = useState({ id: undefined, status: "loading" })
  const { id } = attachment
  useEffect(() => {
    let live = true
    let url
    setFile({ id, status: "loading" })
    if (!previewable(attachment)) {
      setFile({ id, status: "none" })
      return
    }
    Promise.resolve()
      .then(() => loadRef.current(attachment))
      .then(async (blob) => {
        if (!live) return
        if (isImage(attachment)) {
          url = URL.createObjectURL(blob)
          setFile({ id, status: "ready", url })
          return
        }
        const head = new TextDecoder().decode(await blob.slice(0, TEXT_LIMIT).arrayBuffer(), { stream: true })
        if (live) setFile({ id, status: "ready", text: head, cut: blob.size > TEXT_LIMIT, empty: blob.size === 0 })
      })
      .catch((error) => {
        if (live) setFile({ id, status: "error", message: reason(error) })
      })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])
  return file.id === id ? file : { id, status: "loading" }
}

function Chevron({ back }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={back ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  )
}

function Stage({ attachment, file, scale, broken, onPixels, onBroken }) {
  if (file.status === "loading") return <p className="attachment-viewer-message">Loading…</p>
  if (file.status === "error")
    return (
      <p className="attachment-viewer-message" role="alert">
        {file.message}
      </p>
    )
  if (file.status === "none") return <p className="attachment-viewer-message">No preview for this file. Download it to open it.</p>
  if (file.url && broken === attachment.id)
    return (
      <p className="attachment-viewer-message" role="alert">
        This image could not be shown. Download it to open it.
      </p>
    )
  if (file.url)
    return (
      <img
        className="attachment-viewer-image"
        src={file.url}
        alt={attachment.name}
        data-scale={scale}
        onLoad={(event) => onPixels({ id: attachment.id, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        onError={() => onBroken(attachment.id)}
      />
    )
  if (file.empty) return <p className="attachment-viewer-message">This file is empty.</p>
  return (
    <div className="attachment-viewer-doc">
      <pre className="attachment-viewer-text">{file.text}</pre>
      {file.cut && <p className="attachment-viewer-note">Download to see the rest.</p>}
    </div>
  )
}

export function AttachmentViewer({ attachments = [], start, load, onClose, className, ...props }) {
  const shown = attachments.filter(previewable)
  const [id, setId] = useState(start.id)
  const files = shown.some((attachment) => attachment.id === id || attachment.id === start.id) ? shown : [start]
  const index = Math.max(0, files.findIndex((attachment) => attachment.id === id))
  const attachment = files[index]
  const file = useLoaded(attachment, load)
  const [scale, setScale] = useState("fit")
  const [pixels, setPixels] = useState(null)
  const [failure, setFailure] = useState(null)
  const [broken, setBroken] = useState(null)
  const [opener] = useState(pressedOpener)
  useLayoutEffect(() => {
    if (opener?.isConnected && opener !== document.activeElement) opener.focus({ preventScroll: true })
  }, [opener])

  const step = (delta) => {
    const next = files[index + delta]
    if (next) setId(next.id)
  }

  const download = async (event) => {
    const host = event.currentTarget.parentElement
    const shownId = attachment.id
    setFailure(null)
    try {
      const url = URL.createObjectURL(await load(attachment))
      const link = document.createElement("a")
      link.href = url
      link.download = attachment.name
      link.hidden = true
      host.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch (error) {
      setFailure({ id: shownId, message: reason(error) })
    }
  }

  const onKeyDown = (event) => {
    if (event.defaultPrevented) return
    if (event.target.classList.contains("attachment-viewer-stage")) {
      const pan = PAN[event.key]
      if (!pan) return
      event.preventDefault()
      event.target.scrollBy(pan[0], pan[1])
      return
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl"
    event.preventDefault()
    step((event.key === "ArrowRight") !== rtl ? 1 : -1)
  }

  const facts = [
    attachment.size != null && formatBytes(attachment.size),
    pixels?.id === attachment.id && `${pixels.width} × ${pixels.height}`,
  ].filter(Boolean)
  const multiple = files.length > 1

  return (
    <Dialog open onOpenChange={(open) => open || onClose?.()}>
      <DialogContent showCloseButton={false} className={cn("attachment-viewer", className)} {...props} onKeyDown={composeHandlers(props.onKeyDown, onKeyDown)}>
        <div className="attachment-viewer-bar">
          <div className="attachment-viewer-heading">
            <DialogTitle className="attachment-viewer-name">
              <bdi>{attachment.name}</bdi>
            </DialogTitle>
            <DialogDescription className="attachment-viewer-meta">
              {facts.length > 0 && <bdi>{facts.join(" · ")}</bdi>}
              {attachment.note && (
                <>
                  {facts.length > 0 && " · "}
                  <bdi>{attachment.note}</bdi>
                </>
              )}
            </DialogDescription>
          </div>
          <div className="attachment-viewer-tools">
            {isImage(attachment) && (
              <ToggleGroup type="single" variant="outline" size="sm" aria-label="Scale" value={scale} onValueChange={(value) => value && setScale(value)}>
                <ToggleGroupItem value="fit">Fit</ToggleGroupItem>
                <ToggleGroupItem value="actual">100%</ToggleGroupItem>
              </ToggleGroup>
            )}
            <Button type="button" variant="outline" size="sm" onClick={download}>
              Download
            </Button>
            <DialogClose as={Button} variant="ghost" size="sm" className="attachment-viewer-square" aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </DialogClose>
          </div>
        </div>
        {failure?.id === attachment.id && (
          <p className="attachment-viewer-failure" role="alert">
            {failure.message}
          </p>
        )}
        <div className="attachment-viewer-body">
          <div className="attachment-viewer-stage" role="region" aria-label="Preview" tabIndex={0}>
            <Stage attachment={attachment} file={file} scale={scale} broken={broken} onPixels={setPixels} onBroken={setBroken} />
          </div>
          {multiple && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="attachment-viewer-square attachment-viewer-nav attachment-viewer-nav--prev"
                aria-label="Previous file"
                aria-disabled={index === 0}
                onClick={() => step(-1)}
              >
                <Chevron back />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="attachment-viewer-square attachment-viewer-nav attachment-viewer-nav--next"
                aria-label="Next file"
                aria-disabled={index === files.length - 1}
                onClick={() => step(1)}
              >
                <Chevron />
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

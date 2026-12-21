import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { cn } from "../../lib/cn.js"
import { useDirection } from "../../lib/direction.jsx"
import { positionAnchored } from "../../lib/anchor-position.js"
import { useAnchorPosition } from "../../lib/use-anchor-position.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import { Button } from "../button/button.jsx"

const subscribeNever = () => () => {}

function parse(href) {
  try {
    return new URL(href, location.href)
  } catch {
    return null
  }
}

const plainClick = (event) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

function TourCalloutLink({ href, label, onFollow }) {
  const origin = useSyncExternalStore(subscribeNever, () => location.origin, () => null)
  const url = origin === null ? null : parse(href)
  const sameOrigin = url !== null && url.origin === origin
  const offSite = !sameOrigin && (url?.protocol === "https:" || url?.protocol === "http:")
  return (
    <Button
      as="a"
      variant="link"
      className="tour-callout-link"
      href={href}
      {...(offSite ? { target: "_blank", rel: "noopener" } : {})}
      onClick={(event) => {
        if (!onFollow || !sameOrigin || !plainClick(event)) return
        event.preventDefault()
        onFollow(href)
      }}
    >
      {label}
    </Button>
  )
}

function placeNotch(floating, anchor, notch) {
  const a = anchor.getBoundingClientRect()
  const half = notch.offsetWidth * Math.SQRT1_2
  const edge = parseFloat(getComputedStyle(floating).borderStartStartRadius) + half
  const center = a.left + a.width / 2 - parseFloat(floating.style.left) - floating.clientLeft
  const max = floating.clientWidth - edge
  notch.style.left = `${Math.max(edge, Math.min(max, center))}px`
}

function TourCalloutImage({ src, alt }) {
  const [failed, setFailed] = useState(false)
  if (failed) return alt ? <p className="tour-callout-missing">{alt}</p> : null
  return <img className="tour-callout-image" src={src} alt={alt ?? ""} onError={() => setFailed(true)} />
}

export function TourCallout({
  anchorRef,
  step = 1,
  of = 1,
  title,
  waiting = false,
  onNext,
  onSkip,
  onFollow,
  image,
  links = [],
  side = "bottom",
  sideOffset = 12,
  className,
  children,
  ...props
}) {
  const ref = useRef(null)
  const refs = useComposedRefs(ref, props.ref)
  const notchRef = useRef(null)
  const id = useId()
  const direction = useDirection()
  const last = step >= of

  const placement = { side, align: direction === "rtl" ? "start" : "end", sideOffset }
  const placementRef = useRef(placement)
  placementRef.current = placement

  useLayoutEffect(() => {
    const el = ref.current
    let live = true
    queueMicrotask(() => {
      const anchor = anchorRef.current
      if (!live || !anchor || el.matches(":popover-open")) return
      el.showPopover()
      positionAnchored(anchor, el, placementRef.current)
      placeNotch(el, anchor, notchRef.current)
    })
    return () => {
      live = false
      const anchor = anchorRef.current
      if (el.contains(document.activeElement) && anchor?.isConnected) anchor.focus({ preventScroll: true })
      if (el.matches(":popover-open")) el.hidePopover()
    }
  }, [anchorRef])

  useAnchorPosition(true, anchorRef, ref, placement)

  useLayoutEffect(() => {
    const floating = ref.current
    const anchor = anchorRef.current
    const notch = notchRef.current
    if (!anchor) return
    anchor.setAttribute("data-tour-callout-target", "")
    const place = () => placeNotch(floating, anchor, notch)
    const settle = (event) => {
      if (event.target instanceof Node && event.target.contains(anchor) && floating.matches(":popover-open")) {
        positionAnchored(anchor, floating, placementRef.current)
        place()
      }
    }
    document.addEventListener("animationend", settle, true)
    document.addEventListener("transitionend", settle, true)
    const moved = new MutationObserver(place)
    moved.observe(floating, { attributes: true, attributeFilter: ["style"] })
    const resized = new ResizeObserver(place)
    resized.observe(anchor)
    resized.observe(floating)
    return () => {
      document.removeEventListener("animationend", settle, true)
      document.removeEventListener("transitionend", settle, true)
      moved.disconnect()
      resized.disconnect()
      anchor.removeAttribute("data-tour-callout-target")
    }
  }, [anchorRef])

  return (
    <div
      popover="manual"
      role="dialog"
      aria-labelledby={`${id}-step ${id}-title`}
      data-state="open"
      className={cn("tour-callout", className)}
      {...props}
      ref={refs}
    >
      <span ref={notchRef} className="tour-callout-notch" aria-hidden="true" />
      <div className="tour-callout-eyebrow">
        <span id={`${id}-step`}>
          Step {step} of {of}
        </span>
        <span className="tour-callout-dots" aria-hidden="true">
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className="tour-callout-dot" data-active={i + 1 === step ? "" : undefined} />
          ))}
        </span>
      </div>
      <h3 id={`${id}-title`} className="tour-callout-title">
        {title}
      </h3>
      <div className="tour-callout-body">{children}</div>
      {image && <TourCalloutImage key={image.src} {...image} />}
      {links.length > 0 && (
        <div className="tour-callout-links">
          {links.map((link, i) => (
            <TourCalloutLink key={i} {...link} onFollow={onFollow} />
          ))}
        </div>
      )}
      <div className="tour-callout-footer">
        {(!last || waiting) && (
          <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
            Skip
          </Button>
        )}
        {!waiting && (
          <Button type="button" size="sm" onClick={onNext}>
            {last ? "Done" : "Next"}
          </Button>
        )}
      </div>
    </div>
  )
}

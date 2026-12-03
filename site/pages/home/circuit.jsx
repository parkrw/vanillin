import { useEffect, useState } from "react"

/* A circuit board drawn in a 1440×720 box: six component chips wired into a
   bus at the bottom centre, where the hero's install command sits. Beads run
   chip → bus: each part travels into the install command. */

export const VIEW = { w: 1440, h: 720 }
export const BUS = { x: 470, y: 596, w: 500, h: 56 }
const CHIP = { w: 132, h: 36 }

const LEFT_CHIPS = [
  { x: 150, y: 150, label: "<DataTable />" },
  { x: 90, y: 380, label: "<Chart />" },
  { x: 210, y: 560, label: "<Command />" },
]
const RIGHT_LABELS = ["<Combobox />", "<LiveValue />", "<ContextMenu />"]

const LEFT_WIRES = [
  "M216 186 V270 L290 344 V560 L340 610 H470",
  "M222 398 H260 L310 448 V574 L360 624 H470",
  "M276 596 V620 L294 638 H470",
]
const LEFT_DECOR = [
  "M0 96 H130 L160 126 V150",
  "M0 520 H60 L120 460 V416",
  "M180 720 V646 L230 596",
  "M282 168 H360 L400 128 V0",
  "M90 398 H0",
]

function mirror(d) {
  return d.replace(/([MLH])\s*(-?\d+)/g, (_, cmd, x) => `${cmd}${VIEW.w - Number(x)}`)
}

const CHIPS = [
  ...LEFT_CHIPS,
  ...LEFT_CHIPS.map((c, i) => ({ x: VIEW.w - c.x - CHIP.w, y: c.y, label: RIGHT_LABELS[i] })),
]
const WIRES = [...LEFT_WIRES, ...LEFT_WIRES.map(mirror)]
const DECOR = [...LEFT_DECOR, ...LEFT_DECOR.map(mirror)]

const TIMING = [
  { dur: 6.2, begin: 0.4 },
  { dur: 7.4, begin: 2.6 },
  { dur: 5.6, begin: 4.1 },
  { dur: 6.8, begin: 1.3 },
  { dur: 5.9, begin: 3.4 },
  { dur: 7.1, begin: 5.2 },
]
const TAIL = 7

function usePrefersMotion() {
  const [ok, setOk] = useState(() => !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    if (!mq) return
    const on = () => setOk(!mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return ok
}

/* SMIL rather than a rAF loop: the browser runs it off the main thread and it
   needs no cleanup. keyPoints run 0 → 1, along the wire as drawn (chip → bus).
   Each tail circle starts a beat after the one ahead of it, which is what
   puts the tail behind the head; reversing keyPoints without that stagger
   would put the tail in front. keyTimes park a bead (hidden) for the back
   half of its cycle, spacing the departures out. */
function Bead({ d, dur, begin, tone }) {
  return (
    <g className="pg-hd-circuit-bead" data-tone={tone}>
      {Array.from({ length: TAIL }, (_, i) => {
        const at = `${(begin + i * 0.045).toFixed(3)}s`
        return (
          <circle key={i} r={i === 0 ? 3.5 : 3 - i * 0.3} opacity="0" className={i === 0 ? "pg-hd-circuit-head" : undefined}>
            <animateMotion dur={`${dur}s`} begin={at} repeatCount="indefinite" path={d} keyPoints="0;1;1" keyTimes="0;0.45;1" calcMode="linear" />
            <animate attributeName="opacity" dur={`${dur}s`} begin={at} repeatCount="indefinite"
              values={`0;${1 - i / TAIL};${1 - i / TAIL};0;0`} keyTimes="0;0.03;0.42;0.45;1" />
          </circle>
        )
      })}
    </g>
  )
}

export function Circuit({ className = "" }) {
  const moving = usePrefersMotion()
  return (
    <svg className={`pg-hd-circuit ${className}`} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      {DECOR.map((d) => <path key={d} d={d} className="pg-hd-circuit-trace pg-hd-circuit-trace--faint" />)}
      {WIRES.map((d) => <path key={d} d={d} className="pg-hd-circuit-trace" />)}
      {WIRES.map((d) => {
        const [x, y] = d.match(/H(\d+)$/) ? [Number(d.match(/H(\d+)$/)[1]), Number(d.match(/(\d+) H\d+$/)[1])] : [0, 0]
        return <circle key={`n-${d}`} cx={x} cy={y} r="3" className="pg-hd-circuit-node" />
      })}
      {/* Beads paint before the opaque chips, so a bead whose wire crosses a chip passes under it. */}
      {moving && WIRES.map((d, i) => <Bead key={`b-${d}`} d={d} {...TIMING[i]} tone={i % 2 ? "a2" : "a1"} />)}
      {CHIPS.map((c) => (
        <g key={c.label} className="pg-hd-circuit-chip">
          <rect x={c.x} y={c.y} width={CHIP.w} height={CHIP.h} rx="8" />
          <text x={c.x + CHIP.w / 2} y={c.y + CHIP.h / 2} textAnchor="middle" dominantBaseline="central">{c.label}</text>
        </g>
      ))}
    </svg>
  )
}

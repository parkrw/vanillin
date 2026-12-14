import { useEffect, useId, useRef, useState } from "react"
import { useRovingFocus } from "../../../lib/use-roving-focus.js"
import { Calendar } from "../../../ui/calendar/calendar.jsx"
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from "../../../ui/carousel/carousel.jsx"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "../../../ui/resizable/resizable.jsx"
import { TimePicker } from "../../../ui/time-picker/time-picker.jsx"
import { Slider } from "../../../ui/slider/slider.jsx"
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "../../../ui/accordion/accordion.jsx"
import { Bubble, BubbleContent } from "../../../ui/bubble/bubble.jsx"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  CandlestickChart,
  SankeyChart,
  TreemapChart,
  GaugeChart,
} from "../../../ui/chart/chart.jsx"
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "../../../ui/input-otp/input-otp.jsx"

import "../../../ui/calendar/calendar.css"
import "../../../ui/carousel/carousel.css"
import "../../../ui/resizable/resizable.css"
import "../../../ui/time-picker/time-picker.css"
import "../../../ui/slider/slider.css"
import "../../../ui/accordion/accordion.css"
import "../../../ui/bubble/bubble.css"
import "../../../ui/chart/chart.css"
import "../../../ui/input-otp/input-otp.css"

function CalendarDemo() {
  const [date, setDate] = useState(new Date(2026, 11, 3))
  return <Calendar mode="single" selected={date} onSelect={setDate} defaultMonth={new Date(2026, 11, 1)} locale="en-US" />
}

const SLIDES = [
  ["Ship faster", "Copy a component, change a token, move on."],
  ["Own the code", "Every file lives in your repo."],
  ["Stay light", "Plain CSS. React is the only peer."],
  ["Work everywhere", "Keyboard, touch, RTL and reduced motion."],
]

function CarouselDemo() {
  return (
    <Carousel className="pg-sb-carousel">
      <CarouselContent>
        {SLIDES.map(([t, d], i) => (
          <CarouselItem key={t}>
            <div className="pg-sb-slide" data-tone={i % 2 ? "a2" : "a1"}>
              <strong>{t}</strong>
              <span>{d}</span>
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  )
}

const sessions = Array.from({ length: 18 }, (_, i) => {
  const base = 100 + Math.sin(i / 2.2) * 14 + i * 1.6
  const open = Math.round(base + Math.sin(i * 1.7) * 5)
  const close = Math.round(base + Math.cos(i * 1.3) * 6 + 2)
  return { date: `D${i + 1}`, open, close, high: Math.max(open, close) + 3 + (i % 4), low: Math.min(open, close) - 3 - (i % 3), volume: 900 + ((i * 613) % 2200) }
})
const candleConfig = { up: { label: "Rising", color: "var(--pg-hd-a1)" }, down: { label: "Falling", color: "var(--pg-hd-a2)" } }

function CandleDemo() {
  return (
    <ChartContainer config={candleConfig} style={{ aspectRatio: "auto", height: 280, width: "100%" }}>
      <CandlestickChart data={sessions} accessibilityLayer aria-label="Price by session">
        <ChartTooltip content={<ChartTooltipContent />} />
      </CandlestickChart>
    </ChartContainer>
  )
}

const flowNodes = [
  { id: "search", name: "Search" }, { id: "social", name: "Social" }, { id: "direct", name: "Direct" },
  { id: "landing", name: "Landing" }, { id: "docs", name: "Docs" },
  { id: "signup", name: "Sign-up" }, { id: "bounce", name: "Bounce" },
]
const flowLinks = [
  { source: "search", target: "landing", value: 40 }, { source: "search", target: "docs", value: 25 },
  { source: "social", target: "landing", value: 22 }, { source: "direct", target: "docs", value: 18 },
  { source: "landing", target: "signup", value: 30 }, { source: "landing", target: "bounce", value: 32 },
  { source: "docs", target: "signup", value: 28 }, { source: "docs", target: "bounce", value: 15 },
]
const flowConfig = {
  search: { label: "Search", color: "var(--pg-hd-a1)" }, social: { label: "Social", color: "var(--pg-hd-a2)" },
  direct: { label: "Direct" }, landing: { label: "Landing" }, docs: { label: "Docs" },
  signup: { label: "Sign-up", color: "var(--pg-hd-a1)" }, bounce: { label: "Bounce" },
}

function SankeyDemo() {
  return (
    <ChartContainer config={flowConfig} style={{ aspectRatio: "auto", height: 280, width: "100%" }}>
      <SankeyChart nodes={flowNodes} links={flowLinks} accessibilityLayer aria-label="Where visitors go">
        <ChartTooltip content={<ChartTooltipContent />} />
      </SankeyChart>
    </ChartContainer>
  )
}

const bundle = {
  name: "Bundle",
  children: [
    { name: "App", children: [{ name: "Routes", value: 42 }, { name: "State", value: 18 }, { name: "Forms", value: 24 }] },
    { name: "UI", children: [{ name: "Chart", value: 30 }, { name: "Data Table", value: 14 }, { name: "Overlays", value: 11 }, { name: "Inputs", value: 9 }] },
    { name: "Vendor", children: [{ name: "React", value: 45 }] },
  ],
}
const kb = (v) => `${v} kB`

function TreemapDemo() {
  return (
    <ChartContainer config={{ value: { label: "Size" } }} style={{ aspectRatio: "auto", height: 280, width: "100%" }}>
      <TreemapChart data={bundle} formatter={kb} accessibilityLayer aria-label="Bundle size by module">
        <ChartTooltip content={<ChartTooltipContent />} />
      </TreemapChart>
    </ChartContainer>
  )
}

const bands = [{ to: 50, label: "Poor" }, { to: 80, label: "Fair" }, { to: 100, label: "Good" }]

function GaugeDemo() {
  const [v, setV] = useState([86])
  return (
    <div className="pg-sb-gauge">
      <ChartContainer style={{ aspectRatio: "2 / 1", width: "min(100%, 22rem)" }}>
        <GaugeChart value={v[0]} bands={bands} label="Lighthouse" accessibilityLayer aria-label="Lighthouse score" />
      </ChartContainer>
      <Slider value={v} onValueChange={setV} aria-label="Score" style={{ width: "min(100%, 18rem)" }} />
    </div>
  )
}

function ResizableDemo() {
  return (
    <div className="pg-sb-resizable">
      <ResizablePanelGroup direction="horizontal">
        <ResizablePanel id="sb-nav" defaultSize={28} minSize={15}><div className="pg-sb-pane">Files</div></ResizablePanel>
        <ResizableHandle />
        <ResizablePanel id="sb-main" defaultSize={72} minSize={30}>
          <ResizablePanelGroup direction="vertical">
            <ResizablePanel id="sb-editor" defaultSize={65} minSize={20}><div className="pg-sb-pane">Editor</div></ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="sb-term" defaultSize={35} minSize={15}><div className="pg-sb-pane">Terminal</div></ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}

function TimeDemo() {
  const [time, setTime] = useState({ hour: 14, minute: 30, second: 0 })
  return <TimePicker value={time} onChange={setTime} />
}

function RangeDemo() {
  const [v, setV] = useState([120, 480])
  return (
    <div className="pg-sb-range">
      <div className="pg-sb-range-read"><span>Price</span><strong>${v[0]} – ${v[1]}</strong></div>
      <Slider value={v} onValueChange={setV} min={0} max={600} step={10} aria-label="Price range" />
    </div>
  )
}

function AccordionDemo() {
  return (
    <Accordion type="single" collapsible defaultValue="a" className="pg-sb-accordion">
      <AccordionItem value="a"><AccordionTrigger>Is it accessible?</AccordionTrigger><AccordionContent>Keyboard, focus management and ARIA are built in and tested in a real browser.</AccordionContent></AccordionItem>
      <AccordionItem value="b"><AccordionTrigger>Do I need Tailwind?</AccordionTrigger><AccordionContent>No. Each component is a .jsx and a plain .css file.</AccordionContent></AccordionItem>
      <AccordionItem value="c"><AccordionTrigger>How do upgrades work?</AccordionTrigger><AccordionContent>van diff shows what changed upstream next to what you changed. You choose.</AccordionContent></AccordionItem>
    </Accordion>
  )
}

function VerifyCode() {
  const [v, setV] = useState("")
  return (
    <div className="pg-hd-otp">
      <InputOTP maxLength={6} value={v} onChange={setV} aria-label="Verification code">
        <InputOTPGroup>
          {[0, 1, 2].map((i) => <InputOTPSlot key={i} index={i} />)}
        </InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>
          {[3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}
        </InputOTPGroup>
      </InputOTP>
      <p className="pg-hd-caption" aria-live="polite">{v.length === 6 ? "Verified ✓" : "Paste or type any 6 digits."}</p>
    </div>
  )
}

function BubbleDemo() {
  return (
    <div className="pg-sb-bubbles">
      <Bubble variant="muted"><BubbleContent>Did the deploy go out?</BubbleContent></Bubble>
      <Bubble align="end"><BubbleContent>Shipped ten minutes ago.</BubbleContent></Bubble>
      <Bubble variant="muted"><BubbleContent>Error rate?</BubbleContent></Bubble>
      <Bubble align="end"><BubbleContent>Flat. p95 is down 12 ms.</BubbleContent></Bubble>
    </div>
  )
}

const PARTS = [
  { slug: "calendar", tag: "<Calendar />", title: "Calendar", blurb: "Single, multiple and range selection with full keyboard navigation.", Demo: CalendarDemo },
  { slug: "chart-candlestick", tag: "<CandlestickChart />", title: "Candlestick", blurb: "Open, high, low and close per session, with an optional volume lane.", Demo: CandleDemo },
  { slug: "chart-sankey", tag: "<SankeyChart />", title: "Sankey", blurb: "Flows between stages, laid out without a charting library.", Demo: SankeyDemo },
  { slug: "chart-treemap", tag: "<TreemapChart />", title: "Treemap", blurb: "Nested sizes at a glance, grouped and labelled.", Demo: TreemapDemo },
  { slug: "chart-gauge", tag: "<GaugeChart />", title: "Gauge", blurb: "A reading against named bands. Drag the slider.", Demo: GaugeDemo },
  { slug: "carousel", tag: "<Carousel />", title: "Carousel", blurb: "Swipe, drag or arrow through slides.", Demo: CarouselDemo },
  { slug: "resizable", tag: "<Resizable />", title: "Resizable", blurb: "Nested split panes. Drag a divider or use the arrow keys.", Demo: ResizableDemo },
  { slug: "time-picker", tag: "<TimePicker />", title: "Time Picker", blurb: "Hours, minutes and seconds in one field.", Demo: TimeDemo },
  { slug: "input-otp", tag: "<InputOTP />", title: "Input OTP", blurb: "One-time codes with paste, autofill and per-slot focus.", Demo: VerifyCode },
  { slug: "slider", tag: "<Slider />", title: "Slider", blurb: "One thumb or a range, with touch and keyboard steps.", Demo: RangeDemo },
  { slug: "accordion", tag: "<Accordion />", title: "Accordion", blurb: "Measured-height disclosure that animates open and shut.", Demo: AccordionDemo },
  { slug: "bubble", tag: "<Bubble />", title: "Bubble", blurb: "Chat bubbles, part of a full messaging set.", Demo: BubbleDemo },
]

const HALF = PARTS.length / 2
const ROW = 100

/* Each side's SVG stretches to the column (preserveAspectRatio none), so a
   wire's chip end sits at the centre of grid row i whatever the height. */
function Wires({ side, active }) {
  const offset = side === "left" ? 0 : HALF
  return (
    <svg className="pg-sb-wires" viewBox={`0 0 64 ${HALF * ROW}`} preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: HALF }, (_, i) => {
        const y = (i + 0.5) * ROW
        const ys = (HALF * ROW) / 2 + (i - (HALF - 1) / 2) * 22
        // Outer wires turn nearest the stage, so no two ever cross.
        const turn = 16 + Math.abs(i - (HALF - 1) / 2) * 12
        const d = side === "left" ? `M0 ${y} H${turn} V${ys} H64` : `M64 ${y} H${64 - turn} V${ys} H0`
        return <path key={i} d={d} className="pg-sb-wire" data-active={offset + i === active ? "true" : undefined} data-side={side} />
      })}
    </svg>
  )
}

// Matches the 64rem breakpoint in home.css, where the chip columns become rows.
const ROW_LAYOUT = "(max-width: 64rem)"

function useRowLayout() {
  const [row, setRow] = useState(() => window.matchMedia(ROW_LAYOUT).matches)
  useEffect(() => {
    const query = window.matchMedia(ROW_LAYOUT)
    const sync = () => setRow(query.matches)
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])
  return row
}

function Chips({ side, active, onPick, stageId, orientation }) {
  const ref = useRef(null)
  // Both arrow axes move, so the keys work whichever way the chips are laid out.
  useRovingFocus(ref, { orientation: "both", selector: '[role="tab"]' })
  const offset = side === "left" ? 0 : HALF
  // The tab stop follows the selection, which a hover can move without focus;
  // a side that does not hold it keeps its stop on its first chip.
  const stop = active >= offset && active < offset + HALF ? active - offset : 0
  return (
    <div ref={ref} className="pg-sb-chips" data-side={side} role="tablist" aria-orientation={orientation} aria-label={`Components, ${side} side`}>
      {PARTS.slice(offset, offset + HALF).map((p, i) => (
        <button
          key={p.slug}
          type="button"
          role="tab"
          tabIndex={i === stop ? 0 : -1}
          aria-selected={offset + i === active}
          aria-controls={stageId}
          className="pg-sb-chip"
          onClick={() => onPick(offset + i)}
          // The row scrolls to a focused chip itself: WebKit's own reveal does not always come.
          onFocus={(e) => {
            if (orientation === "horizontal") e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })
            onPick(offset + i)
          }}
          // Move, not enter: scrolling the page under a still cursor must not swap the stage.
          onPointerMove={(e) => e.pointerType === "mouse" && onPick(offset + i)}
        >
          {p.tag}
        </button>
      ))}
    </div>
  )
}

export function ShowcaseBoard() {
  const [active, setActive] = useState(0)
  const part = PARTS[active]
  const stageId = useId()
  const orientation = useRowLayout() ? "horizontal" : "vertical"
  return (
    <section className="pg-sb">
      <header className="pg-sc-head">
        <h2 className="pg-hd-h2">Plug in a part</h2>
        <p className="pg-hd-caption">Hover or tap a chip. Everything on the stage is live.</p>
      </header>
      <div className="pg-sb-board">
        <Chips side="left" active={active} onPick={setActive} stageId={stageId} orientation={orientation} />
        <Wires side="left" active={active} />
        <div className="pg-sb-stage" id={stageId} role="tabpanel" aria-label={part.title}>
          <div className="pg-sb-stage-head">
            <div>
              <h3>{part.title}</h3>
              <p>{part.blurb}</p>
            </div>
            <a className="pg-hd-tile-link" href={`#${part.slug}`}>Docs →</a>
          </div>
          <div className="pg-sb-stage-body" key={part.slug}><part.Demo /></div>
          <code className="pg-sb-stage-foot"><span className="pg-hd-pill-prompt">$</span> van add {part.slug.startsWith("chart-") ? "chart" : part.slug}</code>
        </div>
        <Wires side="right" active={active} />
        <Chips side="right" active={active} onPick={setActive} stageId={stageId} orientation={orientation} />
      </div>
    </section>
  )
}

import { Fragment, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { Button } from "../button/button.jsx"
import { PanelSlot } from "../panel/panel.jsx"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../tabs/tabs.jsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "../tooltip/tooltip.jsx"

const HOLD_FROM_PX = 640

const subscribeNever = () => () => {}

function readHeld(key) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function drawnAt(range, ranges, options = []) {
  if (range == null || !ranges?.length) return null
  if (ranges.includes(range)) return range
  const picked = options.findIndex((option) => option.value === range)
  const wider = options.find((option, i) => picked !== -1 && i > picked && ranges.includes(option.value))
  return wider?.value ?? ranges.at(-1)
}

function Ranges({ shown, ranges, options, onPick }) {
  return (
    <div role="group" aria-label="Range" className="glance-row-ranges">
      {options.map(({ value, label }) => (
        <Tooltip key={value}>
          <TooltipTrigger
            as={Button}
            variant={shown === value ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={shown === value}
            disabled={!ranges?.includes(value)}
            onClick={() => onPick(value)}
          >
            {value}
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

function View({ tools, claim, onMeasure, children }) {
  const [body, setBody] = useState(null)
  const slot = useMemo(() => ({ tools, body, claim }), [tools, body, claim])

  useEffect(() => {
    if (!body) return
    const observer = new ResizeObserver(() => onMeasure(body.offsetWidth, body.offsetHeight))
    observer.observe(body)
    return () => observer.disconnect()
  }, [body, onMeasure])

  return (
    <PanelSlot.Provider value={slot}>
      <div ref={setBody} className="glance-row-body">
        {children}
      </div>
    </PanelSlot.Provider>
  )
}

export function GlanceRow({
  views,
  label,
  value,
  defaultValue,
  onValueChange,
  storageKey,
  height = 290,
  range,
  onRangeChange,
  rangeOptions,
  actions,
  className,
  style,
  ...props
}) {
  const [current, setCurrent] = useControllableState({ value, onChange: onValueChange })
  const [stored] = useState(() => (storageKey ? readHeld(storageKey) : null))
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)
  const [tools, setTools] = useState(null)
  const [claims, setClaims] = useState(0)
  const [held, setHeld] = useState({ width: 0, height: 0 })

  const claim = useCallback(() => {
    setClaims((n) => n + 1)
    return () => setClaims((n) => n - 1)
  }, [])
  const measure = useCallback((width, drawn) => {
    setHeld((was) => {
      const tallest = was.width === width ? Math.max(was.height, drawn) : drawn
      const next = width < HOLD_FROM_PX ? 0 : tallest
      return was.width === width && was.height === next ? was : { width, height: next }
    })
  }, [])

  if (views.length === 0) return null

  const picks = value === undefined ? [current, hydrated ? stored : null, defaultValue] : [value]
  const view = picks.map((pick) => views.find((each) => each.value === pick)).find(Boolean) ?? views[0]
  const pick = (next) => {
    if (next === view.value) return
    setCurrent(next)
    if (value !== undefined || !storageKey) return
    try {
      window.localStorage.setItem(storageKey, next)
    } catch {}
  }

  const drawn = drawnAt(range, view.ranges, rangeOptions)
  const ranged = range != null && onRangeChange && rangeOptions?.length > 0
  const tabbed = views.length > 1
  const tooled = ranged || claims > 0 || view.actions || actions
  const root = {
    ...props,
    className: cn("glance-row", className),
    style: { "--glance-row-height": `${height}px`, ...style },
  }
  const viewStyle = held.height > 0 ? { minBlockSize: held.height } : undefined
  const bar = (tabbed || tooled) && (
    <div className="glance-row-bar">
      {tabbed && (
        <TabsList variant="underline" aria-label={label}>
          {views.map((each) => (
            <TabsTrigger key={each.value} value={each.value}>
              {each.label}
            </TabsTrigger>
          ))}
        </TabsList>
      )}
      {tooled && (
        <div className="glance-row-tools">
          {ranged && <Ranges shown={drawn ?? range} ranges={view.ranges} options={rangeOptions} onPick={onRangeChange} />}
          {claims > 0 && <div ref={setTools} className="panel-tools" />}
          <Fragment key={view.value}>{view.actions}</Fragment>
          {actions}
        </div>
      )}
    </div>
  )
  const body = (
    <View key={view.value} tools={tools} claim={claim} onMeasure={measure}>
      {view.render(drawn)}
    </View>
  )

  if (!tabbed) {
    return (
      <div {...root}>
        {bar}
        <div className="glance-row-view" style={viewStyle}>{body}</div>
      </div>
    )
  }
  return (
    <Tabs {...root} value={view.value} onValueChange={pick}>
      {bar}
      <TabsContent key={view.value} value={view.value} className="glance-row-view" style={viewStyle}>
        {body}
      </TabsContent>
    </Tabs>
  )
}

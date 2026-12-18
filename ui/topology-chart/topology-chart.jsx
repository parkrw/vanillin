import { useCallback, useId, useLayoutEffect, useMemo, useState } from "react"
import { TOPOLOGY_FONTS, topologyLayout, topologySummary } from "../../lib/chart-topology.js"
import { cn } from "../../lib/cn.js"
import { composeRefs } from "../../lib/compose-refs.js"
import { useDirection } from "../../lib/direction.jsx"
import { Portal } from "../../lib/portal.jsx"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "../hover-card/hover-card.jsx"

const LEFT_TO_RIGHT_MARK = "\u{200e}"
const inEm = (length) => `${length / TOPOLOGY_FONTS.title.size}em`
const line = (points) => `M${points.map((point) => point.join(" ")).join("L")}`
const boxOf = ({ x, y, w, h }) => ({ x, y, width: w, height: h })

function openHere(event, onOpen) {
  if (!onOpen || event.button !== 0) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  onOpen(event)
}

function openFromKeyboard(event) {
  if (!event.target.matches(":focus-visible")) event.preventDefault()
}

function keepOpenInside(event) {
  if (event.currentTarget.contains(event.relatedTarget)) event.preventDefault()
}

function Label({ of, className, rtl }) {
  if (!of.text) return null
  const mark = rtl && !/\p{L}/u.test(of.text) ? LEFT_TO_RIGHT_MARK : ""
  return (
    <text
      className={className}
      x={of.x}
      y={of.y}
      fontSize={TOPOLOGY_FONTS[of.font].size}
      textAnchor={of.anchor}
      dominantBaseline="central"
    >
      {of.text !== of.full && <title>{of.full}</title>}
      {mark + of.text}
    </text>
  )
}

function Target({ item, name, className, children, ...props }) {
  if (!item.href) {
    return (
      <g className={className} {...props}>
        {children}
      </g>
    )
  }
  return (
    <a
      className={cn("topology-chart-link", className)}
      href={item.href}
      aria-label={name || undefined}
      onClick={(event) => openHere(event, item.onOpen)}
      {...props}
    >
      {children}
    </a>
  )
}

function Edge({ edge, points, headed }) {
  return (
    <g
      className="topology-chart-edge"
      data-tone={edge.item.tone}
      data-dashed={edge.item.dashed ? "" : undefined}
      aria-hidden="true"
    >
      <path className="topology-chart-wire" d={line(points)} />
      {headed && <path className="topology-chart-head" d={`${line(edge.head)}Z`} />}
    </g>
  )
}

function Part({ part, className, rtl }) {
  return (
    <Target item={part.item} name={part.name} className={className} data-tone={part.more ? undefined : part.item.tone}>
      <rect className="topology-chart-box" {...boxOf(part)} />
      <Label of={part.label} className="topology-chart-code" rtl={rtl} />
      <Label of={part.detail} className="topology-chart-line" rtl={rtl} />
    </Target>
  )
}

function Node({ node, edges, rtl, root }) {
  const { item } = node
  const Icon = item.icon
  const body = (
    <>
      <Target item={item} name={node.name} className="topology-chart-face">
        <rect className="topology-chart-box" {...boxOf(node)} />
        {Icon && (
          <g className="topology-chart-icon" aria-hidden="true">
            <Icon {...boxOf(node.icon)} />
          </g>
        )}
        <Label of={node.title} className="topology-chart-title" rtl={rtl} />
        {node.lines.map((text, at) => (
          <Label key={at} of={text} className="topology-chart-line" rtl={rtl} />
        ))}
        {node.tags.map((tag, at) => (
          <g key={at} className="topology-chart-tag">
            <rect {...boxOf(tag)} />
            <Label of={tag.label} className="topology-chart-line" rtl={rtl} />
          </g>
        ))}
      </Target>
      {edges.map((edge) => {
        const enters = edge.targetRun && edge.targetNode === node.key
        const points = enters ? edge.targetRun : edge.sourceNode === node.key && edge.sourceRun
        return points && <Edge key={edge.key} edge={edge} points={points} headed={enters} />
      })}
      {node.ports.map((port) => (
        <Part key={port.key} part={port} className="topology-chart-port" rtl={rtl} />
      ))}
      {node.chips.map((chip) => (
        <Part key={chip.key} part={chip} className="topology-chart-chip" rtl={rtl} />
      ))}
    </>
  )
  if (!item.card) {
    return (
      <g className="topology-chart-node" data-tone={item.tone}>
        {body}
      </g>
    )
  }
  const folded = node.chips.some((chip) => chip.more)
  const stop = folded && !item.href ? { tabIndex: 0, role: "group", "aria-label": node.name || undefined } : null
  return (
    <HoverCard>
      <HoverCardTrigger
        as="g"
        className="topology-chart-node"
        data-tone={item.tone}
        onFocus={openFromKeyboard}
        onBlur={keepOpenInside}
        {...stop}
      >
        {body}
      </HoverCardTrigger>
      {folded && root && (
        <Portal container={root}>
          <HoverCardContent role="group" aria-label={node.name || undefined}>
            {item.card}
          </HoverCardContent>
        </Portal>
      )}
    </HoverCard>
  )
}

export function TopologyChart({ graph, label, list, dir, className, ref, ...props }) {
  const summaryId = useId()
  const inherited = useDirection()
  const [root, setRoot] = useState(null)
  const refs = useMemo(() => composeRefs(setRoot, ref), [ref])
  const [box, setBox] = useState({ width: undefined, rtl: (dir ?? inherited) === "rtl", scrolls: false })

  const measure = useCallback(() => {
    if (!root) return
    const style = getComputedStyle(root)
    const scale = parseFloat(style.fontSize) / TOPOLOGY_FONTS.title.size || 1
    const room = root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const next = { rtl: style.direction === "rtl", scrolls: root.scrollWidth > root.clientWidth }
    setBox((box) => {
      const width = room > 0 ? room / scale : box.width
      const same = width === box.width && Object.keys(next).every((key) => next[key] === box[key])
      return same ? box : { ...next, width }
    })
  }, [root])

  useLayoutEffect(measure)
  useLayoutEffect(() => {
    if (!root) return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [root, measure])

  const { rtl, width } = box
  const chart = useMemo(() => topologyLayout(graph, { width, dir: rtl ? "rtl" : "ltr" }), [graph, width, rtl])
  const { lanes, edges } = chart

  return (
    <div
      ref={refs}
      dir={dir}
      className={cn("topology-chart", className)}
      {...(box.scrolls && { tabIndex: 0, role: "region", "aria-label": label })}
      {...props}
    >
      {list && <div className="topology-chart-list">{list}</div>}
      <svg
        className="topology-chart-figure"
        role="group"
        aria-label={label}
        aria-describedby={lanes.length ? summaryId : undefined}
        width={inEm(chart.width)}
        height={inEm(chart.height)}
        viewBox={`0 0 ${chart.width} ${chart.height}`}
      >
        <g aria-hidden="true">
          {edges.map((edge) => (
            <Edge key={edge.key} edge={edge} points={edge.path} headed={!edge.targetRun} />
          ))}
        </g>
        {lanes.map((lane) => (
          <g key={lane.key} className="topology-chart-lane" role="group" aria-label={lane.title || undefined}>
            <g aria-hidden="true">
              <Label of={lane.heading} className="topology-chart-heading" rtl={rtl} />
            </g>
            {lane.nodes.map((node) => (
              <Node key={node.key} node={node} edges={edges} rtl={rtl} root={root} />
            ))}
          </g>
        ))}
        <g aria-hidden="true">
          {edges.map(
            ({ key, item, labelBox }) =>
              labelBox && (
                <g key={key} className="topology-chart-label" data-tone={item.tone}>
                  <rect {...boxOf(labelBox)} />
                  <Label of={labelBox.label} rtl={rtl} />
                </g>
              ),
          )}
        </g>
      </svg>
      <p id={summaryId} className="topology-chart-summary">
        {topologySummary(chart)}
      </p>
    </div>
  )
}

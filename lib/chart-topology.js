export const TOPOLOGY_FONTS = Object.freeze({
  title: Object.freeze({ size: 14, stretch: 1.06 }),
  text: Object.freeze({ size: 12 }),
  mono: Object.freeze({ size: 12, mono: true }),
})

const MARGIN = 4
const LANE_HEAD = 28
const NODE_GAP = 20
const NODE_MIN = 160
const NODE_MAX = 280
const PAD_X = 12
const PAD_Y = 10
const TITLE_H = 20
const LINE_H = 16
const ICON = 16
const ICON_GAP = 8
const BLOCK_GAP = 8
const TAG_H = 18
const TAG_PAD = 6
const TAG_GAP = 4
const PART_H = 24
const PART_PAD = 8
const PART_GAP = 6
const DETAIL_GAP = 6
const CHIP_W = 112
const CHIP_GAP = 8
const CHIP_COLS = 4
const CHIP_ROWS = 2
const GAP_MIN = 56
const LEAD = 16
const TRACK = 12
const HEAD = 7
const HEAD_HALF = 4
const LABEL_H = 18
const LABEL_PAD = 6
const LABEL_MAX = 160
const LABEL_GAP = 2
const UNNAMED = "unnamed"
const ROUNDING = 1e-6

const segmenter = new Intl.Segmenter()
const FULL_WIDTH =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u{3000}-\u{303f}\u{ff01}-\u{ff60}]/u
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u
const SANS_WIDTHS = [
  [/^[ijlI.,:;'|! ]/, 0.32],
  [/^[frt()[\]{}/"-]/, 0.42],
  [/^[a-ln-vx-z]/, 0.58],
  [/^[0-9]/, 0.64],
  [/^[mw]/, 0.86],
  [/^[MW@%&]/, 0.96],
]

const listOf = (value) => (Array.isArray(value) ? value.filter(Boolean) : [])
const textOf = (value) => (value == null || value === false ? "" : String(value))
const textsOf = (value) => (Array.isArray(value) ? value.map(textOf).filter(Boolean) : [])
const joined = (...parts) => parts.filter(Boolean).join(", ")
const clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi)
const sum = (values) => values.reduce((total, value) => total + value, 0)
const graphemes = (text) => Array.from(segmenter.segment(text), ({ segment }) => segment)

function glyphWidth(glyph, font) {
  let em = 0.74
  if (FULL_WIDTH.test(glyph)) em = 1
  else if (EMOJI.test(glyph)) em = 1.1
  else if (font.mono) em = 0.62
  else em = SANS_WIDTHS.find(([match]) => match.test(glyph))?.[1] ?? em
  return em * font.size * (font.stretch ?? 1)
}

export function textWidth(text, font) {
  return sum(graphemes(text).map((glyph) => glyphWidth(glyph, font)))
}

export function fitText(text, font, room) {
  if (textWidth(text, font) <= room + ROUNDING) return text
  let left = room - textWidth("…", font)
  let kept = ""
  for (const glyph of graphemes(text)) {
    left -= glyphWidth(glyph, font)
    if (left < 0) break
    kept += glyph
  }
  return textWidth("…", font) <= room + ROUNDING ? `${kept.trimEnd()}…` : ""
}

function readPart(item) {
  const label = textOf(item.label)
  const detail = textOf(item.detail)
  const name = textOf(item.name) || joined(label, detail) || textOf(item.id)
  return { item, label, detail, name, called: label || name || UNNAMED }
}

function readNode(item) {
  const title = textOf(item.title)
  const lines = textsOf(item.lines)
  const tags = textsOf(item.tags)
  const name = textOf(item.name) || joined(title, ...lines, ...tags) || textOf(item.id)
  return {
    item,
    title,
    lines,
    tags,
    ports: listOf(item.ports).map(readPart),
    chips: listOf(item.chips).map(readPart),
    name,
    called: title || name || UNNAMED,
  }
}

const titleInset = (node) => (node.item.icon ? ICON + ICON_GAP : 0)
const tagWidth = (tag) => Math.ceil(textWidth(tag, TOPOLOGY_FONTS.text)) + 2 * TAG_PAD
const chipsWidth = (cols) => cols * CHIP_W + (cols - 1) * CHIP_GAP + 2 * PAD_X

function portWidth({ label, detail }) {
  const { mono, text } = TOPOLOGY_FONTS
  return textWidth(label, mono) + (detail ? DETAIL_GAP + textWidth(detail, text) : 0) + 2 * PART_PAD
}

function naturalWidth(node) {
  const rows = [
    titleInset(node) + textWidth(node.title, TOPOLOGY_FONTS.title),
    ...node.lines.map((line) => textWidth(line, TOPOLOGY_FONTS.text)),
    sum(node.tags.map((tag) => tagWidth(tag) + TAG_GAP)) - TAG_GAP,
    ...node.ports.map(portWidth),
  ]
  return Math.ceil(Math.max(...rows)) + 2 * PAD_X
}

function laneSize(lane) {
  const title = Math.ceil(textWidth(lane.title, TOPOLOGY_FONTS.text))
  const natural = clamp(Math.max(title, ...lane.nodes.map(naturalWidth)), NODE_MIN, NODE_MAX)
  const cols = Math.min(CHIP_COLS, Math.max(0, ...lane.nodes.map((node) => node.chips.length)))
  if (cols === 0) return { width: natural, max: natural, chips: false }
  const width = Math.max(natural, chipsWidth(Math.min(2, cols)))
  return { width, max: Math.max(width, chipsWidth(cols)), chips: true }
}

function resize(sizes, target, amount) {
  const slack = sum(sizes.map((size) => Math.abs(target(size) - size.width)))
  if (slack === 0) return
  const share = Math.min(1, amount / slack)
  for (const size of sizes) size.width = Math.floor(size.width + (target(size) - size.width) * share)
}

function placeText(text, font, x, y, room, anchor = "start") {
  return { text: fitText(text, TOPOLOGY_FONTS[font], room), full: text, font, x, y, anchor }
}

function placePort(port, key, x, y, w) {
  const room = w - 2 * PART_PAD
  const middle = y + PART_H / 2
  const least = Math.min(textWidth(port.detail, TOPOLOGY_FONTS.text), textWidth("…", TOPOLOGY_FONTS.text))
  const kept = port.detail ? DETAIL_GAP + least : 0
  const label = placeText(port.label, "mono", x + PART_PAD, middle, room - kept)
  const used = label.text ? textWidth(label.text, TOPOLOGY_FONTS.mono) + DETAIL_GAP : 0
  const detail = placeText(port.detail, "text", x + w - PART_PAD, middle, room - used, "end")
  return { ...port, key, x, y, w, h: PART_H, label, detail }
}

function placeChip(chip, key, x, y, w) {
  const room = w - 2 * PART_PAD
  const middle = y + PART_H / 2
  const label = placeText(chip.label, "mono", x + PART_PAD, middle, room)
  const used = label.text ? textWidth(label.text, TOPOLOGY_FONTS.mono) + DETAIL_GAP : 0
  const fits = !chip.detail || !label.text || used + textWidth(chip.detail, TOPOLOGY_FONTS.text) <= room
  if (!fits) label.full = joined(chip.label, chip.detail)
  const detail = placeText(fits ? chip.detail : "", "text", x + PART_PAD + used, middle, room - used)
  return { ...chip, key, x, y, w, h: PART_H, label, detail }
}

function placeTags(tags, x, y, room) {
  let [left, top] = [x, y]
  return tags.map((tag) => {
    const w = Math.min(tagWidth(tag), room)
    if (left > x && left + w > x + room) {
      left = x
      top += TAG_H + TAG_GAP
    }
    const label = placeText(tag, "text", left + TAG_PAD, top + TAG_H / 2, w - 2 * TAG_PAD)
    const placed = { x: left, y: top, w, h: TAG_H, label }
    left += w + TAG_GAP
    return placed
  })
}

function placeChips(node, key, x, y, room) {
  const cols = clamp(Math.floor((room + CHIP_GAP) / (CHIP_W + CHIP_GAP)), 1, CHIP_COLS)
  const w = Math.floor((room - (cols - 1) * CHIP_GAP) / cols)
  const slots = cols * CHIP_ROWS
  const chips = [...node.chips]
  if (chips.length > slots) {
    const more = chips.splice(slots - 1).length
    chips.push({ item: node.item, label: `+${more}`, detail: "", name: `${more} more in ${node.called}`, more })
  }
  return chips.map((chip, at) => {
    const column = x + (at % cols) * (w + CHIP_GAP)
    const row = y + Math.floor(at / cols) * (PART_H + PART_GAP)
    return placeChip(chip, `${key}-chip-${at}`, column, row, w)
  })
}

function placeNode(node, key, x, y, w) {
  const left = x + PAD_X
  const room = w - 2 * PAD_X
  const inset = titleInset(node)
  let bottom = y + PAD_Y
  const title = placeText(node.title, "title", left + inset, bottom + TITLE_H / 2, room - inset)
  const icon = node.item.icon ? { x: left, y: bottom + (TITLE_H - ICON) / 2, w: ICON, h: ICON } : null
  bottom += TITLE_H
  const lines = node.lines.map((line, at) =>
    placeText(line, "text", left, bottom + at * LINE_H + LINE_H / 2, room),
  )
  bottom += lines.length * LINE_H
  const tags = placeTags(node.tags, left, bottom + BLOCK_GAP, room)
  if (tags.length) bottom = tags.at(-1).y + TAG_H
  const ports = node.ports.map((port, at) =>
    placePort(port, `${key}-port-${at}`, left, bottom + BLOCK_GAP + at * (PART_H + PART_GAP), room),
  )
  if (ports.length) bottom = ports.at(-1).y + PART_H
  const chips = placeChips(node, key, left, bottom + BLOCK_GAP, room)
  if (chips.length) bottom = chips.at(-1).y + PART_H
  return { ...node, key, x, y, w, h: bottom + PAD_Y - y, icon, title, lines, tags, ports, chips }
}

function indexEnds(lanes) {
  const ends = new Map()
  const add = (id, end) => {
    if (id != null && !ends.has(id)) ends.set(id, end)
  }
  lanes.forEach((lane, laneAt) =>
    lane.nodes.forEach((node, nodeAt) => {
      add(node.item.id, { laneAt, nodeAt, part: "node", called: node.called })
      for (const part of ["ports", "chips"])
        node[part].forEach(({ item, called }, at) => add(item.id, { laneAt, nodeAt, part, at, called }))
    }),
  )
  return ends
}

function readEdges(graph, lanes) {
  const ends = indexEnds(lanes)
  const last = lanes.length - 1
  return listOf(graph.edges).flatMap((item) => {
    const from = ends.get(item.from)
    const to = ends.get(item.to)
    if (!from || !to || (from.laneAt === to.laneAt && from.nodeAt === to.nodeAt)) return []
    const loop = from.laneAt === to.laneAt
    const forward = loop ? last > 0 && from.laneAt === last : to.laneAt > from.laneAt
    const label = textOf(item.label)
    const labelWidth = label
      ? Math.ceil(Math.min(textWidth(label, TOPOLOGY_FONTS.text), LABEL_MAX)) + 2 * LABEL_PAD
      : 0
    return {
      item,
      from,
      to,
      loop,
      forward,
      gap: forward ? to.laneAt - 1 : to.laneAt,
      leavesEnd: loop ? !forward : forward,
      label,
      labelWidth,
    }
  })
}

function trackKey({ leavesEnd, from: { laneAt, nodeAt, part, at } }) {
  const slot = part === "chips" ? Math.min(at, CHIP_COLS * CHIP_ROWS - 1) : at
  return [leavesEnd, laneAt, nodeAt, part, slot].join()
}

function gapWidths(lanes, edges) {
  const count = lanes.length > 1 ? lanes.length - 1 : Number(edges.length > 0)
  return Array.from({ length: count }, (_, gap) => {
    const turning = edges.filter((edge) => edge.gap === gap)
    const tracks = new Set(turning.map(trackKey)).size
    const label = Math.max(0, ...turning.map((edge) => edge.labelWidth))
    return Math.max(GAP_MIN, 2 * LEAD + tracks * TRACK + label)
  })
}

function anchorOf(end, lanes) {
  const node = lanes[end.laneAt].nodes[end.nodeAt]
  if (end.part === "node")
    return { node, key: node.key, lo: node.y + PAD_Y, hi: node.y + node.h - PAD_Y, at: node.title.y }
  const parts = node[end.part]
  const part = parts[Math.min(end.at, parts.length - 1)]
  const at = part.y + PART_H / 2
  return { node, key: part.key, lo: at, hi: at, at, chip: end.part === "chips" ? part : null }
}

function meet(source, target) {
  const lo = Math.max(source.lo, target.lo)
  const hi = Math.min(source.hi, target.hi)
  if (lo > hi) return [clamp(target.at, source.lo, source.hi), clamp(source.at, target.lo, target.hi)]
  const y = [source.at, target.at].find((at) => at >= lo && at <= hi) ?? lo
  return [y, y]
}

function assignTracks(runs, gap) {
  for (const leavesEnd of [true, false]) {
    const groups = new Map()
    for (const run of runs) {
      if (run.edge.leavesEnd !== leavesEnd || run.sy === run.ty) continue
      const group = groups.get(run.source.key) ?? { sy: run.sy, fall: 0, runs: [] }
      group.fall += run.ty - run.sy
      group.runs.push(run)
      groups.set(run.source.key, group)
    }
    const all = [...groups.values()]
    const ordered = [
      ...all.filter((group) => group.fall >= 0).sort((a, b) => b.sy - a.sy),
      ...all.filter((group) => group.fall < 0).sort((a, b) => a.sy - b.sy),
    ]
    ordered.forEach((group, at) => {
      const inset = LEAD + at * TRACK
      for (const run of group.runs) run.track = leavesEnd ? gap.x + inset : gap.x + gap.w - inset
    })
    gap[leavesEnd ? "start" : "end"] = LEAD + ordered.length * TRACK
  }
}

function placeLabel(run, gap, taken) {
  const { label, labelWidth: w, loop, leavesEnd } = run.edge
  if (!label) return null
  const first = gap.x + gap.start - LABEL_PAD
  const last = gap.x + gap.w - gap.end - w + LABEL_PAD
  const beside = leavesEnd ? first : last
  const x = loop ? beside : Math.round((first + last) / 2)
  const step = LABEL_H + LABEL_GAP
  const free = (y) => taken.every((box) => Math.abs(box.y - y) >= step)
  let y = run.ty - HEAD_HALF - LABEL_GAP - LABEL_H
  if (loop) y = run.sy + Math.sign(run.ty - run.sy) * (PAD_Y + NODE_GAP / 2) - LABEL_H / 2
  while (y >= MARGIN && !free(y)) y -= step
  if (y < MARGIN) {
    y = run.ty + HEAD_HALF + LABEL_GAP
    while (!free(y)) y += step
  }
  const room = w - 2 * LABEL_PAD
  const box = { x, y, w, h: LABEL_H, label: placeText(label, "text", x + LABEL_PAD, y + LABEL_H / 2, room) }
  taken.push(box)
  return box
}

function drawEdge({ edge, source, target, sy, ty, track }, labelBox, key) {
  const { forward, leavesEnd, item, label, from, to } = edge
  const sourceSide = (box) => (leavesEnd ? box.x + box.w : box.x)
  const targetSide = (box) => (forward ? box.x : box.x + box.w)
  const start = [sourceSide(source.node), sy]
  const end = [targetSide(target.node), ty]
  const tip = target.chip ? [targetSide(target.chip), ty] : end
  const base = [tip[0] + (forward ? -HEAD : HEAD), ty]
  const turns = track == null ? [] : [[track, sy], [track, ty]]
  return {
    key,
    item,
    label,
    from: from.called,
    to: to.called,
    path: [start, ...turns, target.chip ? end : base],
    sourceNode: source.node.key,
    sourceRun: source.chip ? [[sourceSide(source.chip), sy], start] : null,
    targetNode: target.node.key,
    targetRun: target.chip ? [end, base] : null,
    head: [tip, [base[0], ty - HEAD_HALF], [base[0], ty + HEAD_HALF]],
    labelBox,
  }
}

function mirror(chart) {
  const flip = (box) => box && { ...box, x: chart.width - box.x - (box.w ?? 0) }
  const flipLabel = (box) => box && { ...flip(box), label: flip(box.label) }
  const flipPart = (part) => ({ ...flipLabel(part), detail: flip(part.detail) })
  const flipRun = (points) => points && points.map(([x, y]) => [chart.width - x, y])
  return {
    ...chart,
    lanes: chart.lanes.map((lane) => ({
      ...flip(lane),
      heading: flip(lane.heading),
      nodes: lane.nodes.map((node) => ({
        ...flip(node),
        icon: flip(node.icon),
        title: flip(node.title),
        lines: node.lines.map(flip),
        tags: node.tags.map(flipLabel),
        ports: node.ports.map(flipPart),
        chips: node.chips.map(flipPart),
      })),
    })),
    edges: chart.edges.map((edge) => ({
      ...edge,
      path: flipRun(edge.path),
      sourceRun: flipRun(edge.sourceRun),
      targetRun: flipRun(edge.targetRun),
      head: flipRun(edge.head),
      labelBox: flipLabel(edge.labelBox),
    })),
  }
}

export function topologyLayout(graph, { width, dir = "ltr" } = {}) {
  const lanes = listOf(graph?.lanes).map((lane) => ({
    title: textOf(lane.title),
    nodes: listOf(lane.nodes).map(readNode),
  }))
  if (lanes.length === 0) return { width: 0, height: 0, dir, lanes: [], edges: [] }

  const edges = readEdges(graph, lanes)
  const gaps = gapWidths(lanes, edges)
  const sizes = lanes.map(laneSize)
  const holders = sizes.filter((size) => size.chips)
  const used = () => 2 * MARGIN + sum(gaps) + sum(sizes.map((size) => size.width))
  const room = width > 0 && Number.isFinite(width) ? Math.floor(width) : used()
  for (const group of [sizes.filter((size) => !size.chips), holders])
    if (used() > room) resize(group, () => NODE_MIN, used() - room)
  if (used() < room) resize(holders, (size) => size.max, room - used())
  if (used() < room && holders.length === 0 && lanes.length > 1) {
    const extra = Math.floor((room - used()) / gaps.length)
    gaps.forEach((gap, at) => (gaps[at] = gap + extra))
  }

  const total = Math.max(room, used())
  const top = MARGIN + (lanes.some((lane) => lane.title) ? LANE_HEAD : 0)
  let x = MARGIN + Math.floor((total - used()) / 2)
  const gapBoxes = []
  const placedLanes = lanes.map((lane, laneAt) => {
    const w = sizes[laneAt].width
    let y = top
    const nodes = lane.nodes.map((node, nodeAt) => {
      const placed = placeNode(node, `${laneAt}-${nodeAt}`, x, y, w)
      y += placed.h + NODE_GAP
      return placed
    })
    const heading = placeText(lane.title, "text", x, MARGIN + LANE_HEAD / 2 - BLOCK_GAP / 2, w)
    const placed = { key: String(laneAt), title: lane.title, x, w, heading, nodes }
    gapBoxes.push({ x: x + w, w: gaps[laneAt] ?? 0 })
    x += w + (gaps[laneAt] ?? 0)
    return placed
  })

  const runs = edges.map((edge) => {
    const source = anchorOf(edge.from, placedLanes)
    const target = anchorOf(edge.to, placedLanes)
    const [sy, ty] = meet(source, target)
    return { edge, source, target, sy, ty }
  })
  gapBoxes.forEach((gap, at) => assignTracks(runs.filter((run) => run.edge.gap === at), gap))
  const labels = gapBoxes.map(() => [])
  const placedEdges = runs.map((run, at) =>
    drawEdge(run, placeLabel(run, gapBoxes[run.edge.gap], labels[run.edge.gap]), String(at)),
  )

  const bottoms = [
    top,
    ...placedLanes.flatMap((lane) => lane.nodes.map((node) => node.y + node.h)),
    ...labels.flat().map((box) => box.y + box.h),
  ]
  const chart = { width: total, height: Math.max(...bottoms) + MARGIN, dir, lanes: placedLanes, edges: placedEdges }
  return dir === "rtl" ? mirror(chart) : chart
}

export function topologySummary({ lanes, edges }) {
  return [
    ...lanes.map(({ title, nodes }) => {
      const names = joined(...nodes.map((node) => node.called)) || "none"
      return title ? `${title}: ${names}.` : `${names}.`
    }),
    ...edges.map(({ from, to, label }) => `${joined(`${from} to ${to}`, label)}.`),
  ].join(" ")
}

import { TOPOLOGY_FONTS, fitText, textWidth, topologyLayout, topologySummary } from "../lib/chart-topology.js"
import assert from "node:assert/strict"

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}`)
    console.error("  ", e.message)
  }
}

const { title: TITLE, text: TEXT, mono: MONO } = TOPOLOGY_FONTS
const node = (id, extra = {}) => ({ id, title: id, ...extra })
const chips = (count, prefix = "vm") =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i + 1}`, label: `${prefix}-${i + 1}` }))
const lanes = (...columns) => columns.map((nodes, i) => ({ title: `Lane ${i}`, nodes }))
const find = (chart, id) => chart.lanes.flatMap((lane) => lane.nodes).find((n) => n.item.id === id)
const right = (box) => box.x + box.w
const bottom = (box) => box.y + box.h
const within = (value, lo, hi, msg) => assert.ok(value >= lo && value <= hi, `${msg ?? ""} ${value} not in [${lo}, ${hi}]`)
const columnsOf = (n) => new Set(n.chips.map((chip) => chip.x)).size

const ladder = (edges = []) => ({
  lanes: [
    { title: "Outside", nodes: [node("internet"), node("peer", { lines: ["1", "2", "3"] }), node("far")] },
    { title: "Edge", nodes: [node("gw", { ports: [{ id: "ip1", label: "192.0.2.9" }, { id: "ip2", label: "192.0.2.17", detail: "2 rules" }] })] },
    {
      title: "Inside",
      nodes: [node("default", { chips: chips(3) }), node("dmz", { chips: [{ id: "proxy", label: "proxy-1" }] }), node("data")],
    },
  ],
  edges,
})
const route = (...edges) => topologyLayout(ladder(edges), { width: 1100 })

// --- text ---

test("text: a string that fits is whole, one that does not ends in an ellipsis inside its room", () => {
  assert.equal(fitText("web-1", MONO, 100), "web-1")
  const cut = fitText("a-very-long-machine-name", MONO, 80)
  assert.ok(cut.endsWith("…") && cut.length > 2, cut)
  assert.ok(textWidth(cut, MONO) <= 80)
  assert.equal(fitText("anything", MONO, 4), "")
  assert.equal(fitText("", TEXT, 0), "")
})

test("text: CJK counts a full em, and no cut splits an emoji or an accent", () => {
  assert.equal(textWidth("日本語", TEXT), 3 * TEXT.size)
  assert.equal(textWidth("日本語", MONO), 3 * MONO.size)
  const family = "👩‍👩‍👧"
  assert.equal(textWidth(family, TEXT), textWidth("🙂", TEXT))
  assert.equal(fitText(family.repeat(3), TEXT, 30), `${family}…`)
  assert.equal(fitText("e\u{301}e\u{301}e\u{301}e\u{301}", TEXT, 24), "e\u{301}e\u{301}…")
  assert.ok(textWidth("Gateway", TITLE) > textWidth("Gateway", TEXT))
})

// --- lanes and boxes ---

test("lanes: run from the start in order, clear of each other, and fill the width given", () => {
  const chart = topologyLayout({ lanes: lanes([node("a")], [node("b")], [node("c")]) }, { width: 900 })
  assert.equal(chart.width, 900)
  const [a, b, c] = chart.lanes
  assert.ok(right(a) < b.x && right(b) < c.x)
  assert.equal(b.x - right(a), c.x - right(b), "with no chips the gaps share the width")
  near(a.x, 900 - right(c), 2, "centered")
})

function near(a, b, tolerance, msg) {
  assert.ok(Math.abs(a - b) <= tolerance, `${msg ?? ""} ${a} vs ${b}`)
}

test("lanes: an unusable width lays out at the natural one", () => {
  const graph = ladder()
  const natural = topologyLayout(graph).width
  assert.ok(natural > 0)
  for (const width of [0, -5, NaN, Infinity, null]) assert.equal(topologyLayout(graph, { width }).width, natural, String(width))
})

test("lanes: a narrow width shrinks the boxes to a floor, then the chart stays wider than its room", () => {
  const graph = { lanes: lanes([node("w".repeat(40))], [node("net", { chips: chips(4) })]) }
  const roomy = topologyLayout(graph, { width: 900 })
  const tight = topologyLayout(graph, { width: 500 })
  const least = topologyLayout(graph, { width: 100 })
  assert.equal(tight.width, 500)
  assert.ok(tight.lanes[0].w < roomy.lanes[0].w)
  assert.equal(columnsOf(find(tight, "net")), 2, "the plain lane gives up width before the chips do")
  assert.ok(least.width > 100)
  assert.equal(topologyLayout(graph, { width: 1 }).width, least.width)
  assert.equal(columnsOf(find(least, "net")), 1)
})

test("lanes: one holding chips grows to the columns it can use, four at most", () => {
  const at = (count) => topologyLayout({ lanes: lanes([node("a")], [node("net", { chips: chips(count) })]) }, { width: 1600 })
  assert.equal(columnsOf(find(at(3), "net")), 3)
  assert.equal(columnsOf(find(at(9), "net")), 4)
  const chart = at(9)
  near(chart.lanes[0].x, chart.width - right(chart.lanes[1]), 2, "the lanes center in the rest")
})

test("boxes: stack in order without touching, and hold everything placed in them", () => {
  const chart = topologyLayout(
    {
      lanes: lanes([
        node("a", { icon: () => null, lines: ["one", "two"], tags: ["Routed", "DHCP", "Default", "Isolated", "Static addresses"] }),
        node("b", { ports: [{ id: "p", label: "192.0.2.9", detail: "NAT" }], chips: chips(9) }),
        node("c"),
      ]),
    },
    { width: 300 },
  )
  const [a, b, c] = chart.lanes[0].nodes
  assert.ok(bottom(a) < b.y && bottom(b) < c.y && bottom(c) < chart.height)
  assert.ok(new Set(a.tags.map((tag) => tag.y)).size > 1, "precondition: the tags wrap")
  for (const n of [a, b, c])
    for (const part of [...n.tags, ...n.ports, ...n.chips]) {
      within(part.x, n.x, n.x + n.w - part.w)
      within(part.y, n.y, bottom(n) - part.h)
    }
  assert.ok(a.title.x >= right(a.icon), "the title starts after the icon")
  assert.equal(b.title.x < a.title.x, true, "counter-precondition: no icon, no inset")
})

test("boxes: long text is cut to the room it has and keeps the whole text beside it", () => {
  const long = "a-description-far-too-long-for-any-box-in-this-chart"
  const chart = topologyLayout({
    lanes: [{ title: `Lane ${long}`, nodes: [node(long, { lines: [long], tags: [long], ports: [{ id: "p", label: "192.0.2.9", detail: long }] })] }],
  })
  const [lane] = chart.lanes
  const [n] = lane.nodes
  for (const [label, box] of [[lane.heading, lane], [n.title, n], [n.lines[0], n], [n.tags[0].label, n.tags[0]]]) {
    assert.ok(label.text.endsWith("…"), label.text)
    assert.ok(label.full.endsWith(long))
    assert.ok(label.x + textWidth(label.text, TOPOLOGY_FONTS[label.font]) <= right(box))
  }
  const [port] = n.ports
  assert.equal(port.label.text, "192.0.2.9")
  assert.ok(port.detail.text.endsWith("…"))
  assert.ok(port.label.x + textWidth(port.label.text, MONO) < port.detail.x - textWidth(port.detail.text, TEXT))
})

test("ports: a long label leaves its detail room for an ellipsis, and takes all of it when there is none", () => {
  const [n] = topologyLayout({ lanes: lanes([node("gw", { ports: [{ label: "2001:db8:85a3::8a2e:370:7334", detail: "NAT" }, { label: "203.0.113.117", detail: "NAT" }, { label: "123456789-1234" }] })]) }, { width: 100 }).lanes[0].nodes
  assert.deepEqual(n.ports.map((port) => [port.label.text.endsWith("…"), port.detail.text]), [[true, "…"], [false, "…"], [false, ""]])
})

test("ports: a short detail does not cut a label that fits beside it", () => {
  const graph = { lanes: lanes([node("gw", { ports: [{ id: "p", label: "198.51.100.0/24", detail: "3" }] })]) }
  const [port] = topologyLayout(graph, { width: 1200 }).lanes[0].nodes[0].ports
  assert.ok(textWidth("198.51.100.0/24", MONO) + 6 + textWidth("3", TEXT) <= port.w - 16, "precondition: both fit")
  assert.deepEqual([port.label.text, port.detail.text], ["198.51.100.0/24", "3"])
})

test("boxes: at their natural width nothing in them is cut, whatever its length", () => {
  for (let label = 1; label < 24; label++)
    for (let detail = 0; detail < 12; detail++) {
      const port = { label: "8".repeat(label), detail: "i".repeat(detail) }
      const n = node("n".repeat(label), { lines: ["m".repeat(detail)], tags: ["t".repeat(label)], ports: [port] })
      const chart = topologyLayout({ lanes: lanes([n]) })
      const [placed] = chart.lanes[0].nodes
      if (placed.w === 280) continue
      for (const text of [placed.title, ...placed.lines, placed.tags[0].label, placed.ports[0].label, placed.ports[0].detail])
        assert.equal(text.text, text.full, `${label} and ${detail}`)
    }
})

test("chips: fill two rows, and the last slot counts the rest", () => {
  const at = (count) => find(topologyLayout({ lanes: lanes([node("net", { href: "/net", chips: chips(count) })]) }, { width: 300 }), "net")
  assert.equal(columnsOf(at(4)), 2, "precondition: two columns")
  assert.equal(at(4).chips.some((chip) => chip.more), false, "four fit")
  const five = at(5)
  assert.deepEqual(five.chips.map((chip) => chip.label.text), ["vm-1", "vm-2", "vm-3", "+2"])
  assert.equal(five.chips[3].name, "2 more in net")
  assert.equal(five.chips[3].item.href, "/net")
  assert.equal(new Set(at(40).chips.map((chip) => chip.y)).size, 2)
})

test("chips: a detail that does not fit is dropped before the label is cut", () => {
  const graph = { lanes: lanes([node("net", { chips: [{ id: "a", label: "bastion-01", detail: "198.51.100.15" }, { id: "b", label: "db", detail: ".14" }, { id: "c", detail: ".15" }] })]) }
  const [a, b, c] = find(topologyLayout(graph, { width: 300 }), "net").chips
  assert.deepEqual([a.label.text, a.detail.text], ["bastion-01", ""])
  assert.equal(a.name, "bastion-01, 198.51.100.15", "its name keeps it")
  assert.equal(a.label.full, "bastion-01, 198.51.100.15", "and so does the title shown on hover")
  assert.equal(b.label.full, "db", "counter-precondition: a detail on screen is not repeated")
  assert.deepEqual([b.label.text, b.detail.text], ["db", ".14"])
  assert.equal(c.detail.x, a.label.x, "a detail alone starts where a label would")
})

// --- edges ---

test("edges: run straight when one end's row lies within the other box", () => {
  const chart = route({ from: "internet", to: "gw" }, { from: "gw", to: "default" })
  for (const edge of chart.edges) {
    assert.equal(edge.path.length, 2)
    assert.equal(edge.path[0][1], edge.path[1][1])
  }
  assert.equal(chart.edges[0].path[0][0], right(find(chart, "internet")))
  assert.equal(chart.edges[0].head[0][0], find(chart, "gw").x, "the head touches the box")
  assert.equal(chart.edges[0].path[1][1], find(chart, "internet").title.y)
})

test("edges: an edge between rows turns once, between the lanes", () => {
  const chart = route({ from: "gw", to: "data" })
  const [gw, data] = [find(chart, "gw"), find(chart, "data")]
  const [start, down, along] = chart.edges[0].path
  assert.equal(chart.edges[0].path.length, 4)
  assert.equal(start[0], right(gw))
  assert.equal(down[0], along[0])
  within(down[0], right(gw) + 1, data.x - 1)
  within(start[1], gw.y, bottom(gw))
  within(along[1], data.y, bottom(data))
})

test("edges: one source shares a track, two sources take two", () => {
  const chart = route({ from: "gw", to: "dmz" }, { from: "gw", to: "data" }, { from: "ip2", to: "proxy" })
  const [a, b, c] = chart.edges.map((edge) => edge.path[1][0])
  assert.equal(a, b)
  assert.notEqual(a, c)
})

test("edges: two that fall side by side never cross", () => {
  const chart = route({ from: "ip1", to: "dmz" }, { from: "ip2", to: "data" })
  const [upper, lower] = chart.edges
  assert.ok(upper.path[2][1] < lower.path[2][1], "precondition: they keep their order")
  assert.ok(lower.path[1][0] < upper.path[1][0], "the lower source turns first")
})

test("edges: many sources widen the gap, and every track stays inside it", () => {
  const ids = Array.from({ length: 12 }, (_, i) => `s${i}`)
  const graph = {
    lanes: lanes(ids.map((id) => node(id)), [node("sink")]),
    edges: ids.map((from) => ({ from, to: "sink" })),
  }
  const chart = topologyLayout(graph, { width: 400 })
  const [left, sink] = chart.lanes
  const tracks = chart.edges.filter((edge) => edge.path.length === 4).map((edge) => edge.path[1][0])
  assert.ok(tracks.length >= 11, "precondition: most of them turn")
  assert.equal(new Set(tracks).size, tracks.length)
  for (const x of tracks) within(x, right(left) + 1, sink.x - 8)
})

test("edges: a port's edge meets the box at the port's row", () => {
  const chart = route({ from: "ip2", to: "data" }, { from: "far", to: "ip1" })
  const gw = find(chart, "gw")
  assert.deepEqual(chart.edges[0].path[0], [right(gw), gw.ports[1].label.y])
  assert.deepEqual(chart.edges[1].head[0], [gw.x, gw.ports[0].label.y])
})

test("edges: a chip's edge finishes inside the box, and one to a folded chip ends at +n", () => {
  const graph = { lanes: lanes([node("src")], [node("net", { chips: chips(20) })]), edges: [{ from: "src", to: "vm-2" }, { from: "src", to: "vm-20" }, { from: "vm-1", to: "src" }] }
  const chart = topologyLayout(graph, { width: 500 })
  const net = find(chart, "net")
  const [shown, folded, out] = chart.edges
  assert.deepEqual(shown.head[0], [net.chips[1].x, net.chips[1].label.y])
  assert.equal(shown.path.at(-1)[0], net.x)
  assert.equal(shown.targetNode, net.key)
  assert.ok(net.chips.at(-1).more > 0, "precondition: vm-20 is folded")
  assert.deepEqual(folded.head[0], [net.chips.at(-1).x, net.chips.at(-1).label.y])
  assert.equal(folded.to, "vm-20", "the summary still names it")
  assert.deepEqual(out.sourceRun, [[net.chips[0].x, net.chips[0].label.y], [net.x, net.chips[0].label.y]])
})

test("edges: one that runs back leaves the start side and points back", () => {
  const chart = route({ from: "gw", to: "far" })
  const [edge] = chart.edges
  const far = find(chart, "far")
  assert.equal(edge.path[0][0], find(chart, "gw").x)
  assert.equal(edge.head[0][0], right(far))
  assert.ok(edge.head[1][0] > edge.head[0][0])
})

test("edges: one that skips a lane turns in the gap beside its target, with its label there", () => {
  const chart = route({ from: "internet", to: "data", label: "over" }, { from: "data", to: "far", label: "back" })
  const [out, edge, inside] = chart.lanes
  const [over, back] = chart.edges
  within(over.path[1][0], right(edge) + 1, inside.x - 1)
  within(over.labelBox.x, right(edge), inside.x - over.labelBox.w)
  within(back.path[1][0], right(out) + 1, edge.x - 1)
  within(back.labelBox.x, right(out), edge.x - back.labelBox.w)
})

test("edges: two nodes of one lane join beside it, in the first lane, the last, and a lane alone", () => {
  const chart = route({ from: "internet", to: "far", label: "x" }, { from: "default", to: "data" })
  const [first, last] = chart.edges
  const [out, edge, inside] = chart.lanes
  assert.equal(first.path[0][0], right(out))
  within(first.path[1][0], right(out) + 1, edge.x - 1)
  assert.equal(first.head[0][0], right(out))
  assert.equal(last.path[0][0], inside.x)
  within(last.path[1][0], right(edge) + 1, inside.x - 1)

  const alone = topologyLayout({ lanes: lanes([node("a"), node("b")]), edges: [{ from: "a", to: "b", label: "then" }] }, { width: 200 })
  const [loop] = alone.edges
  within(loop.path[1][0], right(alone.lanes[0]) + 1, alone.width)
  within(right(loop.labelBox), loop.path[1][0], alone.width)
  const quiet = topologyLayout({ lanes: lanes([node("a"), node("b")]) }, { width: 200 })
  assert.ok(quiet.width < alone.width, "counter-precondition: no edge, no room kept beside the lane")
})

test("edges: a missing id, a node joined to itself or to its own part, and no id at all draw nothing", () => {
  const chart = route(
    { from: "ghost", to: "gw" },
    { from: "gw", to: "gw" },
    { from: "gw", to: "ip1" },
    { from: "default", to: "vm-1" },
    { from: "gw" },
    { from: "toString", to: "__proto__" },
    null,
  )
  assert.deepEqual(chart.edges, [])
  assert.equal(route({ from: "gw", to: "data" }).edges.length, 1, "counter-precondition: a good one is drawn")
  const nameless = topologyLayout({ lanes: lanes([{ title: "a" }], [{ title: "b" }]), edges: [{}] })
  assert.deepEqual(nameless.edges, [], "two items with no id are not each other")
})

test("edges: of two nodes sharing an id, edges reach the first", () => {
  const graph = { lanes: lanes([node("src")], [node("twin", { title: "first" })], [node("twin", { title: "second" })]), edges: [{ from: "src", to: "twin" }] }
  const [edge] = topologyLayout(graph).edges
  assert.equal(edge.to, "first")
  assert.equal(edge.targetNode, "1-0")
})

test("edges: a cycle lays out like any other graph", () => {
  const chart = route({ from: "internet", to: "gw" }, { from: "gw", to: "data" }, { from: "data", to: "internet" })
  assert.equal(chart.edges.length, 3)
})

// --- labels ---

test("labels: widen the gap they need, up to a limit, and sit inside it over their line", () => {
  const gapAt = (label) => {
    const chart = topologyLayout({ lanes: lanes([node("a")], [node("b")]), edges: [{ from: "a", to: "b", label }] })
    const [edge] = chart.edges
    within(edge.labelBox.x, right(chart.lanes[0]), chart.lanes[1].x - edge.labelBox.w)
    assert.ok(bottom(edge.labelBox) < edge.path.at(-1)[1])
    return { gap: chart.lanes[1].x - right(chart.lanes[0]), text: edge.labelBox.label.text }
  }
  const short = gapAt("x")
  const long = gapAt("a forward with a name")
  const huge = gapAt("a forward with a very long name ".repeat(4))
  assert.ok(short.gap < long.gap && long.gap < huge.gap)
  assert.ok(huge.gap < 300 && huge.text.endsWith("…"))
})

test("labels: sharing a gap never overlap, and never leave the chart", () => {
  const edges = Array.from({ length: 6 }, (_, i) => ({ from: "a", to: "b", label: `rule ${i}` }))
  for (const title of ["Lane", ""]) {
    const chart = topologyLayout({ lanes: [{ title, nodes: [node("a")] }, { nodes: [node("b")] }], edges })
    const boxes = chart.edges.map((edge) => edge.labelBox).sort((a, b) => a.y - b.y)
    boxes.slice(1).forEach((box, i) => assert.ok(box.y >= bottom(boxes[i]), "no overlap"))
    assert.ok(boxes[0].y >= 0)
    assert.ok(bottom(boxes.at(-1)) <= chart.height)
  }
})

// --- direction, purity, empties ---

test("right to left: every box, text, line and label mirrors across the chart", () => {
  const graph = ladder([{ from: "ip2", to: "vm-2", label: ":8080" }, { from: "vm-1", to: "far" }, { from: "internet", to: "far", label: "x" }])
  graph.lanes[0].nodes[0].icon = () => null
  graph.lanes[0].nodes[0].tags = ["tag"]
  const ltr = topologyLayout(graph, { width: 1100 })
  const rtl = topologyLayout(graph, { width: 1100, dir: "rtl" })
  const xs = (value, out = [], path = "") => {
    if (Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "number")) out.push([path, value[0], 0])
    else if (value && typeof value === "object") {
      if (typeof value.x === "number") out.push([path, value.x, value.w ?? 0])
      for (const key of Object.keys(value)) if (key !== "item") xs(value[key], out, `${path}/${key}`)
    }
    return out
  }
  const [from, to] = [xs(ltr), xs(rtl)]
  assert.ok(from.length > 60, `precondition: it walks the whole chart (${from.length})`)
  assert.equal(to.length, from.length)
  from.forEach(([path, x, w], i) => assert.deepEqual(to[i], [path, 1100 - x - w, w]))
  assert.ok(rtl.lanes[0].x > rtl.lanes[2].x)
})

test("the same graph lays out the same, and is left as it was", () => {
  const freeze = (value) => {
    if (value && typeof value === "object") Object.values(value).forEach(freeze)
    return Object.freeze(value)
  }
  const graph = freeze(ladder([{ from: "ip2", to: "vm-2", label: ":8080" }, { from: "gw", to: "data" }]))
  assert.deepEqual(topologyLayout(graph, { width: 900 }), topologyLayout(graph, { width: 900 }))
})

test("an empty graph lays out to nothing, and empty parts to empty boxes", () => {
  for (const graph of [undefined, null, {}, { lanes: [] }, { lanes: [null, false] }, { lanes: [], edges: [{ from: "a", to: "b" }] }]) {
    const { width, height, lanes, edges } = topologyLayout(graph, { width: 900 })
    assert.deepEqual({ width, height, lanes, edges }, { width: 0, height: 0, lanes: [], edges: [] })
  }
  const chart = topologyLayout({ lanes: [{}, { nodes: [{ id: 0 }, null, { id: 7, title: 7 }] }], edges: [{ from: 0, to: 7 }] })
  assert.deepEqual(chart.lanes.map((lane) => lane.nodes.length), [0, 2])
  assert.equal(chart.edges.length, 1, "zero is an id")
  assert.equal(chart.lanes[1].nodes[1].title.text, "7")
})

// --- names ---

test("names: what a box shows, unless it carries a name", () => {
  const chart = topologyLayout({
    lanes: lanes([
      node("gw", { title: "Gateway", lines: ["500 Mbps"], tags: ["Default"], ports: [{ id: "p", label: "192.0.2.9", detail: "NAT" }, { id: "q", label: "192.0.2.10", name: "Spare" }] }),
      node("net", { name: "Network default" }),
    ]),
  })
  assert.equal(find(chart, "gw").name, "Gateway, 500 Mbps, Default")
  assert.deepEqual(find(chart, "gw").ports.map((port) => port.name), ["192.0.2.9, NAT", "Spare"])
  assert.equal(find(chart, "net").name, "Network default")
})

test("summary: names each lane's nodes and each edge drawn, and no other", () => {
  const graph = {
    lanes: [
      { title: "Outside", nodes: [node("internet", { title: "Internet" })] },
      { title: "Edge", nodes: [node("gw", { title: "Gateway", ports: [{ id: "ip", label: "192.0.2.17" }] })] },
      { title: "Inside", nodes: [node("net", { chips: [{ id: "web", name: "web-1" }] })] },
      { title: "Peers" },
      { nodes: [node("loose")] },
    ],
    edges: [{ from: "internet", to: "gw" }, { from: "ip", to: "web", label: ":8080" }, { from: "ghost", to: "gw" }],
  }
  assert.equal(
    topologySummary(topologyLayout(graph)),
    "Outside: Internet. Edge: Gateway. Inside: net. Peers: none. loose. Internet to Gateway. 192.0.2.17 to web-1, :8080.",
  )
})

test("names: a box with no text goes by its id, and one with neither still reads as something", () => {
  const graph = { lanes: lanes([{ id: "a-1" }], [{ chips: [{ id: "c" }] }]), edges: [{ from: "a-1", to: "c" }] }
  const chart = topologyLayout(graph)
  assert.equal(find(chart, "a-1").name, "a-1")
  assert.equal(topologySummary(chart), "Lane 0: a-1. Lane 1: unnamed. a-1 to c.")
})

test("text: a zero in lines, tags or a title is text, and null and false are not", () => {
  const [n] = topologyLayout({ lanes: lanes([{ title: 0, lines: [0, null, "errors"], tags: [false, 0] }]) }).lanes[0].nodes
  assert.deepEqual([n.title.text, n.lines.map((line) => line.text), n.tags.map((tag) => tag.label.text)], ["0", ["0", "errors"], ["0"]])
})

console.log(`\nchart-topology: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

import { useState } from "react"
import { TopologyChart } from "../../ui/topology-chart/topology-chart.jsx"
import { DirectionProvider } from "../../lib/direction.jsx"
import "../../ui/topology-chart/topology-chart.css"
import "../../ui/hover-card/hover-card.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const GlobeIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
    <circle cx="12" cy="12" r="10" />
    <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
  </svg>
)

const here = "#topology-chart"

const NETWORK = {
  lanes: [
    {
      id: "outside",
      title: "Outside",
      nodes: [
        { id: "internet", title: "Internet", lines: ["anyone, anywhere"], icon: GlobeIcon, href: here },
        { id: "office", title: "Office VPN", lines: ["not connected"], tone: "destructive" },
      ],
    },
    {
      id: "edge",
      title: "Edge",
      nodes: [
        {
          id: "gateway",
          title: "Gateway",
          tone: "primary",
          href: here,
          ports: [
            { id: "ip-9", label: "192.0.2.9", detail: "NAT" },
            { id: "ip-17", label: "192.0.2.17", detail: "1 rule", href: here },
          ],
        },
      ],
    },
    {
      id: "inside",
      title: "Inside",
      nodes: [
        {
          id: "default",
          title: "default",
          tags: ["Routed", "DHCP"],
          href: here,
          chips: [
            { id: "web-1", label: "web-1", detail: ".14", tone: "info", href: here },
            { id: "db-1", label: "db-1", detail: ".15" },
          ],
        },
        { id: "backup", title: "backup", lines: ["no machines"], tone: "muted" },
      ],
    },
  ],
  edges: [
    { from: "internet", to: "gateway" },
    { from: "office", to: "gateway", label: "down", tone: "destructive", dashed: true },
    { from: "ip-17", to: "web-1", label: ":8080", tone: "info" },
    { from: "ip-9", to: "backup" },
  ],
}

const FARM = {
  lanes: [
    { title: "Edge", nodes: [{ id: "lb", title: "Load balancer" }] },
    {
      title: "Inside",
      nodes: [
        {
          id: "farm",
          title: "farm",
          tone: "info",
          href: here,
          chips: Array.from({ length: 24 }, (_, i) => ({ id: `vm-${i + 1}`, label: `vm-${i + 1}` })),
          card: <p style={{ margin: 0 }}>24 machines, 22 running and 2 stopped</p>,
        },
        {
          id: "pool",
          title: "pool",
          chips: Array.from({ length: 10 }, (_, i) => ({ id: `job-${i + 1}`, label: `job-${i + 1}` })),
          card: <p style={{ margin: 0 }}>10 queued jobs</p>,
        },
        {
          id: "pair",
          title: "pair",
          href: here,
          chips: [{ id: "a-1", label: "a-1" }],
          card: <p style={{ margin: 0 }}>never shown, every chip fits</p>,
        },
      ],
    },
  ],
  edges: [
    { from: "lb", to: "vm-20", label: ":443" },
    { from: "lb", to: "a-1" },
  ],
}

const EDGE_CASES = {
  lanes: [
    {
      title: "Build",
      nodes: [
        { id: "source", title: "source" },
        { id: "shared", title: "shared, first" },
        { id: "lint", title: "lint" },
      ],
    },
    null,
    {
      title: "Release",
      nodes: [
        { id: "shared", title: "shared, second" },
        { id: "stage", title: "staging" },
      ],
    },
  ],
  edges: [
    { from: "source", to: "lint", label: "same lane" },
    { from: "shared", to: "stage" },
    { from: "stage", to: "stage", label: "to itself" },
    { from: "missing", to: "stage", label: "from nowhere" },
    { from: "stage", to: "source", label: "back" },
  ],
}

const ONE_LANE = {
  lanes: [{ title: "Pipeline", nodes: [{ id: "pull", title: "Pull" }, { id: "push", title: "Push" }] }],
  edges: [{ from: "pull", to: "push", label: "then" }],
}

const LONG = {
  lanes: [
    {
      title: "A lane whose title runs well past the width its boxes take",
      nodes: [
        { id: "long", title: "a-network-with-a-name-far-too-long-for-any-box", icon: GlobeIcon, lines: ["A description that also runs past the side of its box"] },
      ],
    },
    {
      title: "東京",
      nodes: [
        { id: "cjk", title: "東京データセンター本番環境ネットワーク第一系統", tags: ["冗長構成", "本番", "監視対象", "バックアップ済み"] },
      ],
    },
  ],
  edges: [{ from: "long", to: "cjk", label: "a link with a label longer than its room" }],
}

const RTL = {
  lanes: [
    { title: "الخارج", nodes: [{ id: "internet", title: "الإنترنت", icon: GlobeIcon, href: here }] },
    {
      title: "الداخل",
      nodes: [
        { id: "network", title: "الشبكة", href: here, chips: [{ id: "web", label: "web-1", href: here }, { id: "db", label: "db-1" }] },
      ],
    },
  ],
  edges: [{ from: "internet", to: "web", label: ":8080" }],
}

function OpenInPlace() {
  const [opened, setOpened] = useState("nothing yet")
  const graph = {
    lanes: NETWORK.lanes.map((lane) => ({
      ...lane,
      nodes: lane.nodes.map((node) => ({ ...node, onOpen: () => setOpened(node.title) })),
    })),
    edges: NETWORK.edges,
  }
  return (
    <div data-pg="tc-open" style={{ inlineSize: "100%" }}>
      <TopologyChart label="Network, opened in place" graph={graph} />
      <p className="pg-desc" role="status">Opened: {opened}</p>
    </div>
  )
}

function TrafficTable() {
  return (
    <ul aria-label="Traffic" style={{ margin: 0 }}>
      <li>Internet to Gateway</li>
      <li>Office VPN to Gateway, down</li>
      <li>192.0.2.17 to web-1, :8080</li>
      <li>192.0.2.9 to backup</li>
    </ul>
  )
}

export default function TopologyChartPage() {
  return (
    <>
      <h2>Topology Chart</h2>
      <p>
        Lanes of linked nodes joined by routed edges. Use it for network maps and dependency views, where what matters
        is which thing reaches which. To show how much flows between them, use <a href="#chart-sankey">Chart Sankey</a>.
      </p>

      <InstallSnippet slug="topology-chart" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<TopologyChart label="How traffic reaches the network" graph={{
  lanes: [
    { title: "Outside", nodes: [
      { id: "internet", title: "Internet", lines: ["anyone, anywhere"], icon: GlobeIcon, href: "/firewall" },
      { id: "office", title: "Office VPN", lines: ["not connected"], tone: "destructive" },
    ] },
    { title: "Edge", nodes: [
      { id: "gateway", title: "Gateway", tone: "primary", href: "/gateway", ports: [
        { id: "ip-9", label: "192.0.2.9", detail: "NAT" },
        { id: "ip-17", label: "192.0.2.17", detail: "1 rule", href: "/ips/17" },
      ] },
    ] },
    { title: "Inside", nodes: [
      { id: "default", title: "default", tags: ["Routed", "DHCP"], href: "/networks/default", chips: [
        { id: "web-1", label: "web-1", detail: ".14", tone: "info", href: "/vms/web-1" },
        { id: "db-1", label: "db-1", detail: ".15" },
      ] },
      { id: "backup", title: "backup", lines: ["no machines"], tone: "muted" },
    ] },
  ],
  edges: [
    { from: "internet", to: "gateway" },
    { from: "office", to: "gateway", label: "down", tone: "destructive", dashed: true },
    { from: "ip-17", to: "web-1", label: ":8080", tone: "info" },
    { from: "ip-9", to: "backup" },
  ],
}} />`}>
          <TopologyChart data-pg="tc-default" label="How traffic reaches the network" graph={NETWORK} />
        </ComponentPreview>
        <p className="pg-desc">
          An edge names the <code>id</code> of a node, a port or a chip at each end. The chart lays itself out again when
          its box changes width, and scrolls sideways once the lanes are at their narrowest.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { TopologyChart } from "./ui/topology-chart/topology-chart"
import "./ui/topology-chart/topology-chart.css"
import "./ui/hover-card/hover-card.css"

<TopologyChart label="Services" graph={{ lanes, edges }} />`}>
          <TopologyChart label="Pipeline usage" graph={ONE_LANE} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Opening in place</h3>
        <ComponentPreview code={`{ id: "gateway", title: "Gateway", href: "/gateway", onOpen: () => openSheet("gateway") }`}>
          <OpenInPlace />
        </ComponentPreview>
        <p className="pg-desc">
          Nodes, ports and chips with an <code>href</code> are links. A plain click runs <code>onOpen</code> when there is
          one; a click with a modifier key still opens the link in a new tab or window.
        </p>
      </section>

      <section className="pg-section">
        <h3>A list in narrow boxes</h3>
        <ComponentPreview code={`<TopologyChart label="Network" graph={graph} list={<TrafficTable />} />`}>
          <div data-pg="tc-list" style={{ inlineSize: "20rem" }}>
            <TopologyChart label="Network, narrow" graph={NETWORK} list={<TrafficTable />} />
          </div>
        </ComponentPreview>
        <p className="pg-desc">
          In a box of 40rem or less, <code>list</code> takes the place of the figure. Without one, the figure scrolls.
        </p>
      </section>

      <section className="pg-section">
        <h3>Many chips</h3>
        <ComponentPreview code={`{ id: "farm", title: "farm", tone: "info", href: "/farm", chips: machines, card: <p>24 machines, 22 running and 2 stopped</p> }`}>
          <TopologyChart data-pg="tc-card" label="Server farm" graph={FARM} />
        </ComponentPreview>
        <p className="pg-desc">
          Chips fill two rows and fold the rest into a <code>+n</code> chip that links to the node. An edge to a folded chip
          ends at <code>+n</code>. A node&apos;s <code>card</code> opens on hover and on keyboard focus, only while some of its
          chips are folded. Touch never opens it, so the page behind <code>href</code> should hold the same facts.
        </p>
      </section>

      <section className="pg-section">
        <h3>Edge cases</h3>
        <ComponentPreview code={`edges: [
  { from: "source", to: "lint", label: "same lane" },
  { from: "shared", to: "stage" },
  { from: "stage", to: "stage", label: "to itself" },
  { from: "missing", to: "stage", label: "from nowhere" },
  { from: "stage", to: "source", label: "back" },
]`}>
          <TopologyChart data-pg="tc-edges" label="Build and release" graph={EDGE_CASES} />
        </ComponentPreview>
        <p className="pg-desc">
          An edge that names a missing id, or joins a node to itself, is not drawn and not read out. When two items share
          an <code>id</code>, edges reach the first. An edge that skips a lane passes behind that lane&apos;s boxes.
        </p>
        <TopologyChart data-pg="tc-one" label="One lane" graph={ONE_LANE} />
        <TopologyChart data-pg="tc-long" label="Long names" graph={LONG} />
        <p className="pg-desc">
          Text is cut to its box by an estimate of its width, and cut text shows in full on hover.
        </p>
        <TopologyChart data-pg="tc-empty" label="Nothing yet" graph={{ lanes: [] }} />
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  <TopologyChart label="الشبكة" graph={graph} />
  <TopologyChart label="Network" graph={graph} dir="ltr" />
</DirectionProvider>`}>
          <DirectionProvider dir="rtl">
            <TopologyChart data-pg="tc-rtl" label="الشبكة" graph={RTL} />
            <TopologyChart data-pg="tc-dir" label="Network, left to right" graph={RTL} dir="ltr" />
          </DirectionProvider>
        </ComponentPreview>
        <p className="pg-desc">
          The lanes, edges and arrowheads mirror, and the first lane sits at the right. <code>dir</code> wins over the
          direction around the chart.
        </p>
      </section>

      <ApiReference props={[
        { name: "graph", type: "{ lanes, edges }", description: "The lanes of nodes and the edges between them. null and false entries are skipped. Keep it stable between renders to skip the layout" },
        { name: "label", type: "string", description: "Names the figure to assistive technology" },
        { name: "list", type: "ReactNode", description: "Shown in place of the figure in a box of 40rem or less" },
        { name: "dir", type: '"ltr" | "rtl"', default: "inherited", description: "Which side the first lane sits on" },
        { name: "className", type: "string", description: "Additional CSS classes" },
        { name: "...props", type: "DivHTMLAttributes", description: "Reach the root, ref included. Its font size scales the whole figure" },
      ]} />

      <ApiReference title="Lanes and edges" props={[
        { name: "lanes[].title", type: "string", description: "Shown over the lane, and names its group" },
        { name: "lanes[].nodes", type: "Node[]", description: "The boxes, top to bottom" },
        { name: "edges[].from, edges[].to", type: "id", description: "The id of a node, port or chip" },
        { name: "edges[].label", type: "string", description: "Sits over the line, and joins the text summary" },
        { name: "edges[].tone", type: '"primary" | "info" | "success" | "destructive"', description: "Colors the line. Say the same in label, since color alone reaches no one who cannot see it" },
        { name: "edges[].dashed", type: "boolean", default: "false", description: "Dashes the line" },
      ]} />

      <ApiReference title="Nodes, ports and chips" props={[
        { name: "id", type: "string | number", description: "What edges name. Unique across nodes, ports and chips" },
        { name: "title", type: "string", description: "The node's heading" },
        { name: "lines", type: "string[]", description: "Muted lines under the title" },
        { name: "tags", type: "string[]", description: "Small labels that wrap under the lines" },
        { name: "icon", type: "Component", description: "Drawn before the title. Receives x, y, width and height, so it must render an svg that takes them" },
        { name: "ports", type: "{ id, label, detail, tone, href, onOpen, name }[]", description: "Full-width rows, such as addresses" },
        { name: "chips", type: "{ id, label, detail, tone, href, onOpen, name }[]", description: "Small boxes in columns. A detail that does not fit is left out, and shows on hover" },
        { name: "tone", type: '"primary" | "info" | "success" | "destructive" | "muted"', description: "Colors the box's edge; muted dashes it" },
        { name: "href", type: "string", description: "Makes the node, port or chip a link" },
        { name: "onOpen", type: "(event) => void", description: "Runs on a plain click in place of following href. Needs an href" },
        { name: "name", type: "string", default: "the visible text", description: "Accessible name of the link" },
        { name: "card", type: "ReactNode", description: "Node only. A hover card shown while some chips are folded" },
      ]} />
    </>
  )
}

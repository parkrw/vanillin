import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useDataTable, flexRender } from "../../../lib/use-data-table.js"
import { useRovingFocus } from "../../../lib/use-roving-focus.js"
import { Badge } from "../../../ui/badge/badge.jsx"
import { Bubble, BubbleContent } from "../../../ui/bubble/bubble.jsx"
import { Button } from "../../../ui/button/button.jsx"
import { ChartContainer, ChartTooltip, ChartTooltipContent, CandlestickChart } from "../../../ui/chart/chart.jsx"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "../../../ui/combobox/combobox.jsx"
import { Composer } from "../../../ui/composer/composer.jsx"
import { ContextMenu, ContextMenuContent, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from "../../../ui/context-menu/context-menu.jsx"
import { DataTableColumnHeader, DataTableColumnResizer, DataTableFacetedFilter, DataTablePagination, DataTableRowActions, DataTableScroller, useDataTableHighlight } from "../../../ui/data-table/data-table.jsx"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "../../../ui/dropdown-menu/dropdown-menu.jsx"
import { Field, FieldLabel } from "../../../ui/field/field.jsx"
import { FieldList } from "../../../ui/field-list/field-list.jsx"
import { Input } from "../../../ui/input/input.jsx"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "../../../ui/resizable/resizable.jsx"
import { RichText } from "../../../ui/rich-text/rich-text.jsx"
import { Slider } from "../../../ui/slider/slider.jsx"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../../ui/table/table.jsx"
import { Timeline } from "../../../ui/timeline/timeline.jsx"
import { TopologyChart } from "../../../ui/topology-chart/topology-chart.jsx"
import { TourCallout } from "../../../ui/tour-callout/tour-callout.jsx"
import { Wizard, WizardPanel } from "../../../ui/wizard/wizard.jsx"
import { ChevronRightIcon, ColumnsIcon, RowsExpandIcon } from "../../showcase/icons.jsx"

import "../../../ui/alert-dialog/alert-dialog.css"
import "../../../ui/attachment/attachment.css"
import "../../../ui/attachment-input/attachment-input.css"
import "../../../ui/badge/badge.css"
import "../../../ui/bubble/bubble.css"
import "../../../ui/button/button.css"
import "../../../ui/chart/chart.css"
import "../../../ui/checkbox/checkbox.css"
import "../../../ui/combobox/combobox.css"
import "../../../ui/command/command.css"
import "../../../ui/composer/composer.css"
import "../../../ui/context-menu/context-menu.css"
import "../../../ui/confirm/confirm.css"
import "../../../ui/data-table/data-table.css"
import "../../../ui/dialog/dialog.css"
import "../../../ui/dropdown-menu/dropdown-menu.css"
import "../../../ui/field/field.css"
import "../../../ui/field-list/field-list.css"
import "../../../ui/hover-card/hover-card.css"
import "../../../ui/input/input.css"
import "../../../ui/input-group/input-group.css"
import "../../../ui/kbd/kbd.css"
import "../../../ui/label/label.css"
import "../../../ui/native-select/native-select.css"
import "../../../ui/popover/popover.css"
import "../../../ui/resizable/resizable.css"
import "../../../ui/rich-text/rich-text.css"
import "../../../ui/scroll-area/scroll-area.css"
import "../../../ui/separator/separator.css"
import "../../../ui/shortcuts/shortcuts.css"
import "../../../ui/slider/slider.css"
import "../../../ui/spinner/spinner.css"
import "../../../ui/status-dot/status-dot.css"
import "../../../ui/stepper/stepper.css"
import "../../../ui/table/table.css"
import "../../../ui/timeline/timeline.css"
import "../../../ui/toggle/toggle.css"
import "../../../ui/toggle-group/toggle-group.css"
import "../../../ui/topology-chart/topology-chart.css"
import "../../../ui/tour-callout/tour-callout.css"
import "../../../ui/wizard/wizard.css"

const SERVICES = [
  { service: "api", region: "us-east", status: "Healthy", p95: 82, version: "4.12.0", instances: 6, owner: "Platform" },
  { service: "web", region: "us-east", status: "Healthy", p95: 121, version: "2.8.3", instances: 8, owner: "Frontend" },
  { service: "worker", region: "eu-west", status: "Degraded", p95: 310, version: "1.19.2", instances: 4, owner: "Platform" },
  { service: "search", region: "us-west", status: "Healthy", p95: 96, version: "3.4.1", instances: 3, owner: "Discovery" },
  { service: "billing", region: "eu-west", status: "Degraded", p95: 244, version: "5.0.0", instances: 2, owner: "Payments" },
  { service: "auth", region: "us-east", status: "Healthy", p95: 64, version: "6.2.7", instances: 5, owner: "Identity" },
  { service: "ledger", region: "ap-south", status: "Healthy", p95: 140, version: "2.1.0", instances: 3, owner: "Payments" },
  { service: "notify", region: "us-west", status: "Down", p95: 0, version: "0.9.4", instances: 0, owner: "Messaging" },
  { service: "media", region: "ap-south", status: "Healthy", p95: 188, version: "1.7.5", instances: 4, owner: "Frontend" },
  { service: "gateway", region: "eu-west", status: "Healthy", p95: 41, version: "8.0.2", instances: 10, owner: "Platform" },
  { service: "reports", region: "us-east", status: "Degraded", p95: 402, version: "3.3.0", instances: 2, owner: "Insights" },
  { service: "queue", region: "us-west", status: "Healthy", p95: 23, version: "2.6.1", instances: 6, owner: "Platform" },
]
const STATUS_BADGE = { Healthy: "success", Degraded: "warning", Down: "destructive-soft" }
const sortable = (title) => ({ column }) => <DataTableColumnHeader column={column} title={title} />

function serviceColumns({ open, toggleOpen, actions }) {
  return [
    {
      id: "expand",
      header: () => <span className="sr-only">Details</span>,
      size: 40,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <button
          type="button"
          className="data-table-group-toggle pg-sb-dt-expand"
          aria-expanded={open.has(row.id)}
          aria-label={`Details for ${row.original.service}`}
          onClick={() => toggleOpen(row.id)}
        >
          <ChevronRightIcon />
        </button>
      ),
    },
    { accessorKey: "service", header: sortable("Service"), size: 140, enableHiding: false },
    { accessorKey: "region", header: "Region", size: 100 },
    {
      accessorKey: "status",
      header: "Status",
      size: 110,
      cell: ({ row }) => <Badge variant={STATUS_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    { accessorKey: "p95", header: sortable("p95 ms"), size: 110 },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      size: 56,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <DataTableRowActions label={`Actions for ${row.original.service}`}>
          <ServiceActions items={actions(row)} />
        </DataTableRowActions>
      ),
    },
  ]
}

function ServiceActions({ items }) {
  return items.map((item) => (
    <DropdownMenuItem key={item.label} variant={item.variant} onSelect={item.onSelect}>
      {item.label}
    </DropdownMenuItem>
  ))
}

function DataTableDemo() {
  const [data, setData] = useState(SERVICES)
  const [open, setOpen] = useState(() => new Set())
  const [contextId, setContextId] = useState(null)
  const tableRef = useRef(null)
  const bodyRef = useMemo(() => ({ get current() { return tableRef.current?.tBodies[0] ?? null } }), [])

  const toggleOpen = useCallback((id) => setOpen((prev) => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  }), [])
  const actions = useCallback((row) => [
    { label: open.has(row.id) ? "Hide details" : "Show details", onSelect: () => toggleOpen(row.id) },
    {
      label: row.original.status === "Healthy" ? "Mark degraded" : "Mark healthy",
      onSelect: () => setData((rows) => rows.map((s) => s.service === row.id ? { ...s, status: s.status === "Healthy" ? "Degraded" : "Healthy" } : s)),
    },
    { label: "Remove", variant: "destructive", onSelect: () => setData((rows) => rows.filter((s) => s.service !== row.id)) },
  ], [open, toggleOpen])
  const columns = useMemo(() => serviceColumns({ open, toggleOpen, actions }), [open, toggleOpen, actions])
  const table = useDataTable({ data, columns, initialPageSize: 5, getRowId: (s) => s.service })
  const query = table.getState().globalFilter
  useDataTableHighlight(bodyRef, query)

  const rows = table.getRowModel().rows
  const visible = table.getAllColumns().filter((c) => c.getIsVisible())
  const allOpen = rows.length > 0 && rows.every((r) => open.has(r.id))
  const sizeVars = Object.fromEntries(visible.map((c) => [`--dt-size-${c.id}`, `${c.getSize()}px`]))
  const width = visible.reduce((sum, c) => sum + c.getSize(), 0)
  const contextRow = rows.find((r) => r.id === contextId)
  const pickRow = (e) => {
    const id = e.target.closest("tr[data-id]")?.dataset.id
    if (id) setContextId(id)
    else e.preventDefault()
  }

  return (
    <div className="pg-sb-fill pg-sb-dt">
      <div className="data-table-toolbar">
        <div className="data-table-toolbar-filters">
          <Input
            className="data-table-filter"
            placeholder="Search services..."
            aria-label="Search services"
            value={query}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
          />
          <DataTableFacetedFilter column={table.getColumn("status")} title="Status" />
        </div>
        <div className="data-table-toolbar-actions pg-sb-dt-tools">
          <DropdownMenu>
            <DropdownMenuTrigger as={Button} variant="outline" size="sm">
              <ColumnsIcon />
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Show</DropdownMenuLabel>
              {table.getAllColumns().filter((c) => c.getCanHide()).map((c) => (
                <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(on) => c.toggleVisibility(!!on)}>
                  {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={allOpen}
            onClick={() => setOpen(allOpen ? new Set() : new Set([...open, ...rows.map((r) => r.id)]))}
          >
            <RowsExpandIcon />
            {allOpen ? "Collapse" : "Expand"}
          </Button>
        </div>
      </div>
      <ContextMenu>
        <DataTableScroller>
          <Table ref={tableRef} className="data-table-sized" style={{ ...sizeVars, inlineSize: width, minInlineSize: "100%" }}>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => {
                    const sorted = header.column.getSortIndex() === 0 && header.column.getIsSorted()
                    return (
                      <TableHead
                        key={header.id}
                        style={{ inlineSize: `var(--dt-size-${header.id})` }}
                        aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getCanResize() && (
                          <DataTableColumnResizer column={header.column} aria-label={`Resize ${header.id}`} />
                        )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <ContextMenuTrigger as={TableBody} onContextMenu={pickRow} onPointerDown={(e) => e.pointerType !== "mouse" && pickRow(e)}>
              {rows.map((row) => (
                <Fragment key={row.id}>
                  <TableRow data-id={row.id} data-state={open.has(row.id) ? "open" : undefined}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                  {open.has(row.id) && (
                    <TableRow className="pg-sb-dt-detail" data-id={row.id}>
                      <TableCell colSpan={visible.length}>
                        <dl>
                          <div><dt>Version</dt><dd>{row.original.version}</dd></div>
                          <div><dt>Instances</dt><dd>{row.original.instances}</dd></div>
                          <div><dt>Owner</dt><dd>{row.original.owner}</dd></div>
                        </dl>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={visible.length}>No results.</TableCell>
                </TableRow>
              )}
            </ContextMenuTrigger>
          </Table>
        </DataTableScroller>
        <ContextMenuContent>
          {contextRow && (
            <>
              <ContextMenuLabel>{contextRow.original.service}</ContextMenuLabel>
              <ContextMenuSeparator />
              <ServiceActions items={actions(contextRow)} />
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
      <DataTablePagination table={table} pageSizeOptions={[5, 10]}>
        Right-click a row for its actions.
      </DataTablePagination>
    </div>
  )
}

function ComposerDemo() {
  const [sent, setSent] = useState(null)
  return (
    <div className="pg-sb-col">
      <Composer
        label="Reply"
        placeholder="Write a reply, then send it"
        minLines={3}
        maxLength={280}
        draftKey="home:reply"
        onSend={(message) => {
          setSent(message)
          return true
        }}
      />
      {sent && (
        <Bubble align="end">
          <BubbleContent><RichText text={sent.body} format={sent.format} /></BubbleContent>
        </Bubble>
      )}
    </div>
  )
}

const NETWORK = {
  lanes: [
    { id: "outside", title: "Outside", nodes: [
      { id: "internet", title: "Internet", lines: ["anyone, anywhere"] },
      { id: "office", title: "Office VPN", lines: ["not connected"], tone: "destructive" },
    ] },
    { id: "edge", title: "Edge", nodes: [
      { id: "gateway", title: "Gateway", tone: "primary", ports: [
        { id: "ip-9", label: "192.0.2.9", detail: "NAT" },
        { id: "ip-17", label: "192.0.2.17", detail: "1 rule" },
      ] },
    ] },
    { id: "inside", title: "Inside", nodes: [
      { id: "default", title: "default", tags: ["Routed", "DHCP"], chips: [
        { id: "web-1", label: "web-1", detail: ".14", tone: "info" },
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
}

function TopologyDemo() {
  return <TopologyChart className="pg-sb-fill" label="How traffic reaches the network" graph={NETWORK} />
}

const WIZARD_STEPS = [
  { id: "name", label: "Name" },
  { id: "size", label: "Size" },
  { id: "review", label: "Review" },
]

function WizardDemo() {
  const [name, setName] = useState("web-1")
  const [cpus, setCpus] = useState("2")
  const [said, setSaid] = useState("")
  const named = name.trim() !== ""
  return (
    <div className="pg-sb-col">
      <Wizard
        steps={WIZARD_STEPS}
        canPass={(id) => id !== "name" || named}
        reasonOf={(id) => (id === "name" && !named ? "Name the server first." : null)}
        onSubmit={() => setSaid(`Created ${name.trim()}.`)}
        onCancel={() => setSaid("Canceled.")}
        submitLabel="Create"
      >
        <WizardPanel step="name" keepMounted>
          <Field>
            <FieldLabel htmlFor="pg-sb-wizard-name">Name</FieldLabel>
            <Input id="pg-sb-wizard-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="web-1" />
          </Field>
        </WizardPanel>
        <WizardPanel step="size" keepMounted>
          <Field>
            <FieldLabel htmlFor="pg-sb-wizard-cpus">vCPUs</FieldLabel>
            <Input id="pg-sb-wizard-cpus" type="number" min="1" value={cpus} onChange={(event) => setCpus(event.target.value)} />
          </Field>
        </WizardPanel>
        <WizardPanel step="review">
          <p className="pg-hd-caption">{named ? name.trim() : "An unnamed server"} with {cpus} vCPUs.</p>
        </WizardPanel>
      </Wizard>
      <p className="pg-hd-caption" aria-live="polite">{said}</p>
    </div>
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

const DEPLOY = [
  { key: "build", title: "Build the image", detail: "142 MB, layers cached", state: "done", at: "2026-12-03T09:12:00" },
  { key: "push", title: "Push to the registry", state: "done", at: "2026-12-03T09:14:00" },
  { key: "roll", title: "Roll out to eu-west", detail: "3 of 8 instances replaced", state: "running", at: "2026-12-03T09:15:00" },
  { key: "verify", title: "Run health checks", state: "waiting" },
]

function TimelineDemo() {
  return <Timeline aria-label="Deploy" items={DEPLOY} />
}

const TOUR = [
  ["New", "Create a project", "Start here: a project holds your boards and their members."],
  ["Filter", "Narrow the list", "Filters keep their place in the address bar, so a filtered view can be shared."],
  ["Export", "Take it with you", "Export writes the current view, filters included, as CSV."],
]

function TourDemo() {
  const anchors = [useRef(null), useRef(null), useRef(null)]
  const [step, setStep] = useState(1)
  return (
    <div className="pg-sb-tour">
      <Button onClick={() => setStep(1)} disabled={step > 0}>Start tour</Button>
      <div className="pg-sb-row">
        {TOUR.map(([label], i) => <Button key={label} ref={anchors[i]} variant="outline">{label}</Button>)}
      </div>
      {step > 0 && (
        <TourCallout
          key={step}
          anchorRef={anchors[step - 1]}
          step={step}
          of={TOUR.length}
          title={TOUR[step - 1][1]}
          onNext={() => setStep((s) => (s < TOUR.length ? s + 1 : 0))}
          onSkip={() => setStep(0)}
        >
          {TOUR[step - 1][2]}
        </TourCallout>
      )}
    </div>
  )
}

const REGIONS = [["us-east", "US East"], ["us-west", "US West"], ["eu-west", "EU West"], ["eu-central", "EU Central"], ["ap-south", "Asia Pacific South"]]

function ComboboxDemo() {
  return (
    <Combobox multiple defaultValue={["us-east", "eu-west"]} showClear>
      <ComboboxInput placeholder="Add a region" aria-label="Regions" />
      <ComboboxContent>
        <ComboboxEmpty>No region found.</ComboboxEmpty>
        <ComboboxList>
          {REGIONS.map(([value, label]) => <ComboboxItem key={value} value={value}>{label}</ComboboxItem>)}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

function FieldListDemo() {
  const [items, setItems] = useState([{ key: "a", value: "1.1.1.1" }, { key: "b", value: "9.9.9.9" }])
  const added = useRef(0)
  return (
    <FieldList
      className="pg-sb-col"
      label="DNS server"
      items={items}
      max={4}
      onAdd={() => setItems((held) => [...held, { key: `added-${added.current++}`, value: "" }])}
      onRemove={(gone) => setItems((held) => held.filter((item) => item.key !== gone.key))}
      renderItem={(item, index) => <Input aria-label={`DNS server ${index + 1}`} defaultValue={item.value} placeholder="192.0.2.1" />}
    />
  )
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
  { slug: "data-table", tag: "<DataTable />", title: "Data Table", blurb: "Search, filter, sort, resize and page. Expand a row or right-click it for actions.", Demo: DataTableDemo },
  { slug: "composer", tag: "<Composer />", title: "Composer", blurb: "A message editor with formatting, a length limit and drafts.", Demo: ComposerDemo },
  { slug: "topology-chart", tag: "<TopologyChart />", title: "Topology Chart", blurb: "Nodes in lanes with routed edges, laid out to the width it is given.", Demo: TopologyDemo },
  { slug: "wizard", tag: "<Wizard />", title: "Wizard", blurb: "A multi-step form that holds you at a step until it passes.", Demo: WizardDemo },
  { slug: "chart-candlestick", tag: "<CandlestickChart />", title: "Candlestick", blurb: "Open, high, low and close per session, with an optional volume lane.", Demo: CandleDemo },
  { slug: "resizable", tag: "<Resizable />", title: "Resizable", blurb: "Nested split panes. Drag a divider or use the arrow keys.", Demo: ResizableDemo },
  { slug: "timeline", tag: "<Timeline />", title: "Timeline", blurb: "Ordered steps, each with a state mark, a detail and a time.", Demo: TimelineDemo },
  { slug: "tour-callout", tag: "<TourCallout />", title: "Tour Callout", blurb: "A product tour step pinned to the control it explains.", Demo: TourDemo },
  { slug: "combobox", tag: "<Combobox />", title: "Combobox", blurb: "A select you can type into. Pick one value or several, shown as chips.", Demo: ComboboxDemo },
  { slug: "field-list", tag: "<FieldList />", title: "Field List", blurb: "Repeated rows the user grows with Add and shrinks with Remove.", Demo: FieldListDemo },
  { slug: "slider", tag: "<Slider />", title: "Slider", blurb: "One thumb or a range, with touch and keyboard steps.", Demo: RangeDemo },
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

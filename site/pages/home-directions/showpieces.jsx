import { useEffect, useId, useMemo, useState } from "react"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../../ui/table/table.jsx"
import { Checkbox } from "../../../ui/checkbox/checkbox.jsx"
import { Input } from "../../../ui/input/input.jsx"
import { Badge } from "../../../ui/badge/badge.jsx"
import { StatusDot } from "../../../ui/status-dot/status-dot.jsx"
import { useDataTable, flexRender } from "../../../lib/use-data-table.js"
import {
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTablePagination,
} from "../../../ui/data-table/data-table.jsx"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  AreaChart,
  Area,
  XAxis,
  CartesianGrid,
  CalendarHeatmap,
  HeatmapLegend,
} from "../../../ui/chart/chart.jsx"
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from "../../../ui/command/command.jsx"
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxList,
  ComboboxItem,
} from "../../../ui/combobox/combobox.jsx"
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuShortcut,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
  ContextMenuLabel,
} from "../../../ui/context-menu/context-menu.jsx"
import { LiveValue } from "../../../ui/live-value/live-value.jsx"
import { Sparkline } from "../../../ui/sparkline/sparkline.jsx"
import { Meter } from "../../../ui/meter/meter.jsx"
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "../../../ui/input-otp/input-otp.jsx"
import { Kbd } from "../../../ui/kbd/kbd.jsx"
import { CodeBlock } from "../../code-example.jsx"
import { categories } from "../../registry.js"

import "../../../ui/table/table.css"
import "../../../ui/checkbox/checkbox.css"
import "../../../ui/input/input.css"
import "../../../ui/badge/badge.css"
import "../../../ui/button/button.css"
import "../../../ui/status-dot/status-dot.css"
import "../../../ui/popover/popover.css"
import "../../../ui/separator/separator.css"
import "../../../ui/data-table/data-table.css"
import "../../../ui/chart/chart.css"
import "../../../ui/command/command.css"
import "../../../ui/combobox/combobox.css"
import "../../../ui/dropdown-menu/dropdown-menu.css"
import "../../../ui/live-value/live-value.css"
import "../../../ui/sparkline/sparkline.css"
import "../../../ui/meter/meter.css"
import "../../../ui/input-otp/input-otp.css"
import "../../../ui/kbd/kbd.css"
import "../../code-example.css"

/* ── Get started ─────────────────────────────────────────────────── */

export const INSTALL_STEPS = [
  { label: "Add the CLI", code: "npm i -D github:parkrw/vanillin" },
  { label: "Set up your project", code: "npx van init" },
  { label: "Copy in what you need", code: "npx van add data-table chart command" },
]

export function InstallSteps({ numbered = true }) {
  return (
    <ol className="pg-hd-steps" data-numbered={numbered ? "true" : undefined}>
      {INSTALL_STEPS.map((s, i) => (
        <li key={s.code} className="pg-hd-step">
          <span className="pg-hd-step-label">
            {numbered && <span className="pg-hd-step-num">{i + 1}</span>}
            {s.label}
          </span>
          <CodeBlock code={s.code} language="bash" />
        </li>
      ))}
    </ol>
  )
}

const ALL_COMPONENTS = categories.flatMap((c) =>
  Object.entries(c.entries).map(([slug, { title }]) => ({ slug, title }))
)

export const COMPONENT_COUNT = ALL_COMPONENTS.length

/* Pick components, get the one command that copies them in. */
export function AddCommandBuilder({ value, onValueChange }) {
  const [own, setOwn] = useState(["data-table", "chart", "command"])
  const picked = value ?? own
  const setPicked = onValueChange ?? setOwn
  const cmd = `npx van add ${picked.length ? picked.join(" ") : "<component>"}`
  return (
    <div className="pg-hd-builder">
      <Combobox multiple value={picked} onValueChange={setPicked} showClear>
        <ComboboxInput placeholder="Pick components…" aria-label="Components to add" />
        <ComboboxContent>
          <ComboboxEmpty>No component by that name.</ComboboxEmpty>
          <ComboboxList>
            {ALL_COMPONENTS.map((c) => (
              <ComboboxItem key={c.slug} value={c.slug}>{c.title}</ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <CodeBlock code={cmd} language="bash" />
    </div>
  )
}

/* ── Data table ──────────────────────────────────────────────────── */

const invoices = [
  { id: "INV-1042", customer: "Northwind", email: "ap@northwind.io", amount: 4200, status: "paid", plan: "Scale" },
  { id: "INV-1041", customer: "Globex", email: "billing@globex.com", amount: 1250, status: "pending", plan: "Team" },
  { id: "INV-1040", customer: "Initech", email: "finance@initech.co", amount: 890, status: "overdue", plan: "Team" },
  { id: "INV-1039", customer: "Umbrella", email: "ops@umbrella.dev", amount: 12800, status: "paid", plan: "Enterprise" },
  { id: "INV-1038", customer: "Hooli", email: "pay@hooli.xyz", amount: 3100, status: "paid", plan: "Scale" },
  { id: "INV-1037", customer: "Vandelay", email: "art@vandelay.biz", amount: 640, status: "draft", plan: "Starter" },
  { id: "INV-1036", customer: "Stark Labs", email: "ar@starklabs.io", amount: 9400, status: "pending", plan: "Enterprise" },
  { id: "INV-1035", customer: "Wayne Co", email: "ledger@wayne.co", amount: 2750, status: "paid", plan: "Scale" },
  { id: "INV-1034", customer: "Soylent", email: "money@soylent.food", amount: 410, status: "overdue", plan: "Starter" },
  { id: "INV-1033", customer: "Tyrell", email: "acct@tyrell.ai", amount: 7300, status: "paid", plan: "Enterprise" },
  { id: "INV-1032", customer: "Cyberdyne", email: "ap@cyberdyne.sys", amount: 1980, status: "pending", plan: "Team" },
  { id: "INV-1031", customer: "Aperture", email: "cake@aperture.sci", amount: 560, status: "draft", plan: "Starter" },
]

const STATUS = {
  paid: { label: "Paid", badge: "success", dot: "success" },
  pending: { label: "Pending", badge: "warning", dot: "warning" },
  overdue: { label: "Overdue", badge: "destructive-soft", dot: "error" },
  draft: { label: "Draft", badge: "secondary", dot: "neutral" },
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })

const invoiceColumns = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
        aria-label="Select all invoices"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(v) => row.toggleSelected(!!v)}
        aria-label={`Select ${row.original.id}`}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "customer",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
    cell: ({ row }) => (
      <div className="pg-hd-cell-customer">
        <span>{row.original.customer}</span>
        <span className="pg-hd-muted">{row.original.email}</span>
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const s = STATUS[row.getValue("status")]
      return <Badge variant={s.badge}><StatusDot status={s.dot} /> {s.label}</Badge>
    },
  },
  { accessorKey: "plan", header: "Plan" },
  {
    accessorKey: "amount",
    header: ({ column }) => (
      <div className="pg-hd-end"><DataTableColumnHeader column={column} title="Amount" /></div>
    ),
    cell: ({ row }) => <div className="pg-hd-end pg-hd-num">{usd.format(row.getValue("amount"))}</div>,
  },
]

export function InvoicesTable({ pageSize = 5, compact = false }) {
  const table = useDataTable({ data: invoices, columns: invoiceColumns, initialPageSize: pageSize })
  const selected = table.getFilteredSelectedRowModel().rows.length
  const rows = table.getRowModel().rows
  return (
    <div className="pg-hd-table" data-compact={compact ? "true" : undefined}>
      <div className="data-table-toolbar">
        <div className="data-table-toolbar-filters">
          <Input
            className="data-table-filter"
            placeholder="Search invoices…"
            aria-label="Search invoices"
            value={table.getState().globalFilter}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
          />
          <DataTableFacetedFilter
            column={table.getColumn("status")}
            title="Status"
            options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))}
          />
        </div>
        {selected > 0 && <span className="pg-hd-muted">{selected} selected</span>}
      </div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((h) => (
                <TableHead key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length ? rows.map((row) => (
            <TableRow key={row.id} data-selected={row.getIsSelected() ? "true" : undefined}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
              ))}
            </TableRow>
          )) : (
            <TableRow>
              <TableCell colSpan={invoiceColumns.length} className="pg-hd-empty">No invoices match.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <DataTablePagination table={table} pageSizeOptions={[]} />
    </div>
  )
}

/* ── Chart ───────────────────────────────────────────────────────── */

const revenue = [
  { month: "Jan", subscriptions: 18600, services: 8000 },
  { month: "Feb", subscriptions: 30500, services: 12000 },
  { month: "Mar", subscriptions: 23700, services: 15000 },
  { month: "Apr", subscriptions: 27300, services: 19000 },
  { month: "May", subscriptions: 34900, services: 13000 },
  { month: "Jun", subscriptions: 41400, services: 17000 },
  { month: "Jul", subscriptions: 38200, services: 21000 },
  { month: "Aug", subscriptions: 46800, services: 24000 },
]

const revenueConfig = {
  subscriptions: { label: "Subscriptions", color: "var(--pg-hd-a1)" },
  services: { label: "Services", color: "var(--pg-hd-a2)" },
}

const kusd = (v) => `$${Math.round(v / 1000)}k`

export function RevenueChart({ height = 240 }) {
  const id = useId().replace(/[^\w-]/g, "")
  return (
    <ChartContainer config={revenueConfig} style={{ aspectRatio: "auto", height }}>
      <AreaChart data={revenue} margin={{ left: 8, right: 8, top: 8 }}>
        <defs>
          {Object.keys(revenueConfig).map((k) => (
            <linearGradient key={k} id={`${k}-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={`var(--color-${k})`} stopOpacity={0.6} />
              <stop offset="95%" stopColor={`var(--color-${k})`} stopOpacity={0.05} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
        <Area dataKey="services" type="natural" fill={`url(#services-${id})`} stroke="var(--color-services)" stackId="a" />
        <Area dataKey="subscriptions" type="natural" fill={`url(#subscriptions-${id})`} stroke="var(--color-subscriptions)" stackId="a" />
      </AreaChart>
    </ChartContainer>
  )
}

export const REVENUE_TOTAL = kusd(revenue.reduce((n, r) => n + r.subscriptions + r.services, 0))

const commits = Array.from({ length: 365 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  count: Math.max(0, Math.round(4 + Math.sin(i / 6) * 3 + Math.sin(i / 17) * 3 + ((i * 37) % 7) - 3)),
}))

const heatConfig = {
  count: { label: "Commits" },
  low: { color: "color-mix(in oklab, var(--pg-hd-a1) 10%, var(--background))" },
  high: { color: "var(--pg-hd-a1)" },
}

export function ActivityHeatmap() {
  return (
    <ChartContainer config={heatConfig} style={{ aspectRatio: "4.5 / 1" }}>
      <CalendarHeatmap data={commits} year={2026} dateKey="date" valueKey="count" locale="en-US" accessibilityLayer aria-label="Commits in 2026">
        <ChartTooltip content={<ChartTooltipContent />} />
        <HeatmapLegend />
      </CalendarHeatmap>
    </ChartContainer>
  )
}

/* ── Command ─────────────────────────────────────────────────────── */

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
const ICONS = {
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  user: "M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  rocket: "M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1zM12 15l-3-3a22 22 0 0 1 2-4A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2z",
  chart: "M3 3v18h18M7 16l4-4 4 4 5-6",
}

export function CommandShowcase({ onRun }) {
  const [last, setLast] = useState(null)
  const run = (label) => {
    setLast(label)
    onRun?.(label)
  }
  const items = [
    { group: "Jump to", value: "invoices", label: "Invoices", icon: "file", kbd: "G I" },
    { group: "Jump to", value: "analytics", label: "Analytics", icon: "chart", kbd: "G A" },
    { group: "Jump to", value: "customers", label: "Customers", icon: "user", kbd: "G C" },
    { group: "Actions", value: "deploy", label: "Deploy to production", icon: "rocket", kbd: "⌘ D" },
    { group: "Actions", value: "theme", label: "Toggle dark mode", icon: "moon", kbd: "⌘ J" },
    { group: "Actions", value: "settings", label: "Open settings", icon: "gear", kbd: "⌘ ," },
  ]
  const groups = [...new Set(items.map((i) => i.group))]
  return (
    <div className="pg-hd-command">
      <Command className="command--bordered" label="Command menu">
        <CommandInput placeholder="Type a command or search…" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {groups.map((g, gi) => (
            <div key={g} style={{ display: "contents" }}>
              {gi > 0 && <CommandSeparator />}
              <CommandGroup heading={g}>
                {items.filter((i) => i.group === g).map((i) => (
                  <CommandItem key={i.value} value={i.value} keywords={[i.label]} onSelect={() => run(i.label)}>
                    <Icon d={ICONS[i.icon]} />
                    {i.label}
                    <CommandShortcut>{i.kbd}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            </div>
          ))}
        </CommandList>
      </Command>
      <p className="pg-hd-caption" aria-live="polite">
        {last ? <>Ran <strong>{last}</strong></> : <>Type to filter · <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move · <Kbd>↵</Kbd> to run</>}
      </p>
    </div>
  )
}

/* ── Combobox ────────────────────────────────────────────────────── */

const REGIONS = [
  { value: "iad", label: "US East · Virginia" },
  { value: "pdx", label: "US West · Oregon" },
  { value: "yul", label: "Canada · Montréal" },
  { value: "gru", label: "Brazil · São Paulo" },
  { value: "dub", label: "Europe · Dublin" },
  { value: "fra", label: "Europe · Frankfurt" },
  { value: "nrt", label: "Asia · Tokyo" },
  { value: "sin", label: "Asia · Singapore" },
  { value: "syd", label: "Oceania · Sydney" },
]

export function RegionPicker({ multiple = true }) {
  const [value, setValue] = useState(multiple ? ["iad", "fra"] : "iad")
  return (
    <div className="pg-hd-combobox">
      <label className="pg-hd-field-label" htmlFor="pg-hd-region">Deploy regions</label>
      <Combobox multiple={multiple} value={value} onValueChange={setValue} showClear={multiple}>
        <ComboboxInput id="pg-hd-region" placeholder="Search regions…" />
        <ComboboxContent>
          <ComboboxEmpty>No region found.</ComboboxEmpty>
          <ComboboxList>
            {REGIONS.map((r) => <ComboboxItem key={r.value} value={r.value}>{r.label}</ComboboxItem>)}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

/* ── Live values ─────────────────────────────────────────────────── */

const wander = (base, spread, phase) => (t) =>
  Math.round(base + (Math.sin((t + phase) / 2) * 0.6 + Math.sin((t + phase) / 5) * 0.4 + Math.sin((t + phase) * 1.7) * 0.15) * spread)

const METRICS = [
  { key: "rps", label: "Requests / s", gen: wander(1840, 220, 0), fmt: (v) => v.toLocaleString("en-US") },
  { key: "p95", label: "p95 latency", gen: wander(128, 18, 3), fmt: (v) => `${v} ms` },
  { key: "cpu", label: "CPU", gen: wander(58, 14, 7), fmt: (v) => `${v}%`, max: 100 },
]

function useTicks(ms = 2000) {
  const [t, setT] = useState(24)
  useEffect(() => {
    const id = setInterval(() => setT((n) => n + 1), ms)
    return () => clearInterval(id)
  }, [ms])
  return t
}

export function LiveMetrics({ layout = "row" }) {
  const t = useTicks()
  return (
    <div className="pg-hd-metrics" data-layout={layout}>
      {METRICS.map((m, i) => {
        const series = Array.from({ length: 24 }, (_, k) => m.gen(t - 23 + k))
        return (
          <div key={m.key} className="pg-hd-metric">
            <span className="pg-hd-metric-label">{m.label}</span>
            <span className="pg-hd-metric-value">
              <LiveValue value={series.at(-1)} format={m.fmt} />
            </span>
            <span className="pg-hd-metric-spark" data-tone={i === 1 ? "a2" : "a1"}>
              <Sparkline points={series} width={120} height={32} type="monotone" max={m.max} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Context menu ────────────────────────────────────────────────── */

const FILES = [
  { name: "Q3 roadmap.pdf", meta: "2.4 MB · 3d ago", tone: "a1" },
  { name: "Brand kit.fig", meta: "18 MB · 1w ago", tone: "a2" },
  { name: "invoices.csv", meta: "84 KB · today", tone: "a1" },
  { name: "Launch notes.md", meta: "6 KB · 2h ago", tone: "a2" },
]

export function FileContextMenu() {
  const [log, setLog] = useState(null)
  return (
    <div className="pg-hd-files">
      <div className="pg-hd-files-grid">
        {FILES.map((f) => (
          <ContextMenu key={f.name}>
            <ContextMenuTrigger as="div" className="pg-hd-file" tabIndex={0} data-tone={f.tone}>
              <Icon d={ICONS.file} />
              <span className="pg-hd-file-name">{f.name}</span>
              <span className="pg-hd-muted">{f.meta}</span>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuLabel>{f.name}</ContextMenuLabel>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => setLog(`Opened ${f.name}`)}>Open<ContextMenuShortcut>↵</ContextMenuShortcut></ContextMenuItem>
              <ContextMenuItem onSelect={() => setLog(`Renamed ${f.name}`)}>Rename<ContextMenuShortcut>F2</ContextMenuShortcut></ContextMenuItem>
              <ContextMenuSub>
                <ContextMenuSubTrigger>Share</ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  <ContextMenuItem onSelect={() => setLog(`Copied link to ${f.name}`)}>Copy link</ContextMenuItem>
                  <ContextMenuItem onSelect={() => setLog(`Emailed ${f.name}`)}>Email…</ContextMenuItem>
                </ContextMenuSubContent>
              </ContextMenuSub>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => setLog(`Deleted ${f.name}`)}>Delete<ContextMenuShortcut>⌫</ContextMenuShortcut></ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        ))}
      </div>
      <p className="pg-hd-caption" aria-live="polite">{log ?? "Right-click a file, or long-press on touch."}</p>
    </div>
  )
}

/* ── Smaller pieces ──────────────────────────────────────────────── */

export function StorageMeters() {
  const pools = [
    { label: "Database", used: 18, size: 50, unit: "GB" },
    { label: "Object storage", used: 412, size: 500, unit: "GB" },
    { label: "Build minutes", used: 2860, size: 3000, unit: "min" },
  ]
  return (
    <div className="pg-hd-meters">
      {pools.map((p) => {
        const id = `pg-hd-meter-${p.label.replace(/\W/g, "")}`
        return (
          <div key={p.label} className="pg-hd-meter">
            <div className="pg-hd-meter-head">
              <span id={id}>{p.label}</span>
              <span className="pg-hd-muted pg-hd-num">{p.used.toLocaleString("en-US")} / {p.size.toLocaleString("en-US")} {p.unit}</span>
            </div>
            <Meter value={p.used} max={p.size} low={p.size * 0.7} high={p.size * 0.9} optimum={0} aria-labelledby={id} aria-valuetext={`${p.used} of ${p.size} ${p.unit}`} />
          </div>
        )
      })}
    </div>
  )
}

export function VerifyCode() {
  const [v, setV] = useState("")
  const done = v.length === 6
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
      <p className="pg-hd-caption" aria-live="polite">{done ? "Verified ✓" : "Paste or type any 6 digits."}</p>
    </div>
  )
}

export function useFeatured() {
  return useMemo(() => [
    { slug: "data-table", title: "Data Table", blurb: "Sort, filter, select and page through rows. Faceted filters, pinning, grouping and resizable columns come along." },
    { slug: "chart", title: "Chart", blurb: "Area, bar, line, pie, radar — plus heatmaps, sankey, treemaps and candlesticks. Tooltips and keyboard included." },
    { slug: "command", title: "Command", blurb: "A searchable command menu with groups, shortcuts and arrow-key navigation. Drop it in a dialog for ⌘K." },
    { slug: "combobox", title: "Combobox", blurb: "Type to search, pick one or many. Chips, groups and native form validation." },
    { slug: "live-value", title: "Live Value", blurb: "Numbers that tick on a shared timer and flash which way they moved." },
    { slug: "context-menu", title: "Context Menu", blurb: "Right-click or long-press menus with submenus, shortcuts and checkable items." },
  ], [])
}

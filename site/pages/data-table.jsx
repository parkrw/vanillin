import { Fragment, useState, useEffect, useRef } from "react"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "../../ui/table/table.jsx"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Input } from "../../ui/input/input.jsx"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "../../ui/dropdown-menu/dropdown-menu.jsx"
import { useDataTable, flexRender } from "../../lib/use-data-table.js"
import {
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableColumnResizer,
  DataTableGroupRow,
  DataTableScroller,
  DataTablePagination,
  DataTableRowActions,
  DataTableSearch,
  DataTableToolButton,
  useDataTableHighlight,
  useDataTableRowKeys,
} from "../../ui/data-table/data-table.jsx"
import { Kbd } from "../../ui/kbd/kbd.jsx"
import "../../ui/kbd/kbd.css"
import { DirectionProvider } from "../../lib/direction.jsx"
import { Panel, PanelTools } from "../../ui/panel/panel.jsx"
import "../../ui/panel/panel.css"
import "../../ui/tooltip/tooltip.css"

import "../../ui/table/table.css"
import "../../ui/checkbox/checkbox.css"
import "../../ui/button/button.css"
import "../../ui/input/input.css"
import "../../ui/dropdown-menu/dropdown-menu.css"
import "../../ui/popover/popover.css"
import "../../ui/command/command.css"
import "../../ui/badge/badge.css"
import "../../ui/separator/separator.css"
import "../../ui/data-table/data-table.css"
import { Columns3Icon } from "../showcase/icons.jsx"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

// ── Sample data (a payments table) ───────────────────────────────────

const payments = [
  { id: "728ed52f", amount: 100, status: "pending", method: "card", email: "m@example.com" },
  { id: "489e1d42", amount: 125, status: "processing", method: "card", email: "example@gmail.com" },
  { id: "a1b2c3d4", amount: 250, status: "success", method: "card", email: "john@example.com" },
  { id: "e5f6g7h8", amount: 75, status: "failed", method: "paypal", email: "jane@example.com" },
  { id: "i9j0k1l2", amount: 300, status: "success", method: "paypal", email: "bob@example.com" },
  { id: "m3n4o5p6", amount: 50, status: "pending", method: "card", email: "alice@example.com" },
  { id: "q7r8s9t0", amount: 200, status: "processing", method: "bank", email: "charlie@example.com" },
  { id: "u1v2w3x4", amount: 150, status: "success", method: "card", email: "diana@example.com" },
  { id: "y5z6a7b8", amount: 175, status: "failed", method: "card", email: "eve@example.com" },
  { id: "c9d0e1f2", amount: 225, status: "pending", method: "paypal", email: "frank@example.com" },
  { id: "g3h4i5j6", amount: 350, status: "success", method: "bank", email: "grace@example.com" },
  { id: "k7l8m9n0", amount: 400, status: "processing", method: "bank", email: "heidi@example.com" },
  { id: "o1p2q3r4", amount: 450, status: "success", method: "paypal", email: "ivan@example.com" },
  { id: "s5t6u7v8", amount: 500, status: "failed", method: "paypal", email: "judy@example.com" },
  { id: "w9x0y1z2", amount: 275, status: "pending", method: "paypal", email: "karl@example.com" },
  { id: "a3b4c5d6", amount: 325, status: "success", method: "card", email: "laura@example.com" },
  { id: "e7f8g9h0", amount: 550, status: "processing", method: "card", email: "mike@example.com" },
  { id: "i1j2k3l4", amount: 600, status: "success", method: "bank", email: "nancy@example.com" },
  { id: "m5n6o7p8", amount: 425, status: "pending", method: "card", email: "oscar@example.com" },
  { id: "q9r0s1t2", amount: 375, status: "failed", method: "card", email: "paula@example.com" },
]

const currencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

// ── Focused demo data ────────────────────────────────────────────────

const sampleContacts = [
  { name: "Alice Chen", role: "Engineer", dept: "Platform" },
  { name: "Bob Kim", role: "Designer", dept: "Product" },
  { name: "Carol Diaz", role: "Engineer", dept: "Frontend" },
  { name: "Dan Okafor", role: "PM", dept: "Product" },
  { name: "Eve Singh", role: "Designer", dept: "Platform" },
  { name: "Frank Lee", role: "Engineer", dept: "Frontend" },
  { name: "Grace Wu", role: "PM", dept: "Platform" },
  { name: "Hank Johal", role: "Engineer", dept: "Product" },
]

// ── Column definitions ───────────────────────────────────────────────

const columns = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <span style={{ textTransform: "capitalize" }}>{row.getValue("status")}</span>
    ),
  },
  {
    accessorKey: "email",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
    cell: ({ row }) => <span>{row.getValue("email")}</span>,
  },
  {
    accessorKey: "amount",
    header: ({ column }) => (
      <div style={{ textAlign: "end" }}>
        <DataTableColumnHeader column={column} title="Amount" />
      </div>
    ),
    cell: ({ row }) => (
      <div style={{ textAlign: "end", fontWeight: 500 }}>
        {currencyFmt.format(row.getValue("amount"))}
      </div>
    ),
  },
  {
    id: "actions",
    enableHiding: false,
    enableSorting: false,
    cell: ({ row }) => {
      const payment = row.original
      return (
        <DataTableRowActions label={`Actions for payment ${payment.id}`}>
          <DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() => navigator.clipboard.writeText(payment.id)}
          >
            Copy payment ID
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem>View customer</DropdownMenuItem>
          <DropdownMenuItem>View payment details</DropdownMenuItem>
        </DataTableRowActions>
      )
    },
  },
]

// ── Sized / pinned demo ──────────────────────────────────────────────

const sizedColumns = [
  {
    id: "select",
    size: 40,
    enableResizing: false,
    enablePinning: true,
    enableHiding: false,
    enableSorting: false,
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
  },
  {
    accessorKey: "id",
    header: "ID",
    size: 100,
    enablePinning: true,
    cell: ({ row }) => (
      <code style={{ fontSize: "0.8125rem" }}>{row.getValue("id")}</code>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    size: 120,
    cell: ({ row }) => (
      <span style={{ textTransform: "capitalize" }}>{row.getValue("status")}</span>
    ),
  },
  {
    accessorKey: "email",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
    size: 260,
    minSize: 100,
  },
  {
    accessorKey: "amount",
    header: ({ column }) => (
      <div style={{ textAlign: "end" }}>
        <DataTableColumnHeader column={column} title="Amount" />
      </div>
    ),
    size: 120,
    cell: ({ row }) => (
      <div style={{ textAlign: "end", fontWeight: 500 }}>
        {currencyFmt.format(row.getValue("amount"))}
      </div>
    ),
  },
]

function SizedPinnedDemo() {
  const table = useDataTable({ data: payments, columns: sizedColumns, initialPageSize: 5 })

  // CSS vars for column widths: set on the <table> element
  const sizeVars = {}
  for (const col of table.getAllColumns()) {
    if (col.getIsVisible()) {
      sizeVars[`--dt-size-${col.id}`] = `${col.getSize()}px`
    }
  }

  // Helper: compute pinned-cell props for a column
  function pinProps(column) {
    const pinned = column.getIsPinned()
    if (!pinned) return {}
    const { columnPinning: cp, columnVisibility: cv } = table.getState()
    const result = { className: "data-table-pinned" }

    if (pinned === "left") {
      const ids = (cp.left ?? []).filter((cid) => cv[cid] !== false)
      const i = ids.indexOf(column.id)
      const prev = ids.slice(0, i)
      result.style = {
        insetInlineStart: prev.length
          ? `calc(${prev.map((cid) => `var(--dt-size-${cid})`).join(" + ")})`
          : "0px",
      }
      if (i === ids.length - 1) result["data-pin-edge"] = "left"
    } else {
      const ids = (cp.right ?? []).filter((cid) => cv[cid] !== false)
      const i = ids.indexOf(column.id)
      const after = ids.slice(i + 1)
      result.style = {
        insetInlineEnd: after.length
          ? `calc(${after.map((cid) => `var(--dt-size-${cid})`).join(" + ")})`
          : "0px",
      }
      if (i === 0) result["data-pin-edge"] = "right"
    }
    return result
  }

  return (
    <section className="pg-section" data-pg="dt-sized">
      <h3>Column sizing & pinning</h3>
      <p>
        Drag the column edges to resize. Double-click a handle to reset.
        Use the Columns dropdown to pin columns left or right, then scroll
        the table horizontally to see sticky pinning in action.
      </p>

      {/* Toolbar */}
      <div className="data-table-toolbar">
        <div className="data-table-toolbar-actions">
          <DropdownMenu>
            <DropdownMenuTrigger as={Button} variant="outline" size="sm" data-pg="dt-sized-columns-btn">
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end">
              <DropdownMenuLabel>Visibility</DropdownMenuLabel>
              {table.getAllColumns().filter((c) => c.getCanHide()).map((col) => (
                <DropdownMenuCheckboxItem
                  key={col.id}
                  checked={col.getIsVisible()}
                  onCheckedChange={(val) => col.toggleVisibility(!!val)}
                >
                  {col.id}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Pin</DropdownMenuLabel>
              {table.getAllColumns().filter((c) => c.getCanPin()).map((col) => {
                const pinned = col.getIsPinned()
                return (
                  <DropdownMenuItem
                    key={`pin-${col.id}`}
                    onSelect={() => {
                      if (!pinned) col.pin("left")
                      else if (pinned === "left") col.pin("right")
                      else col.pin(false)
                    }}
                  >
                    {col.id}: {pinned ? `pinned ${pinned}` : "unpinned"}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Table with constrained width to demonstrate horizontal scroll */}
      <DataTableScroller style={{ maxInlineSize: "36rem" }}>
        <Table className="data-table-sized" style={sizeVars}>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => {
                  const pp = pinProps(header.column)
                  const sorted = header.column.getIsSorted()
                  const isPrimary = sorted && header.column.getSortIndex() === 0
                  return (
                    <TableHead
                      key={header.id}
                      className={pp.className}
                      style={{
                        width: `var(--dt-size-${header.id})`,
                        ...pp.style,
                      }}
                      {...(pp["data-pin-edge"] != null ? { "data-pin-edge": pp["data-pin-edge"] } : {})}
                      {...(isPrimary
                        ? { "aria-sort": sorted === "asc" ? "ascending" : "descending" }
                        : {})}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getCanResize() && (
                        <DataTableColumnResizer column={header.column} />
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-selected={row.getIsSelected() ? "true" : undefined}
                >
                  {row.getVisibleCells().map((cell) => {
                    const pp = pinProps(cell.column)
                    return (
                      <TableCell
                        key={cell.id}
                        className={pp.className}
                        style={pp.style}
                        {...(pp["data-pin-edge"] != null ? { "data-pin-edge": pp["data-pin-edge"] } : {})}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={sizedColumns.length}
                  style={{ height: "6rem", textAlign: "center" }}
                >
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </DataTableScroller>
    </section>
  )
}

// ── Grouped demo ─────────────────────────────────────────────────────

const groupedColumns = [
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <span style={{ textTransform: "capitalize" }}>{row.getValue("status")}</span>
    ),
  },
  {
    accessorKey: "method",
    header: "Method",
    cell: ({ row }) => (
      <span style={{ textTransform: "capitalize" }}>{row.getValue("method")}</span>
    ),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row.getValue("email"),
  },
  {
    accessorKey: "amount",
    header: ({ column }) => (
      <div style={{ textAlign: "end" }}>
        <DataTableColumnHeader column={column} title="Amount" />
      </div>
    ),
    cell: ({ row }) => (
      <div style={{ textAlign: "end", fontWeight: 500 }}>
        {currencyFmt.format(row.getValue("amount"))}
      </div>
    ),
  },
]

function GroupedDemo() {
  const table = useDataTable({
    data: payments,
    columns: groupedColumns,
    initialPageSize: 30,
    initialGrouping: ["status"],
  })
  const { grouping } = table.getState()
  const nested = grouping.length > 1
  const visibleColCount = table.getHeaderGroups()[0].headers.length

  return (
    <section className="pg-section" data-pg="dt-grouped">
      <h3>Grouping</h3>
      <p>
        Pass <code>initialGrouping</code> (an array of column ids) or call{" "}
        <code>table.setGrouping([...])</code>. The pipeline becomes{" "}
        <code>filter → group → sort → flatten → paginate</code>: group header
        rows are interleaved with data rows, sorting applies <em>within</em>{" "}
        each group, and pagination slices the flattened result. Group rows
        have a stable id (<code>group:&lt;colId&gt;:&lt;value&gt;</code>) so
        expand state survives re-renders. Nesting is capped at two levels:
        entries beyond index 1 are ignored. There is no aggregation API;
        compute aggregates in your data if you need them.
      </p>

      <div className="data-table-toolbar">
        <div className="data-table-toolbar-filters">
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.toggleAllExpanded()}
            data-pg="dt-grouped-expand-all"
          >
            {table.getIsAllExpanded() ? "Collapse all" : "Expand all"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={nested}
            onClick={() =>
              table.setGrouping(nested ? ["status"] : ["status", "method"])
            }
            data-pg="dt-grouped-nested"
          >
            {nested ? "Grouped by status + method" : "Group by method too"}
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                const isPrimary = sorted && header.column.getSortIndex() === 0
                return (
                  <TableHead
                    key={header.id}
                    {...(isPrimary
                      ? { "aria-sort": sorted === "asc" ? "ascending" : "descending" }
                      : {})}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) =>
            row.isGrouped ? (
              <DataTableGroupRow key={row.id} row={row} colSpan={visibleColCount} />
            ) : (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            )
          )}
        </TableBody>
      </Table>

      <DataTablePagination table={table} pageSizeOptions={[10, 30]} data-pg="dt-grouped-pager" />
    </section>
  )
}

// ── Manual sorting passthrough demo ──────────────────────────────────

const inventory = [
  { sku: "KB-201", product: "Keyboard", price: 89 },
  { sku: "MS-014", product: "Mouse", price: 49 },
  { sku: "HD-330", product: "Headset", price: 129 },
  { sku: "CB-007", product: "Cable", price: 9 },
  { sku: "DK-550", product: "Dock", price: 199 },
]

const inventoryColumns = [
  {
    accessorKey: "sku",
    header: "SKU",
    cell: ({ row }) => <code style={{ fontSize: "0.8125rem" }}>{row.getValue("sku")}</code>,
  },
  {
    accessorKey: "product",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
    cell: ({ row }) => row.getValue("product"),
  },
  {
    accessorKey: "price",
    header: "Price",
    cell: ({ row }) => currencyFmt.format(row.getValue("price")),
  },
]

function ManualSortingDemo() {
  const [fireCount, setFireCount] = useState(0)
  const table = useDataTable({
    data: inventory,
    columns: inventoryColumns,
    manualSorting: true,
    onSortingChange: () => setFireCount((n) => n + 1),
  })

  return (
    <section className="pg-section" data-pg="dt-manual">
      <h3>Manual modes: the contract</h3>
      <p>
        <code>manualSorting</code>, <code>manualFiltering</code>, and{" "}
        <code>manualPagination</code> each disable the corresponding engine
        stage. The engine still tracks the state (controls render, indicators
        update, and the change callbacks fire), but the data you pass in is
        shown as-is. This table has <code>manualSorting: true</code> and a
        static <code>data</code> prop: clicking the Product header updates the
        sort indicator and fires <code>onSortingChange</code>, but the rows do
        not move. Your server is expected to do the sorting.
      </p>

      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                const isPrimary = sorted && header.column.getSortIndex() === 0
                return (
                  <TableHead
                    key={header.id}
                    {...(isPrimary
                      ? { "aria-sort": sorted === "asc" ? "ascending" : "descending" }
                      : {})}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <p data-pg="dt-manual-fires">onSortingChange fired {fireCount} time(s).</p>
    </section>
  )
}

// ── Server-side demo ─────────────────────────────────────────────────

const SERVER_ROWS = 500

const serverDb = Array.from({ length: SERVER_ROWS }, (_, i) => ({
  order: i + 1,
  customer: `customer-${String(i + 1).padStart(3, "0")}@example.com`,
  amount: ((i * 137) % 900) + 25,
  status: ["pending", "processing", "success", "failed"][i % 4],
}))

// Fake server: sorts and slices the full dataset after a short delay
function fetchOrders({ pageIndex, pageSize, sorting }) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const rows = [...serverDb]
      for (const { id, desc } of [...sorting].reverse()) {
        rows.sort(
          (a, b) => (a[id] < b[id] ? -1 : a[id] > b[id] ? 1 : 0) * (desc ? -1 : 1)
        )
      }
      resolve(rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize))
    }, 400)
  })
}

const serverColumns = [
  {
    accessorKey: "order",
    header: "Order",
    cell: ({ row }) => row.getValue("order"),
  },
  {
    accessorKey: "customer",
    header: "Customer",
    cell: ({ row }) => row.getValue("customer"),
  },
  {
    accessorKey: "amount",
    header: ({ column }) => (
      <div style={{ textAlign: "end" }}>
        <DataTableColumnHeader column={column} title="Amount" />
      </div>
    ),
    cell: ({ row }) => (
      <div style={{ textAlign: "end", fontWeight: 500 }}>
        {currencyFmt.format(row.getValue("amount"))}
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <span style={{ textTransform: "capitalize" }}>{row.getValue("status")}</span>
    ),
  },
]

function ServerSideDemo() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState({ pageIndex: 0, pageSize: 10, sorting: [] })

  const table = useDataTable({
    data: rows,
    columns: serverColumns,
    manualSorting: true,
    manualPagination: true,
    rowCount: SERVER_ROWS,
    onSortingChange: (sorting) => setQuery((q) => ({ ...q, sorting })),
    onPaginationChange: ({ pageIndex, pageSize }) =>
      setQuery((q) => ({ ...q, pageIndex, pageSize })),
  })

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchOrders(query).then((rows) => {
      if (cancelled) return
      setRows(rows)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [query])

  return (
    <section className="pg-section" data-pg="dt-server">
      <h3>Server-side data</h3>
      <p>
        The full loop: <code>manualSorting</code> +{" "}
        <code>manualPagination</code> with <code>rowCount</code> supplied so
        the engine can derive the page count it cannot compute from one page
        of data (<code>pageCount</code> is accepted as an alternative; at
        least one is required). <code>onSortingChange</code> and{" "}
        <code>onPaginationChange</code> update a query object, an effect
        re-fetches, and the table shows whatever the "server" (here a{" "}
        <code>setTimeout</code> over 500 in-memory rows) returns. This is the
        answer to large datasets: the DOM never holds more than one page.
      </p>

      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                const isPrimary = sorted && header.column.getSortIndex() === 0
                return (
                  <TableHead
                    key={header.id}
                    {...(isPrimary
                      ? { "aria-sort": sorted === "asc" ? "ascending" : "descending" }
                      : {})}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length > 0 ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                colSpan={serverColumns.length}
                style={{ height: "6rem", textAlign: "center" }}
              >
                Loading…
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <DataTablePagination table={table} pageSizeOptions={[]} data-pg="dt-server-pager">
        <span data-pg="dt-server-status" data-loading={loading ? "true" : "false"}>
          {loading
            ? "Loading…"
            : `Showing ${rows.length} of ${SERVER_ROWS} orders.`}
        </span>
      </DataTablePagination>
    </section>
  )
}

// ── Focused demos ────────────────────────────────────────────────────

function PanelDemo() {
  const table = useDataTable({
    data: sampleContacts,
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: "Department" },
    ],
  })
  return (
    <Panel level={4} title="Contacts" action={<Button size="sm">New contact</Button>} data-pg="dt-panel">
      <PanelTools>
        <div className="data-table-toolbar">
          <Input
            type="search"
            className="data-table-filter"
            aria-label="Search contacts"
            placeholder="Search contacts..."
            value={table.getState().globalFilter}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
          />
          <DropdownMenu>
            <DropdownMenuTrigger as={Button} variant="outline" size="sm" data-pg="dt-panel-columns">
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {table.getAllColumns().map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  checked={column.getIsVisible()}
                  onCheckedChange={(value) => column.toggleVisibility(!!value)}
                >
                  {column.columnDef.header}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </PanelTools>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  )
}

function DefaultDemo() {
  const table = useDataTable({
    data: sampleContacts.slice(0, 4),
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: "Department" },
    ],
  })
  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((hg) => (
          <TableRow key={hg.id}>
            {hg.headers.map((header) => (
              <TableHead key={header.id}>
                {flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <TableCell key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function SortingDemo() {
  const table = useDataTable({
    data: sampleContacts,
    columns: [
      { accessorKey: "name", header: ({ column }) => <DataTableColumnHeader column={column} title="Name" /> },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: ({ column }) => <DataTableColumnHeader column={column} title="Department" /> },
    ],
  })
  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((hg) => (
          <TableRow key={hg.id}>
            {hg.headers.map((header) => {
              const sorted = header.column.getIsSorted()
              const isPrimary = sorted && header.column.getSortIndex() === 0
              return (
                <TableHead
                  key={header.id}
                  {...(isPrimary
                    ? { "aria-sort": sorted === "asc" ? "ascending" : "descending" }
                    : {})}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              )
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <TableCell key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function FilterDemo() {
  const table = useDataTable({
    data: sampleContacts,
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: "Department" },
    ],
  })
  return (
    <div>
      <div className="data-table-toolbar">
        <div className="data-table-toolbar-filters">
          <Input
            className="data-table-filter"
            placeholder="Search contacts..."
            value={table.getState().globalFilter}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
          />
          <Input
            className="data-table-filter"
            placeholder="Filter by role..."
            value={table.getColumn("role")?.getFilterValue() ?? ""}
            onChange={(e) => table.getColumn("role")?.setFilterValue(e.target.value)}
          />
        </div>
      </div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length > 0 ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={3} style={{ height: "6rem", textAlign: "center" }}>
                No results.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}

function IconToolbarDemo({ pgId }) {
  const table = useDataTable({
    data: sampleContacts,
    columns: [
      { accessorKey: "name", header: "Name", enableHiding: false },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: "Department" },
    ],
    initialPageSize: 3,
  })
  const { rows } = table.getRowModel()
  return (
    <div data-pg={pgId}>
      <div className="data-table-toolbar data-table-toolbar--icons">
        <DataTableSearch
          label="Search contacts"
          value={table.getState().globalFilter}
          onValueChange={table.setGlobalFilter}
        />
        <DropdownMenu>
          <DropdownMenuTrigger as={DataTableToolButton} label="Columns">
            <Columns3Icon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table.getAllColumns().filter((col) => col.getCanHide()).map((col) => (
              <DropdownMenuCheckboxItem
                key={col.id}
                checked={col.getIsVisible()}
                onCheckedChange={(on) => col.toggleVisibility(!!on)}
              >
                {col.columnDef.header}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
              ))}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={3}>No results.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <DataTablePagination table={table} pageSizeOptions={[3, 5, 8]}>
        {table.getRowCount()} of {sampleContacts.length} contacts
      </DataTablePagination>
    </div>
  )
}

function SelectionDemo() {
  const selectCols = [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all contacts"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select contact"
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    { accessorKey: "name", header: "Name" },
    { accessorKey: "role", header: "Role" },
  ]
  const table = useDataTable({ data: sampleContacts.slice(0, 5), columns: selectCols })
  const selected = table.getFilteredSelectedRowModel().rows.length
  return (
    <div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id} data-selected={row.getIsSelected() ? "true" : undefined}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }}>
        {selected} of {sampleContacts.slice(0, 5).length} row(s) selected.
      </p>
    </div>
  )
}

function RowActionsDemo({ pgId }) {
  const [lastAction, setLastAction] = useState("No action yet.")
  const data = sampleContacts.slice(0, 4)
  const actionCols = [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all contacts"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Select ${row.original.name}`}
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    { accessorKey: "name", header: "Name" },
    { accessorKey: "role", header: "Role" },
    {
      id: "actions",
      header: "Actions",
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <DataTableRowActions label={`Actions for ${row.original.name}`}>
          <DropdownMenuItem onSelect={() => setLastAction(`Edit: ${row.original.name}`)}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setLastAction(`Duplicate: ${row.original.name}`)}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLastAction(`Archive: ${row.original.name}`)}>
            Archive
          </DropdownMenuItem>
        </DataTableRowActions>
      ),
    },
  ]
  const table = useDataTable({ data, columns: actionCols })
  const selected = table.getFilteredSelectedRowModel().rows.length
  return (
    <div data-pg={pgId}>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              data-selected={row.getIsSelected() ? "true" : undefined}
              onClick={() => row.toggleSelected()}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }} data-pg={`${pgId}-selection`}>
        {selected} of {data.length} row(s) selected.
      </p>
      <p style={{ fontSize: "0.875rem" }} data-pg={`${pgId}-output`} aria-live="polite">
        {lastAction}
      </p>
    </div>
  )
}

const tickets = [
  { id: "T-101", subject: "Disk full on web-01", team: "Platform" },
  { id: "T-102", subject: "VPN drops every hour", team: "Network" },
  { id: "T-103", subject: "Certificate expires Friday", team: "Platform" },
  { id: "T-104", subject: "Printer offline", team: "Network" },
]

function RowKeysDemo({ pgId, grouped = false }) {
  const bodyRef = useRef(null)
  const rowKeys = useDataTableRowKeys(bodyRef)
  const [opened, setOpened] = useState("")
  const [details, setDetails] = useState({})
  const table = useDataTable({
    data: tickets,
    getRowId: (ticket) => ticket.id,
    initialGrouping: grouped ? ["team"] : [],
    columns: [
      {
        id: "select",
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
            aria-label="Select all tickets"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            {...rowKeys.select}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={`Select ${row.original.subject}`}
          />
        ),
      },
      {
        accessorKey: "subject",
        header: "Subject",
        cell: ({ row }) => (
          <Button variant="link" size="sm" {...rowKeys.open} onClick={() => setOpened(row.original.subject)}>
            {row.original.subject}
          </Button>
        ),
      },
      { accessorKey: "team", header: "Team" },
      ...(grouped
        ? []
        : [
            {
              id: "details",
              header: "Details",
              cell: ({ row }) => (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={!!details[row.id]}
                  aria-label={`Details of ${row.original.subject}`}
                  onClick={() => setDetails((open) => ({ ...open, [row.id]: !open[row.id] }))}
                >
                  Details
                </Button>
              ),
            },
          ]),
    ],
  })
  const colSpan = table.getHeaderGroups()[0].headers.length
  const selected = table.getFilteredSelectedRowModel().rows.map((row) => row.original.id)
  return (
    <div data-pg={pgId}>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody ref={bodyRef}>
          {table.getRowModel().rows.map((row) =>
            row.isGrouped ? (
              <DataTableGroupRow key={row.id} row={row} colSpan={colSpan} />
            ) : (
              <Fragment key={row.id}>
                <TableRow data-selected={row.getIsSelected() ? "true" : undefined}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
                {details[row.id] && (
                  <TableRow>
                    <TableCell colSpan={colSpan}>
                      {row.original.team} owns this ticket.{" "}
                      <Button variant="outline" size="sm" aria-label={`Reassign ${row.original.subject}`}>
                        Reassign
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            )
          )}
        </TableBody>
      </Table>
      <p style={{ fontSize: "0.875rem" }}>
        Opened: <output data-pg={`${pgId}-opened`}>{opened}</output>. Selected:{" "}
        <output data-pg={`${pgId}-selected`}>{selected.join(" ")}</output>
      </p>
    </div>
  )
}

function PaginationDemo({ initialPageSize = 3, pageSizeOptions = [3, 5, 8], pagerId = "dt-demo-pager" }) {
  const table = useDataTable({
    data: sampleContacts,
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "dept", header: "Department" },
    ],
    initialPageSize,
  })
  return (
    <div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <DataTablePagination table={table} pageSizeOptions={pageSizeOptions} showFirstLast data-pg={pagerId} />
    </div>
  )
}

function VisibilityDemo() {
  const table = useDataTable({
    data: sampleContacts.slice(0, 5),
    columns: [
      { accessorKey: "name", header: "Name", enableHiding: false },
      { accessorKey: "role", header: "Role" },
      { accessorKey: "dept", header: "Department" },
    ],
  })
  return (
    <div>
      <div className="data-table-toolbar">
        <div className="data-table-toolbar-actions">
          <DropdownMenu>
            <DropdownMenuTrigger as={Button} variant="outline" size="sm">
              Fields
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end">
              {table
                .getAllColumns()
                .filter((c) => c.getCanHide())
                .map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.id}
                    checked={col.getIsVisible()}
                    onCheckedChange={(val) => col.toggleVisibility(!!val)}
                  >
                    {col.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function EmptyDemo() {
  const table = useDataTable({
    data: [],
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "role", header: "Role" },
    ],
  })
  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((hg) => (
          <TableRow key={hg.id}>
            {hg.headers.map((header) => (
              <TableHead key={header.id}>
                {flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell colSpan={2} style={{ height: "6rem", textAlign: "center" }}>
            No results.
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

// ── Page ─────────────────────────────────────────────────────────────

export default function DataTablePage() {
  const table = useDataTable({ data: payments, columns, initialPageSize: 10 })
  const selectedCount = table.getFilteredSelectedRowModel().rows.length

  // Paint the global-filter matches in the rows that survived it.
  const bodyRef = useRef(null)
  const { supported: highlightSupported } = useDataTableHighlight(
    bodyRef,
    table.getState().globalFilter ?? ""
  )

  return (
    <>
      <h2>Data Table</h2>
      <p>A headless table engine with sorting, filtering, pagination, row selection, column sizing, pinning, grouping, and server-side modes, composed with vanillin's Table primitives.</p>

      <InstallSnippet slug="data-table" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const table = useDataTable({
  data: contacts,
  columns: [
    { accessorKey: "name", header: "Name" },
    { accessorKey: "role", header: "Role" },
    { accessorKey: "dept", header: "Department" },
  ],
})`}>
          <DefaultDemo />
        </ComponentPreview>
        <p>Hoist <code>columns</code> out of the component or wrap it in <code>useMemo</code>: the filter, group and sort passes key off its identity, so an array rebuilt each render re-runs all three on every keystroke.</p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { useDataTable, flexRender } from "./lib/use-data-table"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "./ui/table/table"
import { DataTableColumnHeader } from "./ui/data-table/data-table"
import "./ui/data-table/data-table.css"

const columns = [
  { accessorKey: "email", header: ({ column }) => <DataTableColumnHeader column={column} title="Email" /> },
  { accessorKey: "amount", header: "Amount" },
]

const table = useDataTable({ data, columns })

<Table>
  <TableHeader>
    {table.getHeaderGroups().map(hg => (
      <TableRow key={hg.id}>
        {hg.headers.map(header => (
          <TableHead key={header.id}>
            {flexRender(header.column.columnDef.header, header.getContext())}
          </TableHead>
        ))}
      </TableRow>
    ))}
  </TableHeader>
  <TableBody>
    {table.getRowModel().rows.map(row => (
      <TableRow key={row.id}>
        {row.getVisibleCells().map(cell => (
          <TableCell key={cell.id}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </TableCell>
        ))}
      </TableRow>
    ))}
  </TableBody>
</Table>`}>
          <p style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }}>See the live demos below.</p>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Sorting</h3>
        <ComponentPreview code={`const columns = [
  { accessorKey: "name", header: ({ column }) => <DataTableColumnHeader column={column} title="Name" /> },
  { accessorKey: "role", header: "Role" },
  { accessorKey: "dept", header: ({ column }) => <DataTableColumnHeader column={column} title="Department" /> },
]
const table = useDataTable({ data, columns })

<Table>
  <TableHeader>
    {table.getHeaderGroups().map(hg => (
      <TableRow key={hg.id}>
        {hg.headers.map(header => (
          <TableHead key={header.id} aria-sort={...}>
            {flexRender(header.column.columnDef.header, header.getContext())}
          </TableHead>
        ))}
      </TableRow>
    ))}
  </TableHeader>
  <TableBody>...</TableBody>
</Table>`}>
          <SortingDemo />
        </ComponentPreview>
        <p>
          Click a column header to sort ascending, then descending, then clear.
          Columns without a <code>DataTableColumnHeader</code> are not sortable;
          set <code>enableSorting: false</code> to opt out explicitly.
          Shift-click a sortable column header to append it as a secondary (or
          tertiary) sort key. Plain click resets to single-column sort. The
          comparator chain is stable: ties on all sort keys preserve original
          data order. Text sorts in the reader's language, ignoring case and
          accents, with the digits in it read as whole numbers: item2 comes
          before item10, and the text "1.10" after "1.9". Keep decimals and
          negative numbers in a column of numbers. <code>maxMultiSortColCount</code> (default 3) caps the
          depth; exceeding it drops the oldest key. <code>aria-sort</code> goes
          on the primary column only; secondary columns expose their position
          via the button's <code>aria-label</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>Filtering</h3>
        <ComponentPreview code={`const table = useDataTable({ data, columns })

{/* Global filter: case-insensitive substring across all accessor columns */}
<Input
  placeholder="Search..."
  value={table.getState().globalFilter}
  onChange={(e) => table.setGlobalFilter(e.target.value)}
/>

{/* Per-column filter: AND-composed with the global filter */}
<Input
  placeholder="Filter by role..."
  value={table.getColumn("role")?.getFilterValue() ?? ""}
  onChange={(e) => table.getColumn("role")?.setFilterValue(e.target.value)}
/>`}>
          <FilterDemo />
        </ComponentPreview>
        <p>
          The global filter is a case-insensitive substring match across every
          column with an <code>accessorKey</code>. Set{" "}
          <code>enableGlobalFilter: false</code> on a column def to exclude it.
          Use <code>getFilterValue(rawValue)</code> on a column def to override
          what string the global filter matches against (useful for timestamps
          or enum codes). Global and column filters compose with AND: a row
          must pass both to appear.
        </p>
        <h3>Highlighted matches</h3>
        <p>
          Type in "Search all columns" in the Payments demo below and the
          matched text is painted in the rows, via{" "}
          <code>useDataTableHighlight(bodyRef, query)</code> from{" "}
          <code>lib/use-highlight.js</code> (the CSS Custom Highlight API) with
          a table-specific registry name. Pass the ref to{" "}
          <code>TableBody</code>, not <code>Table</code>: on the table it would
          light up a column header whenever the query matched its title.{" "}
          {highlightSupported
            ? "Your browser supports CSS.highlights, so matches are painted."
            : "Your browser has no CSS.highlights, so nothing is painted; filtering still works."}
        </p>
        <p>
          The name is <code>vanillin-table-search</code>, not{" "}
          <code>ui/command</code>'s default <code>vanillin-search</code>:{" "}
          <code>CSS.highlights</code> is one global registry, and the faceted
          filter renders a Command. Under a shared name, typing in that popover
          would blank the table's highlights. Paint lives in{" "}
          <code>data-table.css</code> under <code>.table-body</code>;{" "}
          <code>::highlight()</code> accepts only colour, background-colour,
          text-decoration and text-shadow, so there is no padding or radius to
          be had. Matching is per-text-node substring: a match split across
          inline markup is not painted.
        </p>
        <h3>Faceted counts</h3>
        <p>
          <code>column.getFacetedUniqueValues()</code> returns a{" "}
          <code>Map&lt;value, count&gt;</code> computed from rows passing every
          active filter <em>except</em> the facet column's own selection. This
          keeps counts useful: selecting "pending" does not collapse all other
          status counts to zero. The Payments demo below shows{" "}
          <code>DataTableFacetedFilter</code> wired to the status column.
        </p>
      </section>

      <section className="pg-section">
        <h3>Row selection</h3>
        <ComponentPreview code={`const columns = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  { accessorKey: "name", header: "Name" },
]
const table = useDataTable({ data, columns })

<p>{table.getFilteredSelectedRowModel().rows.length} of {data.length} row(s) selected.</p>`}>
          <SelectionDemo />
        </ComponentPreview>
        <p>
          Add a column with <code>id: "select"</code> that renders a{" "}
          <code>Checkbox</code> in both the header and each cell. The header
          checkbox is tri-state: unchecked when nothing is selected,
          indeterminate when some rows are, and checked when all page rows
          are. <code>table.getFilteredSelectedRowModel()</code> returns the
          selected rows after filtering, so the count stays accurate when a
          filter is active. Selection state is per original-data index, so
          it survives sorting and pagination.
        </p>
      </section>

      <section className="pg-section">
        <h3>Row actions</h3>
        <ComponentPreview code={`import { DataTableRowActions } from "./ui/data-table/data-table"
import { DropdownMenuItem, DropdownMenuSeparator } from "./ui/dropdown-menu/dropdown-menu"

const [lastAction, setLastAction] = useState("No action yet.")
const columns = [
  {
    id: "select",
    header: …, // as in Row selection
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        onClick={(e) => e.stopPropagation()}
        aria-label={\`Select \${row.original.name}\`}
      />
    ),
  },
  { accessorKey: "name", header: "Name" },
  { accessorKey: "role", header: "Role" },
  {
    id: "actions",
    header: "Actions",
    cell: ({ row }) => (
      <DataTableRowActions label={\`Actions for \${row.original.name}\`}>
        <DropdownMenuItem onSelect={() => setLastAction(\`Edit: \${row.original.name}\`)}>Edit</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setLastAction(\`Duplicate: \${row.original.name}\`)}>Duplicate</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setLastAction(\`Archive: \${row.original.name}\`)}>Archive</DropdownMenuItem>
      </DataTableRowActions>
    ),
  },
]

// A click anywhere else on a row toggles its selection.
<TableRow
  data-selected={row.getIsSelected() ? "true" : undefined}
  onClick={() => row.toggleSelected()}
>`}>
          <RowActionsDemo pgId="dt-row-actions" />
        </ComponentPreview>
        <p>
          <code>DataTableRowActions</code> renders a "…" button that opens a
          menu of the <code>DropdownMenuItem</code>s you pass as children.{" "}
          <code>label</code> is required and becomes the button's accessible
          name, so give each row its own, such as <code>Actions for Alice
          Chen</code>; without one, every row's button reads the same and a
          development build logs a warning. The menu lines up with the
          button's end edge by default; pass <code>align="start"</code> or{" "}
          <code>"center"</code> to change that. Any other prop goes to the
          button. Clicks on the button and inside the menu stop there, so a
          row that selects or opens on click is left alone: in this demo a
          click anywhere else on a row toggles its selection.
        </p>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  {/* the table above, unchanged */}
</DirectionProvider>`}>
          <DirectionProvider dir="rtl">
            <RowActionsDemo pgId="dt-row-actions-rtl" />
          </DirectionProvider>
        </ComponentPreview>
        <p className="pg-desc">
          <code>align</code> follows the reading direction: under RTL the
          menu lines up with the button's left edge, the end of the row.
        </p>
      </section>

      <section className="pg-section">
        <h3>Row keys</h3>
        <ComponentPreview code={`const bodyRef = useRef(null)
const rowKeys = useDataTableRowKeys(bodyRef)

// in the columns
cell: ({ row }) => (
  <Checkbox {...rowKeys.select} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} />
)
cell: ({ row }) => (
  <Button variant="link" {...rowKeys.open} onClick={() => setOpened(row.original.subject)}>{row.original.subject}</Button>
)

<TableBody ref={bodyRef}>…</TableBody>`}>
          <RowKeysDemo pgId="dt-row-keys" />
        </ComponentPreview>
        <p>
          <code>useDataTableRowKeys</code> takes the ref you pass to <code>TableBody</code>. Spread its{" "}
          <code>open</code> props on the control that opens a row and its <code>select</code> props on the
          row's checkbox. <Kbd>j</Kbd> and <Kbd>k</Kbd> move focus to the next or previous row's open
          control, or its checkbox when it has none; <Kbd>o</Kbd> clicks the open control and{" "}
          <Kbd>x</Kbd> the checkbox of the row holding focus. A row with neither, such as the detail row
          under an expanded ticket, is passed over by <Kbd>j</Kbd> and <Kbd>k</Kbd>, and <Kbd>o</Kbd> and{" "}
          <Kbd>x</Kbd> inside it act on the row above. With two such tables, the one holding focus takes the
          keys, and with focus elsewhere the first one shown does. A table that does not call the hook leaves
          the four letters to the page, and <Kbd>/</Kbd> stays with the browser. <Kbd>j</Kbd> and <Kbd>k</Kbd> stop at the page's first and last rows and pass over a disabled control; inside a modal dialog they wait, as every shortcut does. The keys keep{" "}
          <code>useShortcuts</code>' guards, and <code>shortcuts</code> lists them for{" "}
          <code>ShortcutsDialog</code>.
        </p>
        <ComponentPreview code={`const table = useDataTable({ data: tickets, columns, initialGrouping: ["team"] })`}>
          <RowKeysDemo pgId="dt-row-keys-grouped" grouped />
        </ComponentPreview>
        <p className="pg-desc">
          A group row has no checkbox, so <Kbd>x</Kbd> on it selects nothing.
        </p>
      </section>

      <section className="pg-section">
        <h3>Pagination</h3>
        <ComponentPreview code={`const table = useDataTable({ data, columns, initialPageSize: 3 })
<DataTablePagination table={table} pageSizeOptions={[3, 5, 8]} showFirstLast />`}>
          <PaginationDemo />
        </ComponentPreview>
        <p>
          The menu always includes the table's current page size. A table
          that starts on 4 with sizes <code>[3, 5, 8]</code> lists 4 until the
          user picks another size; list 4 in <code>pageSizeOptions</code> if
          it should stay reachable.
        </p>
        <ComponentPreview code={`const table = useDataTable({ data, columns, initialPageSize: 4 })

<DataTablePagination table={table} pageSizeOptions={[3, 5, 8]} showFirstLast />`}>
          <PaginationDemo initialPageSize={4} pagerId="dt-unlisted-pager" />
        </ComponentPreview>
        <p>
          <code>DataTablePagination</code> takes the table and renders one
          line: previous, next and (with <code>showFirstLast</code>) first and
          last buttons that disable at the ends, around text such as{" "}
          <code>1 / 3 · 5 rows</code>. That text opens the rows-per-page menu;
          with an empty <code>pageSizeOptions</code> it is plain text. Pass <code>initialPageSize</code> to set the
          default page size. Under <code>manualPagination</code> the page
          count comes from <code>pageCount</code> or <code>rowCount</code>, so the same footer pages
          server data. Content passed as children fills the leading slot,
          for a selection count or a loading message, and is cut to two lines
          before the buttons give up any room. The engine exposes <code>previousPage()</code>,{" "}
          <code>nextPage()</code>, <code>setPageSize(n)</code>,{" "}
          <code>setPageIndex(i)</code>, <code>getCanPreviousPage()</code>,{" "}
          <code>getCanNextPage()</code>, and <code>getPageCount()</code>.
          Changing the page size or applying a filter resets to page 0.
        </p>
      </section>

      <section className="pg-section">
        <h3>Column visibility</h3>
        <ComponentPreview code={`const table = useDataTable({ data, columns })

<DropdownMenu>
  <DropdownMenuTrigger as={Button} variant="outline" size="sm">
    Fields
  </DropdownMenuTrigger>
  <DropdownMenuContent>
    {table.getAllColumns().filter(c => c.getCanHide()).map(col => (
      <DropdownMenuCheckboxItem
        key={col.id}
        checked={col.getIsVisible()}
        onCheckedChange={val => col.toggleVisibility(!!val)}
      >
        {col.id}
      </DropdownMenuCheckboxItem>
    ))}
  </DropdownMenuContent>
</DropdownMenu>`}>
          <VisibilityDemo />
        </ComponentPreview>
        <p>
          Set <code>enableHiding: false</code> on a column def to lock
          it visible. <code>column.getCanHide()</code> reads this flag.
          The visibility dropdown iterates{" "}
          <code>table.getAllColumns()</code> and toggles each with{" "}
          <code>column.toggleVisibility(bool)</code>. Hidden columns
          are excluded from <code>getHeaderGroups()</code> and{" "}
          <code>row.getVisibleCells()</code> automatically.
        </p>
      </section>

      <section className="pg-section">
        <h3>Empty state</h3>
        <ComponentPreview code={`<TableBody>
  {table.getRowModel().rows.length > 0 ? (
    table.getRowModel().rows.map(row => (
      <TableRow key={row.id}>
        {row.getVisibleCells().map(cell => (
          <TableCell key={cell.id}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </TableCell>
        ))}
      </TableRow>
    ))
  ) : (
    <TableRow>
      <TableCell colSpan={columns.length} style={{ height: "6rem", textAlign: "center" }}>
        No results.
      </TableCell>
    </TableRow>
  )}
</TableBody>`}>
          <EmptyDemo />
        </ComponentPreview>
        <p>
          When <code>table.getRowModel().rows</code> is empty, render a
          single row spanning all columns with a placeholder message.
          This handles both empty data and filters that match nothing.
        </p>
      </section>

      <section className="pg-section">
        <h3>In a panel</h3>
        <p>
          Wrap the toolbar in <code>PanelTools</code> and a table inside a <code>Panel</code> shows its search and
          column picker in the panel's head, after the panel's action. In a <code>GlanceRow</code> view it moves to the tab line. Outside both it stays above the table.
        </p>
        <ComponentPreview code={`<Panel title="Contacts" action={<Button size="sm">New contact</Button>}>
  <PanelTools>
    <div className="data-table-toolbar">
      <Input type="search" className="data-table-filter" aria-label="Search contacts"
        value={table.getState().globalFilter}
        onChange={(e) => table.setGlobalFilter(e.target.value)} />
      <DropdownMenu>…</DropdownMenu>
    </div>
  </PanelTools>
  <Table>…</Table>
</Panel>`}>
          <div style={{ inlineSize: "100%" }}>
            <PanelDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section" data-pg="dt">
        <h3>Payments</h3>

        {/* Toolbar: global filter + faceted filter + column filter + visibility */}
        <div className="data-table-toolbar">
          <div className="data-table-toolbar-filters">
            <Input
              className="data-table-filter"
              placeholder="Search all columns..."
              value={table.getState().globalFilter}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              data-pg="dt-global-filter"
            />
            <DataTableFacetedFilter
              column={table.getColumn("status")}
              title="Status"
            />
            <Input
              className="data-table-filter"
              placeholder="Filter emails..."
              value={table.getColumn("email")?.getFilterValue() ?? ""}
              onChange={(e) =>
                table.getColumn("email")?.setFilterValue(e.target.value)
              }
              data-pg="dt-filter"
            />
          </div>
          <div className="data-table-toolbar-actions">
            <DropdownMenu>
              <DropdownMenuTrigger as={Button} variant="outline" size="sm" data-pg="dt-columns-btn">
                Columns
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="end">
                {table
                  .getAllColumns()
                  .filter((col) => col.getCanHide())
                  .map((col) => (
                    <DropdownMenuCheckboxItem
                      key={col.id}
                      checked={col.getIsVisible()}
                      onCheckedChange={(val) => col.toggleVisibility(!!val)}
                    >
                      {col.id}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Table */}
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted()
                  const isPrimary = sorted && header.column.getSortIndex() === 0
                  return (
                    <TableHead
                      key={header.id}
                      {...(isPrimary
                        ? {
                            "aria-sort":
                              sorted === "asc" ? "ascending" : "descending",
                          }
                        : {})}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody ref={bodyRef}>
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-selected={row.getIsSelected() ? "true" : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  style={{ height: "6rem", textAlign: "center" }}
                >
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        {/* Pagination */}
        <DataTablePagination table={table} pageSizeOptions={[5, 10, 20]} data-pg="dt-pager">
          <span data-pg="dt-selection">
            {selectedCount} of {payments.length} row(s) selected.
          </span>
        </DataTablePagination>
      </section>

      <section className="pg-section">
        <h3>Icon toolbar</h3>
        <ComponentPreview code={`import { DataTableSearch, DataTableToolButton } from "./ui/data-table/data-table"

<div className="data-table-toolbar data-table-toolbar--icons">
  <DataTableSearch
    label="Search contacts"
    value={table.getState().globalFilter}
    onValueChange={table.setGlobalFilter}
  />
  <DropdownMenu>
    <DropdownMenuTrigger as={DataTableToolButton} label="Columns">
      <Columns3Icon />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">…</DropdownMenuContent>
  </DropdownMenu>
</div>`}>
          <IconToolbarDemo pgId="dt-icons" />
        </ComponentPreview>
        <p>
          Add <code>data-table-toolbar--icons</code> to the toolbar for one row
          of icon buttons at the table's end edge. <code>DataTableSearch</code>{" "}
          opens a field from its icon and closes it when focus leaves with
          nothing typed. The first <Kbd>Esc</Kbd> clears the text and the next
          one closes the field. In a toolbar too narrow for the field, it takes
          its own row under the icons. <code>DataTableToolButton</code> is one
          icon button, named by <code>label</code>, which is also its tooltip;
          a menu or popover trigger takes the look with{" "}
          <code>as={"{DataTableToolButton}"}</code>. Import{" "}
          <code>input.css</code> and <code>button.css</code> beside{" "}
          <code>data-table.css</code>.
        </p>
        <p>
          <code>{'<DataTableFacetedFilter column={column} title="Role" iconOnly />'}</code>{" "}
          adds a filter to the row: a funnel icon with a dot while values are
          picked, whose name lists them, or counts them past two. The table on
          the <a href="#home">home page</a> has one.
        </p>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  {/* the toolbar and table above, unchanged */}
</DirectionProvider>`}>
          <DirectionProvider dir="rtl">
            <IconToolbarDemo pgId="dt-icons-rtl" />
          </DirectionProvider>
        </ComponentPreview>
      </section>

      <SizedPinnedDemo />

      <section className="pg-section">
        <h3>Column sizing</h3>
        <p>
          Add <code>size</code>, <code>minSize</code> (default 40), and{" "}
          <code>maxSize</code> (default 800) to a column definition. The engine
          exposes <code>column.getSize()</code> (O(1)),{" "}
          <code>column.setSize(n)</code>, and <code>column.resetSize()</code>.
          Set <code>enableResizing: false</code> to lock a column.
        </p>
        <p>
          Widths ride on CSS custom properties set once on the{" "}
          <code>&lt;table&gt;</code> element (<code>--dt-size-&lt;colId&gt;</code>
          ). During a pointer drag the resizer updates the property directly for
          zero-rerender feedback; React state commits on <code>pointerup</code>.
        </p>
        <h3>table-layout: fixed</h3>
        <p>
          Predictable column sizing requires{" "}
          <code>table-layout:&nbsp;fixed</code>. vanillin ships this as an
          opt-in class: add <code>className="data-table-sized"</code> to your{" "}
          <code>&lt;Table&gt;</code>. Without it the table keeps the browser's
          intrinsic <code>auto</code> layout and renders identically to before:
          existing tables are never affected.
        </p>
        <h3>Column pinning</h3>
        <p>
          <code>column.pin("left")</code> / <code>column.pin("right")</code> /{" "}
          <code>column.pin(false)</code>. The engine exposes{" "}
          <code>getIsPinned()</code>, <code>getStart("left")</code>, and{" "}
          <code>getAfter("right")</code> for cumulative sticky offsets over
          visible columns (hiding a pinned column shifts the rest). The{" "}
          <code>columnPinning</code> state is <code>{`{ left: [], right: [] }`}</code>.
        </p>
        <p>
          Pinned <em>header</em> cells needed a fix to work at all:{" "}
          <code>.data-table-sized .table-head</code> sets{" "}
          <code>position: relative</code> for the resizer handle, and it
          out-specifies <code>.data-table-pinned</code>, so header cells were
          silently <code>relative</code> and scrolled away with the content
          while the body cells stuck. <code>.data-table-sized
          .table-head.data-table-pinned</code> restores <code>sticky</code>;
          the resizer is absolute either way.
        </p>
        <h3>Scrolling: DataTableScroller</h3>
        <p>
          The demo above is wrapped in <code>DataTableScroller</code>:{" "}
          <code>ui/scroll-area</code> with the one override a table needs.{" "}
          <code>Table</code> wraps its <code>&lt;table&gt;</code> in{" "}
          <code>.table-container {`{ overflow: auto }`}</code>, which would be a
          second scroller nested inside the scroll area's viewport: the viewport
          would never overflow, so no overlay bar, and the sticky pinned cells
          would measure a different element than the bar.{" "}
          <code>.data-table-scroller .table-container {`{ overflow: visible }`}</code>{" "}
          hands scrolling to the viewport, which is then the scrollport for both.
          The same rule moves the <code>vanillin-table</code> container role from{" "}
          <code>.table-container</code> to the viewport: size containment there hid
          the table from the scroll area's ResizeObserver, so the horizontal bar
          went stale whenever columns were hidden or resized.{" "}
          <code>ui/table</code> is not modified.
        </p>
        <p>
          The scroller mounts the horizontal <code>ScrollBar</code> itself;{" "}
          <code>ScrollArea</code> mounts only the vertical one, and a wide table
          is exactly the horizontal case. Constrain the width on the scroller or
          its parent (the demo caps it at <code>36rem</code>); a scroll area
          with nothing to scroll shows no bars. Overlay bars sit above the
          content and take no layout space, so nothing shifts when they appear.
        </p>
        <h3>No split header groups</h3>
        <p>
          TanStack exposes <code>getLeftHeaderGroups</code> /{" "}
          <code>getCenterHeaderGroups</code> /{" "}
          <code>getRightHeaderGroups</code>. vanillin deliberately omits these.
          A single <code>getHeaderGroups()</code> returns columns in pinning
          order (left, center, right), and <code>position:&nbsp;sticky</code>{" "}
          does the visual work with far less machinery. The ordered column list
          is computed once per render as a <code>useMemo</code>.
        </p>
      </section>

      <GroupedDemo />
      <ManualSortingDemo />
      <ServerSideDemo />

      <section className="pg-section">
        <h3>Why there is no windowing</h3>
        <p>
          Virtualization was measured (Chrome, playwright-driven, plain{" "}
          <code>&lt;table&gt;</code> with 8 columns, <code>table-layout:
          fixed</code>, sticky first column) and rejected. At paginated sizes
          the DOM is already small and there is nothing to win. At 10K+ rows{" "}
          <code>content-visibility: auto</code> made scroll jank{" "}
          <em>worse</em>: the per-frame cost of toggling visibility state
          during scroll exceeds the paint savings (80 jank frames per 120 vs
          21 without it). At 50K rows the bottleneck is DOM construction and
          layout, which only removing nodes solves.
        </p>
        <p>
          A windowing layer does remove nodes, but it breaks{" "}
          <code>Ctrl+F</code>, breaks <code>aria-rowcount</code> /{" "}
          <code>aria-rowindex</code> unless maintained by hand, and breaks
          sticky column pinning because off-screen pinned cells disappear:
          hundreds of lines of bug surface for a need that pagination already
          eliminates. If your dataset does not fit in memory, that is what{" "}
          <code>manualPagination</code> is for: push the work to the server
          and keep the DOM at page size.
        </p>
      </section>

      <ApiReference props={[
        { name: "useDataTable: data", type: "T[]", description: "Row data array" },
        { name: "useDataTable: columns", type: "ColumnDef[]", description: "Column definitions with accessorKey, header, and cell" },
        { name: "useDataTable: getRowId", type: "(item, index) => string", default: "index", description: "Row id used as the selection key; return a stable field so selection survives a reorder or refetch" },
        { name: "useDataTable: initialPageSize", type: "number", default: "10", description: "Rows per page" },
        { name: "useDataTable: maxMultiSortColCount", type: "number", default: "3", description: "Max simultaneous sort keys; exceeding drops the oldest" },
        { name: "useDataTable: initialGrouping", type: "string[]", description: "Column ids to group by on mount (depth capped at 2)" },
        { name: "useDataTable: manualSorting", type: "boolean", default: "false", description: "Disable client-side sorting; fires onSortingChange instead" },
        { name: "useDataTable: manualFiltering", type: "boolean", default: "false", description: "Disable client-side filtering; fires onColumnFiltersChange instead" },
        { name: "useDataTable: manualPagination", type: "boolean", default: "false", description: "Disable client-side pagination; requires rowCount or pageCount" },
        { name: "useDataTable: rowCount", type: "number", description: "Total row count for server-side page-count derivation" },
        { name: "useDataTable: pageCount", type: "number", description: "Alternative to rowCount; total number of pages" },
        { name: "useDataTable: onSortingChange", type: "(sorting) => void", description: "Fires after each sort state change (for server re-fetch)" },
        { name: "useDataTable: onPaginationChange", type: "({ pageIndex, pageSize }) => void", description: "Fires after each pagination state change" },
        { name: "useDataTable: onColumnFiltersChange", type: "(filters) => void", description: "Fires after each column filter change" },
        { name: "DataTableColumnHeader: column", type: "Column", description: "Column proxy from the table engine" },
        { name: "DataTableColumnHeader: title", type: "string", description: "Display text for the header" },
        { name: "DataTableFacetedFilter: column", type: "Column", description: "Column proxy to filter on" },
        { name: "DataTableFacetedFilter: title", type: "string", description: "Label on the trigger, or in its name with iconOnly, and the placeholder in its list" },
        { name: "DataTableFacetedFilter: options", type: "{ label, value, icon }[]", description: "Optional explicit options; derived from faceted values when omitted" },
        { name: "DataTableFacetedFilter: iconOnly", type: "boolean", default: "false", description: "Funnel icon button for a data-table-toolbar--icons row; a dot marks picked values and the button's name says what is picked" },
        { name: "DataTableSearch: defaultValue", type: "string", default: '""', description: "Starting text when value is not passed" },
        { name: "DataTableSearch: value", type: "string", description: "Search text. The field stays open while it holds any, wherever it was set" },
        { name: "DataTableSearch: onValueChange", type: "(value) => void", description: "Fires with the new text on typing, on Clear search and on the Escape that clears" },
        { name: "DataTableSearch: label", type: "string", default: '"Search"', description: "Accessible name of the icon and the field, and the icon's tooltip" },
        { name: "DataTableSearch: placeholder", type: "string", default: "label", description: "Text shown in the empty field. Any other prop goes to the input; className goes to the root" },
        { name: "DataTableToolButton: label", type: "string", description: "Required. Accessible name and tooltip of the icon button; a development build warns once when it has no name. Any other prop goes to the button" },
        { name: "DataTableToolButton: children", type: "ReactNode", description: "The icon, drawn at 1rem" },
        { name: "DataTableGroupRow: row", type: "GroupRow", description: "Group row from the engine (row.isGrouped === true)" },
        { name: "DataTableGroupRow: colSpan", type: "number", description: "Number of visible columns (spans the full table width)" },
        { name: "DataTableGroupRow: label", type: "string", description: "Optional display label; defaults to the group value" },
        { name: "DataTableColumnResizer: column", type: "Column", description: "Column proxy; drag resizes, double-click resets, arrows +/- 8px" },
        { name: "DataTablePagination: table", type: "useDataTable instance", description: "Table the footer reads and drives" },
        { name: "DataTablePagination: pageSizeOptions", type: "number[]", default: "[10, 20, 30, 40, 50]", description: "Rows-per-page choices in the pager's menu; an empty array leaves the page and size as plain text. The current page size is added when it is not listed" },
        { name: "DataTablePagination: showFirstLast", type: "boolean", default: "false", description: "Add first-page and last-page buttons" },
        { name: "DataTablePagination: children", type: "ReactNode", description: "Leading slot, such as a selection count or loading status; cut to two lines when the row is short" },
        { name: "DataTableRowActions: label", type: "string", description: "Required. Accessible name of the row's trigger, such as \"Actions for Alice Chen\". A development build warns once per trigger left with no non-blank label, aria-label or aria-labelledby" },
        { name: "DataTableRowActions: align", type: '"start" | "center" | "end"', default: '"end"', description: "Which edge of the trigger the menu lines up with, in reading direction" },
        { name: "DataTableRowActions: children", type: "ReactNode", description: "The menu's items: DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel" },
        { name: "DataTableScroller", type: "component", description: "ScrollArea wrapper that hands horizontal scrolling from ui/table's container to the viewport" },
        { name: "useDataTableHighlight: bodyRef", type: "RefObject", description: "Ref to TableBody; scopes highlights to the body, not headers" },
        { name: "useDataTableRowKeys: bodyRef", type: "RefObject", description: "Ref to TableBody; the table takes j, k, o and x while focus is in it, or, while focus is in no opted-in table, when it is the first one shown" },
        { name: "useDataTableRowKeys: returns", type: "{ open, select, shortcuts }", description: "Props for a row's open control and its checkbox (data-row-key and aria-keyshortcuts), and the four keys described for ShortcutsDialog" },
        { name: "useDataTableHighlight: query", type: "string", description: "Search string to paint via CSS Custom Highlight API" },
      ]} />
    </>
  )
}

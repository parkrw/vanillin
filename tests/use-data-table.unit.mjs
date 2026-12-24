import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { useDataTable } from "../lib/use-data-table.js"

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

const OBJECT_MEMBERS = ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]
const IDS = ["alice", ...OBJECT_MEMBERS]

// A state setter called while its component renders makes renderToString render
// it again, so each step acts on the table the step before it left.
function drive(options, ...steps) {
  let table
  let renders = 0
  function Probe() {
    table = useDataTable(options)
    steps[renders++]?.(table)
    return null
  }
  renderToString(createElement(Probe))
  assert.equal(renders, steps.length + 1, "every step ran")
  return table
}

const people = { data: IDS.map((id) => ({ id })), columns: [{ accessorKey: "id" }], getRowId: (item) => item.id }
const row = (table, id) => table.getRowModel().rows.find((r) => r.id === id)
const selected = (table) => table.getRowModel().rows.filter((r) => r.getIsSelected()).map((r) => r.id)
const bulk = (table) => table.getFilteredSelectedRowModel().rows.map((r) => r.id)

test("with nothing selected, no row id reads as selected", () => {
  const table = drive(people)
  assert.deepEqual(table.getState().rowSelection, {})
  assert.deepEqual(table.getRowModel().rows.map((r) => r.id), IDS)
  assert.deepEqual(selected(table), [])
  assert.deepEqual(bulk(table), [])
  assert.equal(table.getIsSomePageRowsSelected(), false)
  assert.equal(table.getIsAllPageRowsSelected(), false)

  const inherited = drive({ ...people, data: OBJECT_MEMBERS.map((id) => ({ id })) })
  assert.equal(inherited.getIsAllPageRowsSelected(), false, "a page of nothing but inherited names")
})

for (const id of IDS) {
  test(`row ${id}: toggling selects it alone, and toggling again clears it`, () => {
    const toggle = (table) => row(table, id).toggleSelected()
    const on = drive(people, toggle)
    assert.deepEqual(selected(on), [id])
    assert.deepEqual(bulk(on), [id])
    assert.deepEqual(Object.keys(on.getState().rowSelection), [id])
    assert.equal(on.getIsSomePageRowsSelected(), true)

    const off = drive(people, toggle, toggle)
    assert.deepEqual(selected(off), [])
    assert.deepEqual(Object.keys(off.getState().rowSelection), [])
  })
}

for (const id of OBJECT_MEMBERS) {
  test(`row ${id}: a checkbox's true and false land once, whatever was there`, () => {
    const set = (value) => (table) => row(table, id).toggleSelected(value)
    const setPage = (value) => (table) => table.toggleAllPageRowsSelected(value)
    const keys = (...steps) => Object.keys(drive(people, ...steps).getState().rowSelection)
    assert.deepEqual(keys(set(true), set(true)), [id])
    assert.deepEqual(keys(set(false)), [])
    assert.deepEqual(keys(set(true), setPage(true)).sort(), [...IDS].sort())
    assert.deepEqual(keys(setPage(false)), [])
  })
}

test("the header checkbox selects every row on the page and clears them, keeping another page's", () => {
  const toggle = (table) => table.toggleAllPageRowsSelected()
  const on = drive(people, toggle)
  assert.deepEqual(bulk(on), IDS)
  assert.deepEqual(Object.keys(on.getState().rowSelection), IDS)
  assert.equal(on.getIsAllPageRowsSelected(), true)
  assert.deepEqual(Object.keys(drive(people, toggle, toggle).getState().rowSelection), [])

  const paged = { ...people, data: [...people.data].reverse(), initialPageSize: 1 }
  const both = drive(paged, toggle, (table) => table.nextPage(), toggle)
  assert.deepEqual(bulk(both), ["__proto__", "hasOwnProperty"])
  const second = drive(paged, toggle, (table) => table.nextPage(), toggle, toggle)
  assert.deepEqual(bulk(second), ["__proto__"])
})

for (const id of OBJECT_MEMBERS) {
  test(`column ${id}: no filter, the default size and no facets until each is set`, () => {
    const options = { data: [{ name: "alice" }, { name: "bob" }], columns: [{ id, accessorKey: "name" }, { id: "last" }] }
    const table = drive(options)
    assert.deepEqual(table.getState().columnFilters, {})
    assert.deepEqual(table.getState().columnSizing, {})
    assert.equal(table.getColumn(id).getFilterValue(), "")
    assert.equal(table.getColumn(id).getSize(), 150)
    assert.deepEqual([...table.getColumn(id).getFacetedUniqueValues()], [["alice", 1], ["bob", 1]])

    const sized = { ...options, columns: [{ id, size: 90 }, { id: "last" }] }
    assert.equal(drive(sized).getColumn(id).getSize(), 90)
    assert.deepEqual([...drive(sized).getColumn(id).getFacetedUniqueValues()], [], "a column with no accessor")

    const set = drive(options, (t) => t.getColumn(id).setFilterValue("ali"), (t) => t.getColumn(id).setSize(200))
    assert.equal(set.getColumn(id).getFilterValue(), "ali")
    assert.deepEqual(set.getRowModel().rows.map((r) => r.original.name), ["alice"])
    assert.equal(set.getColumn(id).getSize(), 200)

    const picked = drive(options, (t) => t.getColumn(id).setFilterValue(["bob"]))
    assert.deepEqual(picked.getColumn(id).getFilterValue(), ["bob"])
    assert.deepEqual(picked.getRowModel().rows.map((r) => r.original.name), ["bob"])
    const reset = drive(sized, (t) => t.getColumn(id).setSize(200), (t) => t.getColumn(id).resetSize())
    assert.equal(reset.getColumn(id).getSize(), 90)

    const undeclared = drive({ data: [], columns: [{ id: "last" }] }).getColumn(id)
    assert.equal(undeclared.getFilterValue(), "")
    assert.equal(undeclared.getSize(), 150)
    assert.deepEqual([...undeclared.getFacetedUniqueValues()], [])
  })

  test(`column ${id}: a column pinned past it is offset by its size`, () => {
    const pin = (left, right) => (table) => table.setColumnPinning({ left, right })
    const options = { data: [], columns: [{ id, size: 90 }, { id: "last" }] }
    assert.equal(drive(options, pin([id, "last"], [])).getColumn("last").getStart("left"), 90)
    assert.equal(drive(options, pin([], ["last", id])).getColumn("last").getAfter("right"), 90)
  })
}

test("facet counts of a column with a numeric id are found by its string form", () => {
  const table = drive({ data: [{ name: "alice" }], columns: [{ id: 1, accessorKey: "name" }] })
  assert.deepEqual([...table.getColumn(1).getFacetedUniqueValues()], [["alice", 1]])
  assert.deepEqual([...table.getColumn("1").getFacetedUniqueValues()], [["alice", 1]])
})

test("a group reads as expanded only once it is expanded, whatever its value", () => {
  const options = { data: IDS.map((team) => ({ team })), columns: [{ accessorKey: "team" }], initialGrouping: ["team"] }
  const open = (table) => table.getRowModel().rows.filter((r) => r.isGrouped && r.getIsExpanded()).map((r) => r.groupValue)
  const closed = drive(options)
  assert.deepEqual(closed.getState().expanded, {})
  assert.deepEqual(closed.getRowModel().rows.map((r) => r.groupValue).sort(), [...IDS].sort())
  assert.deepEqual(open(closed), [])
  assert.equal(closed.getIsAllExpanded(), false)

  const toggle = (table) => table.getRowModel().rows.find((r) => r.groupValue === "constructor").toggleExpanded()
  const one = drive(options, toggle)
  assert.deepEqual(open(one), ["constructor"])
  assert.equal(one.getRowModel().rows.length, IDS.length + 1)
  assert.deepEqual(open(drive(options, toggle, toggle)), [])
  assert.equal(drive(options, (table) => table.toggleAllExpanded()).getIsAllExpanded(), true)
})

console.log(`\nuse-data-table: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)

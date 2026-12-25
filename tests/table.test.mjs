import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, near }) {
  await openRoute(page, baseUrl, "table")

  // Which edge of its cell the text sits against, beside what the cell computes.
  const read = (scope) =>
    page.locator(scope).evaluate((el) =>
      ["th", "td"].map((tag) => {
        const cell = el.querySelector(tag)
        const range = document.createRange()
        range.selectNodeContents(cell)
        const text = range.getBoundingClientRect()
        const box = cell.getBoundingClientRect()
        const { direction, textAlign, paddingLeft } = getComputedStyle(cell)
        return { tag, direction, textAlign, left: text.left - box.left - parseFloat(paddingLeft), right: box.right - text.right - parseFloat(paddingLeft) }
      }),
    )

  await test("headers and cells align to the start edge in either direction", async () => {
    for (const cell of await read(".table >> nth=0")) {
      eq(cell.direction, "ltr", "counter-precondition")
      eq(["start", "left"].includes(cell.textAlign), true, `${cell.tag} ${cell.textAlign}`)
      near(cell.left, 0, 1, `${cell.tag} text starts at the left`)
      eq(cell.right > 10, true, `${cell.tag} leaves the right, ${cell.right}`)
    }
    for (const cell of await read('[data-pg="table-rtl"]')) {
      eq(cell.direction, "rtl", "precondition")
      eq(["start", "right"].includes(cell.textAlign), true, `${cell.tag} ${cell.textAlign}`)
      near(cell.right, 0, 1, `${cell.tag} text starts at the right`)
      eq(cell.left > 10, true, `${cell.tag} leaves the left, ${cell.left}`)
    }
  })

  await test("a stacked cell keeps its label at the start and its value at the end, in either direction", async () => {
    const stacked = (dir) =>
      page.locator('[data-pg="table-rtl"]').evaluate((el, dir) => {
        const table = el.querySelector(".table")
        const cell = el.querySelector("td")
        el.dir = dir
        el.style.width = "20rem"
        table.classList.add("table--stack")
        cell.dataset.label = "Name"
        const range = document.createRange()
        range.selectNodeContents(cell)
        const text = range.getBoundingClientRect()
        const box = cell.getBoundingClientRect()
        const out = { display: getComputedStyle(cell).display, align: getComputedStyle(cell).textAlign, label: getComputedStyle(cell, "::before").textAlign, leftGap: text.left - box.left, rightGap: box.right - text.right }
        el.dir = "rtl"
        el.style.width = "100%"
        table.classList.remove("table--stack")
        delete cell.dataset.label
        return out
      }, dir)
    for (const [dir, near_, far] of [["ltr", "rightGap", "leftGap"], ["rtl", "leftGap", "rightGap"]]) {
      const cell = await stacked(dir)
      eq(cell.display, "flex", "precondition: the row stacked")
      eq([cell.align, cell.label].join(" "), "end start", dir)
      eq(cell[near_] < 10 && cell[far] > 50, true, `${dir}: ${JSON.stringify(cell)}`)
    }
  })
}

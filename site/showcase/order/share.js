import { money, orderTotals, sanitizeOrder, siteName, vdcCost, vmMonthly } from "./pricing.js"

/* Save and share without a server: a JSON file that re-opens here, a CSV for
   the spreadsheet, a mailto: with the summary, and the order folded
   into the page's own hash. Everything that comes back in goes through
   `sanitizeOrder`; nothing is trusted because it was ours once. */

export const ORDER_FORMAT = 1
const ORDER_KEY = "vanillin.order.draft"

const envelope = (order) => ({
  format: ORDER_FORMAT,
  order: {
    vdcs: order.vdcs,
    vms: order.vms.map((vm) => ({ ...vm, access: { ...vm.access, password: "", script: "" } })),
    draft: order.draft,
    seq: order.seq,
    vmSeq: order.vmSeq,
  },
})

export function serializeOrder(order) {
  return JSON.stringify({ ...envelope(order), savedAt: new Date().toISOString() }, null, 2)
}

export function parseOrder(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error("That file is not JSON.")
  }
  if (raw?.format !== undefined && raw.format !== ORDER_FORMAT) throw new Error(`Unknown order format ${String(raw.format).slice(0, 20)}.`)
  const order = sanitizeOrder(raw)
  if (!order) throw new Error("That file does not hold an order.")
  return order
}

/* A cell that a spreadsheet would run as a formula is quoted first. */
const csvCell = (value) => {
  let s = String(value ?? "")
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function orderCsv(order) {
  const rows = [["kind", "vdc", "name", "site", "cpu_ghz", "ram_gb", "storage_gb", "protection", "image", "size", "count", "monthly_usd"]]
  for (const v of [...order.vdcs, order.draft]) {
    const c = vdcCost(v, order.vms)
    rows.push(["vdc", v.name, v.name, siteName(v.site), v.cpu, v.ram, c.storageGb, c.tier.name, v.image, "", c.vmCount, c.total.toFixed(2)])
    for (const vm of order.vms.filter((m) => m.vdc === v.id)) {
      const monthly = vmMonthly(vm.size) * vm.count
      rows.push(["vm", v.name, vm.name, siteName(v.site), "", "", "", "", vm.image, vm.size, vm.count, monthly.toFixed(2)])
    }
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n"
}

export function download(filename, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function orderSummaryText(order) {
  const all = [...order.vdcs, order.draft]
  const lines = all.map((v) => {
    const c = vdcCost(v, order.vms)
    return `${v.name} · ${siteName(v.site)} · ${v.cpu} GHz · ${v.ram} GB · ${c.storageGb} GB · ${c.tier.name} — ${money(c.total)}/mo`
  })
  const t = orderTotals(order)
  return [...lines, "", `Total ${money(t.total)}/mo before tax, ${money(t.totalWithTax)}/mo with estimated tax.`].join("\n")
}

const MAIL_MAX = 1800
const MAIL_NO_LINK = "\n\nThe order is too long to link from an email: use Copy link or Download JSON on the order page to share it."

function mailBody(order) {
  const summary = orderSummaryText(order)
  const linked = `${summary}\n\nOpen it here: ${shareUrlFor(order)}`
  if (linked.length <= MAIL_MAX) return linked
  const room = MAIL_MAX - MAIL_NO_LINK.length
  const fitted = summary.length <= room ? summary : summary.slice(0, Math.max(0, summary.lastIndexOf("\n", room))).trimEnd()
  return fitted + MAIL_NO_LINK
}

export function mailtoHref(order) {
  const t = orderTotals(order)
  const subject = `Acme Cloud order: ${t.vdcs} vDC${t.vdcs === 1 ? "" : "s"}, ${money(t.total)}/mo`
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody(order))}`
}

/* base64url over UTF-8; `btoa` alone throws on anything outside Latin-1. */
function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text)
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64Url(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/")
  const bin = atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "="))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export const encodeOrder = (order) => toBase64Url(JSON.stringify(envelope(order)))

export function decodeOrder(param) {
  try {
    return sanitizeOrder(JSON.parse(fromBase64Url(param)))
  } catch {
    return null
  }
}

/* `#order?o=…` inside the docs SPA, `#o=…` on the standalone page. */
export function orderFromLocation() {
  const hash = window.location.hash
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : hash.slice(1)
  const param = new URLSearchParams(query).get("o")
  return { linked: param !== null, order: param === null ? null : decodeOrder(param) }
}

const isStandalone = () => /order\.html$/.test(window.location.pathname)

export function shareUrlFor(order) {
  const base = window.location.href.split("#")[0]
  return `${base}#${isStandalone() ? "" : "order?"}o=${encodeOrder(order)}`
}

export const showUrl = (url) => window.history.replaceState(window.history.state, "", url)

export function dropLink() {
  if (!orderFromLocation().linked) return
  showUrl(window.location.href.split("#")[0] + (isStandalone() ? "" : "#order"))
}

export function loadSavedOrder() {
  try {
    const text = localStorage.getItem(ORDER_KEY)
    const order = text ? sanitizeOrder(JSON.parse(text)) : null
    if (order && text !== JSON.stringify(envelope(order))) saveOrder(order)
    return order
  } catch {
    return null
  }
}

export function saveOrder(order) {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(envelope(order)))
    return true
  } catch {
    /* private mode or full: the order lives in memory for this visit */
    return false
  }
}

export function clearSavedOrder() {
  try {
    localStorage.removeItem(ORDER_KEY)
  } catch {
    /* nothing to clear */
  }
}

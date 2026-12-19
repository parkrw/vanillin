import { createRoot } from "react-dom/client"
import "../styles/globals.css"
import "../styles/typeset.css"
import "./site.css"
// styles/van.css is deliberately NOT imported. It is the generator's
// output for the sample van.config.json — a consumer's theme. Importing it
// re-declares :root tokens after globals.css and, at equal specificity, wins on
// source order: it re-themes the site and pins --density-scale so
// [data-density] cannot override it. The kit's docs must render with kit
// defaults. Scoping generated output to a preview container is a task-38 job.
import { ErrorBoundary } from "../ui/error-boundary/error-boundary.jsx"
import { App, reloadPage } from "./app.jsx"

const RELOADED_AT = "pg-chunk-reload"
const RELOAD_EVERY_MS = 10_000

window.addEventListener("vite:preloadError", () => {
  if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < RELOAD_EVERY_MS) return
  sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById("root")).render(
  <ErrorBoundary onRetry={reloadPage}>
    <App />
  </ErrorBoundary>,
)

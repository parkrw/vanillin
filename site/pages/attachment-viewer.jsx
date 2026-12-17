import { useState } from "react"
import { AttachmentViewer, previewable } from "../../ui/attachment-viewer/attachment-viewer.jsx"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/attachment-viewer/attachment-viewer.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const picture = (width, height, hue, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="hsl(${hue} 45% 62%)"/><circle cx="50%" cy="50%" r="${Math.min(width, height) / 4}" fill="hsl(${hue} 45% 38%)"/><text x="50%" y="92%" font-size="${height / 16}" font-family="sans-serif" text-anchor="middle" fill="white">${label}</text></svg>`

const LOG_LINES = Array.from({ length: 40 }, (_, i) => `2026-12-16T09:${String(i).padStart(2, "0")}:00Z boot step ${i + 1} ok`).join("\n")

const SHOT = { id: "shot", name: "console.png", size: 412 * 1024, type: "image/png", note: "you" }
const GRAPH = { id: "graph", name: "graph.webp", size: 2048, type: "image/webp", note: "Dana K" }
const LOG = { id: "log", name: "boot.log", size: LOG_LINES.length, type: "text/plain", note: "Dana K" }
const PDF = { id: "pdf", name: "invoice.pdf", size: 4096, type: "application/pdf" }
const CSV = { id: "csv", name: "usage.csv", size: 12, type: "text/csv" }
const BIG = { id: "big", name: "trace.log", size: 300 * 1024, type: "text/plain" }
const EMPTY = { id: "empty", name: "empty.txt", size: 0, type: "text/plain" }
const GONE = { id: "gone", name: "missing.png", size: 1024, type: "image/png" }
const SLOW = { id: "slow", name: "slow.png", size: 1024, type: "image/png" }
const AR = { id: "ar", name: "لقطة الشاشة.png", size: 90 * 1024, type: "image/png", note: "دانة" }

const bodies = {
  shot: [picture(1920, 1080, 210, "console.png"), "image/svg+xml"],
  graph: [picture(640, 480, 140, "graph.webp"), "image/svg+xml"],
  log: [LOG_LINES, "text/plain"],
  pdf: ["%PDF-1.7", "application/pdf"],
  csv: ["day,gb\n1,12\n", "text/csv"],
  big: ["a" + "é".repeat(150 * 1024) + "tail", "text/plain"],
  empty: ["", "text/plain"],
  slow: [picture(320, 240, 30, "slow.png"), "image/svg+xml"],
  ar: [picture(800, 600, 280, "ar"), "image/svg+xml"],
}

async function load(attachment) {
  if (attachment.id === "gone") throw new Error("attachment not found")
  if (attachment.id === "slow") await new Promise((resolve) => setTimeout(resolve, 400))
  const [body, type] = bodies[attachment.id]
  return new Blob([body], { type })
}

function ViewerDemo({ pg, files, gallery }) {
  const [opened, setOpened] = useState(null)
  return (
    <div className="pg-row" data-pg={pg}>
      {files.map((file) =>
        previewable(file) ? (
          <Button key={file.id} variant="outline" aria-label={`Preview ${file.name}`} onClick={() => setOpened(file)}>
            <bdi>{file.name}</bdi>
          </Button>
        ) : (
          <span key={file.id} className="pg-prose">
            {file.name}
          </span>
        )
      )}
      {opened && <AttachmentViewer attachments={gallery ?? files} start={opened} load={load} onClose={() => setOpened(null)} />}
    </div>
  )
}

export default function AttachmentViewerPage() {
  return (
    <>
      <h2>Attachment Viewer</h2>
      <p>A dialog that shows image and text attachments one at a time, with a fit or actual-size scale, previous and next across the set, and a download button.</p>

      <InstallSnippet slug="attachment-viewer" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const [opened, setOpened] = useState(null)

{files.filter(previewable).map((file) => (
  <Button key={file.id} onClick={() => setOpened(file)}>{file.name}</Button>
))}
{opened && (
  <AttachmentViewer
    attachments={files}
    start={opened}
    load={async (file) => {
      const response = await fetch(file.url)
      if (!response.ok) throw new Error(\`\${file.name} did not load (\${response.status})\`)
      return response.blob()
    }}
    onClose={() => setOpened(null)}
  />
)}`}>
          <ViewerDemo pg="av-default" files={[SHOT, GRAPH, LOG, PDF, CSV]} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Large, empty and missing files</h3>
        <p className="pg-prose">A text file past 256 KB shows its head and points to Download. An empty file says so, and a file that will not load says why.</p>
        <ComponentPreview code={`<AttachmentViewer attachments={[trace, empty, missing]} start={trace} load={load} onClose={close} />`}>
          <ViewerDemo pg="av-edges" files={[BIG, EMPTY, GONE, SLOW]} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>One previewable file</h3>
        <p className="pg-prose">A set whose other files have no preview offers no previous or next.</p>
        <ComponentPreview code={`<AttachmentViewer attachments={[graph, invoice]} start={graph} load={load} onClose={close} />`}>
          <ViewerDemo pg="av-one" files={[GRAPH, PDF]} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Outside the gallery</h3>
        <p className="pg-prose">A file the attachments list leaves out opens alone, with no previous or next.</p>
        <ComponentPreview code={`<AttachmentViewer attachments={[shot, graph]} start={log} load={load} onClose={close} />`}>
          <ViewerDemo pg="av-alone" files={[LOG]} gallery={[SHOT, GRAPH]} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <AttachmentViewer attachments={files} start={opened} load={load} onClose={close} />
</div>`}>
          <div dir="rtl">
            <ViewerDemo pg="av-rtl" files={[AR, SHOT, LOG]} />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { AttachmentViewer, previewable } from "./ui/attachment-viewer/attachment-viewer"
import "./ui/attachment-viewer/attachment-viewer.css"`}>
          <ViewerDemo pg="av-usage" files={[GRAPH]} />
        </ComponentPreview>
      </section>

      <ApiReference title="AttachmentViewer" props={[
        { name: "attachments", type: "{ id, name, type, size?, note? }[]", description: "The set to step through; files that are not image/* or text/* are skipped" },
        { name: "start", type: "attachment", description: "The file shown first; one missing from attachments opens alone" },
        { name: "load", type: "(attachment) => Promise<Blob>", description: "Fetches a file's bytes for the preview and for Download; a rejection's message is shown in the viewer" },
        { name: "onClose", type: "() => void", description: "Called by Close, Escape and an outside click; unmount the viewer here" },
        { name: "className", type: "string", description: "Additional CSS classes on the dialog" },
      ]} />
    </>
  )
}

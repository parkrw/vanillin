import { useState } from "react"
import {
  AttachmentInput,
  StagedAttachments,
  useStagedAttachments,
} from "../../ui/attachment-input/attachment-input.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Textarea } from "../../ui/textarea/textarea.jsx"
import "../../ui/attachment/attachment.css"
import "../../ui/attachment-input/attachment-input.css"
import "../../ui/button/button.css"
import "../../ui/textarea/textarea.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

let uploads = 0

function demoUpload(file, { signal }) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (/\.exe$/i.test(file.name)) reject(new Error("Programs cannot be attached"))
      else if (file.size > 10 * 1024 * 1024) reject(new Error("Files over 10 MB cannot be attached"))
      else resolve({ id: `upload-${++uploads}` })
    }, 1200)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

function Composer({ pg, dir, max = 4 }) {
  const files = useStagedAttachments(demoUpload, { max })
  const [sent, setSent] = useState("")
  return (
    <div data-pg={pg} dir={dir} style={{ display: "grid", gap: "0.5rem", width: "100%", maxWidth: "32rem" }}>
      <StagedAttachments staged={files.staged} onRemove={files.remove} />
      <AttachmentInput max={files.room} onFiles={files.add}>
        <Textarea aria-label="Message" placeholder="Write a message, or drop files here" rows={2} />
      </AttachmentInput>
      <div className="pg-row">
        <Button
          size="sm"
          disabled={!files.settled || files.ids.length === 0}
          onClick={() => {
            setSent(files.ids.join(", "))
            files.clear()
          }}
        >
          Send
        </Button>
        <output aria-label="Sent">{sent}</output>
      </div>
    </div>
  )
}

function Picked({ pg, ...props }) {
  const [names, setNames] = useState([])
  return (
    <div data-pg={pg} style={{ display: "grid", gap: "0.5rem", width: "100%", maxWidth: "32rem" }}>
      <AttachmentInput {...props} onFiles={(picked) => setNames((held) => [...held, ...picked.map((file) => file.name)])}>
        <Textarea aria-label="Note" rows={2} />
      </AttachmentInput>
      <output aria-label="Taken">{names.join(",")}</output>
    </div>
  )
}

export default function AttachmentInputPage() {
  return (
    <>
      <h2>Attachment Input</h2>
      <p>A file input that takes files from a button, a drop or a paste, and a list that uploads each one, shows its progress or the reason it was refused, and cancels it when removed.</p>

      <InstallSnippet slug="attachment-input" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const files = useStagedAttachments(upload, { max: 4 })

<StagedAttachments staged={files.staged} onRemove={files.remove} />
<AttachmentInput max={files.room} onFiles={files.add}>
  <Textarea aria-label="Message" />
</AttachmentInput>
<Button disabled={!files.settled || files.ids.length === 0} onClick={() => send(files.ids)}>
  Send
</Button>`}>
          <Composer pg="attachment-input-composer" />
        </ComponentPreview>
        <p>
          Each file uploads as soon as it is taken. <code>settled</code> is true once every upload has answered an id, so the send waits for them, and a refused upload holds it, and keeps its slot, until the file is removed. With nothing staged, <code>settled</code> is true and <code>ids</code> is empty. Removing a file still uploading aborts its upload.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { AttachmentInput, StagedAttachments, useStagedAttachments } from "./ui/attachment-input/attachment-input"
import "./ui/attachment/attachment.css"
import "./ui/attachment-input/attachment-input.css"

async function upload(file, { signal }) {
  const response = await fetch("/uploads", { method: "POST", body: file, signal })
  if (!response.ok) throw new Error(response.status === 413 ? "File too large" : "Upload failed")
  return response.json() // { id }
}

const files = useStagedAttachments(upload, { max: 4 })

<StagedAttachments staged={files.staged} onRemove={files.remove} />
<AttachmentInput max={files.room} onFiles={files.add}>
  <Textarea aria-label="Message" />
</AttachmentInput>`}>
          <Composer pg="attachment-input-usage" />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Accepted types</h3>
        <ComponentPreview code={`<AttachmentInput accept=".png,.log" onFiles={take}>
  <Textarea aria-label="Note" />
</AttachmentInput>`}>
          <Picked pg="attachment-input-accept" accept=".png,.log" />
        </ComponentPreview>
        <p>
          <code>accept</code> filters the picker, a drop and a paste alike. A pasted image is taken; a paste that carries text is left to the field, so copying a cell from a spreadsheet types its text.
        </p>
      </section>

      <section className="pg-section">
        <h3>Limit</h3>
        <ComponentPreview code={`<AttachmentInput max={1} onFiles={take}>…</AttachmentInput>
<AttachmentInput max={0} onFiles={take}>…</AttachmentInput>`}>
          <div style={{ display: "grid", gap: "1rem", width: "100%" }}>
            <Picked pg="attachment-input-max-one" max={1} />
            <Picked pg="attachment-input-max-zero" max={0} />
          </div>
        </ComponentPreview>
        <p>
          <code>max</code> caps how many files one pick, drop or paste hands over; at <code>0</code> the button turns off, keeping its focus, and drops and pastes are ignored. Pass <code>room</code> from <code>useStagedAttachments</code> to cap the whole message.
        </p>
      </section>

      <section className="pg-section">
        <h3>Disabled</h3>
        <ComponentPreview code={`<AttachmentInput disabled onFiles={take}>…</AttachmentInput>`}>
          <Picked pg="attachment-input-disabled" disabled />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <StagedAttachments staged={files.staged} onRemove={files.remove} />
  <AttachmentInput max={files.room} onFiles={files.add}>…</AttachmentInput>
</div>`}>
          <Composer pg="attachment-input-rtl" dir="rtl" />
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "AttachmentInput: onFiles", type: "(files: File[]) => void", description: "Called with the files a pick, drop or paste hands over" },
        { name: "AttachmentInput: accept", type: "string", description: "Extensions and MIME types the picker, a drop and a paste take" },
        { name: "AttachmentInput: max", type: "number", description: "Most files one pick, drop or paste hands over; 0 turns the input off" },
        { name: "AttachmentInput: disabled", type: "boolean", default: "false", description: "Turns the button off and ignores drops and pastes" },
        { name: "AttachmentInput: label", type: "string", default: '"Attach files"', description: "Accessible name of the button" },
        { name: "useStagedAttachments(upload, { max, initial })", type: "hook", description: "upload(file, { signal }) resolves { id } or rejects with the reason the card shows; initial is read once, at mount; returns staged, add, remove, clear, ids, settled and room" },
        { name: "useAttachmentTarget(onFiles, options)", type: "hook", description: "AttachmentInput's pick, drop and paste for a layout of your own. options are accept, max, disabled and the element's own drag, drop and paste handlers; returns targetProps for the element that takes files, triggerProps for a button and inputProps for the hidden file input" },
        { name: "StagedAttachments: staged", type: "Staged[]", description: "The hook's staged list; renders nothing when empty" },
        { name: "StagedAttachments: onRemove", type: "(key: string) => void", description: "Called with a file's key when its remove button is pressed" },
        { name: "StagedAttachments: formatSize", type: "(bytes: number) => string", default: "formatBytes", description: "Formats an uploaded file's size" },
        { name: "StagedAttachments: label, uploadingLabel, removeLabel", type: "string, string, (name) => string", description: "The group's name, the text while uploading, and each remove button's name" },
      ]} />
    </>
  )
}

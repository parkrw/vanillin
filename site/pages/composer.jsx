import { useRef, useState } from "react"
import { useStagedAttachments } from "../../ui/attachment-input/attachment-input.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import { Composer } from "../../ui/composer/composer.jsx"
import { RichText } from "../../ui/rich-text/rich-text.jsx"
import "../../ui/checkbox/checkbox.css"
import "../../ui/composer/composer.css"
import "../../ui/rich-text/rich-text.css"
import { Label } from "../../ui/label/label.jsx"
import "../../ui/label/label.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const fill = { display: "grid", gap: "0.75rem", inlineSize: "100%", maxInlineSize: "40rem" }

let uploads = 0

function demoUpload(file, { signal }) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (/\.exe$/i.test(file.name)) reject(new Error("Programs cannot be attached"))
      else resolve({ id: `upload-${++uploads}` })
    }, 800)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 600))

function Sent({ message }) {
  return (
    <output aria-label="Sent">
      {message && (
        <>
          <RichText text={message.body} format={message.format} />
          {message.attachmentIds.join(", ")}
        </>
      )}
    </output>
  )
}

function Reply({ pg, dir, upload, ...props }) {
  const files = useStagedAttachments(demoUpload, { max: 4 })
  const [sent, setSent] = useState(null)
  return (
    <div data-pg={pg} dir={dir} style={fill}>
      <Composer
        {...props}
        files={upload ? files : undefined}
        onSend={async (message) => {
          await pause()
          setSent(message)
          return true
        }}
      />
      <Sent message={sent} />
    </div>
  )
}

function Refusable() {
  const [refuse, setRefuse] = useState(true)
  const [sent, setSent] = useState(null)
  return (
    <div data-pg="cp-refused" style={fill}>
      <Composer
        label="Reply to a closed ticket"
        minLines={3}
        onSend={async (message) => {
          await pause()
          if (refuse) return false
          setSent(message)
          return true
        }}
      >
        <Label className="pg-row">
          <Checkbox checked={refuse} onCheckedChange={setRefuse} />
          Refuse it
        </Label>
      </Composer>
      <Sent message={sent} />
    </div>
  )
}

function Macros() {
  const composer = useRef(null)
  return (
    <div data-pg="cp-ref" style={fill}>
      <div className="pg-row">
        <Button variant="outline" size="sm" onClick={() => composer.current.focus()}>Reply</Button>
        <Button variant="outline" size="sm" onClick={() => composer.current.append("Thanks for waiting.\nThe fix is *live*.")}>
          Insert macro
        </Button>
      </div>
      <Composer ref={composer} label="Reply with a macro" minLines={4} onSend={() => true} />
    </div>
  )
}

const ARABIC = {
  toolbar: "التنسيق",
  bold: "غامق",
  italic: "مائل",
  underline: "تسطير",
  strike: "يتوسطه خط",
  bullet: "قائمة نقطية",
  numbered: "قائمة مرقمة",
  check: "قائمة مهام",
  link: "رابط",
  code: "رمز",
  quote: "اقتباس",
  attach: "إرفاق ملفات",
  send: "إرسال",
  sending: "جارٍ الإرسال",
  height: "ارتفاع مربع الرسالة",
}

export default function ComposerPage() {
  return (
    <>
      <h2>Composer</h2>
      <p>A message editor with formatting, attachments, a length limit, a height the reader can drag, and a draft that outlasts a reload.</p>

      <InstallSnippet slug="composer" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const files = useStagedAttachments(upload, { max: 4 })

<Composer
  label="Reply"
  placeholder="Write a reply"
  files={files}
  draftKey={\`reply:\${ticket.id}\`}
  draftOwner={user.id}
  onSend={async (message) => (await postReply(ticket.id, message)).ok}
/>`}>
          <Reply pg="cp-default" upload label="Reply" placeholder="Write a reply" draftKey="pg-composer-default" draftOwner="demo" />
        </ComponentPreview>
        <p>
          <code>onSend</code> is given <code>{"{ body, format, attachmentIds }"}</code>. Store the body with its format and show it with <a href="#rich-text">Rich Text</a>. ⌘ Enter on Apple platforms and Ctrl Enter elsewhere sends. The same keys with Shift check or uncheck the checklist item at the caret.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Composer } from "./ui/composer/composer"
import { useStagedAttachments } from "./ui/attachment-input/attachment-input"
import "./ui/composer/composer.css"

<Composer label="Reply" onSend={send} />`}>
          <Reply pg="cp-usage" label="Short reply" minLines={3} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>When a send fails</h3>
        <ComponentPreview code={`<Composer
  label="Reply"
  onSend={async (message) => {
    const response = await postReply(message)
    if (!response.ok) showError(response)
    return response.ok
  }}
/>`}>
          <Refusable />
        </ComponentPreview>
        <p>
          The box empties only when <code>onSend</code> answers something truthy. A falsy answer or a rejection keeps the text, the files and the draft, so show the reason yourself. Text typed and files added while a send is on its way stay in the box. Send is held until <code>onSend</code> answers, also in a box reopened on the same draft, so time out a request that may never end.
        </p>
        <p>
          A reply can be stored and its answer still be lost on the way back. The message then stays in the box, and a second send stores it twice unless your server recognizes it: send an id you keep until a send is accepted, and drop a repeat.
        </p>
      </section>

      <section className="pg-section">
        <h3>Drafts</h3>
        <ComponentPreview defaultTab="code" code={`<Composer
  label="Reply"
  draftKey={\`reply:\${ticket.id}\`}
  draftOwner={user.id}
  onSend={send}
/>`}>
          <Reply pg="cp-draft" label="Reply with a draft" minLines={3} draftKey="pg-composer-draft" draftOwner="demo" />
        </ComponentPreview>
        <p>
          With a <code>draftKey</code> the text is held in <code>sessionStorage</code> as it is typed, for this tab alone, until a send is accepted. Pass the signed-in user as <code>draftOwner</code>: a draft left by anyone else is never shown, and typing over it replaces it. Another key or owner loads its own draft and clears the files, which are not held. Two boxes shown on one draft do not follow each other: the one typed in last is held.
        </p>
      </section>

      <section className="pg-section">
        <h3>Plain text</h3>
        <ComponentPreview code={`<Composer label="Note" formatting={false} onSend={send} />`}>
          <Reply pg="cp-plain" label="Note" placeholder="Add a note" formatting={false} minLines={3} />
        </ComponentPreview>
        <p>Without formatting the box is a textarea, the toolbar is gone, and the body is sent as typed, less the space around it, with no <code>format</code>.</p>
      </section>

      <section className="pg-section">
        <h3>Length limit</h3>
        <ComponentPreview code={`<Composer label="Reply" maxLength={40} onSend={send} />`}>
          <Reply pg="cp-limit" label="Limited reply" maxLength={40} minLines={3} />
        </ComponentPreview>
        <p><code>maxLength</code> counts the body as it is sent, so the markers that bold, links and lists are written with count too. Check the length on your server as well.</p>
      </section>

      <section className="pg-section">
        <h3>Focus and append</h3>
        <ComponentPreview code={`const composer = useRef(null)

<Button onClick={() => composer.current.focus()}>Reply</Button>
<Button onClick={() => composer.current.append(macro.text)}>Insert macro</Button>
<Composer ref={composer} label="Reply" onSend={send} />`}>
          <Macros />
        </ComponentPreview>
        <p><code>focus()</code> returns to the caret's last place, or to the end of the text. <code>append(text)</code> adds plain text below what is there, after a blank line.</p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Composer label="رد" placeholder="اكتب ردًا" labels={arabic} files={files} onSend={send} />
</div>`}>
          <Reply pg="cp-rtl" dir="rtl" upload label="رد" placeholder="اكتب ردًا" labels={ARABIC} minLines={4} />
        </ComponentPreview>
        <p>Typed text takes its direction from its own first letter, and an empty box from the page.</p>
      </section>

      <section className="pg-section">
        <h3>Pasting</h3>
        <p>
          Pasted and dropped markup is read in an inert document and rebuilt from the formatting the editor offers. Scripts, images, styles and handlers are dropped, and a link keeps its address only when it is http:, https: or mailto:. A paste that carries text beside an image keeps the text; an image alone is attached.
        </p>
      </section>

      <ApiReference props={[
        { name: "label", type: "string", description: "Accessible name of the box" },
        { name: "onSend", type: "({ body, format, attachmentIds }) => boolean | Promise<boolean>", description: "A truthy answer empties the box; anything else keeps it. format is md, or undefined without formatting" },
        { name: "placeholder", type: "string", description: "Shown while the box is empty" },
        { name: "formatting", type: "boolean", default: "true", description: "The formatted box and its toolbar, or a plain textarea" },
        { name: "files", type: "ReturnType<typeof useStagedAttachments>", description: "Turns on Attach, drop and paste of files. Send waits until every file is settled" },
        { name: "accept", type: "string", description: "Extensions and MIME types the picker, a drop and a paste take" },
        { name: "maxLength", type: "number", description: "Most characters in the body, markers included. Past it the box is invalid, says by how much, and holds Send" },
        { name: "minLines", type: "number", default: "6", description: "Opening height in lines, and the least the grip allows" },
        { name: "draftKey", type: "string", description: "Holds the text in sessionStorage under this key. Without it nothing is held" },
        { name: "draftOwner", type: "string | number", description: "Whose draft it is. A draft held for another owner never loads" },
        { name: "labels", type: "object", description: "Replaces any of the composer's own words: toolbar, each tool, attach, send, sending, height, lines(count), over(count), checked, unchecked, linkAddress, linkSave, linkCancel, linkRefused(address)" },
        { name: "children", type: "ReactNode", description: "Placed in the footer, after Attach" },
        { name: "ref", type: "Ref<{ focus(): void, append(text: string): void }>", description: "Moves focus into the box, or adds plain text below what is there" },
        { name: "className", type: "string", description: "Additional CSS classes on the root" },
      ]} />
    </>
  )
}

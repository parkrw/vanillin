import { useState } from "react"
import { ShortcutsDialog, useShortcuts, sendKeys, isSendShortcut } from "../../ui/shortcuts/shortcuts.jsx"
import "../../ui/shortcuts/shortcuts.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import "../../ui/checkbox/checkbox.css"
import { Textarea } from "../../ui/textarea/textarea.jsx"
import "../../ui/textarea/textarea.css"
import { Kbd } from "../../ui/kbd/kbd.jsx"
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle } from "../../ui/dialog/dialog.jsx"
import { DirectionProvider } from "../../lib/direction.jsx"
import { Label } from "../../ui/label/label.jsx"
import "../../ui/label/label.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

function Inbox() {
  const [pressed, setPressed] = useState([])
  const [listing, setListing] = useState(false)
  const record = (key) => () => setPressed((keys) => [...keys, key])
  const shortcuts = [
    { key: "j", description: "Next message", repeat: true, run: record("j") },
    { key: "k", description: "Previous message", repeat: true, run: record("k") },
    { key: "o", description: "Open message", run: record("o") },
    { key: "x", description: "Pick message", run: record("x") },
    { key: ["?", "h"], description: "Show shortcuts", run: () => setListing(true) },
  ]
  useShortcuts(shortcuts)
  return (
    <div style={{ display: "grid", gap: "0.75rem" }} data-pg="sc-default">
      <div className="pg-row">
        <Label className="pg-row">
          <Checkbox data-pg="sc-pick" />
          Pick
        </Label>
        <Button variant="outline" onClick={() => setListing(true)} data-pg="sc-show">
          Show shortcuts
        </Button>
        <Dialog>
          <DialogTrigger as={Button} variant="outline" data-pg="sc-layer-open">
            Open a dialog
          </DialogTrigger>
          <DialogContent data-pg="sc-layer">
            <DialogHeader>
              <DialogTitle>A layer above the page</DialogTitle>
            </DialogHeader>
            <p>Every shortcut waits while this is open.</p>
          </DialogContent>
        </Dialog>
      </div>
      <Textarea aria-label="Note" placeholder="Typing here runs no shortcut" data-pg="sc-note" />
      <p>
        Pressed: <output aria-label="Pressed" data-pg="sc-pressed">{pressed.join(" ")}</output>
      </p>
      <ShortcutsDialog open={listing} onOpenChange={setListing} shortcuts={shortcuts} data-pg="sc-dialog" />
    </div>
  )
}

function Composer() {
  const [sent, setSent] = useState("")
  const [draft, setDraft] = useState("")
  const keys = sendKeys()
  return (
    <div style={{ display: "grid", gap: "0.75rem" }} data-pg="sc-send">
      <Textarea
        aria-label="Reply"
        aria-keyshortcuts={keys}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (!isSendShortcut(event)) return
          event.preventDefault()
          setSent(draft)
          setDraft("")
        }}
        data-pg="sc-reply"
      />
      <p>
        {keys.split("+").map((key) => (
          <Kbd key={key}>{key === "Meta" ? "⌘" : key === "Control" ? "Ctrl" : key}</Kbd>
        ))}{" "}
        sends. Sent: <output data-pg="sc-sent">{sent}</output>
      </p>
    </div>
  )
}

function RtlListing() {
  const [open, setOpen] = useState(false)
  return (
    <DirectionProvider dir="rtl">
      <Button variant="outline" onClick={() => setOpen(true)} data-pg="sc-rtl-show">
        عرض الاختصارات
      </Button>
      <ShortcutsDialog
        open={open}
        onOpenChange={setOpen}
        shortcuts={[
          { key: "j", description: "الرسالة التالية" },
          { key: "k", description: "الرسالة السابقة" },
        ]}
        data-pg="sc-rtl"
      />
    </DirectionProvider>
  )
}

export default function ShortcutsPage() {
  return (
    <>
      <h2>Shortcuts</h2>
      <p>
        Single-key shortcuts for keyboard-heavy screens, a dialog that lists them, and the platform's send chord.
      </p>

      <InstallSnippet slug="shortcuts" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`const shortcuts = [
  { key: "j", description: "Next message", repeat: true, run: next },
  { key: "k", description: "Previous message", repeat: true, run: previous },
  { key: "o", description: "Open message", run: open },
  { key: "x", description: "Pick message", run: pick },
  { key: ["?", "h"], description: "Show shortcuts", run: () => setListing(true) },
]
useShortcuts(shortcuts)

<ShortcutsDialog open={listing} onOpenChange={setListing} shortcuts={shortcuts} />`}>
          <Inbox />
        </ComponentPreview>
        <p>
          Press <Kbd>j</Kbd>, <Kbd>k</Kbd>, <Kbd>o</Kbd> or <Kbd>x</Kbd> anywhere on this page, then <Kbd>?</Kbd> for the list.
          A letter waits while a text field, a menu or a list box holds focus, while Ctrl, Alt, ⌘ or
          Shift is held (Shift still reaches <Kbd>?</Kbd> and other keys that are not letters), during an IME composition, and while a modal dialog is open; a checkbox or a button
          holding focus lets it through. On a layout without Latin letters the physical key runs the
          shortcut, so <Kbd>j</Kbd> works on a Russian keyboard. A held key repeats only a shortcut
          with <code>repeat</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { useShortcuts, ShortcutsDialog } from "./ui/shortcuts/shortcuts"
import "./ui/shortcuts/shortcuts.css"

useShortcuts([{ key: "j", description: "Next", run: next }])`}>
          <Kbd>j</Kbd>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Send</h3>
        <ComponentPreview code={`<Textarea
  aria-keyshortcuts={sendKeys()}
  onKeyDown={(event) => {
    if (isSendShortcut(event)) send()
  }}
/>`}>
          <Composer />
        </ComponentPreview>
        <p>
          <code>isSendShortcut</code> is ⌘ Enter on Apple platforms and Ctrl Enter elsewhere, with no other
          modifier. <code>sendKeys</code> names the same chord in <code>aria-keyshortcuts</code> form.
        </p>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<DirectionProvider dir="rtl">
  <ShortcutsDialog open={open} onOpenChange={setOpen} shortcuts={shortcuts} />
</DirectionProvider>`}>
          <RtlListing />
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "useShortcuts: shortcuts", type: "{ key, description, run, repeat }[]", description: "key is a key name or an array of them; a letter is lowercase, and Enter or Space runs only while no control holds focus. run(event) returning false passes the key on. repeat lets a held key run it again" },
        { name: "ShortcutsDialog: shortcuts", type: "{ key, description }[]", description: "One row per entry, its keys drawn with Kbd; the array useShortcuts takes fits as is" },
        { name: "ShortcutsDialog: open", type: "boolean", description: "Controlled open state" },
        { name: "ShortcutsDialog: defaultOpen", type: "boolean", default: "false", description: "Uncontrolled initial open state" },
        { name: "ShortcutsDialog: onOpenChange", type: "(open: boolean) => void", description: "Called with false when Escape, the close button or a click outside closes it; focus goes back to where it was" },
        { name: "sendKeys", type: "(navigator?) => string", description: "\"Meta+Enter\" on Apple platforms, \"Control+Enter\" elsewhere" },
        { name: "isSendShortcut", type: "(event, navigator?) => boolean", description: "Whether a keydown is the platform's send chord and nothing more" },
      ]} />
    </>
  )
}

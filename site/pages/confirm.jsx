import { useState } from "react"
import { useConfirm, useDiscardGuard, usePrompt } from "../../ui/confirm/confirm.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Input } from "../../ui/input/input.jsx"
import "../../ui/confirm/confirm.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const show = (answer) => (answer === null ? "null" : JSON.stringify(answer))

function ConfirmDemo({ pg }) {
  const [confirm, dialog] = useConfirm()
  const [answer, setAnswer] = useState("none")
  return (
    <div className="pg-row" data-pg={pg}>
      <Button
        variant="outline"
        onClick={async () =>
          setAnswer(show(await confirm({ title: "Archive this project?", message: "Members lose access.\n\nYou can restore it for 30 days." })))
        }
      >
        Archive project
      </Button>
      <span className="pg-prose" data-pg={`${pg}-answer`}>answer: {answer}</span>
      {dialog}
    </div>
  )
}

function TypedDemo() {
  const [confirm, dialog] = useConfirm()
  const [answer, setAnswer] = useState("none")
  const [submits, setSubmits] = useState(0)
  return (
    <form
      className="pg-row"
      data-pg="cf-typed"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmits((n) => n + 1)
      }}
    >
      <Button
        type="button"
        variant="destructive"
        onClick={async () =>
          setAnswer(
            show(
              await confirm({
                title: "Delete ann@example.com?",
                message: "Their orders stay; the account cannot be restored.",
                confirmLabel: "Delete account",
                danger: true,
                typed: "ann@example.com",
              })
            )
          )
        }
      >
        Delete account
      </Button>
      <span className="pg-prose" data-pg="cf-typed-answer">answer: {answer}</span>
      <span className="pg-prose" data-pg="cf-typed-submits">submitted {submits}</span>
      {dialog}
    </form>
  )
}

function PromptDemo() {
  const [prompt, dialog] = usePrompt()
  const [answer, setAnswer] = useState("none")
  return (
    <div className="pg-row" data-pg="cf-prompt">
      <Button
        variant="outline"
        onClick={async () =>
          setAnswer(
            show(
              await prompt({
                title: "Refund order 1042?",
                label: "Reason",
                required: true,
                maxLength: 200,
                danger: true,
                validate: (text) => (/^\d+$/.test(text) ? "Write a reason, not a number" : null),
              })
            )
          )
        }
      >
        Refund order
      </Button>
      <span className="pg-prose" data-pg="cf-prompt-answer">answer: {answer}</span>
      {dialog}
    </div>
  )
}

function RenameDemo() {
  const [prompt, dialog] = usePrompt()
  const [name, setName] = useState("web-01")
  const [answer, setAnswer] = useState("none")
  return (
    <div className="pg-row" data-pg="cf-rename">
      <Button
        variant="outline"
        onClick={async () => {
          const next = await prompt({ title: "Rename server", label: "Name", initial: name, confirmLabel: "Rename" })
          setAnswer(show(next))
          if (next) setName(next)
        }}
      >
        Rename {name}
      </Button>
      <span className="pg-prose" data-pg="cf-rename-answer">answer: {answer}</span>
      {dialog}
    </div>
  )
}

function GuardDemo() {
  const [text, setText] = useState("")
  const [left, setLeft] = useState(0)
  const [leave, dialog] = useDiscardGuard(text !== "", () => {
    setText("")
    setLeft((n) => n + 1)
  }, "The note you typed is lost.")
  return (
    <div className="pg-row" data-pg="cf-guard">
      <Input aria-label="Note" value={text} onChange={(event) => setText(event.target.value)} />
      <Button variant="outline" onClick={leave}>
        Close editor
      </Button>
      <span className="pg-prose" data-pg="cf-guard-left">left {left}</span>
      {dialog}
    </div>
  )
}

export default function ConfirmPage() {
  return (
    <>
      <h2>Confirm</h2>
      <p>Ask a question from an event handler and await the answer. A confirm resolves true or false, a prompt resolves the trimmed text or null, and a discard guard asks before leaving an edited form.</p>

      <InstallSnippet slug="confirm" />

      <section className="pg-section">
        <h3>Confirm</h3>
        <ComponentPreview code={`const [confirm, dialog] = useConfirm()

<Button onClick={async () => {
  if (await confirm({ title: "Archive this project?", message: "Members lose access." })) archive()
}}>
  Archive project
</Button>
{dialog}`}>
          <ConfirmDemo pg="cf-confirm" />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Typed confirmation</h3>
        <ComponentPreview code={`await confirm({
  title: "Delete ann@example.com?",
  confirmLabel: "Delete account",
  danger: true,
  typed: "ann@example.com",
})`}>
          <div>
            <p className="pg-prose">
              The button stays disabled until the typed text matches, and Enter never confirms, so the press stays deliberate.
            </p>
            <TypedDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Prompt</h3>
        <ComponentPreview code={`const [prompt, dialog] = usePrompt()

const reason = await prompt({
  title: "Refund order 1042?",
  label: "Reason",
  required: true,
  maxLength: 200,
  danger: true,
  validate: (text) => (/^\\d+$/.test(text) ? "Write a reason, not a number" : null),
})
if (reason !== null) refund(reason)`}>
          <PromptDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Starting value</h3>
        <ComponentPreview code={`const name = await prompt({ title: "Rename server", label: "Name", initial: "web-01" })`}>
          <RenameDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Discard guard</h3>
        <ComponentPreview code={`const [leave, dialog] = useDiscardGuard(dirty, close, "The note you typed is lost.")

<Button onClick={leave}>Close editor</Button>
{dialog}`}>
          <div>
            <p className="pg-prose">
              Leaving a clean form calls <code>onLeave</code> at once. An edited one asks first, with Keep editing and Discard.
            </p>
            <GuardDemo />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Button onClick={() => confirm({ title: "Archive this project?" })}>Archive project</Button>
  {dialog}
</div>`}>
          <div dir="rtl">
            <ConfirmDemo pg="cf-rtl" />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "useConfirm()", type: "[confirm, dialog]", description: "confirm(options) resolves true on the answering button, and false on Cancel, Escape, an outside click, a second ask or unmount; render dialog once" },
        { name: "usePrompt()", type: "[prompt, dialog]", description: "prompt(options) resolves the trimmed text, empty included, and null wherever confirm resolves false" },
        { name: "useDiscardGuard(dirty, onLeave, message?)", type: "[leave, dialog]", description: "leave() calls onLeave at once when dirty is false, and asks Keep editing or Discard otherwise" },
        { name: "title", type: "ReactNode", description: "The question; names the dialog" },
        { name: "message", type: "string", description: "Detail under the title; line breaks are kept" },
        { name: "confirmLabel", type: "string", default: '"Confirm"', description: "The answering button" },
        { name: "cancelLabel", type: "string", default: '"Cancel"', description: "The dismissing button" },
        { name: "danger", type: "boolean", default: "false", description: "Paint the answering button destructive; Enter in a prompt no longer answers" },
        { name: "typed", type: "string", description: "Confirm only: text the trimmed field must equal before the button enables" },
        { name: "typedLabel", type: "string", default: '"Type <typed> to confirm"', description: "Confirm only: the typed field's label" },
        { name: "label", type: "string", description: "Prompt only: the field's label" },
        { name: "required", type: "boolean", default: "false", description: "Prompt only: hold the button while the trimmed text is empty" },
        { name: "maxLength", type: "number", description: "Prompt only: cap the field's length" },
        { name: "initial", type: "string", default: '""', description: "Prompt only: the field's starting text" },
        { name: "validate", type: "(text: string) => string | null", description: "Prompt only: a message holds the button and shows under the field" },
      ]} />
    </>
  )
}

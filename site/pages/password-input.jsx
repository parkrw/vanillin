import { useState } from "react"
import { PasswordInput } from "../../ui/password-input/password-input.jsx"
import { Field, FieldDescription, FieldError, FieldLabel } from "../../ui/field/field.jsx"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import "../../ui/password-input/password-input.css"
import "../../ui/field/field.css"
import "../../ui/label/label.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const NARROW = { maxWidth: "24rem" }

export default function PasswordInputPage() {
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shared, setShared] = useState(false)

  return (
    <>
      <h2>Password Input</h2>
      <p>A password field with a button that shows and hides what was typed. A shown password is masked on its form's <code>submit</code> event and shown again if the page stays. A script's <code>form.submit()</code> fires no such event, so call <code>form.requestSubmit()</code> instead.</p>

      <InstallSnippet slug="password-input" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<PasswordInput aria-label="Password" autoComplete="current-password" />`}>
          <div className="pg-row" style={NARROW} data-pg="pw-default">
            <PasswordInput aria-label="Password" autoComplete="current-password" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { PasswordInput } from "./ui/password-input/password-input"
import "./ui/password-input/password-input.css"

<PasswordInput aria-label="Password" autoComplete="current-password" />`}>
          <div className="pg-row" style={NARROW}>
            <PasswordInput aria-label="Password" autoComplete="current-password" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>In a field</h3>
        <ComponentPreview code={`<Field>
  <FieldLabel htmlFor="new-password">New password</FieldLabel>
  <PasswordInput id="new-password" aria-describedby="new-password-hint" autoComplete="new-password" />
  <FieldDescription id="new-password-hint">12 to 64 characters.</FieldDescription>
</Field>`}>
          <div style={NARROW} data-pg="pw-field">
            <Field>
              <FieldLabel htmlFor="pw-new">New password</FieldLabel>
              <PasswordInput id="pw-new" aria-describedby="pw-new-hint" autoComplete="new-password" />
              <FieldDescription id="pw-new-hint">12 to 64 characters.</FieldDescription>
            </Field>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Invalid</h3>
        <ComponentPreview code={`<Field data-invalid>
  <FieldLabel htmlFor="current-password">Password</FieldLabel>
  <PasswordInput id="current-password" aria-invalid="true" aria-describedby="current-password-error" />
  <FieldError id="current-password-error">That password is incorrect.</FieldError>
</Field>`}>
          <div style={NARROW} data-pg="pw-invalid">
            <Field data-invalid>
              <FieldLabel htmlFor="pw-current">Password</FieldLabel>
              <PasswordInput
                id="pw-current"
                aria-invalid="true"
                aria-describedby="pw-current-error"
                defaultValue="hunter2"
              />
              <FieldError id="pw-current-error">That password is incorrect.</FieldError>
            </Field>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Disabled</h3>
        <ComponentPreview code={`<PasswordInput aria-label="Password" defaultValue="hunter2" defaultVisible disabled />`}>
          <div className="pg-row" style={NARROW} data-pg="pw-disabled">
            <PasswordInput aria-label="Password" defaultValue="hunter2" defaultVisible disabled />
          </div>
        </ComponentPreview>
        <ComponentPreview code={`<PasswordInput aria-label="Password" disabled={submitting} />`}>
          <div>
            <p className="pg-prose">A disabled field masks its password. An uncontrolled one stays masked when it is enabled again, as after a rejected sign-in.</p>
            <div className="pg-row" style={NARROW} data-pg="pw-busy">
              <PasswordInput aria-label="Password" defaultValue="hunter2" disabled={busy} />
              <Button variant="outline" onClick={() => setBusy((b) => !b)}>{busy ? "Enable" : "Disable"}</Button>
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Controlled</h3>
        <ComponentPreview code={`const [visible, setVisible] = useState(false)

<PasswordInput aria-label="New password" visible={visible} onVisibleChange={setVisible} />
<PasswordInput aria-label="Confirm password" visible={visible} onVisibleChange={setVisible} />`}>
          <div style={NARROW} data-pg="pw-controlled">
            <p className="pg-prose">One state reveals both fields, so the two can be compared.</p>
            <div style={{ display: "grid", gap: "0.5rem" }}>
              <PasswordInput aria-label="New password" visible={visible} onVisibleChange={setVisible} />
              <PasswordInput aria-label="Confirm password" visible={visible} onVisibleChange={setVisible} />
            </div>
            <span className="pg-prose" data-pg="pw-controlled-state">{visible ? "visible" : "hidden"}</span>
          </div>
        </ComponentPreview>
        <ComponentPreview code={`<PasswordInput aria-label="New password" visible={visible} onVisibleChange={setVisible} />
<PasswordInput aria-label="Confirm password" visible={visible} onVisibleChange={setVisible} disabled={!newPassword} />`}>
          <div style={NARROW}>
            <p className="pg-prose">A disabled field in the pair renders masked and leaves the shared state to the owner.</p>
            <div style={{ display: "grid", gap: "0.5rem" }} data-pg="pw-shared-disabled">
              <PasswordInput aria-label="Account password" visible={shared} onVisibleChange={setShared} />
              <PasswordInput aria-label="Repeat password" visible={shared} onVisibleChange={setShared} disabled />
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Label</h3>
        <ComponentPreview code={`<PasswordInput aria-label="API key" toggleLabel="Show API key" />`}>
          <div>
            <p className="pg-prose">The toggle keeps one name and reports its state as pressed, so a screen reader hears "Show API key, pressed" once the key is shown.</p>
            <div className="pg-row" style={NARROW} data-pg="pw-labels">
              <PasswordInput aria-label="API key" toggleLabel="Show API key" />
            </div>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <PasswordInput aria-label="كلمة المرور" toggleLabel="إظهار كلمة المرور" />
</div>`}>
          <div dir="rtl" style={NARROW} data-pg="pw-rtl">
            <PasswordInput aria-label="كلمة المرور" toggleLabel="إظهار كلمة المرور" />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "visible", type: "boolean", description: "Controlled visibility" },
        { name: "defaultVisible", type: "boolean", default: "false", description: "Initial visibility when uncontrolled" },
        { name: "onVisibleChange", type: "(visible: boolean) => void", description: "Called when visibility changes: a toggle press, or an uncontrolled field masking itself when disabled" },
        { name: "toggleLabel", type: "string", default: '"Show password"', description: "The toggle's accessible name; aria-pressed reports whether the password is shown" },
        { name: "disabled", type: "boolean", default: "false", description: "Disables the input and the toggle and renders the password masked; an uncontrolled field also resets to hidden" },
        { name: "className", type: "string", description: "Additional CSS classes on the group" },
        { name: "style", type: "CSSProperties", description: "Inline style on the group" },
        { name: "...props", type: "InputHTMLAttributes", description: "Every other prop, id and aria-* included, goes to the input" },
      ]} />
    </>
  )
}

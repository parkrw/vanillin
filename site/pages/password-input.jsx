import { useState } from "react"
import { PasswordInput } from "../../ui/password-input/password-input.jsx"
import { Field, FieldDescription, FieldError, FieldLabel } from "../../ui/field/field.jsx"
import "../../ui/input-group/input-group.css"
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

  return (
    <>
      <h2>Password Input</h2>
      <p>A password field with a button that shows and hides what was typed.</p>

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
import "./ui/input-group/input-group.css"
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
        <ComponentPreview code={`<PasswordInput aria-label="Password" defaultValue="hunter2" disabled />`}>
          <div className="pg-row" style={NARROW} data-pg="pw-disabled">
            <PasswordInput aria-label="Password" defaultValue="hunter2" disabled />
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
      </section>

      <section className="pg-section">
        <h3>Labels</h3>
        <ComponentPreview code={`<PasswordInput aria-label="API key" showLabel="Show API key" hideLabel="Hide API key" />`}>
          <div className="pg-row" style={NARROW} data-pg="pw-labels">
            <PasswordInput aria-label="API key" showLabel="Show API key" hideLabel="Hide API key" />
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <PasswordInput aria-label="كلمة المرور" showLabel="إظهار كلمة المرور" hideLabel="إخفاء كلمة المرور" />
</div>`}>
          <div dir="rtl" style={NARROW} data-pg="pw-rtl">
            <PasswordInput aria-label="كلمة المرور" showLabel="إظهار كلمة المرور" hideLabel="إخفاء كلمة المرور" />
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "visible", type: "boolean", description: "Controlled visibility" },
        { name: "defaultVisible", type: "boolean", default: "false", description: "Initial visibility when uncontrolled" },
        { name: "onVisibleChange", type: "(visible: boolean) => void", description: "Called when the toggle is pressed" },
        { name: "showLabel", type: "string", default: '"Show password"', description: "The toggle's accessible name while the password is masked" },
        { name: "hideLabel", type: "string", default: '"Hide password"', description: "Its name while the password is shown" },
        { name: "disabled", type: "boolean", default: "false", description: "Disables the input and the toggle, and keeps the password masked" },
        { name: "className", type: "string", description: "Additional CSS classes on the group" },
        { name: "...props", type: "InputHTMLAttributes", description: "Every other prop, id and aria-* included, goes to the input" },
      ]} />
    </>
  )
}

import { useEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { useControllableState } from "../../lib/use-controllable-state.js"
import { useComposedRefs } from "../../lib/compose-refs.js"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "../input-group/input-group.jsx"

export function PasswordInput({
  visible: visibleProp,
  defaultVisible = false,
  onVisibleChange,
  toggleLabel = "Show password",
  disabled = false,
  className,
  style,
  ...props
}) {
  const [visible, setVisible] = useControllableState({
    value: visibleProp,
    defaultValue: defaultVisible,
    onChange: onVisibleChange,
  })
  const shown = visible && !disabled
  const controlled = visibleProp !== undefined
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef(null)
  const refs = useComposedRefs(inputRef, props.ref)

  useEffect(() => {
    if (disabled && visible && !controlled) setVisible(false)
  }, [disabled, visible, controlled, setVisible])

  useEffect(() => {
    if (!shown) return
    const mask = (event) => {
      const input = inputRef.current
      if (!input || event.target !== input.form) return
      input.type = "password"
      setSubmitting(true)
      setTimeout(() => setSubmitting(false))
    }
    document.addEventListener("submit", mask, true)
    return () => document.removeEventListener("submit", mask, true)
  }, [shown])

  return (
    <InputGroup
      className={cn("password-input", className)}
      style={style}
      data-state={shown ? "visible" : "hidden"}
      data-disabled={disabled ? "" : undefined}
    >
      <InputGroupInput
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        {...props}
        className="password-input-input"
        type={shown && !submitting ? "text" : "password"}
        ref={refs}
        disabled={disabled}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          className="password-input-toggle"
          aria-label={toggleLabel}
          aria-pressed={shown}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

function icon(children) {
  return (
    <svg
      className="password-input-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

function EyeIcon() {
  return icon(
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>,
  )
}

function EyeOffIcon() {
  return icon(
    <>
      <path d="M10.6 5.1A9.9 9.9 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.4 3.3M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m3 3 18 18" />
    </>,
  )
}

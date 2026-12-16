import { useCallback, useEffect, useId, useRef, useState } from "react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../alert-dialog/alert-dialog.jsx"
import { Button } from "../button/button.jsx"
import { useDialog } from "../dialog/dialog.jsx"
import { Input } from "../input/input.jsx"
import { Label } from "../label/label.jsx"

function Opener({ element }) {
  const { openerRef } = useDialog()
  useEffect(() => {
    openerRef.current = element
  })
  return null
}

function Ask({ options, prompt, settle }) {
  const {
    title,
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    danger = false,
    typed,
    typedLabel = `Type ${typed} to confirm`,
    label,
    required = false,
    maxLength,
    initial = "",
    validate,
  } = options
  const id = useId()
  const [text, setText] = useState(prompt ? initial : "")
  const answer = text.trim()
  const field = prompt || typed !== undefined
  const error = prompt ? (validate?.(answer) ?? null) : null
  const ready = prompt ? !(required && answer === "") && !error : typed === undefined || answer === typed.trim()

  const onKeyDown = (event) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (prompt && !danger && ready) settle(answer)
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {message && <AlertDialogDescription className="confirm-message">{message}</AlertDialogDescription>}
      </AlertDialogHeader>
      {field && (
        <div className="confirm-field">
          <Label htmlFor={`${id}-field`}>{prompt ? label : typedLabel}</Label>
          <Input
            id={`${id}-field`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            maxLength={prompt ? maxLength : undefined}
            required={prompt && required}
            autoComplete="off"
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {error && (
            <p id={`${id}-error`} className="confirm-error">
              {error}
            </p>
          )}
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel autoFocus={!field}>{cancelLabel}</AlertDialogCancel>
        <Button
          type="button"
          variant={danger ? "destructive" : "default"}
          disabled={!ready}
          onClick={() => settle(prompt ? answer : true)}
        >
          {confirmLabel}
        </Button>
      </AlertDialogFooter>
    </>
  )
}

function useAsk(prompt) {
  const dismissed = prompt ? null : false
  const [state, setState] = useState({ id: 0, open: false, options: null, opener: null })
  const pending = useRef(null)
  const pressed = useRef(null)

  useEffect(() => {
    const onClick = (event) => {
      pressed.current = event.target
    }
    document.addEventListener("click", onClick, true)
    return () => {
      document.removeEventListener("click", onClick, true)
      pending.current?.(dismissed)
      pending.current = null
    }
  }, [dismissed])

  const settle = useCallback((answer) => {
    const resolve = pending.current
    pending.current = null
    resolve?.(answer)
    setState((current) => ({ ...current, open: false }))
  }, [])

  const ask = useCallback(
    (options) => {
      pending.current?.(dismissed)
      const active = document.activeElement
      const opener = active && active !== document.body ? active : pressed.current?.closest?.("button, a, [tabindex]") ?? null
      return new Promise((resolve) => {
        pending.current = resolve
        setState((current) => ({ id: current.id + 1, open: true, options, opener }))
      })
    },
    [dismissed]
  )

  const dialog = (
    <AlertDialog open={state.open} onOpenChange={(open) => open || settle(dismissed)}>
      <Opener element={state.opener} />
      <AlertDialogContent dismissible className="confirm">
        {state.options && <Ask key={state.id} options={state.options} prompt={prompt} settle={settle} />}
      </AlertDialogContent>
    </AlertDialog>
  )
  return [ask, dialog]
}

export function useConfirm() {
  return useAsk(false)
}

export function usePrompt() {
  return useAsk(true)
}

export function useDiscardGuard(dirty, onLeave, message) {
  const [confirm, dialog] = useConfirm()
  const leave = useCallback(async () => {
    if (
      !dirty ||
      (await confirm({
        title: "Discard your changes?",
        message,
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
        danger: true,
      }))
    )
      onLeave()
  }, [dirty, onLeave, message, confirm])
  return [leave, dialog]
}

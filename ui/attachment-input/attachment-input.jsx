import { useCallback, useEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { formatBytes } from "../../lib/format.js"
import { Button } from "../button/button.jsx"
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "../attachment/attachment.jsx"

function accepts(accept, file) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.split(",").some((entry) => {
    const rule = entry.trim().toLowerCase()
    if (!rule) return false
    if (rule === "*/*") return true
    if (rule.startsWith(".")) return name.endsWith(rule)
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

const carriesFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes("Files")

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

export function useAttachmentTarget(
  onFiles,
  { accept, max, disabled = false, onDragEnter, onDragOver, onDragLeave, onDrop, onPaste } = {},
) {
  const inputRef = useRef(null)
  const depth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const cap = max ?? Infinity
  const full = cap <= 0
  const off = disabled || full

  const take = (list) => {
    const files = Array.from(list).filter((file) => accepts(accept, file)).slice(0, cap)
    if (files.length) onFiles?.(files)
  }

  return {
    targetProps: {
      "data-dragging": dragging && !off ? "" : undefined,
      "data-disabled": off ? "" : undefined,
      onDragEnter: (event) => {
        onDragEnter?.(event)
        if (off || !carriesFiles(event)) return
        event.preventDefault()
        depth.current += 1
        setDragging(true)
      },
      onDragOver: (event) => {
        onDragOver?.(event)
        if (off || !carriesFiles(event)) return
        event.preventDefault()
      },
      onDragLeave: (event) => {
        onDragLeave?.(event)
        if (!carriesFiles(event) || depth.current === 0) return
        depth.current -= 1
        if (depth.current === 0) setDragging(false)
      },
      onDrop: (event) => {
        onDrop?.(event)
        depth.current = 0
        setDragging(false)
        if (off || event.defaultPrevented || !carriesFiles(event)) return
        event.preventDefault()
        take(event.dataTransfer.files)
      },
      onPaste: (event) => {
        onPaste?.(event)
        const data = event.clipboardData
        if (off || event.defaultPrevented || !data?.files?.length) return
        if (Array.from(data.types ?? []).includes("text/plain")) return
        event.preventDefault()
        take(data.files)
      },
    },
    triggerProps: {
      type: "button",
      disabled,
      "aria-disabled": full || undefined,
      onClick: () => {
        if (!off) inputRef.current?.click()
      },
    },
    inputProps: {
      ref: inputRef,
      type: "file",
      hidden: true,
      multiple: cap !== 1,
      accept,
      disabled: off,
      onChange: (event) => {
        take(event.target.files)
        event.target.value = ""
      },
    },
  }
}

export function AttachmentInput({
  accept,
  max,
  disabled = false,
  onFiles,
  label = "Attach files",
  className,
  children,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onPaste,
  ...props
}) {
  const { targetProps, triggerProps, inputProps } = useAttachmentTarget(onFiles, {
    accept,
    max,
    disabled,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
    onPaste,
  })

  return (
    <div {...props} className={cn("attachment-input", className)} {...targetProps}>
      <Button {...triggerProps} variant="ghost" size="icon" className="attachment-input-trigger" aria-label={label}>
        <PaperclipIcon />
      </Button>
      <input {...inputProps} />
      {children}
    </div>
  )
}

export function useStagedAttachments(upload, { max = Infinity, initial } = {}) {
  const [staged, setStaged] = useState([])
  const list = useRef(staged)
  const live = useRef(new Map())
  const seq = useRef(0)
  const uploadRef = useRef(upload)
  uploadRef.current = upload
  const maxRef = useRef(max)
  maxRef.current = max

  const commit = useCallback((next) => {
    list.current = next
    setStaged(next)
  }, [])

  const settle = useCallback((key, controller, change) => {
    if (live.current.get(key) !== controller) return
    live.current.delete(key)
    commit(list.current.map((item) => (item.key === key ? { ...item, ...change } : item)))
  }, [commit])

  const start = useCallback((item) => {
    const controller = new AbortController()
    live.current.set(item.key, controller)
    let answer
    try {
      answer = uploadRef.current(item.file, { signal: controller.signal })
    } catch (error) {
      answer = Promise.reject(error)
    }
    Promise.resolve(answer).then(
      (result) =>
        result?.id == null
          ? settle(item.key, controller, { state: "error", error: "The upload answered no id" })
          : settle(item.key, controller, { state: "done", id: result.id }),
      (error) => settle(item.key, controller, { state: "error", error: error?.message ?? String(error) })
    )
  }, [settle])

  const add = useCallback((files) => {
    const room = Math.max(0, maxRef.current - list.current.length)
    const items = Array.from(files).slice(0, room).map((file) => ({
      key: `staged-${++seq.current}`,
      file,
      state: "uploading",
    }))
    if (!items.length) return
    commit([...list.current, ...items])
    items.forEach(start)
  }, [commit, start])

  const remove = useCallback((key) => {
    live.current.get(key)?.abort()
    live.current.delete(key)
    commit(list.current.filter((item) => item.key !== key))
  }, [commit])

  const clear = useCallback(() => {
    for (const controller of live.current.values()) controller.abort()
    live.current.clear()
    commit([])
  }, [commit])

  const seeded = useRef(false)
  useEffect(() => {
    for (const item of list.current) {
      if (item.state === "uploading" && !live.current.has(item.key)) start(item)
    }
    if (!seeded.current) {
      seeded.current = true
      if (initial?.length) add(initial)
    }
    const flights = live.current
    return () => {
      for (const controller of flights.values()) controller.abort()
      flights.clear()
    }
  }, [])

  return {
    staged,
    add,
    remove,
    clear,
    ids: staged.filter((item) => item.state === "done").map((item) => item.id),
    settled: staged.every((item) => item.state === "done"),
    room: Math.max(0, max - staged.length),
  }
}

export function StagedAttachments({
  staged,
  onRemove,
  formatSize = formatBytes,
  label = "Files to send",
  uploadingLabel = "Uploading",
  removeLabel = (name) => `Remove ${name}`,
  className,
  ...props
}) {
  if (!staged?.length) return null
  return (
    <AttachmentGroup
      role="group"
      aria-label={label}
      className={cn("attachment-input-staged", className)}
      {...props}
    >
      {staged.map((item) => (
        <Attachment key={item.key} state={item.state} size="sm">
          <AttachmentMedia>
            <FileIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>
              <bdi>{item.file.name}</bdi>
            </AttachmentTitle>
            <AttachmentDescription aria-live="polite">
              <bdi>
                {item.state === "uploading"
                  ? uploadingLabel
                  : item.state === "error"
                    ? item.error
                    : formatSize(item.file.size)}
              </bdi>
            </AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label={removeLabel(item.file.name)} onClick={() => onRemove?.(item.key)}>
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      ))}
    </AttachmentGroup>
  )
}

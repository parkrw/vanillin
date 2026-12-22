import { useState, useCallback, useEffect, useRef } from "react"
import { writeClipboard } from "../ui/copy-field/copy-field.jsx"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs/tabs.jsx"
import "../ui/tabs/tabs.css"
import "./code-example.css"

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function CrossIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

const COPY_STATES = {
  idle: { label: "Copy code", Icon: CopyIcon },
  copied: { label: "Copied", Icon: CheckIcon },
  failed: { label: "Copy failed", Icon: CrossIcon },
}

export function CodeBlock({ code, language, className, ...props }) {
  const [copyState, setCopyState] = useState("idle")
  const timer = useRef(null)
  const { label, Icon } = COPY_STATES[copyState]

  useEffect(() => () => clearTimeout(timer.current), [])

  const handleCopy = useCallback(() => {
    const report = (outcome) => {
      setCopyState(outcome)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopyState("idle"), 2000)
    }
    writeClipboard(code).then(() => report("copied"), () => report("failed"))
  }, [code])

  return (
    <div className={`pg-code-block${className ? ` ${className}` : ""}`} {...props}>
      <button
        type="button"
        className="pg-code-copy"
        onClick={handleCopy}
        aria-label={label}
      >
        <Icon />
      </button>
      <pre className="pg-code-pre">
        <code data-language={language}>{code}</code>
      </pre>
    </div>
  )
}

export function ComponentPreview({ children, code, className, defaultTab = "preview" }) {
  return (
    <div className={`pg-preview${className ? ` ${className}` : ""}`}>
      <Tabs defaultValue={defaultTab}>
        <div className="pg-preview-toolbar">
          <TabsList>
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="code">Code</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="preview" className="pg-preview-panel">
          <div className="pg-preview-content">
            {children}
          </div>
        </TabsContent>
        <TabsContent value="code" className="pg-preview-code">
          <CodeBlock code={code} language="jsx" />
        </TabsContent>
      </Tabs>
    </div>
  )
}

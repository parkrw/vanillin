import { lazy, Suspense, useState } from "react"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "../ui/popover/popover.jsx"
import { Button } from "../ui/button/button.jsx"
import { ErrorBoundary } from "../ui/error-boundary/error-boundary.jsx"

import "../ui/popover/popover.css"
import "../ui/button/button.css"
import "../ui/alert/alert.css"
import "../ui/error-boundary/error-boundary.css"

const ThemePanel = lazy(() => import("./theme-panel.jsx"))

export function ThemePopover({ onRetry }) {
  const [opened, setOpened] = useState(false)

  return (
    <Popover onOpenChange={(open) => open && setOpened(true)}>
      <PopoverTrigger as={Button} variant="ghost" size="icon" className="pg-theme-trigger" aria-label="Theme" data-pg="theme-trigger">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A3.6 3.6 0 0 0 21 10.8C21 6.5 17 3 12 3z" />
          <circle cx="7.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="15" cy="7.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      </PopoverTrigger>
      <PopoverContent align="end" className="pg-theme-panel">
        <PopoverHeader>
          <PopoverTitle>Theme</PopoverTitle>
          <PopoverDescription>Restyles this whole site, and stays for your next visit.</PopoverDescription>
        </PopoverHeader>
        {opened && (
          <ErrorBoundary onRetry={onRetry}>
            <Suspense fallback={null}>
              <ThemePanel />
            </Suspense>
          </ErrorBoundary>
        )}
      </PopoverContent>
    </Popover>
  )
}

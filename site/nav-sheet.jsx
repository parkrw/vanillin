import { useState } from "react"
import { Button } from "../ui/button/button.jsx"
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "../ui/sheet/sheet.jsx"

// Styled by .pg-nav-sheet in site.css, which says why sheet.css is not imported.
export function NavSheet({ children }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        as={Button}
        variant="ghost"
        size="icon"
        className="pg-nav-trigger"
        aria-label="Open navigation"
        data-pg="nav-trigger"
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
          <path d="M2 4h12M2 8h12M2 12h12" />
        </svg>
      </SheetTrigger>
      <SheetContent side="left" className="pg-nav-sheet" data-pg="nav-sheet">
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>Every docs page, component and demo.</SheetDescription>
        </SheetHeader>
        {children(() => setOpen(false))}
      </SheetContent>
    </Sheet>
  )
}

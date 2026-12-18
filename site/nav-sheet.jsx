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

// Loaded on phones only: in the shell, this file's order against command.css's
// copy of dialog.css would restyle the sheets or the palette on every page.
import "../ui/sheet/sheet.css"

export default function NavSheet({ children }) {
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

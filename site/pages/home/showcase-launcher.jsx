import { useEffect, useRef, useState } from "react"
import { Button } from "../../../ui/button/button.jsx"
import { Input } from "../../../ui/input/input.jsx"
import { Label } from "../../../ui/label/label.jsx"
import { Avatar, AvatarFallback } from "../../../ui/avatar/avatar.jsx"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "../../../ui/dialog/dialog.jsx"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter, SheetClose } from "../../../ui/sheet/sheet.jsx"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription, DrawerFooter, DrawerClose } from "../../../ui/drawer/drawer.jsx"
import { CommandDialog, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem, CommandShortcut } from "../../../ui/command/command.jsx"
import { Toaster, toast } from "../../../ui/toast/toast.jsx"
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "../../../ui/tooltip/tooltip.jsx"
import { HoverCard, HoverCardTrigger, HoverCardContent } from "../../../ui/hover-card/hover-card.jsx"
import { Popover, PopoverTrigger, PopoverContent, PopoverHeader, PopoverTitle, PopoverDescription } from "../../../ui/popover/popover.jsx"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut } from "../../../ui/dropdown-menu/dropdown-menu.jsx"
import { Menubar, MenubarMenu, MenubarTrigger, MenubarContent, MenubarItem, MenubarSeparator, MenubarShortcut } from "../../../ui/menubar/menubar.jsx"
import { Slider } from "../../../ui/slider/slider.jsx"

import "../../../ui/button/button.css"
import "../../../ui/input/input.css"
import "../../../ui/label/label.css"
import "../../../ui/avatar/avatar.css"
import "../../../ui/dialog/dialog.css"
import "../../../ui/sheet/sheet.css"
import "../../../ui/drawer/drawer.css"
import "../../../ui/command/command.css"
import "../../../ui/toast/toast.css"
import "../../../ui/tooltip/tooltip.css"
import "../../../ui/hover-card/hover-card.css"
import "../../../ui/popover/popover.css"
import "../../../ui/dropdown-menu/dropdown-menu.css"
import "../../../ui/menubar/menubar.css"
import "../../../ui/slider/slider.css"

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]
const KEYS = {
  K: { id: "command", label: "Command" },
  D: { id: "dialog", label: "Dialog" },
  S: { id: "sheet", label: "Sheet" },
  B: { id: "drawer", label: "Drawer" },
  T: { id: "toast", label: "Toast" },
}

const TOASTS = [
  () => toast.success("Deployed to production", { description: "main · 42 s" }),
  () => toast("Preview ready", { description: "feat/new-home is live." }),
  () => toast.error("Build failed", { description: "2 type errors in checkout.tsx" }),
]

// Fields take the letters, and so do open menus and popovers, whose
// typeahead jumps to an item.
const keysTaken = (el) => el?.closest?.("input, textarea, select, [contenteditable='true'], [popover], [role='menu'], [role='menubar']")

export function ShowcaseLauncher() {
  const [open, setOpen] = useState(null)
  const [pressed, setPressed] = useState(null)
  const [nth, setNth] = useState(0)
  const sectionRef = useRef(null)
  const inView = useRef(false)

  const fire = (id) => {
    if (id === "toast") {
      TOASTS[nth % TOASTS.length]()
      setNth((n) => n + 1)
    } else {
      setOpen(id)
    }
  }

  // The keys listen on the window, so on a long page they would fire while the
  // visitor reads another section: `k` in the hero must not open a dialog.
  useEffect(() => {
    // One batch can hold several crossings of the same section; the last is current.
    const observer = new IntersectionObserver((entries) => {
      inView.current = entries.at(-1).isIntersecting
    })
    observer.observe(sectionRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const down = (e) => {
      if (!inView.current) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || keysTaken(e.target)) return
      // Autofill dispatches keydown with no key.
      const key = KEYS[e.key?.toUpperCase()]
      if (!key || document.querySelector("dialog[open]")) return
      e.preventDefault()
      setPressed(e.key.toUpperCase())
      fire(key.id)
    }
    const up = () => setPressed(null)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  })

  const bind = (id) => ({ open: open === id, onOpenChange: (o) => setOpen(o ? id : null) })

  return (
    <section ref={sectionRef} className="pg-sl">
      <header className="pg-sc-head">
        <h2 className="pg-hd-h2">Press a key</h2>
        <p className="pg-hd-caption">Five layers on the keyboard, five more under the pointer. Escape closes any of them.</p>
      </header>

      <div className="pg-sl-keyboard">
        {ROWS.map((row, r) => (
          <div key={row} className="pg-sl-row" data-row={r}>
            {[...row].map((ch) => {
              const key = KEYS[ch]
              return key ? (
                <button key={ch} type="button" className="pg-sl-key pg-sl-key--live" data-pressed={pressed === ch ? "true" : undefined} onClick={() => fire(key.id)}>
                  <kbd>{ch}</kbd>
                  <span>{key.label}</span>
                </button>
              ) : (
                <span key={ch} className="pg-sl-key" aria-hidden="true"><kbd>{ch}</kbd></span>
              )
            })}
          </div>
        ))}
      </div>

      <div className="pg-sl-pointer">
        <span className="pg-sl-pointer-label">Or point</span>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger as={Button} variant="outline">Tooltip</TooltipTrigger>
            <TooltipContent>Shows on hover and on focus</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <HoverCard openDelay={100} closeDelay={150}>
          <HoverCardTrigger as={Button} variant="outline">Hover Card</HoverCardTrigger>
          <HoverCardContent>
            <div className="pg-sl-profile">
              <Avatar><AvatarFallback>VN</AvatarFallback></Avatar>
              <div><strong>vanillin</strong><span>Copy-paste components for React, in plain CSS.</span></div>
            </div>
          </HoverCardContent>
        </HoverCard>
        <Popover>
          <PopoverTrigger as={Button} variant="outline">Popover</PopoverTrigger>
          <PopoverContent>
            <PopoverHeader>
              <PopoverTitle>Volume</PopoverTitle>
              <PopoverDescription>Anchored to its button. Click away to close.</PopoverDescription>
            </PopoverHeader>
            <Slider defaultValue={[60]} aria-label="Volume" />
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger as={Button} variant="outline">Dropdown Menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>My account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem>Profile<DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut></DropdownMenuItem>
            <DropdownMenuItem>Billing</DropdownMenuItem>
            <DropdownMenuItem>Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Menubar>
          <MenubarMenu>
            <MenubarTrigger>File</MenubarTrigger>
            <MenubarContent>
              <MenubarItem>New tab<MenubarShortcut>⌘T</MenubarShortcut></MenubarItem>
              <MenubarItem>New window<MenubarShortcut>⌘N</MenubarShortcut></MenubarItem>
              <MenubarSeparator />
              <MenubarItem>Print…</MenubarItem>
            </MenubarContent>
          </MenubarMenu>
          <MenubarMenu>
            <MenubarTrigger>Edit</MenubarTrigger>
            <MenubarContent>
              <MenubarItem>Undo<MenubarShortcut>⌘Z</MenubarShortcut></MenubarItem>
              <MenubarItem>Redo<MenubarShortcut>⇧⌘Z</MenubarShortcut></MenubarItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
      </div>

      <CommandDialog {...bind("command")}>
        <CommandInput placeholder="Type a command or search…" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Try the others">
            <CommandItem value="dialog" onSelect={() => setOpen("dialog")}>Open the dialog<CommandShortcut>D</CommandShortcut></CommandItem>
            <CommandItem value="sheet" onSelect={() => setOpen("sheet")}>Open the sheet<CommandShortcut>S</CommandShortcut></CommandItem>
            <CommandItem value="drawer" onSelect={() => setOpen("drawer")}>Open the drawer<CommandShortcut>B</CommandShortcut></CommandItem>
            <CommandItem value="toast" onSelect={() => { setOpen(null); fire("toast") }}>Send a toast<CommandShortcut>T</CommandShortcut></CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <Dialog {...bind("dialog")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>Built on the native &lt;dialog&gt; element.</DialogDescription>
          </DialogHeader>
          <div className="pg-sl-field">
            <Label htmlFor="pg-sl-name">Name</Label>
            <Input id="pg-sl-name" defaultValue="vanilla-storefront" />
          </div>
          <DialogFooter>
            <DialogClose as={Button} variant="outline">Cancel</DialogClose>
            <DialogClose as={Button}>Save</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet {...bind("sheet")}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Deployment</SheetTitle>
            <SheetDescription>Slides in from the edge. Escape or the backdrop closes it.</SheetDescription>
          </SheetHeader>
          <dl className="pg-sl-facts">
            <div><dt>Branch</dt><dd>main</dd></div>
            <div><dt>Commit</dt><dd>7baf067</dd></div>
            <div><dt>Duration</dt><dd>42 s</dd></div>
          </dl>
          <SheetFooter>
            <SheetClose as={Button} variant="outline">Close</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Drawer {...bind("drawer")}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Notifications</DrawerTitle>
            <DrawerDescription>Swipe it down, or press Escape.</DrawerDescription>
          </DrawerHeader>
          <DrawerFooter>
            <Button onClick={() => { setOpen(null); fire("toast") }}>Mark all read</Button>
            <DrawerClose as={Button} variant="outline">Dismiss</DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <Toaster position="bottom-right" richColors />
    </section>
  )
}

fix(overlays): a closed menu or popover is gone

A closed `PopoverContent`, `DropdownMenuContent`, submenu or per-item `NavigationMenuContent` takes no clicks and no Tab stops when a class or inline style sets its `display`.

Space on a submenu trigger opens it, as Enter does, and no longer scrolls the page. Escape in a dropdown menu or menubar returns focus to the trigger in Safari too, and closes the menu along with any submenu that hover opened.

`NavigationMenu` warns once in development when a panel opens with no `NavigationMenuViewport` to show it.

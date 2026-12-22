fix: copy in dialogs, menus and sidebar behave

On a plain HTTP page, `CopyField` and a `StatTile` with `copy` copy inside a modal dialog, where they said "Copied" and left the clipboard as it was. A copy that cannot reach the clipboard no longer says "Copied".

`disabled` works on `DropdownMenuSubTrigger`, `ContextMenuSubTrigger` and `MenubarSubTrigger`: arrow keys skip it and its submenu stays shut. `NavigationMenu` accepts a change of `viewport` while mounted, where it crashed. Cmd+B or Ctrl+B in a `Composer` makes text bold and leaves the `Sidebar` as it is.

`Dialog` and `Popover` share a new file, `lib/use-part-ids.js`; nothing about them changes.

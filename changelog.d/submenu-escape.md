fix(dropdown-menu): submenus follow Escape rules

Escape pressed inside a submenu of a dropdown menu, context menu or menubar now does what it does in the root menu. A popover or dialog open inside the submenu closes first and the menus stay, an Escape that ends an IME composition is left alone, and a context menu gives focus back to what held it when it opened instead of its surface.

In WebKit the browser itself still dismisses the menus on a composing Escape, and the submenu along with a dialog open inside it.

With nothing else open it closes every menu, as before, by asking `onOpenChange`. An owner that refuses keeps the menus open, which now holds for Escape in the root menu too. The `onKeyDown` of `DropdownMenuContent`, `ContextMenuContent` and `MenubarContent` now receives that Escape too, and calling `preventDefault()` there keeps the menus open.

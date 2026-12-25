fix(dropdown-menu): submenus follow Escape rules

Escape pressed inside a submenu of a dropdown menu, context menu or menubar now does what it does in the root menu. A popover or dialog open inside the submenu closes first and the menus stay, an Escape that ends an IME composition is left alone (WebKit still dismisses the menus itself), and a context menu gives focus back to what held it when it opened instead of its surface.

It closes every menu, as before. The `onKeyDown` of `DropdownMenuContent`, `ContextMenuContent` and `MenubarContent` now receives that Escape too, and calling `preventDefault()` there keeps the menus open.

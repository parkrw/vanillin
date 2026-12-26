fix(dropdown-menu): submenus follow Escape rules

Escape pressed inside a submenu of a dropdown menu, context menu or menubar now does what it does in the root menu. A popover or dialog open inside the submenu closes first and the menus stay, an Escape that ends an IME composition is left alone, and a context menu gives focus back to what held it when it opened instead of its surface. With nothing else open it closes every menu, as before.

In the root menu too, Escape in a `Select` or other popover open inside it closes only that popover. Before, a `Select` took the menu down with it, and in WebKit a dialog around the menu closed as well. Focus inside that popover goes back to its trigger, and a context menu opened from inside a popover gives focus back too, where both dropped it.

In WebKit the browser itself still dismisses the menus on a composing Escape, and the submenu along with a dialog open inside it.

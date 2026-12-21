fix(overlays): popover padding holds in any order

The data table's filter list and the date picker's calendar gained 16px of padding when `popover.css` loaded after their own stylesheet.

feat(data-table): icon toolbar, one-line pager

Add `data-table-toolbar--icons` to a toolbar for a row of icon buttons. `DataTableSearch` opens a field from its icon, `DataTableToolButton` is one named icon button with a tooltip, and `iconOnly` turns `DataTableFacetedFilter` into a funnel icon that marks and names its picks.

`DataTablePagination` is now one line. The text between its arrows, such as `1 / 3 · 5 rows`, opens the rows-per-page menu that replaces the select, and its leading text is cut to two lines before the controls lose any room. `data-table.css` now brings the menu's and the tooltip's styles with it, and no longer brings `native-select.css`: import that yourself where a page relied on it.

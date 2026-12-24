fix(use-data-table): no row starts out selected

A row whose id is `constructor` or `toString` read as selected with nothing selected, and `getFilteredSelectedRowModel()` handed it to a bulk action. Selection, expansion, filters, sizes and facet counts are now looked up by own key, so a column with such an id also starts with no filter and its own size. A row whose id is `__proto__` can be selected.

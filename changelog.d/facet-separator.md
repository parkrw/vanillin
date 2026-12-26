fix(data-table): no stray line in a facet search

With a value picked in a `DataTableFacetedFilter`, a search used to draw the "Clear filters" separator above its matches. The separator now hides while the search has text and returns when it is cleared.

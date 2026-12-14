chore(use-data-table): one copy of filter logic

`useDataTable` runs its global and column filters through one pair of functions for both the row model and the faceted counts, and the unreferenced `scripts/sweep-section-order.mjs` is gone.

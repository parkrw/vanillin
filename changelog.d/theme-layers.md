feat(theme): theme.layers sets stacking order

`theme.layers` in `van.config.json` sets `--layer-sidebar`, `--layer-toast` and `--layer-navigation`, the z-index of the sidebar, the toaster and the navigation menu's dropdown panel, so an app with its own fixed header can put each above or below it. Each takes an integer, clamped to 0–2147483646. The defaults, 10, 9999 and 50, stack every component exactly as before. Update `styles/` with the components: a component on an older `globals.css` stacks at `z-index: auto`.

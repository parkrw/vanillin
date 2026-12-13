feat(theme): theme.disabled sets disabled opacity

`theme.disabled.opacity` in `van.config.json` sets `--disabled-opacity`, the opacity every disabled control now takes, from buttons and inputs to tabs, sliders and sidebar items. It takes a number, clamped to 0.3–1. The default, 0.5, renders every disabled control exactly as before. Update `styles/` with the components: a component on an older `globals.css` renders its disabled state fully opaque.

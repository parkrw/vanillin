feat(theme): theme.weight sets font weights

`theme.weight` in `van.config.json` sets `--weight-normal`, `--weight-medium` and `--weight-semibold`, the three weights components and body text now draw from, so a font swap can retune them kit-wide; the typography h1 keeps its 800. Each key takes a number, clamped to 100–900; a variable font can take values such as 450. The defaults, 400, 500 and 600, render every weight exactly as before. Update `styles/` with the components: a component on an older `globals.css` takes its parent's weight in place of its own.

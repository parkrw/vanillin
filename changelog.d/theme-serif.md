feat(theme): theme.font.serif adds a serif family

`theme.font.serif` in `van.config.json` sets `--font-serif`, a third font stack beside `--font-sans` and `--font-mono`, defaulting to `ui-serif, Georgia, Cambria, "Times New Roman", Times, serif`. No component reads it; set `theme.typeset.font.heading` to `var(--font-serif)` for serif headings in typeset prose. Update `styles/` to get the default: on an older `defaults.css`, `var(--font-serif)` is undefined unless the config sets it.

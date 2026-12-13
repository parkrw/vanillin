feat(theme): theme.text scales component text

`theme.text.scale` in `van.config.json` sets `--text-scale`, which multiplies seven new text steps, `--text-2xs` through `--text-2xl`, that every component font size is now drawn from, and the `rem` line heights beside them. Body text is `--text-md`, so text a component inherits scales too; prose inside `.typeset` keeps `theme.typeset.size`. `scale` takes a number, clamped to 0.75–1.5, or a preset: `compact` (0.9375), `comfortable` (1) or `large` (1.125). The default, 1, renders every size exactly as before.

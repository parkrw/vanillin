fix(theme): build refuses unsafe names and NaN

`van build` now refuses a `theme.typeset.presets`, `variants` or `sizes` name with characters other than letters, digits, `-` and `_`, and a brand or shadow color such as `oklch(0.5.5 0.2 265)` whose numbers do not parse, instead of writing a broken stylesheet.

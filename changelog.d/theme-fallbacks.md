fix(theme): fallback token values match the theme

The `@property` initial values of `--muted-foreground`, `--input`, `--ring` and `--sidebar-ring` equal the shipped light values, so a browser that falls back to them no longer brings back the contrast failures those values fixed.

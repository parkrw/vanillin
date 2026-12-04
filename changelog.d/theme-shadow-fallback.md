fix(theme): shadow fallback covers alpha calc()

The default `--shadow-*` values now apply wherever the derived ramp cannot parse, not only where relative colour is missing altogether.

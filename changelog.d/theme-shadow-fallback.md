fix(theme): shadows fall back on engines without calc() over relative-colour alpha

The default `--shadow-*` values now apply wherever the derived ramp cannot parse, not only where relative colour is missing altogether.

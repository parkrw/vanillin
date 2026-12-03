fix(theme): component overrides target the block

`components.<slug>` overrides in `van.config.json` are written against the component's block class rather than the first selector in its stylesheet, so they reach `drawer`, `sheet`, `sidebar`, `table` and `toast`, and survive a reordered stylesheet.

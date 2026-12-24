fix(cli): van add needs a van.config.json

Breaking: `van add` exits 1 and writes nothing in a project with no `van.config.json`. Run `van init` first. Without a config, a Next App Router project got components with no `"use client"` directive. If you added components that way, they are in `ui/` and `lib/`: after `van init`, set `paths.ui` to `"ui"` and `paths.lib` to `"lib"` in `van.config.json`, then run `van update`.

A `van.config.json` saved with a byte-order mark now reads. When `van update` skips a file you deleted, or one with no record in `.van.json`, it ends with the count and points at `van diff`; it no longer says everything is up to date.

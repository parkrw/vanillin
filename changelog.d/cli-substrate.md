feat(cli): update keeps lib/ and styles/ current

`init` and `add` record `lib/` and `styles/` in `.van.json` sidecars the way they record components, and `init` also copies `styles/typeset.css`, so `van diff` and `van update` reach the primitives and stylesheets too.

Upgrading a project set up with v0.1.0: it has no `lib/.van.json` or `styles/.van.json`, so `van update` cannot tell your edits to those files from the kit's, and lists each one that differs as `differs, and no recorded hash says why — use --overwrite`. Delete each listed file you never edited and run `van update` again: it writes the current copy and records it. For a file you did edit, copy your changes aside, do the same, then reapply them. Avoid `--overwrite` for this, because it also replaces component files you edited.

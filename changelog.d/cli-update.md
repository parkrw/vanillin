fix(cli): update keeps edits in an npm install

`van update` takes the merge base from the release's copy on GitHub when the installed kit has no git history, so an edited component file merges instead of asking for `--overwrite`. It also survives files the kit removed, reports components the kit dropped, and saves your side of a conflicted merge as `<file>.orig`.

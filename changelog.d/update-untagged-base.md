fix(cli): update merges copies from any commit

`van update` now looks for the merge base in every commit of your clone that changed the file, so an edited component you copied between releases merges instead of asking for `--overwrite`. `van init` warns when `package.json` asks for React 18 or older by a plain version or range, such as `^18.3.0`. The docs say to use Git Bash on Windows for commands with a `~`, and that moving or deleting the clone breaks `van`.

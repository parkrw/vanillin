fix(cli): van writes only where you meant it to

Breaking: a flag or name a command does not use now exits 1, such as `van init --dry-run`, `van init my-app` or `van update --all`. So does `--cwd` with an empty value or a directory that does not exist, and any command but `init` run below the directory that holds `van.config.json`. Drop the flag or name the error quotes, create the project directory first, and run `van` where the config is or point `--cwd` at it.

`van build` refuses to replace a stylesheet it did not generate, and `van init` stops at a `van.css` that is yours. `van add` refuses a `paths.lib` that copied components cannot import from. `add` and `update` warn when the project was last written by a newer kit.

Files git checked out with CRLF no longer read as edited. `van update <slug>` and `van diff <slug>` cover the dependencies `van` installed for that component. Under React Server Components, `SkipLink` now gets its `"use client"` line; run `van update` to receive it.

An `add` that fails partway names the cause in one line and finishes when you run it again, and it keeps the record of files the kit dropped so `update` can delete them. Conflict markers read `yours` and `kit`. The picker counts every arrow press, stays whole in a narrow window, and draws only when its output is a terminal.

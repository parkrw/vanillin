fix(cli): init layouts build in existing projects

`van init` keeps a `globals.css` of your own, even with `--overwrite`, and puts the kit's stylesheets in `van/` beside it. `lib/` always goes beside `ui/`, where copied components import it from, whatever the `lib` alias in `components.json` says. An alias no tsconfig path resolves falls back to the default layout and is named in the output, and a path outside the project stops init before it writes anything.

If an earlier init left you without the kit's tokens or with `lib/` imports that do not resolve, copy your `theme` and `components` settings out of `van.config.json`, run `van init --overwrite`, put them back, then run `van build` and `van add` your components again.

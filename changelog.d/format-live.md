change(format): breaking, use unitDisplay

Breaking: `Duration`'s `style` is now `unitDisplay`, with the same values and default. Rename it at each call, since a string `style` now makes React throw. `style` is the span's own inline style, as on `Bytes`, `Cost` and `RelativeTime`. `formatDuration` keeps its `style` option. Where this release's entry on narrow durations writes `style="short"`, a `<Duration>` now takes `unitDisplay="short"`.

A live `RelativeTime` reads a new `date` or locale against the real clock; before, one given `now` went back to that moment. Its `title` is set after hydration, in the reader's time zone. `Cost` shows the number alone for a currency `Intl` rejects, such as `null`, where it used to unmount the page.

`LiveValue` calls `sample` once per beat and holds its text between beats; before, every re-render sampled again, the end of its own flash included.

`Timeline`'s default times appear after hydration, in the reader's time zone, so a server in another zone no longer breaks hydration. A `formatAt` still renders on the server.

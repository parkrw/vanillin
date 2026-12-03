change(format): formatDuration uses portable

`formatDuration` and `<Duration>` now default to `engine: "portable"`, which composes `Intl.NumberFormat` and `Intl.ListFormat`, so a server and the browser hydrating its output word a duration the same way. v0.1.0 used `Intl.DurationFormat` wherever the runtime had it, so output changes on those runtimes. Pass `engine: "auto"` to get the v0.1.0 output back.

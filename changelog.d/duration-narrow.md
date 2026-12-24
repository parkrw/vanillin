fix(format): Duration prints narrow as 1h 2m 3s

A default `<Duration>` now prints `1h 2m 3s` where it printed `1 hr, 2 min, 3 sec`, and `style="short"` keeps the old text for one second and up; under a second, `short` is `0 sec` and the default is still `0s`. `formatDuration` changes the same way for `narrow`, its default, and for `digital`, which prints as `narrow` unless `engine: "auto"` finds `Intl.DurationFormat`.

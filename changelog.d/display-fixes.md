fix: charts, avatars and tables show their props

`Sparkline` draws readings that all fall below a pinned `min` along the bottom, and readings all above a pinned `max` along the top, on every `scale`. `Progress` fills from the right in right-to-left text, and a `value` that is not a finite number is indeterminate and writes no `aria-valuenow`. `AvatarFallback` renders only while no image has loaded, so a loaded avatar no longer reads its initials beside the image's `alt`. Table headers and cells, and accordion triggers, align to the start edge. Update `progress` along with `step-progress`, whose right-to-left fill now comes from it.

An item in `TileChartTrend`'s `series` takes `points`, as `Sparkline`'s does; `pts` is still read, and `points` wins. Tile chart tones accept `error`, the same red as `destructive`.

feat(refresh-picker): pick an auto-refresh rate

`ui/refresh-picker` adds `RefreshPicker`, a Manual, 15 seconds, 30 seconds or 1 minute select, and `useRefreshInterval(key, reload, reading)`, which keeps the pick per key in local storage, reads on each tick, waits while the tab is hidden and reads once when it is shown if a tick came due, and skips a tick while a read runs until it has run a second short of max(interval, 30 seconds). `failedAt` shows and politely announces when the last read failed.

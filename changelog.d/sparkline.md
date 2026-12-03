feat(sparkline): trend lines for stat cards

`ui/sparkline` draws one series, or several on a shared scale, as a line, a wash and the latest point, and is always `aria-hidden` beside the number it illustrates. `thresholds` bands the line by value, `type` draws a monotone curve or steps, `scale` takes `sqrt` or `log`, `times` places readings by time, and `hide` drops a series without rescaling the rest unless `rescale` is set.

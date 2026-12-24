fix(theme): van.css is the same in every locale

`van build` orders declarations by character code, so teammates whose machines run in different languages write the same file from one config. Under a Czech locale `--chart-1` used to land after `--foreground`. A `van.css` built under such a locale, or one that sets tokens with capitals or underscores in their names, can change the order of its lines once on the next build.

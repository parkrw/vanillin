fix(chart): null data draws an empty chart

A chart that takes an array of rows draws empty when given anything else, so `data` that is null while it loads no longer throws. `SankeyChart` does the same for `nodes` and `links`. A `defaultIndex` below zero or past the end shows no tooltip, and one past the end opens when the data reaches it.

A category of any type but null heads the tooltip and reaches `labelFormatter` as the data holds it: a chart of years is headed 2022, where it was headed with the first series' label. A null category has no heading.

Two pies on one `dataKey` both draw, each with its own radii and slices. A pie slice whose `config` key is not made of ASCII letters, digits, `-` and `_`, such as `North America`, takes the palette color of its place, where it painted black.

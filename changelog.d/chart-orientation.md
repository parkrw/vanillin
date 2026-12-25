change(chart): breaking, use orientation

Breaking: `BoxPlot` and `BulletChart` take `orientation` where they took `layout`, with the same values, defaults and drawing. Rename it at each call: a `layout` left behind turns nothing, so a `BoxPlot` with `layout="horizontal"` draws upright. `BoxPlot` writes `data-orientation` where it wrote `data-layout`, so rename that in your CSS too. `BarChart` and the other chart roots keep `layout`, which there names the direction Recharts gives it.

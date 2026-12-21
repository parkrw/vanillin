fix(chart): split builds raise no cycle warning

A chart family and `chart.jsx` no longer import each other, so a build that loads charts on demand is free of Rollup's circular dependency warning. What they share is in the new `ui/chart/seam.js`; every import from `ui/chart/chart.jsx` works as before.

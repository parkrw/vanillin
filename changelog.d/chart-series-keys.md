fix(chart): Fragments and null categories work

Series split between Fragments and the chart root each have their own React key. Before, they shared one, React logged a warning, and an update could drop a series.

`ChartDataTable` leaves the heading of a null category empty and no longer passes it to `labelFormatter`, its own or the tooltip's.

A `Pie` with `inactiveShape` fades its slices only while one of them is active. Before, a `defaultIndex` or `activeIndex` past the last slice faded them all.

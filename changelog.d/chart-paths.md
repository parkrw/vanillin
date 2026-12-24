fix(chart): a 99.999% donut slice keeps its hole

A pie, donut, radial bar or gauge arc short of a full turn by under a tenth of a pixel at its outer edge draws as the full ring; it used to fill the hole, or draw off-center when the chart starts at an angle such as 45°. A slice with a slightly wider gap, such as 99.95%, stays centered too. A radial bar's label on such an arc shows too. Ticks over a range under about 1e-97 no longer throw and still span the data, and a treemap drops a `null` or other non-object child, as it drops any node it cannot draw.

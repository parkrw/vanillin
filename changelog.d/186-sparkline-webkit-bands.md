fix(sparkline): thresholds band the line in Safari

A `thresholds` sparkline drew its whole line in the ok colour in Safari. Each stretch now takes its band there too, and the line stays a 1.5px hairline when CSS resizes the box.

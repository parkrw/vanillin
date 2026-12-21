fix(chart): flow summary gives the true total

The generated summary of a `SankeyChart` added up every link, so a chart with a middle column announced double its total. It now gives the amount that enters the chart.

fix(site): docs text and blocks share one edge

Flow text fills the 40rem content column, so paragraphs end on the same right edge as the previews and code blocks beside them. At that full column width, API reference tables wrap their type and prop cells and show all four columns without scrolling sideways. A table demo fills its preview. A docs heading sits 2rem below what precedes it and 0.75rem above what it introduces, stacked previews keep a gap, links in flow text take the site accent, and the Form Fields page fits a phone screen.

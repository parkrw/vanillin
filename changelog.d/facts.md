feat(facts): term and value strips for summaries

`ui/facts` renders a `<dl>` of labelled values that wraps on narrow screens and mirrors under RTL. Null items are skipped, an empty list renders nothing, `wide` gives a fact its own row, `verbatim` keeps label case and `ruled={false}` drops the rule above.

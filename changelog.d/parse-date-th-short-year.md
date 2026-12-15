fix(parse-date): th-TH two-digit years

In a calendar with a fixed year offset (th-TH Buddhist, ROC), a two-digit year resolves in that calendar's era, so th-TH 4/3/68 reads as 2568 BE (2025) where it used to read as 1968.

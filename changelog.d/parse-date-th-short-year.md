fix(parse-date): th-TH two-digit years

In th-TH a two-digit year resolves in the Buddhist era, so th-TH 4/3/68 reads as 2568 BE (2025) where it used to read as 1968.

fix(parse-date): th-TH two-digit years

In th-TH a two-digit year resolves in the Buddhist era, so th-TH 4/3/68 reads as 2568 BE (2025) where it used to read as 1968. In zh-TW-u-ca-roc, a two-digit year reads as written, so 14/9/4 is ROC 14 (1925), as the locale's own format already read it.

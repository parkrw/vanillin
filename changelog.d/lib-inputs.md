fix(lib): no wrong dates, no slow command search

`parseDate` returns null for a month name in a calendar whose months are not Gregorian, such as Hebrew, Persian or Chinese; some of these used to read as a different day. Digits typed in those calendars still read as a Gregorian date, except in a Chinese or Dangi locale that writes its own dates as digits alone (such as `es-ES`), where only `YYYY-MM-DD` reads. A year typed in a Chinese-calendar locale is kept, and `4/9` in `th-TH` means this year; it used to read as 1483.

`commandScore` scores any pair in a fraction of a second, where a long repetitive search used to take over a second an item. Scores are unchanged. Its 256-character cap now covers the alias text too, so a match past that point no longer counts.

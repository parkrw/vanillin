fix(parse-date): reads back every locale's format

DateInput keeps an untouched value on blur in locales whose medium date has filler words, CJK suffixes, native digits or bidi marks (pt-BR, zh-CN, ru-RU, uk-UA, vi-VN, ar-EG, he-IL), and th-TH reads its Buddhist-era year back as the Gregorian year.

fix(theme): build refuses values that break CSS

`van build` now refuses a value with unbalanced `()` or `[]`, an unclosed quote, a line break inside quotes or a trailing backslash, a blank value where one is written, and a `theme.density` name every JavaScript object inherits, such as `constructor`. Each used to build with exit 0 and could leave broken CSS. The error names the problem.

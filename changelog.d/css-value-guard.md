fix(theme): build refuses values that break CSS

`van build` now refuses a value with unbalanced `()` or `[]`, an unclosed quote, a line break inside quotes or a trailing backslash, a blank value where one is written, and a `theme.density` name the kit does not have, such as `constructor`. Each used to build with exit 0 and could make the browser drop the rules after it. The error names the problem.

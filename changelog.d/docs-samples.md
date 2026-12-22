fix(site): docs commands and dates come out right

The copyable commands in the docs, the theme panel and the README now read `npx --no van …`, which finds the `van` a project installed; a bare `van` is not on the shell's path. Comments sit on their own lines, since a default zsh passes a trailing one to the command. The Calendar, Date Picker and Date Input demos print the day you picked in every time zone, the Date Input sample uses `onChange`, and a code block's copy button says when a copy failed and works on a plain HTTP page.

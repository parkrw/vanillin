fix(site): docs commands and dates come out right

Comments in the copyable commands sit on their own lines, since a default zsh passes a trailing one to the command. The Calendar, Date Picker and Date Input demos print the day you picked in every time zone, the Date Input sample uses `onValueChange`, and a code block's copy button says when a copy failed and works on a plain HTTP page.

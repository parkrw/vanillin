fix(composer): a plain box keeps what is appended

With `formatting={false}`, a key pressed just after `append()` dropped the appended text, and one pressed just after a send was accepted put the sent message back in the box. The box now takes both at once, as the formatted one does.

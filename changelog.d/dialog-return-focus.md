fix(dialog): focus returns to trigger in Safari

When a click leaves focus on `<body>`, as it does in Safari, closing a `Dialog`, `Sheet`, `AlertDialog` or `Drawer` returns focus to the trigger that opened it rather than dropping it at the top of the page. A dialog opened from page state, with no trigger click, keeps focus where the browser puts it.

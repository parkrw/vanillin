fix: panels can change, carousels let you type

A `ResizablePanel` that mounts after its group takes its `defaultSize`, or an equal share, and its handle works. The other panels make room in proportion to their size above `minSize`, and fill the space when a panel leaves. With `autoSaveId`, each set of panels restores the layout it was resized to, and a group in a browser that blocks storage renders and works unsaved instead of throwing.

Arrow keys pressed in an input, textarea, select or editable text inside a carousel slide stay with that field and leave the slide where it is, as does an arrow key a widget there handles with `preventDefault()`. The `plugins` examples memoize the array, since a new array on each render restarts autoplay.

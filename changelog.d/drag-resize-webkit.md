fix(use-drag-resize): drags hold in Safari

Pressing the handle no longer starts a text selection. Pressing inside an existing selection no longer turns into a native drag in Safari, which lost the pointer up and left the drag running with the resize cursor stuck. The press still focuses the handle, and the body's selection lock now carries the `-webkit-` prefix Safari reads. Because the handle takes the press, it no longer receives `mousedown` or `mouseup`: a handler composed onto it listens for pointer events instead.

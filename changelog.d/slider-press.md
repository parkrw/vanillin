fix(slider): a press leaves the thumb where it is

Pressing a slider's thumb keeps its value, and a drag moves the thumb by as far as the pointer does. A click on the track centers the thumb under the pointer, up to half a thumb from where it landed before. Tick marks sit half a thumb in from each end of the track, under the thumb's center, so a click on the track at a mark still sets the mark's value.

`onValueCommit` is called only when a drag, a click or a key asks for a different value: an arrow key held at the end of the range, or a drag back to where it started, no longer calls it. As before, it can receive a value that `onValueChange` capped or refused.

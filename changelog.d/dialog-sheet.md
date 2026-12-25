fix(overlays): a refused dialog stays modal

When `onOpenChange` reports `false` and the owner leaves `open` true, a `Dialog`, `AlertDialog`, `Sheet` or `Drawer` stays modal even after the browser closes it, as Chrome does on a repeated Escape. Before, it dropped into the page with the scroll still locked. A `Dialog` element that is not open is no longer rendered.

`side` on `SheetContent` names a physical edge, as `swipeDirection` does on `Drawer`: under RTL, `side="right"` rests on the right edge and slides in from it, where it rested on the left and slid in from mid-screen. An RTL page that relied on the mirrored edge passes the other `side`. A `Sidebar` on a phone stays on the edge its desktop panel takes under RTL, and slides in from it.

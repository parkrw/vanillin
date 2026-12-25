fix(resizable): drags report, collapse shrinks

A drag calls `onResize` on each panel it changed, and `onCollapse` or `onExpand` where it crossed that line, once when it ends. `collapse()` shrinks a panel on either side of its handle, and a middle panel uses its other handle when the first neighbor has no room or is collapsed. A layout restored by `autoSaveId` is fitted to the panels' current limits. A handle removed mid-drag gives the page its cursor and text selection back, and server-rendered handles hydrate without a mismatch on touch screens.

fix(lib): keyboard focus survives list changes

`useRovingFocus` keeps one tab stop as items mount and unmount, and `useFocusTrap` listens on `document`.

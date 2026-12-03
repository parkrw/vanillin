fix(scroll-lock): dialogs lock page scroll on iOS

The scroll lock pins the body with `position: fixed` and restores the offset on unlock, so the page no longer scrolls under a dialog, sheet or drawer in iOS Safari.

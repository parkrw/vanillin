fix(drawer): outside press respects dismissible

`DrawerContent dismissible={false}` stays open when you press outside it, as `DialogContent` does. Escape and a swipe still close it. The dialog docs now say Escape closes a non-dismissible dialog and `AlertDialog` too.

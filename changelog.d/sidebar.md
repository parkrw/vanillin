fix(sidebar): skeleton widths match the server

`SidebarMenuSkeleton` takes its width from a new `index` prop instead of `Math.random()`, so it hydrates without a mismatch. `SIDEBAR_COOKIE_NAME` and `SIDEBAR_COOKIE_MAX_AGE` are exported for reading the state cookie on the server.

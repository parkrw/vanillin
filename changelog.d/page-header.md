feat(page-header): title row that gathers actions

`ui/page-header` draws a page's one `h1`, a subtitle and actions at the inline end. Inside a `PageHeaderProvider`, `PageHeaderActions` rendered anywhere below the header moves its controls into it, and stays in place when no header is mounted.

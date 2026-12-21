test: site-theme pages render before tests leave

The site-theme suites' `forget` helper now waits for the Button page to render before it returns. On Linux WebKit, leaving a page that is still loading can fail a later `page.goto` with `WebKit encountered an internal error`.

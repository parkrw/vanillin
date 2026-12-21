test: site-theme suites pass on Linux WebKit

Two races failed them. The `forget` helper left a page that was still loading, which can fail a later `page.goto` with `WebKit encountered an internal error`; it now waits for the Button page to render. The settings suite clicked options while More settings was still opening, which lost the click; it now waits for the opening to finish.

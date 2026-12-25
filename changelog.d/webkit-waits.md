test: pages render before the runner leaves them

Linux WebKit fails a later `page.goto` with an internal error when a page is left while it is still loading. The runner now waits up to 15s for the page a file left open to load and render, and one that never does fails the next file, naming the page and the file that left it. `mounter` in `tests/helpers/mount.mjs` resolves once its tree has rendered and rejects with the component's error. The `glance-row`, `topology-chart` and `theme-preset` suites wait for the element they read.

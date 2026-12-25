test(refresh-picker): reload only once rendered

The suite reloaded its page while the page was still loading. On Linux WebKit that can fail the reloaded page's `main.jsx`, which leaves it blank until the wait times out and the suite aborts.

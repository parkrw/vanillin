test(tile-chart): charts render before reads

The suite's `mount` helper waited a fixed 60ms for React, which a slow WebKit runner could outlast. It now renders with `flushSync`, so the chart is in the page when a test reads it.

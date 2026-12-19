test(panel): stripe test passes in any shard

The suites share one page, so the pointer could start on a panel and its hover stripe was still closing when the test read it at rest. The suite now waits for the stripe to close first.

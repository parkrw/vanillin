ci: WebKit shards gate the deploy

The ten `test-webkit` shards are required: a WebKit failure fails its job and blocks the Pages deploy, as a Chrome one does. The job pulls Playwright's image in a step, with a timeout and two more tries, and runs the suite under `docker run`: as the job's container, a pull that stalled held a shard to its time limit with no results.

ci: WebKit shards gate the deploy

The ten `test-webkit` shards are required: a WebKit failure fails its job and blocks the Pages deploy, as a Chrome one does.

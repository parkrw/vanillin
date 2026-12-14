ci: WebKit shards gate the deploy

The ten `test-webkit` shards are required: a WebKit failure fails its job and blocks the Pages deploy, as a Chrome one does. The tests that still failed on Linux WebKit assumed Chrome: a `goto` to the current URL reloads the page in WebKit, a computed `font-family` drops its quotes, a smooth scroll can stand still partway, and a chart, a colour transition or a closing palette can land a moment later. The demo video's menu and sidebar buttons inherit `text-align` from their list item, as the links beside them do.

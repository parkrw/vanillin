fix(cli): van runs when installed with npm

Under v0.1.0, `van` did nothing when started through the `node_modules/.bin` link that `npm i -D github:parkrw/vanillin` creates, and could fail on a non-blocking stdin.

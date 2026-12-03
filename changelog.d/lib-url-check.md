fix(lib): URL validation works before Safari 17

The URL check in `lib/schema.js` reports an invalid URL instead of throwing where `URL.canParse` is missing.

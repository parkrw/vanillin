test: Linux WebKit failures on main pass

The eleven tests that failed on every Linux WebKit run assumed Chrome: a `goto` to the current URL reloads the page in WebKit, a computed `font-family` drops its quotes, a smooth scroll can stand still partway, and a chart, a colour transition, a closing palette or a returning focus can land a moment later. `tests/route.mjs` opens a docs route and waits for its page. The demo video's menu and sidebar buttons inherit `text-align` from their list item, as the links beside them do, and the home page's narrow chip row scrolls to a focused chip itself.

change(cli): van installs from a git clone

Install with `git clone https://github.com/parkrw/vanillin ~/vanillin && npm i -g ~/vanillin`, which puts `van` on your path for every project. The docs no longer offer `npm i -D github:parkrw/vanillin` or `npx github:parkrw/vanillin`, which npm 12 refuses by default, and a refusal over a newer kit now says to run `git pull` in your clone. A global install does not check your project's React version, which must be 19 or newer.

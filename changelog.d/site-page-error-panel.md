fix(site): a page error never blanks the site

A docs page whose chunk fails to load, or that throws while rendering, now shows a retry panel inside the shell instead of an empty page. A tab left open across a deploy reloads itself once to pick up the new build.

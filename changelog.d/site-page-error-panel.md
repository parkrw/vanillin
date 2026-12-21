fix(site): a page error never blanks the site

A docs page whose chunk fails to load, or that throws while rendering, now shows a retry panel inside the shell instead of an empty page. A tab that asks for a chunk the site no longer serves reloads itself once to pick up the new build.

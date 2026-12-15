fix(carousel): empty nav disabled, never submits

With `opts.loop` and no slides, Previous and Next are disabled until slides arrive; a one-slide loop carousel keeps both enabled. Both render `type="button"`, so clicking one inside a `<form>` no longer submits it.

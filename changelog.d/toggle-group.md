fix(toggle-group): focus no longer covers layers

`.toggle-group` is its own stacking context, so a focused item no longer paints over a sticky column or another layer earlier in the page.

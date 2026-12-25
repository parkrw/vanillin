fix(command): rows paint in arrow-key order

While a search is on, groups sort by their best match and the items in a group by score, so the highlighted top result is the first row and ArrowDown moves down. A `forceMount` group with no match comes last, where it came first. During a search a group's rows sit right under its heading, above anything else in the group. `CommandGroup` is now a flex column, so margins between its children no longer collapse.

The arrow keys skip rows in a hidden group. `CommandEmpty` stays away while a disabled item matches.

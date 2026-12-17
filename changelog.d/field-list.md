feat(field-list): rows that grow and shrink

`FieldList` draws one row of fields per item with Add and Remove, and hands focus to the new row on Add and to a neighboring Remove on Remove. `min` and `pinned` keep rows from removal, `max` and `addReason` turn Add off and say why, and `cols` sets rows side by side, falling back to one column in a narrow list.

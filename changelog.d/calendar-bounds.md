fix(calendar): null bounds, multi-select grids

A null `startMonth` or `endMonth` is no bound, as leaving it out is; before, it threw in render. In `multiple` and `range` modes each month's grid carries `aria-multiselectable`, so assistive technology can say that several days can be selected.
